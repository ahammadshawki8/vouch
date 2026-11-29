import { describe, expect, it } from "vitest";
import {
  MAX_FLAG_NOTE,
  RECEIPT_KEYS,
  fromCloudOrder,
  fromCloudReceipt,
  makeFlag,
  ordersToUpload,
  toCloudOrder,
  toCloudReceipt,
} from "./cloudRecords";
import { notebookSuite } from "./fixtures";
import type { Order, Receipt } from "./types";

const order: Order = {
  id: "ord_1",
  title: "Maya, stationery gift",
  createdAt: 1,
  updatedAt: 2,
  status: "vouched",
  receiptId: "vch_1",
  suite: notebookSuite(),
  sources: [
    { id: "S1", kind: "text", name: "Pasted chat", mimeType: "text/plain", data: "Maya: +1 555 0100, make it green" },
    { id: "S2", kind: "product", name: "green.jpg", mimeType: "image/jpeg", data: "AAAA" },
  ],
};

const receipt: Receipt = {
  id: "vch_1",
  orderId: "ord_1",
  sealedAt: 5,
  photo: "BBBB",
  items: [{ label: "Green notebook", verdict: "PASS", checkedBy: "CLOUD" }],
};

describe("cloud orders", () => {
  it("never store the chat or photos", () => {
    const doc = toCloudOrder(order, "uid_a", 9);
    expect("sources" in doc).toBe(false);
    expect(JSON.stringify(doc)).not.toContain("555");
    expect(doc.ownerId).toBe("uid_a");
    expect(doc.updatedAt).toBe(9);
    expect(doc.suite?.tests.length).toBe(5);
  });

  it("come back with the sources kept in this browser, or none", () => {
    const doc = toCloudOrder(order, "uid_a", 9);
    expect(fromCloudOrder(doc, order.sources).sources).toHaveLength(2);
    const elsewhere = fromCloudOrder(doc, undefined);
    expect(elsewhere.sources).toEqual([]);
    expect("ownerId" in elsewhere).toBe(false);
  });
});

describe("cloud receipts", () => {
  it("carry only the allowed fields", () => {
    const extra = { ...receipt, chat: "secret", items: [{ ...receipt.items[0], phone: "555" }] } as unknown as Receipt;
    const doc = toCloudReceipt(extra, "uid_a");
    expect(Object.keys(doc).every((k) => (RECEIPT_KEYS as readonly string[]).includes(k))).toBe(true);
    expect(JSON.stringify(doc)).not.toContain("secret");
    expect(JSON.stringify(doc)).not.toContain("555");
  });

  it("keep a flag and round-trip without the owner", () => {
    const flagged = { ...receipt, flagged: { at: 7, note: "Blue, not green" } };
    const back = fromCloudReceipt(toCloudReceipt(flagged, "uid_a"));
    expect(back).toEqual(flagged);
  });
});

describe("customer flags", () => {
  it("trim, cap and reject empty notes", () => {
    expect(makeFlag("  wrong color  ", 3)).toEqual({ at: 3, note: "wrong color" });
    expect(makeFlag("   ")).toBeNull();
    expect(makeFlag("x".repeat(MAX_FLAG_NOTE + 50))!.note).toHaveLength(MAX_FLAG_NOTE);
  });
});

describe("first sign-in upload", () => {
  it("uploads orders the cloud lacks or has an older copy of", () => {
    const a = { ...order, id: "a", updatedAt: 10 };
    const b = { ...order, id: "b", updatedAt: 10 };
    const c = { ...order, id: "c", updatedAt: 10 };
    const cloud = new Map([
      ["b", 5],
      ["c", 10],
    ]);
    expect(ordersToUpload([a, b, c], cloud).map((o) => o.id)).toEqual(["a", "b"]);
  });
});
