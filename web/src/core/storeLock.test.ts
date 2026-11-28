import { describe, expect, it } from "vitest";
import { acquireStoreLock } from "./storeLock";

function fakeLocks() {
  const held = new Set<string>();
  const locks = {
    request: ((name: string, _options: { ifAvailable?: boolean }, callback: (lock: unknown) => unknown) => {
      if (held.has(name)) return Promise.resolve(callback(null));
      held.add(name);
      return new Promise(() => {}).then(() => callback({ name }));
    }) as unknown as LockManager["request"],
  };
  return { locks, held };
}

describe("storeLock", () => {
  it("T12-A1 the first tab gets the lock and keeps it", async () => {
    const { locks, held } = fakeLocks();
    await expect(acquireStoreLock(locks, "books")).resolves.toBe(true);
    expect(held.has("books")).toBe(true);
  });

  it("T12-A1 a second tab does not get the lock while the first holds it", async () => {
    const { locks } = fakeLocks();
    await acquireStoreLock(locks, "books");
    await expect(acquireStoreLock(locks, "books")).resolves.toBe(false);
  });

  it("T12-A1 the lock is requested with the store name and ifAvailable", async () => {
    const calls: { name: string; options: unknown }[] = [];
    const locks = {
      request: ((name: string, options: unknown, callback: (lock: unknown) => unknown) => {
        calls.push({ name, options });
        return Promise.resolve(callback(null));
      }) as unknown as LockManager["request"],
    };
    await acquireStoreLock(locks, "books");
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe("books");
    expect(calls[0].options).toMatchObject({ ifAvailable: true });
  });
});
