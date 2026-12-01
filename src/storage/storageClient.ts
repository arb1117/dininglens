import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StorageEnvelope } from './schema';

const writeQueues = new Map<string, Promise<void>>();
const failedWrites = new Map<string, string | null>();
const storageListeners = new Set<(count: number) => void>();

export function getStorageFailureCount(): number { return failedWrites.size; }

export function subscribeStorageStatus(listener: (count: number) => void): () => void {
  storageListeners.add(listener);
  return () => { storageListeners.delete(listener); };
}

function writeValue(key: string, value: string | null): Promise<void> {
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const task = previous.catch(() => {}).then(async () => {
    try {
      if (value === null) await AsyncStorage.removeItem(key);
      else await AsyncStorage.setItem(key, value);
      failedWrites.delete(key);
    } catch (error) {
      failedWrites.set(key, value);
      throw error;
    } finally {
      for (const listener of storageListeners) listener(failedWrites.size);
    }
  });
  writeQueues.set(key, task);
  void task.finally(() => {
    if (writeQueues.get(key) === task) writeQueues.delete(key);
  }).catch(() => {});
  return task;
}

export async function retryFailedWrites(): Promise<void> {
  await Promise.all([...failedWrites.entries()]
    .filter(([key]) => !writeQueues.has(key))
    .map(([key, value]) => writeValue(key, value).catch(() => {})));
}

export async function getString(key: string): Promise<string | null> {
  return AsyncStorage.getItem(key);
}

export async function setString(key: string, value: string): Promise<void> {
  await writeValue(key, value);
}

export async function getJSON<T>(
  key: string,
  fallback: T,
  validator?: (v: unknown) => boolean
): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (validator && !validator(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export async function setJSON<T>(key: string, value: T): Promise<void> {
  try {
    await writeValue(key, JSON.stringify(value));
  } catch {}
}

export async function removeKey(key: string): Promise<void> {
  try {
    await writeValue(key, null);
  } catch {}
}

export async function removeKeysWithPrefix(prefix: string): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter(k => k.startsWith(prefix)));
}

export async function getEnvelope<T>(
  key: string,
  fallback: T
): Promise<StorageEnvelope<T>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) {
      return { version: 0, updatedAt: '', data: fallback };
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'version' in parsed &&
      'updatedAt' in parsed &&
      'data' in parsed
    ) {
      return parsed as StorageEnvelope<T>;
    }
    return { version: 0, updatedAt: '', data: parsed as T };
  } catch {
    return { version: 0, updatedAt: '', data: fallback };
  }
}

export async function setEnvelope<T>(
  key: string,
  data: T,
  version = 1
): Promise<void> {
  const envelope: StorageEnvelope<T> = {
    version,
    updatedAt: new Date().toISOString(),
    data,
  };
  await setJSON(key, envelope);
}
