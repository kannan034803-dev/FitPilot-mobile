import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { totalsFor, useAppState } from '../AppState';
import { dateKey } from '../dates';
import { foodIndex } from '../foodData';
import { FoodPhoto, PhotoSource, pickFoodPhoto } from '../foodPhoto';
import {
  DishGuess,
  photoScanAvailable,
  prepareFoodTableSoon,
  recognizeDish,
  scanBarcodes,
  warmUpPhotoReader,
} from '../foodScanner';
import { Food, nutritionFor, Portion, searchFoods } from '../foodSearch';
import { lookupProduct, Product, productTitle } from '../openFoodFacts';
import { Meal, MEAL_TYPES, MealSource, MealType } from '../types';
import { Button, Card, CardTitle, Chips, colors, DayPicker, Field, Muted, Screen, Stat, toNumber, Working } from '../ui';

function defaultMealType(): MealType {
  const h = new Date().getHours();
  if (h < 11) {
    return 'breakfast';
  }
  if (h < 16) {
    return 'lunch';
  }
  if (h < 22) {
    return 'dinner';
  }
  return 'snack';
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

const NO_DISH =
  "FitPilot couldn't recognise a dish in this photo. It works best with one dish, close up. " +
  'Search for the food below, or enter it yourself.';
const NO_BARCODE =
  'No barcode found in this photo. Hold the phone so the barcode fills most of the picture and is sharp, ' +
  'then scan again. Or enter the food below.';

/** What the add-food sheet is showing. */
type Draft = { id: number; photo?: FoodPhoto } & (
  | { status: 'manual' }
  | { status: 'working'; message: string; hint: string }
  | { status: 'dish'; guesses: DishGuess[] }
  | { status: 'product'; product: Product }
  | { status: 'failed'; message: string; retry?: { title: string; run: () => void }; name?: string }
);

type NewMeal = Omit<Meal, 'id' | 'loggedAt'>;

export default function FoodScreen() {
  const { getDay, addMeal, removeMeal } = useAppState();
  const [date, setDate] = useState(dateKey());
  const [draft, setDraft] = useState<Draft | null>(null);
  const nextId = useRef(1);
  // The sheet on screen. Results for a sheet the user has closed or replaced are dropped.
  const activeId = useRef(0);
  const day = getDay(date);
  const totals = totalsFor(day);

  const open = (next: Draft) => {
    activeId.current = next.id;
    setDraft(next);
  };
  const update = (next: Draft) => {
    if (activeId.current === next.id) {
      setDraft(next);
    }
  };
  // Get the photo reader ready while the user looks at the screen, so the first photo is quick.
  useEffect(() => {
    if (photoScanAvailable) {
      warmUpPhotoReader();
    }
  }, []);

  const close = () => {
    activeId.current = 0;
    setDraft(null);
  };

  const startManual = () => open({ id: nextId.current++, status: 'manual' });

  /** Takes or picks a photo, then reads it. barcodeOnly: the user tapped Scan barcode. */
  const startPhoto = async (source: PhotoSource, barcodeOnly = false) => {
    let photo: FoodPhoto | null;
    if (!barcodeOnly) {
      prepareFoodTableSoon(); // while the picker or camera is open
    }
    try {
      photo = await pickFoodPhoto(source);
    } catch (e) {
      Alert.alert("Couldn't get a photo", messageOf(e));
      return;
    }
    if (photo) {
      await readPhoto(photo, barcodeOnly);
    }
  };

  /** Looks for a barcode first (packaged food), then for a dish. All on the phone. */
  const readPhoto = async (photo: FoodPhoto, barcodeOnly: boolean) => {
    const id = nextId.current++;
    open({
      id,
      photo,
      status: 'working',
      message: barcodeOnly ? 'Looking for the barcode…' : 'Reading your photo…',
      hint: 'This happens on your phone. Your photo is not uploaded.',
    });
    // Look for a barcode and the dish at the same time; a barcode wins.
    const dish = barcodeOnly ? null : recognizeDish(photo.uri);
    dish?.catch(() => {}); // a failure is reported below, if the dish is needed
    try {
      const codes = await scanBarcodes(photo.uri);
      if (activeId.current !== id) {
        return; // closed meanwhile
      }
      if (codes.length > 0) {
        await lookUp(id, photo, codes[0]);
      } else if (barcodeOnly) {
        update({
          id,
          photo,
          status: 'failed',
          message: NO_BARCODE,
          retry: { title: 'Scan again', run: () => startPhoto('camera', true) },
        });
      } else {
        const guesses = (await dish) ?? [];
        update(guesses.length > 0 ? { id, photo, status: 'dish', guesses } : { id, photo, status: 'failed', message: NO_DISH });
      }
    } catch (e) {
      update({ id, photo, status: 'failed', message: `${messageOf(e)} You can enter the food below instead.` });
    }
  };

  /** Looks up a scanned barcode in Open Food Facts. */
  const lookUp = async (id: number, photo: FoodPhoto, code: string) => {
    if (activeId.current !== id) {
      return; // closed meanwhile: don't send the barcode
    }
    update({
      id,
      photo,
      status: 'working',
      message: 'Looking up the product…',
      hint: `Barcode ${code}. Only this number is sent, to Open Food Facts.`,
    });
    try {
      const product = await lookupProduct(code);
      if (product?.food) {
        update({ id, photo, status: 'product', product });
      } else if (product) {
        update({
          id,
          photo,
          status: 'failed',
          name: productTitle(product),
          message: 'Open Food Facts knows this product but has no nutrition facts for it. Enter them from the label below.',
        });
      } else {
        update({
          id,
          photo,
          status: 'failed',
          message: `This product (barcode ${code}) isn't in Open Food Facts yet. Enter it from the label below, or search for a similar food.`,
        });
      }
    } catch (e) {
      update({
        id,
        photo,
        status: 'failed',
        message: messageOf(e),
        retry: {
          title: 'Try again',
          run: () => {
            const retryId = nextId.current++;
            open({ id: retryId, photo, status: 'working', message: 'Looking up the product…', hint: '' });
            lookUp(retryId, photo, code);
          },
        },
      });
    }
  };

  const confirmRemove = (meal: Meal) =>
    Alert.alert('Remove meal?', `"${meal.name}" will be removed from this day.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeMeal(date, meal.id) },
    ]);

  return (
    <Screen>
      <DayPicker date={date} onChange={setDate} />

      <Card>
        <View style={styles.stats}>
          <Stat label="Calories" value={String(Math.round(totals.calories))} unit="kcal" />
          <Stat label="Protein" value={String(Math.round(totals.proteinG))} unit="g" />
          <Stat label="Carbs" value={String(Math.round(totals.carbsG))} unit="g" />
          <Stat label="Fat" value={String(Math.round(totals.fatG))} unit="g" />
        </View>
      </Card>

      <Card>
        <CardTitle>Log food</CardTitle>
        <Muted style={styles.intro}>
          {photoScanAvailable
            ? 'Take a photo of your meal or its barcode. FitPilot recognises it on your phone and fills in the nutrition for you to check.'
            : 'Search for a food, or enter what you ate.'}
        </Muted>
        {photoScanAvailable ? (
          <>
            <View style={styles.row}>
              <Button title="Take photo" onPress={() => startPhoto('camera')} style={styles.flex} />
              <Button title="Choose photo" variant="secondary" onPress={() => startPhoto('library')} style={styles.flex} />
            </View>
            <View style={[styles.row, styles.secondRow]}>
              <Button title="Scan barcode" variant="secondary" onPress={() => startPhoto('camera', true)} style={styles.flex} />
              <Button title="Enter manually" variant="secondary" onPress={startManual} style={styles.flex} />
            </View>
          </>
        ) : (
          <Button title="Enter manually" onPress={startManual} />
        )}
      </Card>

      {day.meals.length === 0 ? (
        <Card>
          <Muted>Nothing logged for this day yet.</Muted>
        </Card>
      ) : (
        MEAL_TYPES.map(({ value, label }) => {
          const meals = day.meals.filter(m => m.mealType === value);
          if (meals.length === 0) {
            return null;
          }
          const kcal = meals.reduce((s, m) => s + m.calories, 0);
          return (
            <Card key={value}>
              <CardTitle right={<Muted>{Math.round(kcal)} kcal</Muted>}>{label}</CardTitle>
              {meals.map((m, i) => (
                <Pressable
                  key={m.id}
                  onLongPress={() => confirmRemove(m)}
                  style={[styles.mealRow, i > 0 && styles.mealRowBorder]}>
                  <View style={styles.mealText}>
                    <Text style={styles.mealName}>{m.name}</Text>
                    <Muted>
                      P {Math.round(m.proteinG)} g · C {Math.round(m.carbsG)} g · F {Math.round(m.fatG)} g
                      {sourceText(m)}
                    </Muted>
                  </View>
                  <Text style={styles.mealKcal}>{Math.round(m.calories)}</Text>
                  <Pressable accessibilityLabel={`Remove ${m.name}`} hitSlop={10} onPress={() => confirmRemove(m)}>
                    <Text style={styles.remove}>✕</Text>
                  </Pressable>
                </Pressable>
              ))}
            </Card>
          );
        })
      )}

      <MealSheet
        draft={draft}
        onClose={close}
        onAdd={meal => {
          addMeal(date, meal);
          close();
        }}
      />
    </Screen>
  );
}

function sourceText(m: Meal): string {
  if (m.source === 'barcode') {
    return ' · from barcode';
  }
  return m.source === 'photo' || m.fromPhoto ? ' · from photo' : '';
}

interface SheetProps {
  onClose: () => void;
  onAdd: (meal: NewMeal) => void;
}

function MealSheet({ draft, ...actions }: SheetProps & { draft: Draft | null }) {
  return (
    <Modal visible={!!draft} animationType="slide" transparent onRequestClose={actions.onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {/* Keyed so the form starts fresh when a result arrives. */}
            {draft ? <SheetBody key={`${draft.id}-${draft.status}`} draft={draft} {...actions} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The food whose nutrition fills the form, and how much of it. */
interface Selection {
  food: Food;
  /** 'dish': matched to a dish recognised in the photo. 'product': a scanned product. 'search': picked by the user. */
  origin: 'dish' | 'product' | 'search';
  /** For a recognised dish: 'closest' when the food only roughly matches it. */
  closest?: boolean;
  /** Index into portionsOf(food). */
  portion: number;
  quantity: number;
}

const QUANTITIES = [
  { value: 0.5, label: '½' },
  { value: 1, label: '1' },
  { value: 1.5, label: '1½' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
];

const HUNDRED_GRAMS: Portion = { label: '100 g', grams: 100 };

/** Up to five of the food's portion sizes, plus 100 g. */
function portionsOf(food: Food): Portion[] {
  const list = food.portions.slice(0, 5);
  return list.some(p => p.hideGrams || p.label === HUNDRED_GRAMS.label) ? list : [...list, HUNDRED_GRAMS];
}

function formatGrams(g: number): string {
  return String(g >= 10 ? Math.round(g) : Math.round(g * 10) / 10);
}

function portionLabel(p: Portion): string {
  return p.hideGrams || /^[\d.]+ ?g$/.test(p.label) ? p.label : `${p.label} (${formatGrams(p.grams)} g)`;
}

/** A USDA food's name without its "not further specified" notes. */
function foodTitle(food: Food): string {
  return food.name.replace(/, NFS\b/g, '').replace(/, NS as to [^,]*/g, '').trim();
}

function dishSelection(guess: DishGuess): Selection | null {
  const { food, quality } = guess.match;
  return food ? { food, origin: 'dish', closest: quality === 'closest', portion: 0, quantity: 1 } : null;
}

function formNumbers(selection: Selection | null) {
  if (!selection) {
    return { calories: '', protein: '', carbs: '', fat: '' };
  }
  const portion = portionsOf(selection.food)[selection.portion] ?? HUNDRED_GRAMS;
  const n = nutritionFor(selection.food, portion.grams * selection.quantity);
  return { calories: String(n.calories), protein: String(n.proteinG), carbs: String(n.carbsG), fat: String(n.fatG) };
}

/** What the sheet starts with: the food to use, the meal's name, and the search text. */
function startOf(draft: Draft): { selection: Selection | null; name: string; query: string } {
  switch (draft.status) {
    case 'dish': {
      const guess = draft.guesses[0];
      const selection = dishSelection(guess);
      return { selection, name: guess.name, query: selection ? '' : guess.name };
    }
    case 'product': {
      const { food } = draft.product;
      return {
        selection: food ? { food, origin: 'product', portion: 0, quantity: 1 } : null,
        name: productTitle(draft.product),
        query: '',
      };
    }
    case 'failed':
      return { selection: null, name: draft.name ?? '', query: '' };
    default:
      return { selection: null, name: '', query: '' };
  }
}

function SheetBody({ draft, onClose, onAdd }: SheetProps & { draft: Draft }) {
  const [start] = useState(() => startOf(draft));
  const [selection, setSelection] = useState(start.selection);
  const [guess, setGuess] = useState(0);
  const [changing, setChanging] = useState(false);
  const [query, setQuery] = useState(start.query);
  const [name, setName] = useState(start.name);
  const [mealType, setMealType] = useState<MealType>(defaultMealType());
  const [numbers, setNumbers] = useState(() => formNumbers(start.selection));

  const title = draft.status === 'product' ? 'Food from barcode' : draft.photo ? 'Food from photo' : 'Add food';
  const photo = draft.photo ? (
    <Image source={{ uri: draft.photo.uri }} style={styles.photo} resizeMode="cover" accessibilityLabel="Your food photo" />
  ) : null;

  if (draft.status === 'working') {
    return (
      <>
        <Text style={styles.sheetTitle}>{title}</Text>
        {photo}
        <Working message={draft.message} hint={draft.hint || undefined} />
        <Button title="Cancel" variant="secondary" onPress={onClose} />
      </>
    );
  }

  /** Uses a food (or none) for the form's numbers, replacing what's there. */
  const choose = (next: Selection | null, nextName?: string) => {
    setSelection(next);
    setNumbers(formNumbers(next));
    setChanging(false);
    if (nextName !== undefined) {
      setName(nextName);
    }
  };

  const guesses = draft.status === 'dish' ? draft.guesses : [];
  const pickGuess = (i: number) => {
    setGuess(i);
    const next = dishSelection(guesses[i]);
    choose(next, guesses[i].name);
    if (!next) {
      setQuery(guesses[i].name);
    }
  };

  const startChange = () => {
    if (selection?.origin === 'dish') {
      setQuery(guesses[guess].name);
    }
    setChanging(true);
  };

  const kcal = toNumber(numbers.calories);
  const canSave = name.trim().length > 0 && kcal !== undefined && kcal >= 0;
  const source: MealSource | undefined =
    selection?.origin === 'dish' ? 'photo' : selection?.origin === 'product' ? 'barcode' : undefined;

  const save = () =>
    onAdd({
      name: name.trim(),
      mealType,
      calories: kcal ?? 0,
      proteinG: toNumber(numbers.protein) ?? 0,
      carbsG: toNumber(numbers.carbs) ?? 0,
      fatG: toNumber(numbers.fat) ?? 0,
      ...(source ? { source } : {}),
    });

  let searchLabel = 'Look up a food (optional)';
  if (changing) {
    searchLabel = 'Search foods';
  } else if (draft.status === 'dish') {
    searchLabel = `No nutrition data for "${guesses[guess].name}". Search for a similar food`;
  } else if (draft.status === 'failed') {
    searchLabel = 'Search for the food';
  }

  return (
    <>
      <Text style={styles.sheetTitle}>{title}</Text>
      {photo}
      {draft.status === 'failed' ? <Text style={styles.problem}>{draft.message}</Text> : null}
      {draft.status === 'failed' && draft.retry ? (
        <Button title={draft.retry.title} variant="secondary" onPress={draft.retry.run} style={styles.retry} />
      ) : null}

      {guesses.length > 0 ? (
        <>
          <Text style={styles.label}>Looks like</Text>
          <Chips
            options={guesses.map((g, i) => ({ value: i, label: `${g.name} · ${Math.round(g.confidence * 100)}%` }))}
            value={guess}
            onChange={pickGuess}
          />
        </>
      ) : null}

      {selection && !changing ? (
        <SelectionPanel
          selection={selection}
          product={draft.status === 'product' ? draft.product : undefined}
          onChange={selection.origin === 'product' ? undefined : startChange}
          onPortion={portion => choose({ ...selection, portion })}
          onQuantity={quantity => choose({ ...selection, quantity })}
        />
      ) : (
        <FoodSearch
          label={searchLabel}
          query={query}
          onQuery={setQuery}
          onPick={food => choose({ food, origin: 'search', portion: 0, quantity: 1 }, foodTitle(food))}
          onCancel={selection ? () => setChanging(false) : undefined}
        />
      )}

      <Field label="What did you eat?" value={name} onChangeText={setName} placeholder="e.g. Chicken rice bowl" autoCapitalize="sentences" />
      <Chips options={MEAL_TYPES} value={mealType} onChange={setMealType} />
      <Field
        label="Calories"
        value={numbers.calories}
        onChangeText={v => setNumbers(n => ({ ...n, calories: v }))}
        keyboardType="decimal-pad"
        suffix="kcal"
        placeholder="e.g. 550"
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field label="Protein" value={numbers.protein} onChangeText={v => setNumbers(n => ({ ...n, protein: v }))} keyboardType="decimal-pad" suffix="g" />
        </View>
        <View style={styles.flex}>
          <Field label="Carbs" value={numbers.carbs} onChangeText={v => setNumbers(n => ({ ...n, carbs: v }))} keyboardType="decimal-pad" suffix="g" />
        </View>
        <View style={styles.flex}>
          <Field label="Fat" value={numbers.fat} onChangeText={v => setNumbers(n => ({ ...n, fat: v }))} keyboardType="decimal-pad" suffix="g" />
        </View>
      </View>
      <Muted style={styles.hint}>{hintFor(selection)}</Muted>
      <View style={styles.row}>
        <Button title="Cancel" variant="secondary" onPress={onClose} style={styles.flex} />
        <Button title="Add" onPress={save} disabled={!canSave} style={styles.flex} />
      </View>
    </>
  );
}

function hintFor(selection: Selection | null): string {
  switch (selection?.origin) {
    case 'dish':
      return 'Recognised on your phone. The numbers are typical values for this food, so adjust anything that looks off before adding.';
    case 'product':
      return "From the product's nutrition label. Check it matches your pack before adding.";
    case 'search':
      return 'Typical values from USDA FoodData Central. Adjust anything that looks off before adding.';
    default:
      return 'Rough estimates are fine. Macros are optional.';
  }
}

function SelectionPanel({
  selection,
  product,
  onChange,
  onPortion,
  onQuantity,
}: {
  selection: Selection;
  product?: Product;
  onChange?: () => void;
  onPortion: (index: number) => void;
  onQuantity: (quantity: number) => void;
}) {
  const portions = portionsOf(selection.food);
  const portion = portions[selection.portion] ?? HUNDRED_GRAMS;
  let note = 'Nutrition: USDA FoodData Central.';
  if (product) {
    note = [product.brand, `Barcode ${product.code}`].filter(Boolean).join(' · ');
  } else if (selection.closest) {
    note = "Closest match in USDA data. Check it's right, or tap Change.";
  }
  return (
    <View style={styles.selection}>
      <View style={styles.selectionHead}>
        <View style={styles.flex}>
          <Text style={styles.selectionName}>{product ? productTitle(product) : foodTitle(selection.food)}</Text>
          <Text style={[styles.selectionNote, selection.closest && styles.selectionWarn]}>{note}</Text>
        </View>
        {onChange ? (
          <Pressable accessibilityRole="button" onPress={onChange} hitSlop={10}>
            <Text style={styles.link}>Change</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.label}>Portion</Text>
      <Chips options={portions.map((p, i) => ({ value: i, label: portionLabel(p) }))} value={selection.portion} onChange={onPortion} />
      <Text style={styles.label}>How many</Text>
      <Chips options={QUANTITIES} value={selection.quantity} onChange={onQuantity} />
      {!portion.hideGrams && selection.quantity !== 1 ? (
        <Muted style={styles.total}>{formatGrams(portion.grams * selection.quantity)} g in total</Muted>
      ) : null}
      {product ? <Muted style={styles.credit}>Product data © Open Food Facts contributors (ODbL)</Muted> : null}
    </View>
  );
}

function FoodSearch({
  label,
  query,
  onQuery,
  onPick,
  onCancel,
}: {
  label: string;
  query: string;
  onQuery: (query: string) => void;
  onPick: (food: Food) => void;
  onCancel?: () => void;
}) {
  const text = query.trim();
  const results = useMemo(() => (text.length >= 2 ? searchFoods(foodIndex(), text, 6) : []), [text]);
  return (
    <View style={styles.search}>
      <Field label={label} value={query} onChangeText={onQuery} placeholder="e.g. chicken curry" autoCapitalize="none" />
      {results.map(food => (
        <Pressable
          key={food.id}
          accessibilityRole="button"
          onPress={() => onPick(food)}
          style={({ pressed }) => [styles.result, pressed && styles.resultPressed]}>
          <Text style={styles.resultName} numberOfLines={2}>
            {foodTitle(food)}
          </Text>
          <Text style={styles.resultKcal}>{Math.round(food.per100g.calories)} kcal/100 g</Text>
        </Pressable>
      ))}
      {text.length >= 2 && results.length === 0 ? (
        <Muted style={styles.noResults}>No foods found. Try a simpler word, such as "curry" or "cake".</Muted>
      ) : null}
      {onCancel ? (
        <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={10} style={styles.keep}>
          <Text style={styles.link}>Keep the current food</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 8 },
  intro: { marginBottom: 14 },
  row: { flexDirection: 'row', gap: 10 },
  secondRow: { marginTop: 10 },
  flex: { flex: 1 },
  mealRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  mealRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  mealText: { flex: 1, gap: 2 },
  mealName: { fontSize: 16, fontWeight: '600', color: colors.text },
  mealKcal: { fontSize: 16, fontWeight: '700', color: colors.text },
  remove: { fontSize: 16, color: colors.faint, paddingHorizontal: 4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '92%',
  },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 14 },
  photo: { width: '100%', height: 170, borderRadius: 14, marginBottom: 14, backgroundColor: colors.track },
  problem: {
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  retry: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  selection: { backgroundColor: colors.primarySoft, borderRadius: 12, padding: 12, marginBottom: 14 },
  selectionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 12 },
  selectionName: { fontSize: 15, fontWeight: '700', color: colors.text },
  selectionNote: { fontSize: 13, color: colors.muted, marginTop: 2 },
  selectionWarn: { color: colors.danger },
  link: { fontSize: 15, fontWeight: '600', color: colors.primaryDark },
  total: { marginTop: -4 },
  credit: { marginTop: 4, fontSize: 12 },
  search: { marginBottom: 14 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  resultPressed: { backgroundColor: colors.primarySoft },
  resultName: { flex: 1, fontSize: 15, color: colors.text },
  resultKcal: { fontSize: 13, color: colors.muted },
  noResults: { marginTop: -4 },
  keep: { marginTop: 8, alignSelf: 'flex-start' },
  hint: { marginBottom: 16 },
});
