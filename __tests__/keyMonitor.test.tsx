import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import { KEY_REJECTED_TITLE, useKeyMonitor } from '../src/keyMonitor';

let monitor: ReturnType<typeof useKeyMonitor>;

function Probe({ apiKey }: { apiKey: string }) {
  monitor = useKeyMonitor(apiKey, 'test/model', true);
  return null;
}

async function mount(apiKey: string) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe apiKey={apiKey} />);
  });
  return renderer;
}

async function unmount(renderer: ReactTestRenderer.ReactTestRenderer) {
  await ReactTestRenderer.act(async () => renderer.unmount());
}

function nvidiaAnswers(...statuses: number[]) {
  const spy = jest.spyOn(globalThis, 'fetch');
  for (const code of statuses) {
    spy.mockResolvedValueOnce({ ok: code < 300, status: code, json: async () => ({}) } as Response);
  }
  return spy;
}

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('does nothing without a key', async () => {
  const fetchSpy = jest.spyOn(globalThis, 'fetch');
  const r = await mount('');
  expect(monitor.status).toBe('none');
  expect(fetchSpy).not.toHaveBeenCalled();
  await unmount(r);
});

it('checks the key when the app opens', async () => {
  nvidiaAnswers(400);
  const r = await mount('good-key');
  expect(monitor.status).toBe('valid');
  expect(alertSpy).not.toHaveBeenCalled();
  await unmount(r);
});

it('alerts the user once when NVIDIA rejects the key', async () => {
  nvidiaAnswers(403, 403);
  const r = await mount('expired-key');
  expect(monitor.status).toBe('rejected');
  expect(alertSpy).toHaveBeenCalledTimes(1);
  expect(alertSpy.mock.calls[0][0]).toBe(KEY_REJECTED_TITLE);

  // Checking again, or an AI call failing again, doesn't repeat the alert.
  await ReactTestRenderer.act(async () => {
    await monitor.check();
    monitor.reportRejected();
  });
  expect(alertSpy).toHaveBeenCalledTimes(1);
  await unmount(r);
});

it('clears the problem when the key works again, and alerts again if it breaks later', async () => {
  nvidiaAnswers(403);
  const r = await mount('flaky-key');
  await ReactTestRenderer.act(async () => monitor.reportValid());
  expect(monitor.status).toBe('valid');
  await ReactTestRenderer.act(async () => monitor.reportRejected());
  expect(monitor.status).toBe('rejected');
  expect(alertSpy).toHaveBeenCalledTimes(2);
  await unmount(r);
});

it('ignores a check that could not reach NVIDIA', async () => {
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
  const r = await mount('some-key');
  expect(monitor.status).toBe('unchecked');
  expect(alertSpy).not.toHaveBeenCalled();
  await unmount(r);
});

it('checks a new key as soon as it is set', async () => {
  const fetchSpy = nvidiaAnswers(403, 400);
  const r = await mount('old-key');
  expect(monitor.status).toBe('rejected');
  await ReactTestRenderer.act(async () => {
    r.update(<Probe apiKey="new-key" />);
  });
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(monitor.status).toBe('valid');
  await unmount(r);
});
