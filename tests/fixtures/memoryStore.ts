import type { KeyValueStore } from '../../src/infrastructure/storage/keyValueStore';

/** In-memory key-value store standing in for Forge KVS in tests. Values are deep-copied like real storage. */
export function memoryStore(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string) => (data.has(key) ? (structuredClone(data.get(key)) as T) : undefined),
    set: async <T>(key: string, value: T) => {
      data.set(key, structuredClone(value));
    },
    setIfAbsent: async <T>(key: string, value: T) => {
      if (data.has(key)) return false;
      data.set(key, structuredClone(value));
      return true;
    },
    delete: async (key: string) => {
      data.delete(key);
    },
  };
}
