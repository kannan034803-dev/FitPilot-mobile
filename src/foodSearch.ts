// Finds foods in the built-in USDA table (src/data/foods.json) by name. Used to look up the
// nutrition of a dish recognised in a photo, and when the user searches for a food.
// Plain TypeScript with no imports, so scripts can run it directly with Node.

export interface Nutrition {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface Portion {
  label: string;
  grams: number;
  /** The weight isn't known, so don't show it (a product with only per-serving nutrition). */
  hideGrams?: boolean;
}

export interface Food {
  /** USDA FoodData Central id, or 0 for a product from Open Food Facts. */
  id: number;
  name: string;
  per100g: Nutrition;
  /** Common portion sizes, the most typical first. */
  portions: Portion[];
}

/** One row of foods.json: [fdcId, name, kcal, protein, carbs, fat, [[portion, grams], ...]] per 100 g. */
export type FoodRow = [number, string, number, number, number, number, [string, number][]];

// Words that say little about which food it is.
const STOP = new Set(
  'a an and as at by for from in into made not of on or the to type with without ns nfs specified style eaten food dish con de del la al el le du des di'.split(
    ' ',
  ),
);

// Words that differ between dish names and USDA's names.
const SYNONYMS: Record<string, string> = {
  carne: 'meat',
  cheesesteak: 'cheese steak sandwich',
  sub: 'sandwich',
  subs: 'sandwich',
  hoagie: 'sandwich',
  coke: 'cola',
  lasagne: 'lasagna',
  omelette: 'omelet',
  omelettes: 'omelet',
  yoghurt: 'yogurt',
  chilli: 'chili',
  donut: 'doughnut',
  donuts: 'doughnut',
  meatloaf: 'meat loaf',
  hotdog: 'hot dog',
  hotdogs: 'hot dog',
  kebab: 'kabob',
  kebabs: 'kabob',
  barbeque: 'barbecue',
  bbq: 'barbecue',
};

function stem(t: string): string {
  if (t.length > 4 && t.endsWith('ies')) {
    return `${t.slice(0, -3)}y`;
  }
  if (t.length > 4 && /(ch|sh|x|ss|o)es$/.test(t)) {
    return t.slice(0, -2);
  }
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us')) {
    return t.slice(0, -1);
  }
  return t;
}

/** Lower-cased, accent-free, singular words of a food name, without filler words. */
export function searchWords(text: string): string[] {
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .flatMap(w => (SYNONYMS[w] ?? w).split(' '));
  return words.filter(w => w && !STOP.has(w)).map(stem);
}

// Words naming a kind of dish. A USDA food whose main part (before the first comma) is one of these
// is a different dish unless the name being matched says so too: "Fried chicken" isn't
// "Chicken fillet sandwich", and "Meatball" isn't "Soup, meatball".
const DISH_FORMS = new Set(
  'sandwich soup salad sauce dressing gravy pizza burrito taco pie cake roll wrap filling dinner meal casserole stew spread dip juice drink shake bar cereal chip cracker topping'.split(
    ' ',
  ),
);

export interface FoodIndex {
  foods: Food[];
  byId: Map<number, Food>;
  words: Set<string>[];
  /** First word of each USDA name, which names the main food ("Pie, apple" -> "pie"). */
  heads: string[];
  /** Dish-form words in the main part of each USDA name. */
  forms: string[][];
  idf: (word: string) => number;
}

export function createFoodIndex(rows: FoodRow[]): FoodIndex {
  const foods = rows.map(([id, name, calories, proteinG, carbsG, fatG, portions]) => ({
    id,
    name,
    per100g: { calories, proteinG, carbsG, fatG },
    portions: portions.map(([label, grams]) => ({ label, grams })),
  }));
  // Words in brackets are brand or chain names, e.g. "Hamburger (Burger King)".
  const wordLists = foods.map(f => searchWords(f.name.replace(/\(.*?\)/g, ' ')));
  const words = wordLists.map(list => new Set(list));
  const docFreq = new Map<string, number>();
  for (const set of words) {
    for (const w of set) {
      docFreq.set(w, (docFreq.get(w) ?? 0) + 1);
    }
  }
  const idf = (w: string) => Math.log((foods.length + 1) / (1 + (docFreq.get(w) ?? 0)));
  return {
    foods,
    byId: new Map(foods.map(f => [f.id, f])),
    words,
    heads: wordLists.map(list => list[0] ?? ''),
    forms: foods.map(f => searchWords(f.name.split(',')[0]).filter(w => DISH_FORMS.has(w))),
    idf,
  };
}

interface Scored {
  /** Position in index.foods. */
  i: number;
  food: Food;
  score: number;
  /** Share of the query's meaning found in the food's name, 0–1 (rare words count more). */
  coverage: number;
}

