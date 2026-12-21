import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, AppState as RNAppState } from 'react-native';

import { checkApiKey } from './nvidia';

/**
 * none: no key set (built-in tips only) · checking: first check running · unchecked: not checked yet
 * valid: NVIDIA accepted the key · rejected: NVIDIA refused it (expired, revoked or wrong)
 */
export type KeyStatus = 'none' | 'checking' | 'unchecked' | 'valid' | 'rejected';

const RECHECK_AFTER_MS = 60 * 60 * 1000;

export const KEY_REJECTED_TITLE = 'NVIDIA key not working';
export const KEY_REJECTED_HELP =
  "FitPilot's NVIDIA API key was rejected. It has probably expired or been revoked, so AI coaching is " +
  "paused (the coach uses built-in tips until it's fixed).\n\n" +
  'To fix it, create a new key at build.nvidia.com, then paste it on the Profile tab, or put it in the ' +
  '.env file and restart the app.';

interface CheckResult {
  key: string;
  status: 'valid' | 'rejected';
  at: number;
}

/**
 * Watches whether NVIDIA accepts the API key. It checks (for free) when the app opens, when the key
 * changes, and when the app comes back to the foreground (at most once an hour), and it learns from
 * every real AI call. When the key stops working the user gets an alert, once per app session.
 */
export function useKeyMonitor(apiKey: string, model: string, ready: boolean) {
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checkingKey, setCheckingKey] = useState<string | null>(null);
  const latest = useRef({ apiKey, model, result });
  useLayoutEffect(() => {
    latest.current = { apiKey, model, result };
  });
  const alertedFor = useRef<string | null>(null);

  // Results for a key that has since been replaced are ignored.
  const record = useCallback((key: string, status: CheckResult['status']) => {
    if (key && key === latest.current.apiKey) {
      setResult({ key, status, at: Date.now() });
    }
  }, []);

  const check = useCallback(async () => {
    const { apiKey: key, model: m } = latest.current;
    if (!key) {
      return;
    }
    setCheckingKey(key);
    try {
      const outcome = await checkApiKey(key, m);
      if (outcome !== 'unknown') {
        record(key, outcome);
      }
    } finally {
      setCheckingKey(current => (current === key ? null : current));
    }
  }, [record]);

  // When the app opens, and whenever the key changes.
  useEffect(() => {
    if (ready && apiKey) {
      check();
    }
  }, [ready, apiKey, check]);

  // When the app comes back to the foreground, if the last check is old.
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', state => {
      const { apiKey: key, result: last } = latest.current;
      if (state === 'active' && key && (!last || last.key !== key || Date.now() - last.at > RECHECK_AFTER_MS)) {
        check();
      }
    });
    return () => sub.remove();
  }, [check]);

  const status: KeyStatus = !apiKey
    ? 'none'
    : result?.key === apiKey
    ? result.status
    : checkingKey === apiKey
    ? 'checking'
    : 'unchecked';

  // Tell the user when the key stops working: once per session, and again if it breaks after recovering.
  useEffect(() => {
    if (status === 'rejected' && alertedFor.current !== apiKey) {
      alertedFor.current = apiKey;
      Alert.alert(KEY_REJECTED_TITLE, KEY_REJECTED_HELP, [{ text: 'OK' }]);
    } else if (status === 'valid' && alertedFor.current === apiKey) {
      alertedFor.current = null;
    }
  }, [status, apiKey]);

  const reportRejected = useCallback(() => record(latest.current.apiKey, 'rejected'), [record]);
  const reportValid = useCallback(() => record(latest.current.apiKey, 'valid'), [record]);

  return { status, check, reportRejected, reportValid };
}
