import { describe, expect, it } from "vitest";
import { friendlyError } from "./errors";

describe("friendlyError", () => {
  it("turns a quota error into a plain sentence", () => {
    const raw = new Error('AI: Error fetching from https://firebasevertexai.googleapis.com [429 ] You exceeded your current quota, please check your plan {"@type": "QuotaFailure"}');
    expect(friendlyError(raw)).toBe("Gemini in the cloud is busy right now. Vouch tries again in a moment.");
  });

  it("explains a dropped connection", () => {
    expect(friendlyError(new TypeError("Failed to fetch"))).toMatch(/connection dropped/);
  });

  it("keeps other messages short", () => {
    const long = "x".repeat(400);
    expect(friendlyError(long).length).toBeLessThanOrEqual(160);
  });
});
