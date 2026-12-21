import NativeFoodScanner from '../specs/NativeFoodScanner';
import { dishName, foodIndex } from './foodData';
import { DishMatch, matchDish } from './foodSearch';

/** Whether photos can be read on this device (Android). False on iOS and in tests. */
export const photoScanAvailable = NativeFoodScanner != null;

export interface DishGuess {
  name: string;
  /** How sure the model is, 0–1. */
  confidence: number;
  /** The USDA food used for its nutrition. */
  match: DishMatch;
}

// Guesses less likely than this are noise.
const MIN_CONFIDENCE = 0.05;
const MAX_GUESSES = 3;

const UNREADABLE = "FitPilot couldn't read this photo. Try another one.";

let warming: Promise<void> | undefined;

/**
 * Gets the photo reader ready in the background (the first run of each model takes about a
 * second), so the first photo is quick. Safe to call often.
 */
export function warmUpPhotoReader(): void {
  if (!NativeFoodScanner || warming) {
    return;
  }
  warming = NativeFoodScanner.warmUp().catch(() => {
    warming = undefined; // try again next time; a real photo still works without it
  });
}

/**
 * Builds the food table (about a second the first time) a moment from now: call it as the photo
 * picker or camera opens, so the work is done while the user is choosing a photo.
 */
export function prepareFoodTableSoon(): void {
  setTimeout(() => foodIndex(), 300);
}

function scanner() {
  if (!NativeFoodScanner) {
    throw new Error('Reading photos is only available in the Android app.');
  }
  return NativeFoodScanner;
}

/**
 * Recognises the dish in a photo, on the phone: up to three guesses, most likely first, each with
 * the USDA food for its nutrition. Empty when the model doesn't see a dish it knows.
 */
export async function recognizeDish(photoUri: string): Promise<DishGuess[]> {
  const native = scanner();
  let raw;
  try {
    raw = await native.recognizeDish(photoUri);
  } catch {
    throw new Error(UNREADABLE);
  }
  const named = raw
    .map(g => ({ name: dishName(g.index), confidence: g.confidence }))
    .filter(g => g.name && g.confidence >= MIN_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, MAX_GUESSES);
  if (named.length === 0) {
    return [];
  }
  const index = foodIndex();
  return named.map(g => ({ ...g, match: matchDish(index, g.name) }));
}

/** The product codes of the barcodes in a photo, as Open Food Facts stores them. */
export async function scanBarcodes(photoUri: string): Promise<string[]> {
  const native = scanner();
  let found;
  try {
    found = await native.scanBarcodes(photoUri);
  } catch {
    throw new Error(UNREADABLE);
  }
  const codes = found.map(b => productCode(b.value, b.format)).filter((c): c is string => c !== null);
  return [...new Set(codes)];
}

/**
 * A barcode's product code in the 13-digit form Open Food Facts uses (8-digit EAN-8 codes stay as
 * they are). Null if it isn't a product barcode.
 */
export function productCode(value: string, format: string): string | null {
  const digits = value.replace(/\D/g, '');
  if (format === 'UPC_E' && digits.length === 8) {
    return `0${expandUpcE(digits)}`;
  }
  if (digits.length === 12) {
    return `0${digits}`; // UPC-A
  }
  if (digits.length === 13 || digits.length === 8) {
    return digits;
  }
  return null;
}

/** Expands an 8-digit UPC-E code (small packs) to the 12-digit UPC-A code of the same product. */
export function expandUpcE(upcE: string): string {
  const system = upcE[0];
  const d = upcE.slice(1, 7);
  const check = upcE[7];
  const last = d[5];
  let maker: string;
  let item: string;
  if (last <= '2') {
    maker = `${d[0]}${d[1]}${last}00`;
    item = `00${d[2]}${d[3]}${d[4]}`;
  } else if (last === '3') {
    maker = `${d[0]}${d[1]}${d[2]}00`;
    item = `000${d[3]}${d[4]}`;
  } else if (last === '4') {
    maker = `${d[0]}${d[1]}${d[2]}${d[3]}0`;
    item = `0000${d[4]}`;
  } else {
    maker = d.slice(0, 5);
    item = `0000${last}`;
  }
  return `${system}${maker}${item}${check}`;
}
