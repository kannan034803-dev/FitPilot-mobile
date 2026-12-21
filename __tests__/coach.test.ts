import { DEFAULT_PROFILE } from '../src/AppState';
import { getDailyFeedback, lenientFeedbackFields, ruleBasedFeedback } from '../src/coach';
import { DEFAULT_AI_MODEL, envConfig } from '../src/config';
import { addDays, dateKey } from '../src/dates';
import { DayLog, Meal } from '../src/types';

const profile = { ...DEFAULT_PROFILE, calorieTarget: 1800, proteinTarget: 120 };

// Tests must not depend on a developer's real .env.
beforeEach(() => {
  envConfig.apiKey = '';
  envConfig.model = '';
});

function mockAiAnswer() {
  return jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: '{"summary":"S","wins":[],"improvements":[],"tomorrowTip":"T"}' } }],
    }),
  } as Response);
}

function sentRequest(fetchSpy: jest.SpyInstance) {
  const init = fetchSpy.mock.calls[0][1] as RequestInit;
  return {
    auth: (init.headers as Record<string, string>).Authorization,
    model: JSON.parse(init.body as string).model as string,
  };
}

function meal(name: string, calories: number, proteinG: number): Meal {
  return { id: name, name, mealType: 'lunch', calories, proteinG, carbsG: 0, fatG: 0, loggedAt: '' };
}

describe('ruleBasedFeedback', () => {
  it('asks for more logging on an empty day', () => {
    const f = ruleBasedFeedback(profile, { meals: [], checkIn: {} });
    expect(f.summary).toMatch(/Not much logged/);
    expect(f.improvements[0]).toMatch(/Log your meals/);
  });

  it('flags low calories and protein', () => {
    const day: DayLog = { meals: [meal('Oats', 350, 12), meal('Rice bowl', 650, 45)], checkIn: { waterLiters: 2.5 } };
    const f = ruleBasedFeedback(profile, day);
    expect(f.summary).toContain('1000 kcal');
    expect(f.improvements.join(' ')).toMatch(/1000 of 1800 kcal/);
    expect(f.improvements.join(' ')).toMatch(/Protein is 57 of 120 g/);
    expect(f.wins.join(' ')).toMatch(/Good hydration/);
  });

  it('praises a day on target', () => {
    const day: DayLog = {
      meals: [meal('Big lunch', 1800, 130)],
      checkIn: { waterLiters: 2, sleepHours: 8, workout: 'Gym' },
    };
    const f = ruleBasedFeedback(profile, day);
    expect(f.improvements).toHaveLength(0);
    expect(f.wins.length).toBeGreaterThanOrEqual(3);
  });
});

describe('getDailyFeedback', () => {
  it('uses built-in tips when no API key is set, without calling the network', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const f = await getDailyFeedback(profile, dateKey(), { meals: [], checkIn: {} }, []);
    expect(f.source).toBe('rules');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('parses the AI answer, even when wrapped in a code fence', async () => {
    const answer = '```json\n{"summary":"Nice day.","wins":["A"],"improvements":["B"],"tomorrowTip":"C"}\n```';
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: answer } }] }),
    } as Response);
    const f = await getDailyFeedback({ ...profile, apiKey: 'test-key' }, dateKey(), { meals: [], checkIn: {} }, []);
    expect(f).toMatchObject({ summary: 'Nice day.', wins: ['A'], improvements: ['B'], tomorrowTip: 'C', source: 'ai' });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    fetchSpy.mockRestore();
  });

  it('uses the key and model from .env when the profile has none', async () => {
    envConfig.apiKey = 'env-key';
    envConfig.model = 'env/model';
    const fetchSpy = mockAiAnswer();
    const f = await getDailyFeedback(profile, dateKey(), { meals: [], checkIn: {} }, []);
    expect(f.source).toBe('ai');
    expect(sentRequest(fetchSpy)).toEqual({ auth: 'Bearer env-key', model: 'env/model' });
    fetchSpy.mockRestore();
  });

  it('lets a key and model typed in the app override .env', async () => {
    envConfig.apiKey = 'env-key';
    envConfig.model = 'env/model';
    const fetchSpy = mockAiAnswer();
    await getDailyFeedback({ ...profile, apiKey: 'app-key', aiModel: 'app/model' }, dateKey(), { meals: [], checkIn: {} }, []);
    expect(sentRequest(fetchSpy)).toEqual({ auth: 'Bearer app-key', model: 'app/model' });
    fetchSpy.mockRestore();
  });

  it('falls back to the default model', async () => {
    envConfig.apiKey = 'env-key';
    const fetchSpy = mockAiAnswer();
    await getDailyFeedback(profile, dateKey(), { meals: [], checkIn: {} }, []);
    expect(sentRequest(fetchSpy).model).toBe(DEFAULT_AI_MODEL);
    fetchSpy.mockRestore();
  });

  it('explains a retired model', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 410 } as Response);
    await expect(
      getDailyFeedback({ ...profile, apiKey: 'k' }, dateKey(), { meals: [], checkIn: {} }, []),
    ).rejects.toThrow(/retired that AI model/);
    fetchSpy.mockRestore();
  });

  it('explains a rejected key', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 401 } as Response);
    await expect(
      getDailyFeedback({ ...profile, apiKey: 'bad' }, dateKey(), { meals: [], checkIn: {} }, []),
    ).rejects.toThrow(/key was rejected/);
    fetchSpy.mockRestore();
  });
});

describe('dates', () => {
  it('moves across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('lenientFeedbackFields', () => {
  it('reads a list that was never closed', () => {
    const broken =
      '{"summary":"Quiet day.","wins":["Slept well.","Drank water.","improvements":["Log lunch.","Walk 20 min."],"tomorrowTip":"Plan breakfast."}';
    expect(lenientFeedbackFields(broken)).toEqual({
      summary: 'Quiet day.',
      wins: ['Slept well.', 'Drank water.'],
      improvements: ['Log lunch.', 'Walk 20 min.'],
      tomorrowTip: 'Plan breakfast.',
    });
  });

  it('accepts a key with the wrong capital letter and a stray bracket in a string', () => {
    const broken = '{"summary":"Ok.","wins":["Good sleep.},"improvements":["Eat \\"real\\" food.","TomorrowTip":"Rest."}';
    const fields = lenientFeedbackFields(broken);
    expect(fields.improvements).toEqual(['Eat "real" food.']);
    expect(fields.tomorrowTip).toBe('Rest.');
    expect(fields.summary).toBe('Ok.');
  });

  it('finds nothing in plain text', () => {
    expect(lenientFeedbackFields('Sorry, I cannot help.')).toEqual({});
  });
});
