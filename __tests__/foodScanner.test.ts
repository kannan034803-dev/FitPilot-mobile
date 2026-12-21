import NativeFoodScanner from '../specs/NativeFoodScanner';
import { dishName } from '../src/foodData';
import { expandUpcE, photoScanAvailable, productCode, recognizeDish, scanBarcodes } from '../src/foodScanner';

jest.mock('../specs/NativeFoodScanner', () => ({
  __esModule: true,
  default: { recognizeDish: jest.fn(), scanBarcodes: jest.fn() },
}));

const mockNative = NativeFoodScanner as unknown as { recognizeDish: jest.Mock; scanBarcodes: jest.Mock };

const indexOf = (name: string) => {
  for (let i = 0; i < 2024; i++) {
    if (dishName(i) === name) {
      return i;
    }
  }
  throw new Error(`no dish ${name}`);
};

describe('recognizeDish', () => {
  it('names the likely dishes, best first, with their USDA food', async () => {
    mockNative.recognizeDish.mockResolvedValueOnce([
      { index: 0, confidence: 0.5 }, // background
      { index: indexOf('Fried rice'), confidence: 0.2 },
      { index: indexOf('Fried chicken'), confidence: 0.6 },
      { index: indexOf('Greek salad'), confidence: 0.01 }, // too unlikely
    ]);
    const guesses = await recognizeDish('file:///meal.jpg');
    expect(photoScanAvailable).toBe(true);
    expect(mockNative.recognizeDish).toHaveBeenCalledWith('file:///meal.jpg');
    expect(guesses.map(g => [g.name, g.confidence, g.match.food?.name])).toEqual([
      ['Fried chicken', 0.6, 'Chicken, NS as to part, fried, coated, skin / coating eaten'],
      ['Fried rice', 0.2, 'Rice, fried, NFS'],
    ]);
  });

  it('returns nothing when no dish is recognised', async () => {
    mockNative.recognizeDish.mockResolvedValueOnce([{ index: 0, confidence: 0.9 }]);
    await expect(recognizeDish('file:///desk.jpg')).resolves.toEqual([]);
  });

  it('gives a friendly error when the photo cannot be read', async () => {
    mockNative.recognizeDish.mockRejectedValueOnce(new Error('dish_failed'));
    await expect(recognizeDish('file:///x.jpg')).rejects.toThrow("FitPilot couldn't read this photo");
  });
});

describe('scanBarcodes', () => {
  it('returns each product code once, as Open Food Facts stores it', async () => {
    mockNative.scanBarcodes.mockResolvedValueOnce([
      { value: '3017620422003', format: 'EAN_13' },
      { value: '3017620422003', format: 'EAN_13' },
      { value: '042100005264', format: 'UPC_A' },
      { value: 'hello', format: 'EAN_13' },
    ]);
    await expect(scanBarcodes('file:///jar.jpg')).resolves.toEqual(['3017620422003', '0042100005264']);
  });
});

describe('productCode', () => {
  it('keeps EAN-13 and EAN-8 codes', () => {
    expect(productCode('3017620422003', 'EAN_13')).toBe('3017620422003');
    expect(productCode('96385074', 'EAN_8')).toBe('96385074');
  });

  it('turns UPC-A and UPC-E codes into 13 digits', () => {
    expect(productCode('042100005264', 'UPC_A')).toBe('0042100005264');
    expect(productCode('04252614', 'UPC_E')).toBe('0042100005264');
  });

  it('rejects codes that are not product barcodes', () => {
    expect(productCode('12345', 'EAN_13')).toBeNull();
  });
});

describe('expandUpcE', () => {
  it.each([
    ['04252614', '042100005264'], // ends in 0-2
    ['01234531', '012300000451'], // ends in 3
    ['01234548', '012340000058'], // ends in 4
    ['01234565', '012345000065'], // ends in 5-9
  ])('expands %s to %s', (upcE, upcA) => {
    expect(expandUpcE(upcE)).toBe(upcA);
  });
});
