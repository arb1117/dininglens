// Nearby-restaurant lookup using OpenStreetMap data through the Overpass API.
// Free and keyless. Public instances have their own fair-use policies, no uptime
// guarantee, and busy periods, so a second instance is tried before giving up.
// OSM data is ODbL-licensed: the app must credit "© OpenStreetMap contributors".

const OVERPASS_URLS = (process.env.OSM_OVERPASS_URLS
  || 'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter')
  .split(',').map(url => url.trim()).filter(Boolean);
const FOOD_AMENITIES = 'restaurant|fast_food|cafe|food_court';
// Overpass returns results in ID order, not by distance, so the query must not
// truncate (an "out N" cap could drop the nearest place). maxsize bounds memory
// instead; a 100 m radius holds a few dozen places even in dense areas.
const MAX_QUERY_BYTES = 8 * 1024 * 1024;

function buildQuery(lat, lon, radiusM) {
  return `[out:json][timeout:5][maxsize:${MAX_QUERY_BYTES}];`
    + `nwr(around:${radiusM},${lat.toFixed(6)},${lon.toFixed(6)})`
    + `["amenity"~"^(${FOOD_AMENITIES})$"]["name"];out center tags;`;
}

// Overpass reports execution failures (timeouts, memory) inside an HTTP 200 body
// as a "remark"; those results are incomplete, not a genuine "nothing nearby".
const FAILURE_REMARK = /runtime error|timed out|out of memory|dispatcher|rate_limited/i;

function validateEnvelope(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.elements)) {
    throw Object.assign(new Error('Unexpected Overpass response'), { upstreamStatus: 502 });
  }
  if (typeof data.remark === 'string' && FAILURE_REMARK.test(data.remark)) {
    throw Object.assign(new Error(`Overpass error: ${data.remark.slice(0, 120)}`), { upstreamStatus: 502 });
  }
  return data;
}

// The menu scraper accepts HTTPS only; most OSM "http://" entries also serve HTTPS.
function normalizeWebsite(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().replace(/^http:\/\//i, 'https://');
  try {
    const url = new URL(/^https:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function toPlace(element) {
  const tags = element.tags ?? {};
  const lat = typeof element.lat === 'number' ? element.lat : element.center?.lat;
  const lon = typeof element.lon === 'number' ? element.lon : element.center?.lon;
  if (typeof tags.name !== 'string' || !tags.name.trim()) return null;
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  return {
    placeId: `osm-${element.type}-${element.id}`,
    name: tags.name.trim().slice(0, 200),
    brand: typeof tags.brand === 'string' ? tags.brand.trim().slice(0, 200) : null,
    website: normalizeWebsite(tags.website ?? tags['contact:website']),
    lat,
    lon,
  };
}

async function queryOverpass(url, query, timeoutMs) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'DiningLens/1.0 (+https://github.com/arb1117/dininglens)',
    },
    body: new URLSearchParams({ data: query }).toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Overpass responded ${response.status}`), { upstreamStatus: response.status });
  }
  return validateEnvelope(await response.json());
}

// Each attempt allows a little more than the query's own 5 s server-side budget.
async function findNearestRestaurant(lat, lon, { radiusM = 100, timeoutMs = 6000 } = {}) {
  const query = buildQuery(lat, lon, radiusM);
  let data;
  let lastError;
  for (const url of OVERPASS_URLS) {
    try {
      data = await queryOverpass(url, query, timeoutMs);
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!data) throw Object.assign(lastError ?? new Error('No Overpass instance configured'), { upstreamStatus: 503 });
  const cosLat = Math.cos(lat * Math.PI / 180);
  const distanceSquared = place => (place.lat - lat) ** 2 + ((place.lon - lon) * cosLat) ** 2;
  const places = data.elements.map(toPlace).filter(Boolean);
  return places.sort((a, b) => distanceSquared(a) - distanceSquared(b))[0] ?? null;
}

module.exports = { findNearestRestaurant, buildQuery, normalizeWebsite, validateEnvelope };
