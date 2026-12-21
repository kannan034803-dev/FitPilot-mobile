import { foodIndex } from '../src/foodData';
import { matchDish, nutritionFor, searchFoods } from '../src/foodSearch';

// These use the real USDA table in src/data/foods.json.
describe('matchDish', () => {
  it.each([
    ['Fried chicken', 'Chicken, NS as to part, fried, coated, skin / coating eaten'],
    ['Chicken biryani', 'Biryani with chicken'],
    ['Greek salad', 'Greek Salad, no dressing'],
    ['Meatloaf', 'Meat loaf, NS as to type of meat'],
    // Not the sauce on its own.
    ['Spaghetti', 'Pasta with tomato-based sauce, restaurant'],
  ])('finds the food for %s', (dish, food) => {
    const match = matchDish(foodIndex(), dish);
    expect(match.quality).toBe('exact');
    expect(match.food?.name).toBe(food);
  });

  it('marks a rough match as closest', () => {
    const match = matchDish(foodIndex(), 'New York-style pizza');
    expect(match.quality).toBe('closest');
    expect(match.food?.name).toMatch(/^Pizza, cheese/);
  });

  it('has no food for a dish USDA does not list', () => {
    expect(matchDish(foodIndex(), 'Sachertorte')).toMatchObject({ food: null, quality: 'none' });
  });
});

describe('searchFoods', () => {
  it('puts the plain food first', () => {
    expect(searchFoods(foodIndex(), 'banana', 3)[0].name).toBe('Banana, raw');
  });

  it('matches the start of a word', () => {
    expect(searchFoods(foodIndex(), 'bana').map(f => f.name)).toContain('Banana, raw');
  });

  it('returns nothing for an empty search', () => {
    expect(searchFoods(foodIndex(), '  ')).toEqual([]);
  });
});

describe('nutritionFor', () => {
  it('scales the per-100 g values to the portion', () => {
    const banana = searchFoods(foodIndex(), 'banana', 1)[0];
    expect(nutritionFor(banana, 126)).toEqual({ calories: 122, proteinG: 0.9, carbsG: 28.6, fatG: 0.4 });
  });
});
