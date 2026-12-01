const { buildQuery, normalizeWebsite, validateEnvelope } = require('./osmPlaces');

it('builds a bounded Overpass query for named food places', () => {
  const query = buildQuery(30.61523456789, -96.3418, 100);
  expect(query).toContain('around:100,30.615235,-96.341800');
  expect(query).toContain('"amenity"~"^(restaurant|fast_food|cafe|food_court)$"');
  expect(query).toContain('["name"]');
  expect(query).toMatch(/\[maxsize:\d+\]/);
  // No result cap: Overpass orders by ID, so a cap could drop the nearest place.
  expect(query).toMatch(/out center tags;$/);
});

it.each([
  ['http://example.com/menu', 'https://example.com/menu'],
  ['example.com', 'https://example.com/'],
  ['https://example.com', 'https://example.com/'],
  ['  ', null],
  [undefined, null],
])('normalizes website %p', (raw, expected) => {
  expect(normalizeWebsite(raw)).toBe(expected);
});

describe('validateEnvelope', () => {
  it('accepts a complete empty result', () => {
    expect(validateEnvelope({ elements: [] })).toEqual({ elements: [] });
  });
  it('accepts informational remarks', () => {
    expect(() => validateEnvelope({ elements: [], remark: 'Note: data may be a few minutes old' })).not.toThrow();
  });
  it.each([
    'runtime error: Query timed out in "query" at line 1 after 6 seconds.',
    'runtime error: Query run out of memory using about 2048 MB of RAM.',
  ])('rejects an execution-error remark: %s', remark => {
    expect(() => validateEnvelope({ elements: [{ type: 'node', id: 1 }], remark })).toThrow(/Overpass error/);
  });
  it.each([null, {}, { elements: 'nope' }, 'text'])('rejects a malformed envelope %p', data => {
    expect(() => validateEnvelope(data)).toThrow(/Unexpected Overpass response/);
  });
});
