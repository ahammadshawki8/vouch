import type { Order, Receipt, Source } from "./types";

/**
 * What Vouch stores in Firestore. Pure functions, no SDK.
 *
 * Orders: everything except the sources. The chat, screenshots, product photos and voice notes stay
 * in this browser (IndexedDB): they are personal, and a single photo can exceed Firestore's 1 MiB
 * document limit. They go to the cloud only once, to the compiler, to build the checks.
 *
 * Receipts: public by unguessable id. Items and verdicts, the sealed photo, the time and an optional
 * customer flag. Never the chat, names or phone numbers. firestore.rules enforces the same key list.
 */

export type CloudOrder = Omit<Order, "sources"> & { ownerId: string };

export const RECEIPT_KEYS = ["id", "orderId", "ownerId", "sealedAt", "photo", "items", "flagged"] as const;
export type CloudReceipt = Receipt & { ownerId: string };

/** Longest customer note on a flag. firestore.rules enforces the same limit. */
export const MAX_FLAG_NOTE = 500;

export function toCloudOrder(order: Order, ownerId: string, now = Date.now()): CloudOrder {
  const { sources: _sources, ...rest } = order;
  return { ...rest, ownerId, updatedAt: now };
}

/** Back to an app order. Sources come from this browser; another browser has none. */
export function fromCloudOrder(doc: CloudOrder, sources: Source[] | undefined): Order {
  const { ownerId: _owner, ...rest } = doc;
  return { ...rest, sources: sources ?? [] };
}

/** Only the allowed receipt fields, item by item, so nothing extra can ride along. */
export function toCloudReceipt(r: Receipt, ownerId: string): CloudReceipt {
  return {
    id: r.id,
    orderId: r.orderId,
    ownerId,
    sealedAt: r.sealedAt,
    photo: r.photo,
    items: r.items.map((it) => ({ label: it.label, verdict: it.verdict, checkedBy: it.checkedBy })),
    ...(r.flagged ? { flagged: r.flagged } : {}),
  };
}

export function fromCloudReceipt(doc: CloudReceipt): Receipt {
  const { ownerId: _owner, ...rest } = doc;
  return rest;
}

/** A customer flag: trimmed note, capped length. Returns null for an empty note. */
export function makeFlag(note: string, now = Date.now()): { at: number; note: string } | null {
  const text = note.trim().slice(0, MAX_FLAG_NOTE);
  return text ? { at: now, note: text } : null;
}

/**
 * Which local orders to upload when a browser first signs in: those the cloud does not have, or
 * has an older copy of.
 */
export function ordersToUpload(local: Order[], cloudUpdatedAt: Map<string, number>): Order[] {
  return local.filter((o) => {
    const remote = cloudUpdatedAt.get(o.id);
    return remote === undefined || remote < o.updatedAt;
  });
}
