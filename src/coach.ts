import { totalsFor } from './AppState';
import { FALLBACK_AI_MODEL, resolveApiKey, resolveModel } from './config';
import { chatCompletion, NvidiaError, parseJsonObject } from './nvidia';
import { CoachFeedback, DayLog, Profile } from './types';

const SYSTEM_PROMPT = `You are FitPilot, a friendly fitness and nutrition coach inside a mobile app.
The user sends one day of data as JSON: their goal (lose, maintain or gain weight), calorie and
protein targets, the meals they logged, a daily check-in (weight in kg, energy from 1 to 5,
sleep hours, water in litres, workout, notes) and recent weigh-ins.

Give short, specific, encouraging feedback about that day, based only on the data. Mention real
numbers where they help. Food estimates are rough, so don't nitpick small differences.
Talk about habits, food choices, training, sleep and hydration. Don't diagnose conditions or
give medical advice; if something looks risky (for example very low intake, or notes about
pain or illness), suggest checking with a doctor or dietitian.
If very little is logged, say so kindly and ask them to log more.

Reply with only a JSON object, no other text, in exactly this shape:
{"summary": "two or three sentences",
 "wins": ["one short sentence", "..."],
 "improvements": ["one short sentence", "..."],
 "tomorrowTip": "one specific, actionable tip"}
Give two or three wins and two or three improvements.`;

type FeedbackBody = Omit<CoachFeedback, 'source' | 'createdAt'>;

export interface WeighIn {
  date: string;
  weightKg: number;
}

/**
 * Daily feedback: from the NVIDIA-hosted model when the user has set an API key,
 * otherwise built-in tips. AI errors are thrown so the screen can show them.
 */
export async function getDailyFeedback(
  profile: Profile,
  date: string,
  day: DayLog,
  recentWeights: WeighIn[],
): Promise<CoachFeedback> {
  const apiKey = resolveApiKey(profile);
  if (!apiKey) {
    return builtInFeedback(profile, day);
  }
  const ai = await askAi(apiKey, resolveModel(profile), profile, date, day, recentWeights);
  return { ...ai, source: 'ai', createdAt: new Date().toISOString() };
}

/** Built-in tips, used when there is no API key or NVIDIA refuses it. */
export function builtInFeedback(profile: Profile, day: DayLog): CoachFeedback {
  return { ...ruleBasedFeedback(profile, day), source: 'rules', createdAt: new Date().toISOString() };
}

async function askAi(
  apiKey: string,
  model: string,
  profile: Profile,
  date: string,
  day: DayLog,
  recentWeights: WeighIn[],
): Promise<FeedbackBody> {
  const payload = {
    date,
    profile: { goal: profile.goal, calorieTarget: profile.calorieTarget, proteinTarget: profile.proteinTarget },
    meals: day.meals.map(({ name, mealType, calories, proteinG, carbsG, fatG }) => ({
      name,
      mealType,
      calories,
      proteinG,
      carbsG,
      fatG,
    })),
    checkIn: day.checkIn,
    recentWeights,
  };

  const content = await chatCompletion({
    apiKey,
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `Here is my day:\n${JSON.stringify(payload)}` },
    ],
    temperature: 0.4,
    fallbackModel: FALLBACK_AI_MODEL,
  });
  return parseFeedback(content);
}

const FEEDBACK_KEYS = ['summary', 'wins', 'improvements', 'tomorrowTip'] as const;

/**
 * Reads feedback from JSON that is slightly broken. Smaller models sometimes forget to close a
 * list, as in `["a","b","improvements":["c"]`. Each field is taken as the quoted strings between
 * its key and the next key.
 */
