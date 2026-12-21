import { lookupProduct, productTitle, toProduct } from '../src/openFoodFacts';

afterEach(() => jest.restoreAllMocks());

function answer(status: number, body?: unknown) {
  return jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
}

const nutella = {
  product_name: 'Nutella',
  brands: 'Ferrero,Nutella',
  product_quantity: 400,
  serving_quantity: 15,
  nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 },
};

describe('lookupProduct', () => {
  it('sends only the barcode and reads the product', async () => {
    const fetchSpy = answer(200, { status: 1, product: nutella });
    const product = await lookupProduct('3017620422003');
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/3017620422003\.json\?fields=/);
    expect((init.headers as Record<string, string>)['User-Agent']).toMatch(/^FitPilot\//);
    expect(init.method ?? 'GET').toBe('GET');
    expect(product).toMatchObject({ code: '3017620422003', name: 'Nutella', brand: 'Ferrero' });
  });

  it('returns null for an unknown barcode', async () => {
    answer(404, { status: 0 });
    await expect(lookupProduct('123')).resolves.toBeNull();
    answer(200, { status: 0 });
    await expect(lookupProduct('123')).resolves.toBeNull();
  });

  it('says when Open Food Facts is busy', async () => {
    answer(503);
    await expect(lookupProduct('1')).rejects.toThrow(/busy/);
  });

  it('says when the phone is offline', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await expect(lookupProduct('1')).rejects.toThrow(/internet connection/);
  });

  it('gives up when the answer is too slow', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    await expect(lookupProduct('1', 10)).rejects.toThrow(/too long/);
  });
});

describe('toProduct', () => {
  it('offers a serving, 100 g and the whole package', () => {
    const { food } = toProduct('1', nutella);
    expect(food?.name).toBe('Ferrero Nutella');
    expect(food?.per100g).toEqual({ calories: 539, proteinG: 6.3, carbsG: 57.5, fatG: 30.9 });
    expect(food?.portions).toEqual([
      { label: '1 serving', grams: 15 },
      { label: '100 g', grams: 100 },
      { label: 'Whole package', grams: 400 },
    ]);
  });

  it('converts kJ when there are no kcal', () => {
    const { food } = toProduct('1', { product_name: 'Oats', nutriments: { energy_100g: 1569 } });
    expect(food?.per100g.calories).toBeCloseTo(375, 0);
    expect(food?.per100g.proteinG).toBe(0);
  });

  it('works out per-100 g values from a serving', () => {
    const { food } = toProduct('1', {
      product_name: 'Bar',
      serving_quantity: 50,
      nutriments: { 'energy-kcal_serving': 200, proteins_serving: 10 },
    });
    expect(food?.per100g).toEqual({ calories: 400, proteinG: 20, carbsG: 0, fatG: 0 });
  });

  it('keeps per-serving values when the serving weight is unknown', () => {
    const { food } = toProduct('1', { product_name: 'Shake', nutriments: { 'energy-kcal_serving': 180 } });
    expect(food?.portions).toEqual([{ label: '1 serving', grams: 100, hideGrams: true }]);
    expect(food?.per100g.calories).toBe(180);
  });

  it('has no food when there are no nutrition facts', () => {
    expect(toProduct('1', { product_name: 'Mystery' }).food).toBeNull();
  });
});

describe('productTitle', () => {
  it('adds the brand when the name lacks it', () => {
    expect(productTitle({ code: '1', name: 'Hazelnut spread', brand: 'Ferrero', food: null })).toBe('Ferrero Hazelnut spread');
    expect(productTitle({ code: '1', name: 'Nutella', brand: 'Nutella', food: null })).toBe('Nutella');
    expect(productTitle({ code: '42', name: '', brand: '', food: null })).toBe('Product 42');
  });
});
