process.env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || 'test-key';
process.env.NODE_ENV = 'test';

jest.mock('./services/aiProvider');

const request = require('supertest');
const aiProvider = require('./services/aiProvider');
const app = require('./index');

const INSTALL = { 'X-DiningLens-Install-Id': 'jest-install-routes-01' };
const IMAGE = 'A'.repeat(200);

function offResponse(status, body) {
  return Promise.resolve(new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  }));
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('POST /read-label', () => {
  it('rejects a missing image', async () => {
    const res = await request(app).post('/read-label').set(INSTALL).send({});
    expect(res.status).toBe(400);
  });

  it('returns the label as a single generic item', async () => {
    aiProvider.readNutritionLabel.mockResolvedValue({
      found: true, name: 'Grilled Chicken', servingSize: '1 breast (140g)',
      calories: 230, protein: 43, carbs: 0, fat: 5,
    });
    const res = await request(app).post('/read-label').set(INSTALL).send({ imageBase64: IMAGE });
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('generic');
    expect(res.body.detectedItems).toEqual([expect.objectContaining({
      name: 'Grilled Chicken', calories: 230, protein: 43, carbs: 0, fat: 5,
      servingDescription: '1 breast (140g)',
    })]);
  });

  it('returns reason no_label when nothing is legible', async () => {
    aiProvider.readNutritionLabel.mockResolvedValue({ found: false, reason: 'no_label' });
    const res = await request(app).post('/read-label').set(INSTALL).send({ imageBase64: IMAGE });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ detectedItems: [], mode: 'generic', reason: 'no_label' });
  });

  it('maps an AI timeout to 504', async () => {
    aiProvider.readNutritionLabel.mockRejectedValue(Object.assign(new Error('AI timeout'), { timeout: true }));
    const res = await request(app).post('/read-label').set(INSTALL).send({ imageBase64: IMAGE });
    expect(res.status).toBe(504);
    expect(res.body.reason).toBe('timeout');
  });
});

describe('GET /barcode', () => {
  it('returns 404 when Open Food Facts has no product', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, { status: 0 }));
    const res = await request(app).get('/barcode?code=0000000000000').set(INSTALL);
    expect(res.status).toBe(404);
  });

  it('returns 422 with the product name when nutrition is missing', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() =>
      offResponse(200, { status: 1, product: { product_name: 'Mystery Bar', nutriments: {} } }));
    const res = await request(app).get('/barcode?code=1111111111111').set(INSTALL);
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: 'no_nutrition', name: 'Mystery Bar' });
  });

  it('converts kJ-only energy to kcal', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() =>
      offResponse(200, {
        status: 1,
        product: { product_name: 'Oat Bar', nutriments: { energy_100g: 1000, proteins_100g: 10, carbohydrates_100g: 60, fat_100g: 8 } },
      }));
    const res = await request(app).get('/barcode?code=2222222222222').set(INSTALL);
    expect(res.status).toBe(200);
    expect(res.body.calories).toBe(239);
    expect(res.body.protein).toBe(10);
  });

  it('returns 502 when Open Food Facts is down', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(503, {}));
    const res = await request(app).get('/barcode?code=3333333333333').set(INSTALL);
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('upstream_unavailable');
  });

  it('returns 504 when Open Food Facts times out', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() =>
      Promise.reject(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })));
    const res = await request(app).get('/barcode?code=4444444444444').set(INSTALL);
    expect(res.status).toBe(504);
  });
});

describe('BETA_OPEN_ACCESS', () => {
  function loadEntitlements(env) {
    const saved = { ...process.env };
    Object.assign(process.env, env);
    let svc;
    jest.isolateModules(() => { svc = require('./services/entitlementService'); });
    process.env = saved;
    return svc;
  }

  it('expires trials when off', () => {
    const svc = loadEntitlements({ BETA_OPEN_ACCESS: 'false', TRIAL_DAYS: '0' });
    const rec = svc.getOrCreateEntitlement('beta-off');
    expect(svc.getComputedStatus(rec)).toBe('expired');
    expect(svc.canUseApp('beta-off')).toBe(false);
  });

  it('keeps everyone in beta when on, with daily coach limits intact', () => {
    const svc = loadEntitlements({ BETA_OPEN_ACCESS: 'true', TRIAL_DAYS: '0', TRIAL_COACH_DAILY_LIMIT: '1' });
    const rec = svc.getOrCreateEntitlement('beta-on');
    expect(svc.getComputedStatus(rec)).toBe('beta');
    expect(svc.canUseApp('beta-on')).toBe(true);
    expect(svc.canUseCoach('beta-on')).toBe(true);
    svc.incrementCoachUsage('beta-on');
    expect(svc.canUseCoach('beta-on')).toBe(false);
  });
});

