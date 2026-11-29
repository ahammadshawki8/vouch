import { describe, expect, it } from "vitest";
import { fastRead } from "./fastRead";

const after = <T>(ms: number, value: T) => () => new Promise<T>((r) => setTimeout(() => r(value), ms));
const failAfter = (ms: number, msg: string) => () =>
  new Promise<never>((_, j) => setTimeout(() => j(new Error(msg)), ms));

describe("fastRead", () => {
  it("uses the server when it answers in time", async () => {
    expect(await fastRead(after(5, "server"), after(0, "cache"), 50)).toBe("server");
  });

  it("uses the cache when the server is slow", async () => {
    const t = Date.now();
    expect(await fastRead(after(500, "server"), after(0, "cache"), 30)).toBe("cache");
    expect(Date.now() - t).toBeLessThan(300);
  });

  it("uses the cache when the server fails", async () => {
    expect(await fastRead(failAfter(5, "offline"), after(0, "cache"), 50)).toBe("cache");
  });

  it("waits for a slow server when nothing is cached", async () => {
    expect(await fastRead(after(80, "server"), failAfter(0, "not cached"), 20)).toBe("server");
  });

  it("reports the server error when it failed and nothing is cached", async () => {
    await expect(fastRead(failAfter(5, "denied"), failAfter(0, "not cached"), 50)).rejects.toThrow("denied");
  });
});
