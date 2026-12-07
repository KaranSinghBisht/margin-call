/** The few storage operations the server needs. Values are JSON. */

export interface SetOptions {
  /** Forget the value after this many seconds. */
  ttlSeconds?: number;
  /** Write only if the key doesn't exist yet. */
  onlyIfNew?: boolean;
}

/** Several writes that happen together, and only if nothing they were based on has changed. */
export interface Change {
  /** What each key must still hold. Null means it must not exist. */
  expect: readonly (readonly [key: string, value: unknown])[];
  /** With a number of seconds if it should be forgotten by itself. */
  set?: readonly (readonly [key: string, value: unknown, ttlSeconds?: number])[];
  remove?: readonly string[];
  join?: readonly (readonly [set: string, member: string])[];
  leave?: readonly (readonly [set: string, member: string])[];
}

export interface Store {
  get<T>(key: string): Promise<T | null>;
  /** Several values at once, in the order of their keys. */
  getMany(keys: readonly string[]): Promise<unknown[]>;
  /** Returns false only when `onlyIfNew` kept it from writing. */
  set(key: string, value: unknown, options?: SetOptions): Promise<boolean>;
  delete(...keys: string[]): Promise<void>;
  /** Makes the whole change at once, or returns false and leaves everything as it was. */
  commit(change: Change): Promise<boolean>;
  /** Adds to a whole-number counter and returns the new total. It expires `ttlSeconds` after its first use. */
  increment(key: string, by: number, ttlSeconds: number): Promise<number>;
  addToSet(key: string, member: string): Promise<void>;
  removeFromSet(key: string, member: string): Promise<void>;
  members(key: string): Promise<string[]>;
}
