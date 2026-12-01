jest.mock('./apiClient', () => ({ apiFetch: jest.fn() }));
import { apiFetch } from './apiClient';
import { detectNearbyRestaurant } from './restaurantService';

const mockApi = apiFetch as jest.MockedFunction<typeof apiFetch>;
const place = { placeId: 'local-cafe-1', name: 'Test Independent Cafe', lat: 30, lon: -96, website: 'https://example.com' };
beforeEach(() => { mockApi.mockReset(); });

it.each(['unavailable', 'network failure'])('retains venue identity when menu retrieval has a %s', async failure => {
  mockApi.mockResolvedValueOnce({ ok: true, json: async () => place } as Response);
  if (failure === 'unavailable') mockApi.mockResolvedValueOnce({ ok: false } as Response);
  else mockApi.mockRejectedValueOnce(new Error('Network failure'));
  expect(await detectNearbyRestaurant({ lat: 30, lon: -96 })).toMatchObject({ id: place.placeId, name: place.name, menuItems: [] });
});