export function lenientFeedbackFields(content: string): Partial<Record<keyof FeedbackBody, unknown>> {
  const text = content.replace(/<think>[\s\S]*?<\/think>/g, '');
  const keyPattern = new RegExp(`"(${FEEDBACK_KEYS.join('|')})"\\s*:`, 'gi');
  const found = [...text.matchAll(keyPattern)];
  const fields: Partial<Record<keyof FeedbackBody, unknown>> = {};
  found.forEach((match, i) => {
    const key = FEEDBACK_KEYS.find(k => k.toLowerCase() === match[1].toLowerCase())!;
    if (key in fields) {
      return;
    }
    const start = match.index! + match[0].length;
    const end = i + 1 < found.length ? found[i + 1].index! : text.length;
    const strings: string[] = [];
    for (const m of text.slice(start, end).matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
      try {
        const value = JSON.parse(`"${m[1]}"`);
        if (typeof value === 'string' && value.trim()) {
          strings.push(value.trim());
        }
      } catch {
        // skip a string that isn't valid JSON
      }
    }
    fields[key] = key === 'wins' || key === 'improvements' ? strings : strings[0];
  });
  return fields;
}

function parseFeedback(content: string): FeedbackBody {
  let parsed: Partial<Record<keyof FeedbackBody, unknown>>;
  try {
    parsed = parseJsonObject(content) as Partial<Record<keyof FeedbackBody, unknown>>;
  } catch {
    parsed = lenientFeedbackFields(content);
  }
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const feedback = {
    summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    wins: strings(parsed.wins),
    improvements: strings(parsed.improvements),
    tomorrowTip: typeof parsed.tomorrowTip === 'string' ? parsed.tomorrowTip : '',
  };
  if (!feedback.summary && feedback.wins.length === 0 && feedback.improvements.length === 0) {
    throw new NvidiaError("The AI coach's answer couldn't be read. Please try again.", 'bad_answer');
  }
  return feedback;
}

/** Simple feedback computed on the phone, used when no API key is set. */
export function ruleBasedFeedback(profile: Profile, day: DayLog): FeedbackBody {
  const t = totalsFor(day);
  const c = day.checkIn;
  const wins: string[] = [];
  const improvements: string[] = [];
  const calories = Math.round(t.calories);
  const protein = Math.round(t.proteinG);

  if (day.meals.length === 0) {
    improvements.push("Log your meals so the coach can see how you're eating.");
  } else {
    wins.push(`You logged ${day.meals.length} ${day.meals.length === 1 ? 'meal' : 'meals'}.`);
    const ratio = calories / profile.calorieTarget;
    if (ratio < 0.8) {
      improvements.push(`You're at ${calories} of ${profile.calorieTarget} kcal. Add a balanced meal or snack.`);
    } else if (ratio > 1.1) {
      improvements.push(`You're ${calories - profile.calorieTarget} kcal over target. Go lighter at your next meal.`);
    } else {
      wins.push(`Calories on target (${calories} / ${profile.calorieTarget} kcal).`);
    }
    if (protein >= profile.proteinTarget) {
      wins.push(`Protein goal reached (${protein} g).`);
    } else {
      improvements.push(
        `Protein is ${protein} of ${profile.proteinTarget} g. Add eggs, yogurt, lentils, chicken or tofu.`,
      );
    }
  }
  if (c.waterLiters !== undefined && c.waterLiters >= 2) {
    wins.push(`Good hydration (${c.waterLiters} L).`);
  } else {
    improvements.push('Aim for at least 2 L of water.');
  }
  if (c.sleepHours !== undefined && c.sleepHours < 7) {
    improvements.push('Try to get 7 or more hours of sleep tonight.');
  }
  if (c.workout?.trim()) {
    wins.push(`You trained: ${c.workout.trim()}.`);
  }

  const summary =
    day.meals.length === 0 && c.weightKg === undefined
      ? 'Not much logged yet. Add your meals and a check-in to get useful feedback.'
      : `You ate ${calories} kcal against a ${profile.calorieTarget} kcal target, with ${protein} g of protein.`;

  return {
    summary,
    wins: wins.slice(0, 3),
    improvements: improvements.slice(0, 3),
    tomorrowTip: improvements[0] ?? "Keep the same routine tomorrow, it's working.",
  };
}
