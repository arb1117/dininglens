jest.mock('../storage/storageClient', () => ({
  getString: jest.fn(async () => null),
  setString: jest.fn(async () => {}),
  removeKey: jest.fn(async () => {}),
}));
import { getInstallId } from './identityService';
import { getString, setString } from '../storage/storageClient';

it('uses one installation identity for concurrent first-launch requests', async () => {
  const ids = await Promise.all([getInstallId(), getInstallId(), getInstallId()]);
  expect(new Set(ids).size).toBe(1);
  expect(getString).toHaveBeenCalledTimes(1);
  expect(setString).toHaveBeenCalledTimes(1);
  expect(await getInstallId()).toBe(ids[0]);
});
