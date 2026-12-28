import { chatCompletion, checkApiKey, errorForStatus, isKeyRejected, NvidiaError, parseJsonObject } from '../src/nvidia';

const opts = { apiKey: 'k', model: 'm', messages: [{ role: 'user' as const, content: 'hi' }] };

function answer(content: string, finishReason = 'stop') {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content }, finish_reason: finishReason }] }),
  } as Response;
}

function status(code: number, text = '') {
  return { ok: code >= 200 && code < 300, status: code, json: async () => ({}), text: async () => text } as Response;
}

const DOWN = '{"status":400,"title":"Bad Request","detail":"Function id \'x\': DEGRADED function cannot be invoked"}';

function sentBody(fetchSpy: jest.SpyInstance, call = 0) {
  return JSON.parse((fetchSpy.mock.calls[call][1] as RequestInit).body as string);
}

afterEach(() => jest.restoreAllMocks());

describe('errorForStatus', () => {
  it.each([
    [401, 'key'],
    [403, 'key'],
    [402, 'credits'],
    [404, 'model'],
    [410, 'retired'],
    [413, 'too_large'],
    [400, 'invalid_request'],
    [429, 'busy'],
    [503, 'busy'],
    [500, 'server'],
  ])('maps %i to %s', (code, kind) => {
    expect(errorForStatus(code).kind).toBe(kind);
  });

  it('treats only 401/403 as a rejected key', () => {
    expect(isKeyRejected(errorForStatus(401))).toBe(true);
    expect(isKeyRejected(errorForStatus(429))).toBe(false);
    expect(isKeyRejected(new Error('other'))).toBe(false);
  });
});

describe('chatCompletion', () => {
  it('asks the model to skip thinking', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(answer('hello'));
    await expect(chatCompletion(opts)).resolves.toBe('hello');
    expect(sentBody(fetchSpy).chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it('retries without the thinking switch when the model does not accept it', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(status(400))
      .mockResolvedValueOnce(answer('hi'));
    await expect(chatCompletion(opts)).resolves.toBe('hi');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(sentBody(fetchSpy, 1).chat_template_kwargs).toBeUndefined();
  });

  it('does not retry when the key is rejected', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(status(403));
    await expect(chatCompletion(opts)).rejects.toMatchObject({ kind: 'key' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('explains an empty answer cut off by the token limit', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(answer('', 'length'));
    await expect(chatCompletion(opts)).rejects.toThrow(/ran out of room/);
  });

  it('reports a model that is down on NVIDIA\'s side', () => {
    expect(errorForStatus(400, DOWN).kind).toBe('unavailable');
    expect(errorForStatus(400, '{"detail":"bad field"}').kind).toBe('invalid_request');
  });

  it('does not retry a model that is down when no fallback is given', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(status(400, DOWN));
    await expect(chatCompletion(opts)).rejects.toMatchObject({ kind: 'unavailable' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['down', status(400, DOWN)],
    ['retired', status(410)],
    ['failing', status(500)],
  ])('switches to the fallback model when the model is %s', async (_, failure) => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(failure).mockResolvedValueOnce(answer('ok'));
    await expect(chatCompletion({ ...opts, fallbackModel: 'backup' })).resolves.toBe('ok');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(sentBody(fetchSpy, 1).model).toBe('backup');
  });

  it('switches to the fallback model when the model is too slow', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) =>
            (init as RequestInit).signal!.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
      )
      .mockResolvedValueOnce(answer('quick'));
    await expect(chatCompletion({ ...opts, fallbackModel: 'backup', timeoutMs: 20 })).resolves.toBe('quick');
    expect(sentBody(fetchSpy, 1).model).toBe('backup');
  });

  it('does not use the fallback when the key is rejected or NVIDIA is busy', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(status(401)).mockResolvedValueOnce(status(429));
    await expect(chatCompletion({ ...opts, fallbackModel: 'backup' })).rejects.toMatchObject({ kind: 'key' });
    await expect(chatCompletion({ ...opts, fallbackModel: 'backup' })).rejects.toMatchObject({ kind: 'busy' });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('reports a network failure', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await expect(chatCompletion(opts)).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('parseJsonObject', () => {
  it('ignores reasoning tags and code fences', () => {
    expect(parseJsonObject('<think>{"draft": 1}</think>\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it('throws a readable error when there is no JSON', () => {
    expect(() => parseJsonObject('Sorry, I cannot help with that.')).toThrow(NvidiaError);
  });
});

describe('checkApiKey', () => {
  it.each([
    [400, 'valid'],
    [200, 'valid'],
    [401, 'rejected'],
    [403, 'rejected'],
    [429, 'unknown'],
    [500, 'unknown'],
  ])('status %i means %s', async (code, result) => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(status(code));
    await expect(checkApiKey('k', 'm')).resolves.toBe(result);
  });

  it('sends a chat with no messages, so no model runs', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(status(400));
    await checkApiKey('k', 'm');
    expect(sentBody(fetchSpy).messages).toEqual([]);
  });

  it('is unknown without a network', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await expect(checkApiKey('k', 'm')).resolves.toBe('unknown');
  });
});
