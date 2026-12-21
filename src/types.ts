export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEAL_TYPES: { value: MealType; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snack', label: 'Snack' },
];

export interface Meal {
  id: string;
  name: string;
  mealType: MealType;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  loggedAt: string;
  /** How the meal was logged, when it wasn't typed in. */
  source?: MealSource;
  /** Older entries: true when the numbers were estimated from a photo. */
  fromPhoto?: boolean;
}

/** 'photo': a dish recognised in a photo. 'barcode': a product looked up by its barcode. */
export type MealSource = 'photo' | 'barcode';

export interface CheckIn {
  weightKg?: number;
  energy?: number; // 1–5
  sleepHours?: number;
  waterLiters?: number;
  workout?: string;
  notes?: string;
}

export interface CoachFeedback {
  summary: string;
  wins: string[];
  improvements: string[];
  tomorrowTip: string;
  source: 'ai' | 'rules';
  createdAt: string;
}

export interface DayLog {
  meals: Meal[];
  checkIn: CheckIn;
  feedback?: CoachFeedback;
}

export type Goal = 'lose' | 'maintain' | 'gain';

export interface Profile {
  name: string;
  goal: Goal;
  calorieTarget: number;
  proteinTarget: number;
  /** NVIDIA API key typed in the app. Empty means use FITPILOT_NVIDIA_API_KEY from .env; if both are empty, built-in tips are used. */
  apiKey: string;
  /** Coach model id. Empty means use FITPILOT_NVIDIA_MODEL from .env, then the default. */
  aiModel: string;
}