function score(index: FoodIndex, i: number, wanted: string[], typing: boolean): Scored | null {
  const have = index.words[i];
  let matched = 0;
  let total = 0;
  const used = new Set<string>();
  for (const w of wanted) {
    const weight = index.idf(w);
    total += weight;
    if (have.has(w)) {
      matched += weight;
      used.add(w);
    } else if (typing && w.length >= 3) {
      // While typing, "chick" should already find chicken.
      for (const h of have) {
        if (h.startsWith(w)) {
          matched += weight * 0.9;
          used.add(h);
          break;
        }
      }
    }
  }
  if (matched === 0) {
    return null;
  }
  let extra = 0;
  for (const h of have) {
    if (!used.has(h)) {
      extra += index.idf(h);
    }
  }
  const food = index.foods[i];
  const coverage = matched / total;
  let s = coverage * 0.7 + (matched / (matched + extra)) * 0.3;
  const head = index.heads[i];
  if (used.has(head)) {
    s += head === wanted[wanted.length - 1] ? 0.1 : 0.05; // "Fried chicken" is chicken, not rice
  } else {
    s -= 0.05;
  }
  if (index.forms[i].some(f => !used.has(f))) {
    s -= 0.12;
  }
  if (/\b(NFS|plain)\b|\bNS as to\b/.test(food.name)) {
    s += 0.04; // the generic version of a food
  }
  if (/\(.*\)/.test(food.name)) {
    s -= 0.08; // a specific brand or chain
  }
  return { i, food, score: s, coverage };
}

function ranked(index: FoodIndex, wanted: string[], typing: boolean): Scored[] {
  const results: Scored[] = [];
  for (let i = 0; i < index.foods.length; i++) {
    const r = score(index, i, wanted, typing);
    if (r) {
      results.push(r);
    }
  }
  return results.sort((a, b) => b.score - a.score);
}

/** Foods matching what the user typed, best first. */
export function searchFoods(index: FoodIndex, query: string, limit = 20): Food[] {
  const wanted = searchWords(query);
  if (wanted.length === 0) {
    return [];
  }
  return ranked(index, wanted, true)
    .slice(0, limit)
    .map(r => r.food);
}

// For a few common dishes the closest USDA name isn't the best nutrition match.
const DISH_FOODS: Record<string, string> = {
  spaghetti: 'Pasta with tomato-based sauce, restaurant',
  'butter chicken': 'Chicken curry',
  'buffalo wing': 'Chicken "wings" with hot sauce, from fast food / restaurant',
};

// The generic food for a broad dish word, used when nothing more specific matched ("Caprese salad").
const GENERIC_FOODS: Record<string, string> = {
  salad: 'Lettuce, salad with assorted vegetables including tomatoes and/or carrots, no dressing',
  soup: 'Soup, NFS',
  cake: 'Cake or cupcake, NFS',
  cookie: 'Cookie, NFS',
  pie: 'Pie, NFS',
  noodle: 'Noodles, cooked',
  pudding: 'Pudding, flavors other than chocolate, NFS',
  fish: 'Fish, NFS',
  candy: 'Candy, NFS',
};

export interface DishMatch {
  /** The USDA food used for the dish's nutrition, or null when nothing is close. */
  food: Food | null;
  /**
   * 'exact': nearly every meaningful word of the dish's name is in the food's name.
   * 'closest': only the main word matched (e.g. "New York-style pizza" -> a cheese pizza); the user should check it.
   */
  quality: 'exact' | 'closest' | 'none';
  /** Other close foods to offer instead. */
  alternatives: Food[];
}

/** The USDA food to use for a recognised dish. */
export function matchDish(index: FoodIndex, dishName: string): DishMatch {
  const wanted = searchWords(dishName);
  if (wanted.length === 0) {
    return { food: null, quality: 'none', alternatives: [] };
  }
  const results = ranked(index, wanted, false);
  const others = (food: Food | null) =>
    results
      .map(r => r.food)
      .filter(f => f !== food)
      .slice(0, 8);

  const chosenName = DISH_FOODS[dishName.trim().toLowerCase()];
  const chosen = chosenName ? index.foods.find(f => f.name === chosenName) : undefined;
  if (chosen) {
    return { food: chosen, quality: 'exact', alternatives: others(chosen) };
  }
  if (results[0] && results[0].coverage >= 0.85) {
    return { food: results[0].food, quality: 'exact', alternatives: others(results[0].food) };
  }
  // The last word usually names the dish ("Hyderabadi biryani", "Neapolitan pizza"): fall back to
  // the best food that has it and isn't a different kind of dish ("Salad dressing" for a salad).
  const main = wanted[wanted.length - 1];
  const closest =
    wanted.length > 1
      ? results.find(r => index.words[r.i].has(main) && index.forms[r.i].every(f => wanted.includes(f)))
      : undefined;
  if (closest) {
    // If only the main word matched, a generic food is better than an arbitrary specific one.
    const mainOnly = index.idf(main) / wanted.reduce((sum, w) => sum + index.idf(w), 0);
    const genericName = GENERIC_FOODS[main];
    const generic = genericName ? index.foods.find(f => f.name === genericName) : undefined;
    const food = generic && closest.coverage <= mainOnly + 1e-9 ? generic : closest.food;
    return { food, quality: 'closest', alternatives: others(food) };
  }
  return { food: null, quality: 'none', alternatives: others(null) };
}

/** Nutrition of `grams` of a food, rounded for display. */
export function nutritionFor(food: Food, grams: number): Nutrition {
  const f = grams / 100;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    calories: Math.round(food.per100g.calories * f),
    proteinG: round1(food.per100g.proteinG * f),
    carbsG: round1(food.per100g.carbsG * f),
    fatG: round1(food.per100g.fatG * f),
  };
}
