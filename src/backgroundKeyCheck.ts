import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState as RNAppState, Linking, PermissionsAndroid, Platform } from 'react-native';

import NativeKeyWatch from '../specs/NativeKeyWatch';
import type { KeyStatus } from './keyMonitor';

/**
 * Android's background check of the NVIDIA key: every few hours, even when FitPilot is closed, it
 * sends the same free check the app uses and posts a notification if NVIDIA refuses the key. The
 * native side is android/app/src/main/java/com/fitpilot/keywatch; elsewhere this does nothing.
 */
export const backgroundCheckAvailable = NativeKeyWatch != null;

const OFFERED_KEY = 'fitpilot/notificationsOffered/v1';

export function notificationsEnabled(): boolean {
  try {
    return NativeKeyWatch?.notificationsEnabled() ?? false;
  } catch {
    return false;
  }
}

export type NotificationPermission = 'granted' | 'denied' | 'blocked';

/** Asks Android to let FitPilot post notifications. 'blocked' means only Android settings can turn them on. */
export async function requestNotifications(): Promise<NotificationPermission> {
  if (Platform.OS !== 'android' || !NativeKeyWatch) {
    return 'denied';
  }
  if (notificationsEnabled()) {
    return 'granted';
  }
  if (Number(Platform.Version) < 33) {
    // Before Android 13 there is no permission prompt; notifications were turned off in settings.
    return 'blocked';
  }
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  if (result === PermissionsAndroid.RESULTS.GRANTED) {
    return 'granted';
  }
  return result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
}

/**
 * Keeps the background check in step with the app: which key and model to check, and what the app
 * already found, so the user isn't told twice about the same key. Once the key is known to work, it
 * also offers (one time only) to turn on notifications.
 */
export function useBackgroundKeyCheck(apiKey: string, model: string, status: KeyStatus, ready: boolean) {
  useEffect(() => {
    if (ready) {
      NativeKeyWatch?.configure(apiKey, model);
    }
  }, [ready, apiKey, model]);

  useEffect(() => {
    if (status === 'valid' || status === 'rejected') {
      NativeKeyWatch?.reportKeyStatus(status);
    }
  }, [status]);

  useEffect(() => {
    if (status !== 'valid' || !NativeKeyWatch || notificationsEnabled()) {
      return;
    }
    let cancelled = false;
    AsyncStorage.getItem(OFFERED_KEY)
      .then(offered => {
        if (offered || cancelled) {
          return;
        }
        AsyncStorage.setItem(OFFERED_KEY, '1').catch(() => {});
        Alert.alert(
          'Get notified if your key stops working?',
          'FitPilot can check your NVIDIA key every few hours and send a notification if it stops working, ' +
            'even when the app is closed. You can change this later on the Profile tab.',
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Turn on', onPress: () => requestNotifications() },
          ],
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status]);
}

/** Whether notifications are on, refreshed when the user comes back from Android settings, and a way to turn them on. */
export function useNotificationsEnabled(): [boolean, () => Promise<void>] {
  const [enabled, setEnabled] = useState(notificationsEnabled);

  useEffect(() => {
    const sub = RNAppState.addEventListener('change', state => {
      if (state === 'active') {
        setEnabled(notificationsEnabled());
      }
    });
    return () => sub.remove();
  }, []);

  const turnOn = useCallback(async () => {
    const result = await requestNotifications();
    if (result === 'blocked') {
      Alert.alert('Notifications are off', 'To get key warnings, turn on notifications for FitPilot in Android settings.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open settings', onPress: () => Linking.openSettings() },
      ]);
    }
    setEnabled(notificationsEnabled());
  }, []);

  return [enabled, turnOn];
}
