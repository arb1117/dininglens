jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setJSON, getJSON, getStorageFailureCount, retryFailedWrites, subscribeStorageStatus } from './storageClient';

it('reports a failed write and retries the actual unsaved value', async () => {
  const listener = jest.fn();
  const unsubscribe = subscribeStorageStatus(listener);
  jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('Storage full'));
  await setJSON('retry-test', { meals: 2 });
  expect(getStorageFailureCount()).toBe(1);
  expect(listener).toHaveBeenCalledWith(1);
  await retryFailedWrites();
  expect(getStorageFailureCount()).toBe(0);
  expect(await getJSON('retry-test', null)).toEqual({ meals: 2 });
  unsubscribe();
  jest.restoreAllMocks();
});

it('serializes successive writes so an older meal log cannot finish last', async () => {
  await Promise.all([setJSON('ordering-test', [1]), setJSON('ordering-test', [1, 2])]);
  expect(await getJSON('ordering-test', [])).toEqual([1, 2]);
});
