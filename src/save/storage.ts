/**
 * Save slots in the browser (PRD §4.1 UI: "save/load to browser storage, autosave"; §6.1:
 * IndexedDB). Each slot holds a compressed save (`compress.ts`) plus a little metadata for the
 * save/load dialog. The autosave lives in its own slot (`AUTOSAVE_ID`).
 *
 * `SaveStore` is an interface so the HUD logic is unit-tested with `MemorySaveStore`; the game
 * uses `IndexedDbSaveStore`.
 */

/** The slot the game writes on its own. */
export const AUTOSAVE_ID = 'autosave';

/** What the save/load dialog shows about a slot, without decompressing it. */
export interface SlotMeta {
  readonly id: string;
  readonly name: string;
  /** Real time it was written (ms since the epoch). */
  readonly savedAt: number;
  /** In-game time and figures when it was saved. */
  readonly tick: number;
  readonly population: number;
  readonly funds: number;
  readonly seed: number;
  readonly size: number;
}

export interface SaveStore {
  /** Every slot, most recently saved first. */
  list(): Promise<SlotMeta[]>;
  read(id: string): Promise<Uint8Array | null>;
  write(meta: SlotMeta, data: Uint8Array): Promise<void>;
  remove(id: string): Promise<void>;
}

function newestFirst(a: SlotMeta, b: SlotMeta): number {
  return b.savedAt - a.savedAt || a.id.localeCompare(b.id);
}

/** A store held in memory: for tests, and when IndexedDB is unavailable (private windows). */
export class MemorySaveStore implements SaveStore {
  private readonly slots = new Map<string, { meta: SlotMeta; data: Uint8Array }>();

  async list(): Promise<SlotMeta[]> {
    return [...this.slots.values()].map((s) => s.meta).sort(newestFirst);
  }

  async read(id: string): Promise<Uint8Array | null> {
    return this.slots.get(id)?.data ?? null;
  }

  async write(meta: SlotMeta, data: Uint8Array): Promise<void> {
    this.slots.set(meta.id, { meta, data });
  }

  async remove(id: string): Promise<void> {
    this.slots.delete(id);
  }
}

const DB_NAME = 'city-builder';
const DB_VERSION = 1;
const META = 'slots';
const DATA = 'saves';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/** Save slots in IndexedDB: metadata and compressed saves in two object stores, by slot id. */
export class IndexedDbSaveStore implements SaveStore {
  private db: Promise<IDBDatabase> | null = null;
  private readonly factory: IDBFactory;

  constructor(factory: IDBFactory = indexedDB) {
    this.factory = factory;
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = this.factory.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(DATA)) db.createObjectStore(DATA);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open browser storage'));
      req.onblocked = () => reject(new Error('Browser storage is blocked by another tab'));
    });
    return this.db;
  }

  async list(): Promise<SlotMeta[]> {
    const db = await this.open();
    const tx = db.transaction(META, 'readonly');
    const all = await request(tx.objectStore(META).getAll() as IDBRequest<SlotMeta[]>);
    return all.sort(newestFirst);
  }

  async read(id: string): Promise<Uint8Array | null> {
    const db = await this.open();
    const tx = db.transaction(DATA, 'readonly');
    const data = await request(tx.objectStore(DATA).get(id) as IDBRequest<Uint8Array | undefined>);
    return data ?? null;
  }

  async write(meta: SlotMeta, data: Uint8Array): Promise<void> {
    const db = await this.open();
    const tx = db.transaction([META, DATA], 'readwrite');
    tx.objectStore(META).put(meta);
    tx.objectStore(DATA).put(data, meta.id);
    await done(tx);
  }

  async remove(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction([META, DATA], 'readwrite');
    tx.objectStore(META).delete(id);
    tx.objectStore(DATA).delete(id);
    await done(tx);
  }
}

/** The browser's store, or an in-memory one where IndexedDB is unavailable. */
export function createSaveStore(): SaveStore {
  return typeof indexedDB === 'undefined' ? new MemorySaveStore() : new IndexedDbSaveStore();
}

/** A new slot id for a manual save. */
export function newSlotId(now: number = Date.now()): string {
  return `slot-${now.toString(36)}-${Math.floor(Math.random() * 0xffff).toString(36)}`;
}
