import { createStore, del, get, keys, set, getMany } from "idb-keyval";
import type { Order, Receipt } from "../core/types";
import { makeFlag } from "../core/cloudRecords";

/**
 * Storage interface. `localRepo` keeps everything in this browser (IndexedDB). When Firebase is
 * configured, main.tsx swaps in `firestoreRepo` (src/data/firestoreRepo.ts) behind the same interface.
 */
export interface Repo {
  listOrders(): Promise<Order[]>;
  getOrder(id: string): Promise<Order | undefined>;
  saveOrder(order: Order): Promise<void>;
  deleteOrder(id: string): Promise<void>;
  saveReceipt(receipt: Receipt): Promise<void>;
  getReceipt(id: string): Promise<Receipt | undefined>;
  /** The customer says something is not right. Only adds the flag; returns the flagged receipt. */
  flagReceipt(id: string, note: string): Promise<Receipt | undefined>;
}

export const localOrders = createStore("vouch-orders", "orders");
export const localReceipts = createStore("vouch-receipts", "receipts");

export const localRepo: Repo = {
  async listOrders() {
    const ids = (await keys(localOrders)) as string[];
    const all = (await getMany<Order | undefined>(ids, localOrders)).filter((o): o is Order => Boolean(o));
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  getOrder: (id) => get<Order>(id, localOrders),
  saveOrder: (order) => set(order.id, { ...order, updatedAt: Date.now() }, localOrders),
  deleteOrder: (id) => del(id, localOrders),
  saveReceipt: (r) => set(r.id, r, localReceipts),
  getReceipt: (id) => get<Receipt>(id, localReceipts),
  async flagReceipt(id, note) {
    const r = await get<Receipt>(id, localReceipts);
    const flagged = makeFlag(note);
    if (!r || !flagged || r.flagged) return r;
    const next = { ...r, flagged };
    await set(id, next, localReceipts);
    return next;
  },
};

let active: Repo = localRepo;
let ready: Promise<unknown> = Promise.resolve();

/**
 * Every call waits until the storage chosen at startup has loaded, so the Firestore code can be
 * split out of the first page load without an early read falling back to this browser's copy.
 */
const waiting: Repo = {
  listOrders: () => ready.then(() => active.listOrders()),
  getOrder: (id) => ready.then(() => active.getOrder(id)),
  saveOrder: (order) => ready.then(() => active.saveOrder(order)),
  deleteOrder: (id) => ready.then(() => active.deleteOrder(id)),
  saveReceipt: (r) => ready.then(() => active.saveReceipt(r)),
  getReceipt: (id) => ready.then(() => active.getReceipt(id)),
  flagReceipt: (id, note) => ready.then(() => active.flagReceipt(id, note)),
};

export function repo(): Repo {
  return waiting;
}

/** Use another storage, such as Firestore, once it has loaded. Calls made meanwhile wait for it. */
export function switchRepo(load: Promise<Repo>) {
  ready = load.then(
    (next) => {
      active = next;
    },
    () => {
      // Firestore failed to load: orders stay in this browser.
    },
  );
}

export function newId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const s = Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 14);
  return `${prefix}_${s}`;
}
