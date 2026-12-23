const DRAFT_FILE = "editah-web-draft.json";
const IDB_NAME = "editah-web-companion";
const IDB_STORE = "drafts";

export interface DraftSaveResult {
  backend: "opfs" | "indexeddb" | "none";
  ok: boolean;
  message: string;
}

export async function saveDraftLocally(jsonText: string): Promise<DraftSaveResult> {
  // Priority 1: OPFS
  try {
    if (navigator.storage && typeof navigator.storage.getDirectory === "function") {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(DRAFT_FILE, { create: true });
      const writable = await handle.createWritable();
      await writable.write(jsonText);
      await writable.close();
      return { backend: "opfs", ok: true, message: "Draft disimpan ke OPFS lokal browser." };
    }
  } catch {
    // Fall back to IndexedDB
  }

  // Priority 2: IndexedDB
  try {
    if (typeof indexedDB !== "undefined") {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put(jsonText, DRAFT_FILE);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
        req.onerror = () => reject(req.error);
      });
      return { backend: "indexeddb", ok: true, message: "Draft disimpan ke IndexedDB browser." };
    }
  } catch {
    // Blocked (e.g., strict private mode)
  }

  return {
    backend: "none",
    ok: false,
    message: "Penyimpanan lokal browser tidak tersedia atau penuh. Unduh file .editah untuk menyimpan.",
  };
}

export async function loadDraftLocally(): Promise<{ jsonText: string | null; backend: "opfs" | "indexeddb" | "none" }> {
  try {
    if (navigator.storage && typeof navigator.storage.getDirectory === "function") {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(DRAFT_FILE);
      const file = await handle.getFile();
      return { jsonText: await file.text(), backend: "opfs" };
    }
  } catch {
    // Try IndexedDB next
  }

  try {
    if (typeof indexedDB !== "undefined") {
      const val = await new Promise<string | null>((resolve, reject) => {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, "readonly");
          const getReq = tx.objectStore(IDB_STORE).get(DRAFT_FILE);
          getReq.onsuccess = () => {
            db.close();
            resolve(typeof getReq.result === "string" ? getReq.result : null);
          };
          getReq.onerror = () => {
            db.close();
            reject(getReq.error);
          };
        };
        req.onerror = () => reject(req.error);
      });
      if (val) return { jsonText: val, backend: "indexeddb" };
    }
  } catch {
    // Ignore
  }

  return { jsonText: null, backend: "none" };
}
