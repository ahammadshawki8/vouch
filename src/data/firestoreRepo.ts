import { getAuth, onAuthStateChanged, signInAnonymously } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
  type Firestore,
  type Query,
} from "firebase/firestore";
import { createStore, del, get, getMany, keys, set } from "idb-keyval";
import type { Order, Receipt, Source } from "../core/types";
import {
  fromCloudOrder,
  fromCloudReceipt,
  makeFlag,
  ordersToUpload,
  toCloudOrder,
  toCloudReceipt,
  type CloudOrder,
  type CloudReceipt,
} from "../core/cloudRecords";
import { getFirebaseApp } from "../firebase/app";
import { fastRead } from "./fastRead";
import { localOrders, localReceipts, localRepo, type Repo } from "./repo";

/**
 * Firestore behind the Repo interface.
 *
 * - Sellers sign in anonymously; every order carries their uid as ownerId.
 * - Offline persistence is on. Writes land in the cache at once and sync when the backend can be
 *   reached; they are not awaited on the server, so sealing a parcel offline never waits for the
 *   network. Reads give the server SERVER_WAIT_MS, then use the cache (see fastRead.ts).
 * - Sources (chat, photos, voice notes) stay in this browser in their own IndexedDB store.
 * - Receipts are public by unguessable id; a customer may only add a flag (see firestore.rules).
 * - If this browser cannot sign in (first visit while offline), the call falls back to localRepo,
 *   and those orders are uploaded on the next successful sign-in.
 */

const ORDERS = "orders";
const RECEIPTS = "receipts";
const localSources = createStore("vouch-sources", "sources");

let db: Firestore | null = null;
/** The app's Firestore instance, with offline persistence. Exported for dev tools and the benchmark. */
export function firestore(): Firestore {
  if (!db) {
    db = initializeFirestore(getFirebaseApp(), {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
  }
  return db;
}

let seller: Promise<string> | null = null;
/** The seller's uid, signing in anonymously the first time. Rejects when that is impossible. */
export function sellerId(): Promise<string> {
  if (!seller) {
    seller = new Promise<string>((resolve, reject) => {
      const auth = getAuth(getFirebaseApp());
      const stop = onAuthStateChanged(auth, (user) => {
        stop();
        if (user) resolve(user.uid);
        else signInAnonymously(auth).then((c) => resolve(c.user.uid), reject);
      });
    }).then(
      (uid) => {
        // In the background: sign-in must not wait on the network.
        uploadLocal(uid).catch((e) => console.warn("[vouch] local orders were not uploaded:", e));
        return uid;
      },
      (e) => {
        seller = null; // try again on the next call
        throw e;
      },
    );
  }
  return seller;
}

async function owner(): Promise<string | null> {
  try {
    return await sellerId();
  } catch (e) {
    console.warn("[vouch] not signed in, using this browser only:", e);
    return null;
  }
}

/** Start a write and let it sync in the background. Errors (for example a rules denial) are logged. */
function background(write: Promise<unknown>, what: string) {
  write.catch((e) => console.warn(`[vouch] ${what} did not sync:`, e));
}

const myOrders = (uid: string) => query(collection(firestore(), ORDERS), where("ownerId", "==", uid));
const readDoc = (ref: DocumentReference) => fastRead(() => getDoc(ref), () => getDocFromCache(ref));
const readQuery = (q: Query) => fastRead(() => getDocs(q), () => getDocsFromCache(q));

function isDenied(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "permission-denied";
}

/** Orders and receipts saved in this browser before sign-in (or before Firestore) go up once. */
async function uploadLocal(uid: string) {
  const ids = (await keys(localOrders)) as string[];
  if (ids.length === 0) return;
  const local = (await getMany<Order | undefined>(ids, localOrders)).filter((o): o is Order => Boolean(o));
  const snap = await readQuery(myOrders(uid));
  const cloud = new Map(snap.docs.map((d) => [d.id, (d.data() as CloudOrder).updatedAt]));
  for (const o of ordersToUpload(local, cloud)) {
    await set(o.id, o.sources, localSources);
    background(setDoc(doc(firestore(), ORDERS, o.id), toCloudOrder(o, uid, o.updatedAt)), `order ${o.id}`);
    if (o.receiptId) {
      const r = await get<Receipt>(o.receiptId, localReceipts);
      if (r) background(setDoc(doc(firestore(), RECEIPTS, r.id), toCloudReceipt(r, uid)), `receipt ${r.id}`);
    }
  }
  for (const id of ids) await del(id, localOrders);
}

export const firestoreRepo: Repo = {
  async listOrders() {
    const uid = await owner();
    if (!uid) return localRepo.listOrders();
    try {
      const snap = await readQuery(myOrders(uid));
      // The list never needs the sources.
      return snap.docs
        .map((d) => fromCloudOrder(d.data() as CloudOrder, []))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (e) {
      console.warn("[vouch] order list read failed, showing this browser's orders:", e);
      return localRepo.listOrders();
    }
  },

  async getOrder(id) {
    const uid = await owner();
    if (!uid) return localRepo.getOrder(id);
    try {
      const snap = await readDoc(doc(firestore(), ORDERS, id));
      if (!snap.exists()) return localRepo.getOrder(id);
      return fromCloudOrder(snap.data() as CloudOrder, await get<Source[]>(id, localSources));
    } catch (e) {
      // Not ours, or offline and never cached.
      if (isDenied(e)) return undefined;
      return localRepo.getOrder(id);
    }
  },

  async saveOrder(order) {
    const uid = await owner();
    if (!uid) return localRepo.saveOrder(order);
    await set(order.id, order.sources, localSources);
    background(setDoc(doc(firestore(), ORDERS, order.id), toCloudOrder(order, uid)), `order ${order.id}`);
  },

  async deleteOrder(id) {
    const uid = await owner();
    await del(id, localSources);
    await localRepo.deleteOrder(id);
    if (uid) background(deleteDoc(doc(firestore(), ORDERS, id)), `delete ${id}`);
  },

  async saveReceipt(receipt) {
    const uid = await owner();
    if (!uid) return localRepo.saveReceipt(receipt);
    background(setDoc(doc(firestore(), RECEIPTS, receipt.id), toCloudReceipt(receipt, uid)), `receipt ${receipt.id}`);
  },

  /** Public: the customer opens this on any device, signed in or not. */
  async getReceipt(id) {
    try {
      const snap = await readDoc(doc(firestore(), RECEIPTS, id));
      if (snap.exists()) return fromCloudReceipt(snap.data() as CloudReceipt);
    } catch (e) {
      if (!isDenied(e)) console.warn("[vouch] receipt read failed:", e);
    }
    return localRepo.getReceipt(id);
  },

  async flagReceipt(id, note) {
    const flagged = makeFlag(note);
    if (!flagged) return firestoreRepo.getReceipt(id);
    const snap = await readDoc(doc(firestore(), RECEIPTS, id)).catch(() => null);
    // Only in this browser (sealed before sign-in): flag it here.
    if (!snap?.exists()) return localRepo.flagReceipt(id, note);
    const current = fromCloudReceipt(snap.data() as CloudReceipt);
    if (current.flagged) return current;
    background(updateDoc(doc(firestore(), RECEIPTS, id), { flagged }), `flag on ${id}`);
    return { ...current, flagged };
  },
};
