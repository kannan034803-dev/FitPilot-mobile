import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useBackgroundKeyCheck } from './backgroundKeyCheck';
import { DEFAULT_AI_MODEL, RETIRED_AI_MODELS, resolveApiKey, resolveModel } from './config';
import { KeyStatus, useKeyMonitor } from './keyMonitor';
import { CheckIn, CoachFeedback, DayLog, Meal, Profile } from './types';

const STORAGE_KEY = 'fitpilot/state/v1';

interface PersistedState {
  profile: Profile;
  days: Record<string, DayLog>;
}

export const DEFAULT_PROFILE: Profile = {
  name: '',
  goal: 'maintain',
  calorieTarget: 2000,
  proteinTarget: 100,
  // Empty means "use .env, or the built-in default" (see config.ts).
  apiKey: '',
  aiModel: '',
};

const EMPTY_DAY: DayLog = { meals: [], checkIn: {} };

interface AppStateValue {
  ready: boolean;
  profile: Profile;
  days: Record<string, DayLog>;
  getDay: (date: string) => DayLog;
  addMeal: (date: string, meal: Omit<Meal, 'id' | 'loggedAt'>) => void;
  removeMeal: (date: string, mealId: string) => void;
  saveCheckIn: (date: string, checkIn: CheckIn) => void;
  saveFeedback: (date: string, feedback: CoachFeedback) => void;
  updateProfile: (changes: Partial<Profile>) => void;
  clearAll: () => void;
  /** Whether NVIDIA accepts the API key in use (see keyMonitor.ts). */
  keyStatus: KeyStatus;
  /** Asks NVIDIA again whether the key works (free; no model runs). */
  checkKey: () => Promise<void>;
  /** Call when an AI request fails because NVIDIA refused the key. */
  reportKeyRejected: () => void;
  /** Call when an AI request succeeds. */
  reportKeyValid: () => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [days, setDays] = useState<Record<string, DayLog>>({});

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (raw) {
          const saved = JSON.parse(raw) as PersistedState;
          const savedProfile: Partial<Profile> & { visionModel?: string } = { ...saved.profile };
          // Earlier versions had an NVIDIA photo model setting; photos are now read on the phone.
          delete savedProfile.visionModel;
          const loaded = { ...DEFAULT_PROFILE, ...savedProfile };
          // Earlier versions stored the default model explicitly, and some models have since been
          // retired; clear those so .env or the current default takes effect.
          if (loaded.aiModel === DEFAULT_AI_MODEL || RETIRED_AI_MODELS.includes(loaded.aiModel)) {
            loaded.aiModel = '';
          }
          setProfile(loaded);
          setDays(saved.days ?? {});
        }
      })
      .catch(() => {
        // Corrupt or unreadable storage: start fresh rather than crash.
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready) {
      const state: PersistedState = { profile, days };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
    }
  }, [ready, profile, days]);

  const getDay = useCallback((date: string) => days[date] ?? EMPTY_DAY, [days]);

  const updateDay = useCallback((date: string, change: (day: DayLog) => DayLog) => {
    setDays(prev => ({ ...prev, [date]: change(prev[date] ?? EMPTY_DAY) }));
  }, []);

  const apiKey = resolveApiKey(profile);
  const model = resolveModel(profile);
  const key = useKeyMonitor(apiKey, model, ready);
  // Android: also check in the background, and notify, when FitPilot is closed.
  useBackgroundKeyCheck(apiKey, model, key.status, ready);

  const value = useMemo<AppStateValue>(
    () => ({
      ready,
      profile,
      days,
      getDay,
      addMeal: (date, meal) =>
        updateDay(date, day => ({
          ...day,
          meals: [...day.meals, { ...meal, id: newId(), loggedAt: new Date().toISOString() }],
        })),
      removeMeal: (date, mealId) =>
        updateDay(date, day => ({ ...day, meals: day.meals.filter(m => m.id !== mealId) })),
      saveCheckIn: (date, checkIn) => updateDay(date, day => ({ ...day, checkIn })),
      saveFeedback: (date, feedback) => updateDay(date, day => ({ ...day, feedback })),
      updateProfile: changes => setProfile(prev => ({ ...prev, ...changes })),
      clearAll: () => {
        setDays({});
        setProfile(DEFAULT_PROFILE);
      },
      keyStatus: key.status,
      checkKey: key.check,
      reportKeyRejected: key.reportRejected,
      reportKeyValid: key.reportValid,
    }),
    [ready, profile, days, getDay, updateDay, key.status, key.check, key.reportRejected, key.reportValid],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return ctx;
}

export function totalsFor(day: DayLog) {
  return day.meals.reduce(
    (t, m) => ({
      calories: t.calories + m.calories,
      proteinG: t.proteinG + m.proteinG,
      carbsG: t.carbsG + m.carbsG,
      fatG: t.fatG + m.fatG,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}
