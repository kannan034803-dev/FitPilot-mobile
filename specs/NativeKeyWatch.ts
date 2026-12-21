import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Android-only native module (android/app/src/main/java/com/fitpilot/keywatch) that checks the NVIDIA
 * key in the background every few hours, even when FitPilot is closed, and posts a notification if
 * NVIDIA stops accepting it. Not available on iOS or in tests, where this is null.
 */
export interface Spec extends TurboModule {
  /** Saves the key and model the background check uses, and schedules it. An empty key turns it off. */
  configure(apiKey: string, model: string): void;
  /**
   * Tells the background check what the app found. 'valid' clears the notification; 'rejected' means the
   * user has already been told in the app, so no notification is needed for this key.
   */
  reportKeyStatus(status: string): void;
  /** Whether FitPilot may post notifications (Android's permission and the app's notification setting). */
  notificationsEnabled(): boolean;
}

export default TurboModuleRegistry.get<Spec>('KeyWatch');
