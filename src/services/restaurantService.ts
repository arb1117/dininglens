import { findChainMatch, getChainMenuItems } from '../data/chainMenus';
import { apiFetch } from './apiClient';
import type { MenuItem } from './menuService';

export interface Restaurant {
  id: string;
  name: string;
  chain: string;
  // Place location from OpenStreetMap; callers compute distance from the user's coords.
  placeCoords: { lat: number; lon: number } | null;
  menuItems?: MenuItem[];
}

export interface RestaurantMenuItem {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  serving_size: string;
}

// Detect the nearest restaurant via the server's OpenStreetMap lookup.
// Returns null if:
//   - The OpenStreetMap lookup is unavailable
//   - No restaurant within 100m
export async function detectNearbyRestaurant(
  coords: { lat: number; lon: number }
): Promise<Restaurant | null> {
  try {
    // Step 1: Ask server to find the nearest restaurant (OpenStreetMap)
    const placeRes = await apiFetch('/detect-restaurant', {
      method: 'POST',
      body: JSON.stringify({ lat: coords.lat, lon: coords.lon }),
    });

    if (!placeRes.ok) return null;
    const place = await placeRes.json();
    if (!place?.name) return null;

    const { placeId, name, website } = place;
    const placeCoords =
      typeof place.lat === 'number' && typeof place.lon === 'number'
        ? { lat: place.lat, lon: place.lon }
        : null;

    // Step 2: Chain match — check CHAIN_MENUS
    // OSM's brand tag names the chain even when a location's name differs.
    const matchedChain = findChainMatch(name)
      ?? (typeof place.brand === 'string' ? findChainMatch(place.brand) : null);
    if (matchedChain) {
      return {
        id: placeId,
        name,
        chain: matchedChain,
        placeCoords,
        menuItems: getChainMenuItems(matchedChain),
      };
    }

    const fallback: Restaurant = { id: placeId, name, chain: name, placeCoords, menuItems: [] };
    // Venue identity remains useful when menu retrieval fails.
    try {
    // Step 3: Mom-and-pop — scrape website via server
    if (website) {
      const scrapeRes = await apiFetch('/scrape-menu', {
        method: 'POST',
        body: JSON.stringify({ website, restaurantName: name, placeId }),
      });

      if (!scrapeRes.ok) return fallback;
      const scraped = await scrapeRes.json();

      if (!scraped.items?.length) return fallback;

      const menuItems = (scraped.items as RestaurantMenuItem[]).map((item, i) => ({
        id: `${placeId}-${i}`,
        name: item.name,
        calories: item.calories ?? 0,
        protein: item.protein ?? 0,
        carbs: item.carbs ?? 0,
        fat: item.fat ?? 0,
        nutritionSource: 'estimated' as const,
        servingDescription: item.serving_size,
      }));

      return { id: placeId, name, chain: name, placeCoords, menuItems };
    }

    return fallback;
    } catch {
      return fallback;
    }
  } catch {
    return null;
  }
}

// Stub — returns empty until a restaurant menu API is wired in.
export async function getRestaurantMenu(_restaurant: Restaurant): Promise<RestaurantMenuItem[]> {
  return [];
}
