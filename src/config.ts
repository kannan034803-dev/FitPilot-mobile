import { FITPILOT_NVIDIA_API_KEY, FITPILOT_NVIDIA_MODEL } from '@env';

import { Profile } from './types';

// Coach model, picked 28 Dec 2026 after nvidia/nemotron-3-ultra-550b-a55b stopped being available
// to this account (404). Tested on a sample day, it got protein and calories against the targets
// right in every answer and always returned valid JSON. NVIDIA's free tier takes 15-30 seconds.
export const DEFAULT_AI_MODEL = 'qwen/qwen4-35b-a3b';

/**
 * Backup coach model, used automatically when the chosen model is down, retired or failing on
 * NVIDIA's side. Picked 28 Dec 2026: it answers in 3-5 seconds and read the sample day correctly;
 * it sometimes writes slightly broken JSON, which the coach reads leniently.
 */
export const FALLBACK_AI_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

/**
 * Models NVIDIA has retired or no longer serves to this account. A saved setting naming one of
 * these falls back to the default.
 */
export const RETIRED_AI_MODELS = [
  'meta/llama-3.3-70b-instruct',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
];

/** Values from .env, read at build time. Empty string when not set. */
export const envConfig = {
  apiKey: (FITPILOT_NVIDIA_API_KEY ?? '').trim(),
  model: (FITPILOT_NVIDIA_MODEL ?? '').trim(),
};

/** The key to use: one typed on the Profile tab wins, otherwise the one from .env. */
export function resolveApiKey(profile: Profile): string {
  return profile.apiKey.trim() || envConfig.apiKey;
}

/** The coach model: Profile tab, then .env, then the default. */
export function resolveModel(profile: Profile): string {
  return profile.aiModel.trim() || envConfig.model || DEFAULT_AI_MODEL;
}