describe('handoff regressions', () => {
  it('scales a printed 50g barcode serving even when serving_quantity is missing', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {
      status: 1, product: { product_name: 'Bar', serving_size: '1 bar (50g)',
        nutriments: { 'energy-kcal_100g': 500, proteins_100g: 20, carbohydrates_100g: 50, fat_100g: 20 } },
    }));
    const res = await request(app).get('/barcode?code=5555555555555').set(INSTALL);
    expect(res.body).toMatchObject({ calories: 250, protein: 10, serving_size: '1 bar (50g)', estimatedQuantityGrams: 50 });
  });

  it('labels unconvertible barcode servings as 100g rather than inventing a serving weight', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {
      status: 1, product: { product_name: 'Bar', serving_size: '1 bar', nutriments: { 'energy-kcal_100g': 500 } },
    }));
    const res = await request(app).get('/barcode?code=5555555555556').set(INSTALL);
    expect(res.body).toMatchObject({ calories: 500, serving_size: '100g' });
  });

  it('accepts an explicitly zero-calorie barcode product', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {
      status: 1, product: { product_name: 'Water', nutriments: { 'energy-kcal_100g': 0 } },
    }));
    expect((await request(app).get('/barcode?code=5555555555557').set(INSTALL)).body.calories).toBe(0);
  });

  it('does not turn missing label macros into zeroes', async () => {
    aiProvider.readNutritionLabel.mockResolvedValue({ found: true, name: 'Card', calories: 230, protein: null, carbs: null, fat: null });
    const res = await request(app).post('/read-label').set(INSTALL).send({ imageBase64: IMAGE });
    expect(res.body.reason).toBe('no_label');
    expect(res.body.detectedItems).toEqual([]);
  });

  it('rejects malformed AI fallback nutrition instead of returning successful food results', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {}));
    aiProvider.searchFoodAI.mockResolvedValue([{ name: 'Bad output', calories: -99, protein: 'invalid', carbs: 0, fat: 0 }]);
    const res = await request(app).get('/search?q=regression-invalid-food').set(INSTALL);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Search failed' });
  });

  it('preserves explicit kcal even when other macros do not explain the energy', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(url => offResponse(200, String(url).includes('api.nal.usda.gov') ? {
      foods: [{ description: 'Alcoholic drink', foodNutrients: [
        { nutrientName: 'Energy', unitName: 'KCAL', value: 160 },
        { nutrientName: 'Carbohydrate, by difference', value: 10 },
      ] }],
    } : { products: [] }));
    const res = await request(app).get('/search?q=alcoholic-drink').set(INSTALL);
    expect(res.body[0].calories).toBe(160);
  });

  it('validates coach requests before consuming quota', async () => {
    const service = require('./services/entitlementService');
    const before = service.getUsageSnapshot('jest-install-routes-01');
    const res = await request(app).post('/chat').set(INSTALL).send({});
    expect(res.status).toBe(400);
    expect(service.getUsageSnapshot('jest-install-routes-01').coachMessagesRemaining).toBe(before.coachMessagesRemaining);
  });

  it('rejects invalid previous items before calling reanalysis', async () => {
    const res = await request(app).post('/reanalyze').set(INSTALL).send({ imageBase64: IMAGE, feedback: 'fix it', previousItems: [null] });
    expect(res.status).toBe(400);
  });

  it('passes bounded venue context even when no menu is available', async () => {
    aiProvider.analyzeMealImage.mockResolvedValue({ mode: 'generic', detectedItems: [] });
    const venueContext = { name: 'Local Cafe', type: 'restaurant' };
    const res = await request(app).post('/analyze').set(INSTALL).send({ imageBase64: IMAGE, venueContext });
    expect(res.status).toBe(200);
    expect(aiProvider.analyzeMealImage).toHaveBeenLastCalledWith(IMAGE, undefined, venueContext);
  });

  it('chooses the nearest named OpenStreetMap place', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementationOnce(() => offResponse(200, { elements: [
      { type: 'node', id: 1, lat: 30.0008, lon: -96, tags: { amenity: 'cafe', name: 'Far Cafe' } },
      { type: 'way', id: 2, center: { lat: 30.0001, lon: -96 },
        tags: { amenity: 'fast_food', name: 'Near Grill', brand: 'Near', website: 'http://near.example/menu' } },
    ] }));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.body).toEqual({ placeId: 'osm-way-2', name: 'Near Grill', brand: 'Near',
      website: 'https://near.example/menu', lat: 30.0001, lon: -96 });
    expect(String(fetchSpy.mock.calls[0][0])).toContain('overpass');
  });

  it('returns null when no named food place is nearby', async () => {
    jest.spyOn(global, 'fetch').mockImplementationOnce(() => offResponse(200, { elements: [
      { type: 'node', id: 3, lat: 30, lon: -96, tags: { amenity: 'cafe' } },
    ] }));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
  });

  it('reports 503 when the OpenStreetMap service is busy', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(429, {}));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'restaurant_lookup_unavailable' });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('tries the backup when the first server reports an execution error with HTTP 200', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch')
      .mockImplementationOnce(() => offResponse(200, { elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 6 seconds.' }))
      .mockImplementationOnce(() => offResponse(200, { elements: [
        { type: 'node', id: 5, lat: 30, lon: -96, tags: { amenity: 'restaurant', name: 'Backup Diner' } },
      ] }));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.body.name).toBe('Backup Diner');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('accepts a genuine empty result from the first server without retrying', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, { elements: [] }));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('finds the nearest place even when it is listed after many others', async () => {
    const elements = Array.from({ length: 30 }, (_, i) => ({
      type: 'node', id: i + 1, lat: 30.0009 - i * 0.00003, lon: -96, tags: { amenity: 'restaurant', name: `Place ${i + 1}` },
    }));
    jest.spyOn(global, 'fetch').mockImplementationOnce(() => offResponse(200, { elements }));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.body.name).toBe('Place 30');
  });

  it('falls back to the second OpenStreetMap server when the first is busy', async () => {
    jest.spyOn(global, 'fetch')
      .mockImplementationOnce(() => offResponse(504, {}))
      .mockImplementationOnce(() => offResponse(200, { elements: [
        { type: 'node', id: 4, lat: 30, lon: -96, tags: { amenity: 'cafe', name: 'Backup Cafe' } },
      ] }));
    const res = await request(app).post('/detect-restaurant').set(INSTALL).send({ lat: 30, lon: -96 });
    expect(res.body.name).toBe('Backup Cafe');
  });
});

