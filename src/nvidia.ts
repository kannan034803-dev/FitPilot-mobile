/**
 * Small client for NVIDIA's hosted models (build.nvidia.com), which use an OpenAI-compatible API.
 * All AI calls in the app go through here so errors are reported the same way everywhere.
 */

const BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_TIMEOUT_MS = 60_000;
const KEY_CHECK_TIMEOUT_MS = 15_000;

export type NvidiaErrorKind =
  | 'key' // 401/403: the API key expired, was revoked, or is wrong
  | 'credits'
  | 'model'
  | 'retired'
  | 'unavailable' // the model is down on NVIDIA's side for now
  | 'invalid_request'
  | 'too_large'
  | 'busy'
  | 'network'
  | 'timeout'
  | 'bad_answer'
  | 'server';

export class NvidiaError extends Error {
  constructor(message: string, readonly kind: NvidiaErrorKind, readonly status?: number) {
    super(message);
    this.name = 'NvidiaError';
  }
}

/** True when NVIDIA refused the API key: it has expired, been revoked, or is wrong. */
export function isKeyRejected(e: unknown): boolean {
  return e instanceof NvidiaError && e.kind === 'key';
}

/** NVIDIA answers 400 with "DEGRADED function cannot be invoked" while a hosted model is down. */
function isModelDown(detail: string): boolean {
  return /DEGRADED|cannot be invoked/i.test(detail);
}

export function errorForStatus(status: number, detail = ''): NvidiaError {
  if ((status === 400 || status === 422) && isModelDown(detail)) {
    return new NvidiaError("NVIDIA's AI model is temporarily down. Please try again later.", 'unavailable', status);
  }
  switch (status) {
    case 401:
    case 403:
      return new NvidiaError('Your NVIDIA API key was rejected. It may have expired or been revoked.', 'key', status);
    case 402:
      return new NvidiaError('Your NVIDIA account has run out of credits.', 'credits', status);
    case 404:
      return new NvidiaError(
        "That AI model isn't available to your NVIDIA account. Check the model name in .env or on the Profile tab.",
        'model',
        status,
      );
    case 410:
      return new NvidiaError(
        'NVIDIA has retired that AI model. Choose a current model in .env or on the Profile tab.',
        'retired',
        status,
      );
    case 413:
      return new NvidiaError('The request was too large for NVIDIA.', 'too_large', status);
    case 400:
    case 422:
      return new NvidiaError(`NVIDIA couldn't process the request (error ${status}).`, 'invalid_request', status);
    case 429:
    case 503:
      return new NvidiaError('NVIDIA is busy right now. Wait a minute and try again.', 'busy', status);
    default:
      return new NvidiaError(`The AI had a problem (error ${status}). Please try again.`, 'server', status);
  }
}

export type ChatContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface ChatOptions {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Model to try once when `model` is down, retired or failing on NVIDIA's side. */
  fallbackModel?: string;
}

async function post(path: string, apiKey: string, body: unknown, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw controller.signal.aborted
      ? new NvidiaError('The AI took too long to answer. Please try again.', 'timeout')
      : new NvidiaError('Could not reach NVIDIA. Check your internet connection.', 'network');
  } finally {
    clearTimeout(timer);
  }
}

async function send(opts: ChatOptions, skipThinking: boolean): Promise<string> {
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    max_tokens: opts.maxTokens ?? 2048,
    temperature: opts.temperature ?? 0.3,
    stream: false,
  };
  if (skipThinking) {
    body.chat_template_kwargs = { enable_thinking: false };
  }

  const res = await post('/chat/completions', opts.apiKey, body, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {
      // no body
    }
    throw errorForStatus(res.status, detail);
  }
  let data: any;
  try {
    data = await res.json();
  } catch {
    throw new NvidiaError("The AI's answer couldn't be read. Please try again.", 'bad_answer');
  }
  const choice = data?.choices?.[0];
  const content: unknown = choice?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new NvidiaError(
      choice?.finish_reason === 'length'
        ? 'The AI ran out of room before answering. Please try again.'
        : 'The AI returned an empty answer. Please try again.',
      'bad_answer',
    );
  }
  return content;
}

/**
 * One chat request; returns the model's text.
 *
 * Reasoning models can spend their whole token budget thinking and return nothing, and for the
 * short JSON answers this app needs, thinking added 10–50 seconds without better results. So the
 * model is asked to skip it; models that don't accept that switch get the request again without it.
 */
async function chatWithModel(opts: ChatOptions): Promise<string> {
  try {
    return await send(opts, true);
  } catch (e) {
    if (e instanceof NvidiaError && e.kind === 'invalid_request') {
      return send(opts, false);
    }
    throw e;
  }
}

/** Errors that mean the model can't answer now (down, gone, failing or too slow), so another model might. */
const MODEL_PROBLEMS: NvidiaErrorKind[] = ['unavailable', 'retired', 'model', 'server', 'timeout'];

/**
 * One chat request; returns the model's text. When the model is down, retired or failing on
 * NVIDIA's side and a fallback model is given, the request is sent once more to the fallback.
 */
export async function chatCompletion(opts: ChatOptions): Promise<string> {
  try {
    return await chatWithModel(opts);
  } catch (e) {
    const fallback = opts.fallbackModel?.trim();
    if (fallback && fallback !== opts.model && e instanceof NvidiaError && MODEL_PROBLEMS.includes(e.kind)) {
      return chatWithModel({ ...opts, model: fallback });
    }
    throw e;
  }
}

/** Models sometimes add reasoning tags, prose or ``` fences around JSON: take the outermost {...}. */
export function parseJsonObject(content: string): Record<string, unknown> {
  const text = content.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const value = JSON.parse(text.slice(start, end + 1));
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>;
      }
    } catch {
      // fall through
    }
  }
  throw new NvidiaError("The AI's answer couldn't be read. Please try again.", 'bad_answer');
}

export type KeyCheckResult = 'valid' | 'rejected' | 'unknown';

/**
 * Checks whether NVIDIA accepts the API key, without using any credit.
 *
 * NVIDIA's model list doesn't check keys, so this sends a chat request with no messages: NVIDIA
 * checks the key first (401/403 when refused) and then rejects the empty request (400) before
 * any model runs. Anything else, including no network, gives 'unknown'.
 */
export async function checkApiKey(apiKey: string, model: string): Promise<KeyCheckResult> {
  let res: Response;
  try {
    res = await post('/chat/completions', apiKey, { model, messages: [], max_tokens: 1 }, KEY_CHECK_TIMEOUT_MS);
  } catch {
    return 'unknown';
  }
  if (res.status === 401 || res.status === 403) {
    return 'rejected';
  }
  if (res.ok || res.status === 400 || res.status === 422) {
    return 'valid';
  }
  return 'unknown';
}
