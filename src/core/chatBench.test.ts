import { describe, expect, it } from "vitest";
import { expectedKey, headNoun, scoreChat, summarizeChats, testKey, type ChatCase } from "./chatBench";
import { notebookSuite } from "./fixtures";
import type { Test } from "./types";

const t = (p: Partial<Test>): Test => ({
  id: "t",
  type: "PRESENCE",
  label: "",
  item: "",
  evidence: "",
  probes: [],
  oracle: "DEVICE",
  ...p,
});

describe("keys", () => {
  it("compare items by their last word, singular", () => {
    expect(headNoun("A5 notebook")).toBe("notebook");
    expect(headNoun("black pens")).toBe("pen");
    expect(headNoun("Thank-you cards")).toBe("card");
    expect(headNoun("boxes")).toBe("box");
    expect(headNoun("glass")).toBe("glass");
  });

  it("treat PRESENCE and ATTRIBUTE with a colour as the same check", () => {
    const a = t({ type: "ATTRIBUTE", label: "Green notebook", item: "notebook", attribute: { name: "color", value: "green" } });
    const p = t({ type: "PRESENCE", label: "Green notebook", item: "notebook" });
    expect(testKey(a)).toBe("HAS|notebook|green");
    expect(testKey(p)).toBe("HAS|notebook|green");
    expect(expectedKey({ kind: "HAS", item: "notebook", value: "green" })).toBe("HAS|notebook|green");
  });

  it("key absences, counts, hand checks and grey", () => {
    expect(testKey(t({ type: "ABSENCE", label: "Blue notebook", item: "notebook" }))).toBe("NOT|notebook|blue");
    expect(testKey(t({ type: "COUNT", label: "Two black pens", item: "pen", expectedCount: 2 }))).toBe("COUNT|pen|2");
    expect(testKey(t({ type: "COUNT", label: "One gray mug", item: "mug", expectedCount: 1 }))).toBe("HAS|mug|grey");
    expect(testKey(t({ type: "ATTESTATION", label: "Gift note", item: "gift note" }))).toBe("HAND|note");
    expect(testKey(t({ type: "ATTRIBUTE", label: "Golden earrings", item: "earrings", attribute: { name: "color", value: "golden" } }))).toBe("HAS|earring|gold");
  });
});

describe("scoreChat", () => {
  const c: ChatCase = {
    id: "c1",
    language: "Banglish",
    chat: "",
    expected: [
      { kind: "HAS", item: "notebook", value: "green" },
      { kind: "NOT", item: "notebook", value: "blue" },
      { kind: "COUNT", item: "pen", count: 2 },
      { kind: "HAS", item: "highlighter", value: "yellow" },
      { kind: "HAND", item: "note" },
    ],
  };

  it("finds an exact match on the reference suite", () => {
    const s = scoreChat(c, notebookSuite());
    expect(s).toMatchObject({ exact: true, found: 5, expected: 5, extra: [], missing: [], changesCaught: true, sellerFixes: 0 });
  });

  it("does not count a 'has pens' check as extra next to the expected count", () => {
    const suite = notebookSuite();
    suite.tests.push(t({ id: "t9", type: "PRESENCE", label: "Black pens", item: "pen" }));
    expect(scoreChat(c, suite).exact).toBe(true);
  });

  it("reports a missed change and the fixes the seller would make", () => {
    const suite = notebookSuite();
    suite.tests = suite.tests.filter((x) => x.type !== "ABSENCE");
    suite.tests.push(t({ id: "t9", type: "PRESENCE", label: "Ruler", item: "ruler" }));
    const s = scoreChat(c, suite);
    expect(s.exact).toBe(false);
    expect(s.changesCaught).toBe(false);
    expect(s.missing).toEqual(["NOT|notebook|blue"]);
    expect(s.extra).toEqual(["HAS|ruler|"]);
    expect(s.sellerFixes).toBe(2);
  });

  it("summarizes over chats and languages", () => {
    const good = scoreChat(c, notebookSuite());
    const bad = { ...good, id: "c2", language: "English", exact: false, found: 4, extra: ["HAS|ruler|"], missing: ["x"], changesCaught: false, sellerFixes: 2 };
    const sum = summarizeChats([good, bad]);
    expect(sum.exactMatchRate).toBe(0.5);
    expect(sum.recall).toBe(9 / 10);
    expect(sum.precision).toBe(9 / 10);
    expect(sum.changesCaughtRate).toBe(0.5);
    expect(sum.sellerFixesPerChat).toBe(1);
    expect(sum.byLanguage).toEqual({ Banglish: { chats: 1, exact: 1 }, English: { chats: 1, exact: 0 } });
  });
});
