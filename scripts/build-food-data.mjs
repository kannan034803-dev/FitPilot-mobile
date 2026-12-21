// Builds the food data the app ships with:
//   src/data/foods.json   USDA foods with calories and macros per 100 g, plus common portion sizes
//   src/data/dishes.json  the name of each class of the on-phone dish recognition model, by class index
// The app matches dish names to USDA foods itself (src/foodSearch.ts).
//
// Inputs (download them first):
//   1. USDA FoodData Central, "Survey (FNDDS)" foods as JSON. Public domain.
//      https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip
//   2. The label map of Google's AIY food classifier V1 (Apache License 2.0): 2,023 dishes.
//      https://www.gstatic.com/aihub/tfhub/labelmaps/aiy_food_V1_labelmap.csv
//
// Usage: node scripts/build-food-data.mjs <surveyDownload.json> <aiy_food_V1_labelmap.csv>

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [surveyPath, labelPath] = process.argv.slice(2);
if (!surveyPath || !labelPath) {
  console.error('Usage: node scripts/build-food-data.mjs <surveyDownload.json> <aiy_food_V1_labelmap.csv>');
  process.exit(1);
}
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data');

// ---------- USDA foods ----------

const NUTRIENTS = { kcal: 1008, protein: 1003, carbs: 1005, fat: 1004 };
const round1 = n => Math.round(n * 10) / 10;

const foods = [];
for (const f of JSON.parse(readFileSync(surveyPath, 'utf8')).SurveyFoods) {
  const category = f.wweiaFoodCategory?.wweiaFoodCategoryDescription ?? '';
  // Not useful in an adult fitness app, and they crowd search results.
  if (/^baby food|infant formula|human milk/i.test(`${f.description}|${category}`) || /^Baby /.test(category)) {
    continue;
  }
  const amount = id => f.foodNutrients.find(n => n.nutrient?.id === id)?.amount;
  const kcal = amount(NUTRIENTS.kcal);
  if (typeof kcal !== 'number') {
    continue;
  }
  const portions = [];
  const seen = new Set();
  for (const p of [...f.foodPortions].sort((a, b) => a.sequenceNumber - b.sequenceNumber)) {
    const label = p.portionDescription === 'Quantity not specified' ? 'Typical serving' : p.portionDescription;
    if (!(p.gramWeight > 0) || seen.has(label)) {
      continue;
    }
    seen.add(label);
    const portion = [label, round1(p.gramWeight)];
    if (label === 'Typical serving') {
      portions.unshift(portion);
    } else {
      portions.push(portion);
    }
  }
  foods.push([
    f.fdcId,
    f.description,
    round1(kcal),
    round1(amount(NUTRIENTS.protein) ?? 0),
    round1(amount(NUTRIENTS.carbs) ?? 0),
    round1(amount(NUTRIENTS.fat) ?? 0),
    portions.slice(0, 8),
  ]);
}

// ---------- Dish names, by class index ----------

const dishes = [];
for (const row of readFileSync(labelPath, 'utf8').trim().split(/\r?\n/).slice(1)) {
  const comma = row.indexOf(',');
  const index = Number(row.slice(0, comma));
  const name = row.slice(comma + 1).replace(/^"|"$/g, '').trim();
  if (dishes.length !== index) {
    throw new Error(`Label map out of order at ${index}`);
  }
  // Class 0 is "background", and a few dishes have only a Knowledge Graph id (e.g. /g/11b8_rxx4d).
  dishes.push(index === 0 || /^\/[mg]\//.test(name) ? '' : name);
}

// ---------- Write ----------

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, 'foods.json'),
  JSON.stringify({
    source: 'USDA FoodData Central, FNDDS 2021-2023 survey foods (released 2024-10-31). Public domain. Values per 100 g.',
    fields: ['fdcId', 'name', 'kcal', 'proteinG', 'carbsG', 'fatG', 'portions [label, grams]'],
    foods,
  }),
);
writeFileSync(
  join(outDir, 'dishes.json'),
  JSON.stringify({
    source: 'Class names of the Google AIY food classifier V1 (Apache License 2.0). "" = not a nameable dish.',
    dishes,
  }),
);
console.log(`foods: ${foods.length}, dish classes: ${dishes.length}, with a name: ${dishes.filter(Boolean).length}`);
