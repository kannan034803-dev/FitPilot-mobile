import { createFoodIndex, FoodIndex, FoodRow } from './foodSearch';

// The tables are large (about 0.8 MB), so they're loaded the first time they're needed instead of
// when the app starts. Both are made by scripts/build-food-data.mjs.
let index: FoodIndex | undefined;
let dishNames: string[] | undefined;

/** The built-in USDA food table. */
export function foodIndex(): FoodIndex {
  if (!index) {
    const data: { foods: FoodRow[] } = require('./data/foods.json');
    index = createFoodIndex(data.foods);
  }
  return index;
}

/** The name of a dish recognition class, or '' for "background" and dishes without a usable name. */
export function dishName(classIndex: number): string {
  if (!dishNames) {
    const data: { dishes: string[] } = require('./data/dishes.json');
    dishNames = data.dishes;
  }
  return dishNames[classIndex] ?? '';
}
