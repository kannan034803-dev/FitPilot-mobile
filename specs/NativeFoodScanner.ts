import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** One guess of the dish recognition model: its class (see src/data/dishes.json) and confidence, 0–1. */
export type DishGuess = { index: number; confidence: number };

/** A product barcode found in a photo. format: EAN_13, EAN_8, UPC_A or UPC_E. */
export type FoundBarcode = { value: string; format: string };

/**
 * Android-only native module (android/app/src/main/java/com/fitpilot/foodscan) that reads food photos
 * on the phone with Google ML Kit. Photos never leave the phone. Null on iOS and in tests.
 */
export interface Spec extends TurboModule {
  /** The model's top guesses for the dish in the photo, best first. */
  recognizeDish(photoUri: string): Promise<DishGuess[]>;
  /** Loads both models and runs each once, so the first real photo is fast. Off the main thread. */
  warmUp(): Promise<void>;
  /** Product barcodes in the photo. */
  scanBarcodes(photoUri: string): Promise<FoundBarcode[]>;
}

export default TurboModuleRegistry.get<Spec>('FoodScanner');
