/** The few storage operations the server needs. Values are JSON. */

export interface SetOptions {
  /** Forget the value after this many seconds. */
  ttlSeconds?: number;
  /** Write only if the key doesn't exist yet. */
  onlyIfNew?: boolean;
}

export interface Store {
  get<T>(key: string): Promise<T | null>;
  /** Returns false only when `onlyIfNew` was set and the key already existed. */
  set(key: string, value: unknown, options?: SetOptions): Promise<boolean>;
  delete(...keys: string[]): Promise<void>;
  /** Adds to a whole-number counter and returns the new total. It expires `ttlSeconds` after its first use. */
  increment(key: string, by: number, ttlSeconds: number): Promise<number>;
  addToSet(key: string, member: string): Promise<void>;
  removeFromSet(key: string, member: string): Promise<void>;
  members(key: string): Promise<string[]>;
}
