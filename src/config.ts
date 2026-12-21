import { FITPILOT_NVIDIA_API_KEY, FITPILOT_NVIDIA_MODEL } from '@env';

import { Profile } from './types';

// Coach model, picked after meta/llama-3.3-70b-instruct was retired by NVIDIA (26 Aug 2026).
// With thinking turned off it returned good JSON feedback in about 3 seconds.
export const DEFAULT_AI_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

/**
 * Backup coach model, used automatically when the chosen model is down or retired on NVIDIA's side.
 * Added 21 Dec 2026 when the default returned "DEGRADED function cannot be invoked"; this one answered.
 */
export const FALLBACK_AI_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';

/** Models NVIDIA has retired. A saved setting naming one of these falls back to the default. */
export const RETIRED_AI_MODELS = ['meta/llama-3.3-70b-instruct'];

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
