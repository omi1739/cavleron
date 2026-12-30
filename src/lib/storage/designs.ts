/**
 * Local design storage (IndexedDB).
 *
 * Designs stay on the user's device. Data is not encrypted by the application,
 * so the UI tells users not to save sensitive information on a shared device.
 * Every read goes through the strict parser in `validate.ts`.
 */
import { ToolError, toToolError } from "../errors";
import { COVER_LIMITS, type CoverDesign } from "../cover/design";
import { parseCoverDesign } from "../cover/validate";

const DB_NAME = "student-toolkit";
const DB_VERSION = 1;
const STORE = "designs";

interface StoredDesign {
  id: string;
  updatedAt: number;
  data: CoverDesign;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(
        new ToolError(
          "no-storage",
          "This browser does not offer local storage (IndexedDB), so designs cannot be saved here. You can still export a design file.",
        ),
      );
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(toToolError(error, "Saved designs could not be opened on this device."));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(mapStorageError(request.error));
    request.onblocked = () =>
      reject(
        new ToolError(
          "storage-blocked",
          "Another tab is using the design storage. Close the other Student Toolkit tabs and try again.",
        ),
      );
  });
}

function mapStorageError(error: unknown): Error {
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return new ToolError(
      "quota",
      "Your browser ran out of storage space. Delete a saved design, or free up device storage, and try again.",
    );
  }
  return toToolError(error, "Saved designs could not be read from this device.");
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(mapStorageError(request.error));
  });
}

/** List saved designs (most recently updated first). Invalid records are skipped. */
export async function listSavedDesigns(): Promise<CoverDesign[]> {
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, "readonly");
    const store = transaction.objectStore(STORE);
    const rows = await requestToPromise(store.getAll() as IDBRequest<StoredDesign[]>);
    const designs: CoverDesign[] = [];
    for (const row of rows) {
      const parsed = parseCoverDesign(row?.data);
      if (parsed.ok) designs.push(parsed.design);
    }
    return designs.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (error) {
    throw mapStorageError(error);
  } finally {
    db.close();
  }
}

/** Save (create or replace) a design. Enforces the saved-design limit. */
export async function saveDesign(design: CoverDesign): Promise<void> {
  const db = await openDb();
  try {
    const parsed = parseCoverDesign(design);
    if (!parsed.ok) throw new ToolError("invalid-design", parsed.error);
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    const count = await requestToPromise(store.count());
    const existing = await requestToPromise(store.get(parsed.design.id) as IDBRequest<StoredDesign | undefined>);
    if (!existing && count >= COVER_LIMITS.savedDesigns) {
      throw new ToolError(
        "storage-full",
        `Up to ${COVER_LIMITS.savedDesigns} designs can be saved on this device. Delete an older design and try again.`,
      );
    }
    const record: StoredDesign = { id: parsed.design.id, updatedAt: parsed.design.updatedAt, data: parsed.design };
    await requestToPromise(store.put(record));
  } catch (error) {
    throw mapStorageError(error);
  } finally {
    db.close();
  }
}

export async function deleteDesign(id: string): Promise<void> {
  const db = await openDb();
  try {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    await requestToPromise(store.delete(id));
  } catch (error) {
    throw mapStorageError(error);
  } finally {
    db.close();
  }
}
