const { buildQuery, normalizeWebsite } = require('./osmPlaces');

it('builds a bounded Overpass query for named food places', () => {
  const query = buildQuery(30.61523456789, -96.3418, 100);
  expect(query).toContain('around:100,30.615235,-96.341800');
  expect(query).toContain('"amenity"~"^(restaurant|fast_food|cafe|food_court)$"');
  expect(query).toContain('["name"]');
  expect(query).toMatch(/out center tags 25;$/);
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
