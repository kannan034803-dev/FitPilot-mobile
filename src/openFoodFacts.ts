// Looks up packaged food by barcode in Open Food Facts (https://world.openfoodfacts.org), a free,
// open database of products (data under the Open Database License). Only the barcode is sent.

import { Food, Nutrition, Portion } from './foodSearch';

export interface Product {
  /** The barcode, as looked up. */
  code: string;
  /** '' when Open Food Facts has no name for it. */
  name: string;
  /** The first brand listed, or ''. */
  brand: string;
  /** Its nutrition and portion sizes, or null when Open Food Facts has no nutrition facts for it. */
  food: Food | null;
}

/** A name to log the product under, such as "Ferrero Nutella". */
export function productTitle(p: Product): string {
  if (!p.name) {
    return p.brand ? `${p.brand} product` : `Product ${p.code}`;
  }
  return p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? `${p.brand} ${p.name}` : p.name;
}

const API = 'https://world.openfoodfacts.org/api/v2/product';
const FIELDS = 'product_name,brands,product_quantity,serving_quantity,nutriments';
// Open Food Facts asks apps to identify themselves in the User-Agent.
const USER_AGENT = 'FitPilot/1.0 (Android app; food logging)';

/** The product with this barcode, or null if Open Food Facts doesn't have it. Throws on network problems. */
export async function lookupProduct(code: string, timeoutMs = 15_000): Promise<Product | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API}/${encodeURIComponent(code)}.json?fields=${FIELDS}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    throw new Error(
      controller.signal.aborted
        ? 'Open Food Facts took too long to answer. Try again.'
        : "Couldn't reach Open Food Facts. Check your internet connection and try again.",
    );
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) {
    return null;
  }
  if (res.status === 429 || res.status >= 500) {
    throw new Error('Open Food Facts is busy right now. Try again in a minute.');
  }
  if (!res.ok) {
    throw new Error(`Open Food Facts couldn't look up this barcode (error ${res.status}).`);
  }
  let body: { status?: number; product?: Record<string, unknown> };
  try {
    body = await res.json();
  } catch {
    throw new Error('Open Food Facts sent an answer FitPilot could not read. Try again.');
  }
  return body.status === 1 && body.product ? toProduct(code, body.product) : null;
}

/** Turns Open Food Facts' product record into a Product. */
export function toProduct(code: string, raw: Record<string, unknown>): Product {
  const brand = text(raw.brands).split(',')[0].trim();
  const name = text(raw.product_name);
  const product: Product = { code, name, brand, food: null };
  const food = (values: Nutrition, portions: Portion[]): Food => ({
    id: 0,
    name: productTitle(product),
    per100g: values,
    portions,
  });

  const n = (raw.nutriments ?? {}) as Record<string, unknown>;
  const perServing = nutrition(n, '_serving');
  const servingGrams = positive(raw.serving_quantity);
  // Drinks give these per 100 ml and in ml, which is close enough to grams.
  const per100g = nutrition(n, '_100g') ?? (perServing && servingGrams ? scale(perServing, 100 / servingGrams) : null);
  const packageGrams = positive(raw.product_quantity);

  if (per100g) {
    const portions: Portion[] = [];
    if (servingGrams) {
      portions.push({ label: '1 serving', grams: servingGrams });
    }
    portions.push({ label: '100 g', grams: 100 });
    if (packageGrams && packageGrams !== servingGrams && packageGrams !== 100 && packageGrams <= 3000) {
      portions.push({ label: 'Whole package', grams: packageGrams });
    }
    return { ...product, food: food(per100g, portions) };
  }
  if (perServing) {
    // Only per-serving values and no serving weight: "1 serving" stands for 100 units, so the
    // usual per-100 g sums give exactly the label's per-serving numbers.
    return { ...product, food: food(perServing, [{ label: '1 serving', grams: 100, hideGrams: true }]) };
  }
  return product;
}

function nutrition(n: Record<string, unknown>, suffix: '_100g' | '_serving'): Nutrition | null {
  const num = (key: string) => {
    const v = n[`${key}${suffix}`];
    const x = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
    return Number.isFinite(x) && x >= 0 ? x : undefined;
  };
  // energy_* is always in kJ; energy-kcal_* is in kcal but some products only have the kJ value.
  const kj = num('energy');
  const calories = num('energy-kcal') ?? (kj !== undefined ? kj / 4.184 : undefined);
  if (calories === undefined) {
    return null;
  }
  return { calories, proteinG: num('proteins') ?? 0, carbsG: num('carbohydrates') ?? 0, fatG: num('fat') ?? 0 };
}

function scale(v: Nutrition, by: number): Nutrition {
  return { calories: v.calories * by, proteinG: v.proteinG * by, carbsG: v.carbsG * by, fatG: v.fatG * by };
}

function positive(v: unknown): number | undefined {
  const x = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(x) && x > 0 ? x : undefined;
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}
