jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
import AsyncStorage from '@react-native-async-storage/async-storage';
import { recordVenueMeal, listVenueMemory, getVenueItemSuggestions } from './venueMemoryService';

const macros = { calories: 100, protein: 10, carbs: 10, fat: 2 };
beforeEach(async () => { await AsyncStorage.clear(); });

it('persists every food logged concurrently from the same meal', async () => {
  await Promise.all(['Chicken', 'Rice', 'Broccoli'].map(name =>
    recordVenueMeal('Test Hall', name, macros, { venueId: 'hall1' })));
  expect((await listVenueMemory()).map(item => item.itemName).sort()).toEqual(['Broccoli', 'Chicken', 'Rice']);
});

it('separates locations with the same displayed name', async () => {
  await recordVenueMeal('Cafe', 'Soup', macros, { venueId: 'a' });
  await recordVenueMeal('Cafe', 'Soup', { ...macros, calories: 500 }, { venueId: 'b' });
  expect(await listVenueMemory()).toHaveLength(2);
  expect((await getVenueItemSuggestions('Cafe', 'Soup', { venueId: 'a' }))[0].calories).toBe(100);
  expect(await getVenueItemSuggestions('Cafe', 'Soup', { venueId: 'c' })).toEqual([]);
});