describe('review fixes', () => {
  const usda = foods => url => offResponse(200,
    String(url).includes('api.nal.usda.gov') ? { foods } : { products: [] });

  it('corrects a kJ value mislabeled as KCAL when all macros are reported', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(usda([{ description: 'Oatmeal', foodNutrients: [
      { nutrientName: 'Energy', unitName: 'KCAL', value: 1580 },
      { nutrientName: 'Protein', value: 13 },
      { nutrientName: 'Carbohydrate, by difference', value: 68 },
      { nutrientName: 'Total lipid (fat)', value: 7 },
    ] }]));
    const res = await request(app).get('/search?q=review-oatmeal').set(INSTALL);
    expect(res.body[0].calories).toBe(378);
  });

  it('keeps a plausible kcal value when alcohol is simply not listed', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(usda([{ description: 'Hard seltzer', foodNutrients: [
      { nutrientName: 'Energy', unitName: 'KCAL', value: 200 },
      { nutrientName: 'Protein', value: 0 },
      { nutrientName: 'Carbohydrate, by difference', value: 12 },
      { nutrientName: 'Total lipid (fat)', value: 0 },
    ] }]));
    const res = await request(app).get('/search?q=review-seltzer-no-alcohol').set(INSTALL);
    expect(res.body[0].calories).toBe(200);
  });

  it('keeps explicit kcal for alcoholic foods even when complete macros under-explain it', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(usda([{ description: 'Liqueur', foodNutrients: [
      { nutrientName: 'Energy', unitName: 'KCAL', value: 340 },
      { nutrientName: 'Protein', value: 0 },
      { nutrientName: 'Carbohydrate, by difference', value: 32 },
      { nutrientName: 'Total lipid (fat)', value: 0.1 },
      { nutrientName: 'Alcohol, ethyl', value: 24 },
    ] }]));
    const res = await request(app).get('/search?q=review-liqueur').set(INSTALL);
    expect(res.body[0].calories).toBe(340);
  });

  it('returns the valid AI search items when one item is malformed', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {}));
    aiProvider.searchFoodAI.mockResolvedValue([
      { name: 'Good', calories: 100, protein: 1, carbs: 1, fat: 1, serving_size: '1 cup' },
      { name: 'No serving', calories: 200, protein: 2, carbs: 2, fat: 2, serving_size: null },
      { name: 'Bad', calories: -5, protein: 1, carbs: 1, fat: 1 },
    ]);
    const res = await request(app).get('/search?q=review-mixed').set(INSTALL);
    expect(res.status).toBe(200);
    expect(res.body.map(item => item.name)).toEqual(['Good', 'No serving']);
    expect(res.body[1].serving_size).toBeUndefined();
  });

  it('reads a comma-decimal printed serving on a barcode product', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {
      status: 1, product: { product_name: 'Biscuit', serving_size: '1 portion (37,5 g)',
        nutriments: { 'energy-kcal_100g': 480, proteins_100g: 6, carbohydrates_100g: 70, fat_100g: 20 } },
    }));
    const res = await request(app).get('/barcode?code=4000000000001').set(INSTALL);
    expect(res.body).toMatchObject({ calories: 180, estimatedQuantityGrams: 37.5 });
  });
});

describe('barcode missing macros', () => {
  it('lists macros the package does not report', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {
      status: 1, product: { product_name: 'Juice', serving_size: '250 ml',
        nutriments: { 'energy-kcal_100g': 45, carbohydrates_100g: 11 } },
    }));
    const res = await request(app).get('/barcode?code=4000000000002').set(INSTALL);
    expect(res.body).toMatchObject({ protein: 0, fat: 0, missingNutrients: ['protein', 'fat'] });
  });

  it('does not flag zero-calorie products with blank macros', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => offResponse(200, {
      status: 1, product: { product_name: 'Water', nutriments: { 'energy-kcal_100g': 0 } },
    }));
    const res = await request(app).get('/barcode?code=4000000000003').set(INSTALL);
    expect(res.body.missingNutrients).toEqual([]);
  });
});
