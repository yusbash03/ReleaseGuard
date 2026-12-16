import { kvs } from '@forge/kvs';

/**
 * The key-value operations ReleaseGuard needs, as an interface so tests can
 * use an in-memory implementation instead of Forge storage.
 *
 * TENANT ISOLATION: Forge Key-Value Storage is scoped to one app
 * installation (one Atlassian site), so keys only need to be unique within
 * a site.
 */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  /** Atomically stores the value only if the key does not exist. Returns false if it already existed. */
  setIfAbsent<T>(key: string, value: T): Promise<boolean>;
  delete(key: string): Promise<void>;
}

/** Forge KVS adapter. */
export const forgeKeyValueStore: KeyValueStore = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  async setIfAbsent<T>(key: string, value: T): Promise<boolean> {
    try {
      await kvs.set<T>(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
      return true;
    } catch (error) {
      // The KVS error code for "key exists" is not part of the typed API, so
      // confirm by reading the key: if it exists, another request claimed it.
      if ((await kvs.get(key)) !== undefined) {
        return false;
      }
      throw error;
    }
  },
  delete: (key: string) => kvs.delete(key),
};
