import type { GameTheme, Question } from '@/shared/types';
import type { CloudQuestionBank } from '@/shared/utils/firebase';

export interface WorkingDeckRecord {
  theme: GameTheme;
  questions: Question[];
  lessonGoal: string;
  activeBankId?: string;
  activeBankName?: string;
  updatedAt: string;
}

const DB_NAME = 'SuperstarESL_Decks_DB';
const DB_VERSION = 1;
const DECKS_STORE = 'decks';
const WORKING_DECKS_STORE = 'workingDecks';
const IDB_TIMEOUT_MS = 3_000;

function withIdbTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${IDB_TIMEOUT_MS}ms`));
    }, IDB_TIMEOUT_MS);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function openDecksDB(): Promise<IDBDatabase> {
  return withIdbTimeout(
    new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        reject(new Error('IndexedDB is not supported in this environment'));
        return;
      }

      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(DECKS_STORE)) {
          db.createObjectStore(DECKS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(WORKING_DECKS_STORE)) {
          db.createObjectStore(WORKING_DECKS_STORE, { keyPath: 'theme' });
        }
      };

      request.onblocked = () => reject(new Error('IndexedDB open blocked'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Failed to open decks database'));
    }),
    'Opening IndexedDB decks database'
  );
}

export async function getAllIdbDecks(): Promise<CloudQuestionBank[]> {
  try {
    const db = await openDecksDB();
    return await withIdbTimeout(
      new Promise<CloudQuestionBank[]>((resolve, reject) => {
        const tx = db.transaction([DECKS_STORE], 'readonly');
        const store = tx.objectStore(DECKS_STORE);
        const req = store.getAll();
        req.onsuccess = () => {
          const results = Array.isArray(req.result) ? (req.result as CloudQuestionBank[]) : [];
          resolve(results);
        };
        req.onerror = () => reject(req.error || new Error('Failed to read decks from IndexedDB'));
      }),
      'Reading decks from IndexedDB'
    );
  } catch {
    return [];
  }
}

export async function putIdbDeck(deck: CloudQuestionBank): Promise<boolean> {
  try {
    const db = await openDecksDB();
    return await withIdbTimeout(
      new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([DECKS_STORE], 'readwrite');
        const store = tx.objectStore(DECKS_STORE);
        const req = store.put(deck);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error || new Error('Failed to save deck to IndexedDB'));
      }),
      'Saving deck to IndexedDB'
    );
  } catch {
    return false;
  }
}

export async function deleteIdbDeck(deckId: string): Promise<boolean> {
  try {
    const db = await openDecksDB();
    return await withIdbTimeout(
      new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([DECKS_STORE], 'readwrite');
        const store = tx.objectStore(DECKS_STORE);
        const req = store.delete(deckId);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error || new Error('Failed to delete deck from IndexedDB'));
      }),
      'Deleting deck from IndexedDB'
    );
  } catch {
    return false;
  }
}

export async function getIdbWorkingDeck(theme: GameTheme): Promise<WorkingDeckRecord | null> {
  try {
    const db = await openDecksDB();
    return await withIdbTimeout(
      new Promise<WorkingDeckRecord | null>((resolve, reject) => {
        const tx = db.transaction([WORKING_DECKS_STORE], 'readonly');
        const store = tx.objectStore(WORKING_DECKS_STORE);
        const req = store.get(theme);
        req.onsuccess = () => {
          const record = req.result as WorkingDeckRecord | undefined;
          if (record && Array.isArray(record.questions) && record.questions.length > 0) {
            resolve(record);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => reject(req.error || new Error('Failed to read working deck from IndexedDB'));
      }),
      'Reading working deck from IndexedDB'
    );
  } catch {
    return null;
  }
}

export async function putIdbWorkingDeck(record: WorkingDeckRecord): Promise<boolean> {
  try {
    const db = await openDecksDB();
    return await withIdbTimeout(
      new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([WORKING_DECKS_STORE], 'readwrite');
        const store = tx.objectStore(WORKING_DECKS_STORE);
        const req = store.put(record);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error || new Error('Failed to save working deck to IndexedDB'));
      }),
      'Saving working deck to IndexedDB'
    );
  } catch {
    return false;
  }
}

export async function deleteIdbWorkingDeck(theme: GameTheme): Promise<boolean> {
  try {
    const db = await openDecksDB();
    return await withIdbTimeout(
      new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction([WORKING_DECKS_STORE], 'readwrite');
        const store = tx.objectStore(WORKING_DECKS_STORE);
        const req = store.delete(theme);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error || new Error('Failed to delete working deck from IndexedDB'));
      }),
      'Deleting working deck from IndexedDB'
    );
  } catch {
    return false;
  }
}
