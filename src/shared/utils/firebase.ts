import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
  signInAnonymously
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  deleteDoc,
  collection,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import { GameTheme, Question } from '@/shared/types';
import { THEME_UI } from '@/shared/themeMeta';

export interface SavedQuestionSet {
  questions: Question[];
  lessonGoal?: string;
  updatedAt?: string;
  activeBankId?: string;
  activeBankName?: string;
}

export interface CloudQuestionBank {
  id: string;
  name: string;
  lessonGoal: string;
  questions: Question[];
  updatedAt: string;
  /** Library folder name; empty or missing means unfiled. */
  folder?: string;
  /** Optional short note shown on the deck card. */
  description?: string;
}

// Initialize Firebase App
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Initialize Auth
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

// Initialize Firestore with configured database ID & auto-detected long-polling fallback
const firestoreDbId = firebaseConfig.firestoreDatabaseId || '(default)';
export const db = (() => {
  try {
    return initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, firestoreDbId);
  } catch {
    return getFirestore(app, firestoreDbId);
  }
})();

const FIRESTORE_TIMEOUT_MS = 8_000;
const CLOUD_WRITE_COOLDOWN_MS = 5 * 60 * 1000;

let cloudWritesPausedUntil = 0;
let cloudPauseMessage = '';

function isQuotaOrTimeoutError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 'resource-exhausted') return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /resource-exhausted|quota|timed out|offline/i.test(msg);
}

function tripCloudWriteBreaker(err: unknown): void {
  const code = (err as { code?: unknown } | null)?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  cloudWritesPausedUntil = Date.now() + CLOUD_WRITE_COOLDOWN_MS;
  cloudPauseMessage =
    code === 'resource-exhausted' || /resource-exhausted|quota/i.test(msg)
      ? 'Cloud daily write quota reached — saved on this device. Cloud sync will resume automatically after the daily reset.'
      : 'Cloud sync temporarily unreachable — saved on this device.';
}

export function isCloudWritePaused(): boolean {
  return Date.now() < cloudWritesPausedUntil;
}

export function resetCloudWriteCooldown(): void {
  cloudWritesPausedUntil = 0;
  cloudPauseMessage = '';
}

function withTimeout<T>(promise: Promise<T>, label: string, ms = FIRESTORE_TIMEOUT_MS): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(new Error(`${label}: browser is offline.`));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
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

// Connection test on boot as required by guidelines
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client appears offline. Check network connection.');
      return false;
    }
    // Document might not exist, but connection to server succeeded
    return true;
  }
}

// Trigger connection check
testConnection().catch(() => {});

/**
 * Sign in with Google (with popup and redirect fallback)
 */
export async function loginWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    await syncUserProfile(result.user);
    return result.user;
  } catch (error: any) {
    console.warn('Popup login failed or blocked, attempting redirect fallback...', error);
    try {
      await signInWithRedirect(auth, googleProvider);
      return null;
    } catch (redirectErr) {
      console.error('Google Sign In failed:', redirectErr);
      throw redirectErr;
    }
  }
}

/**
 * Optional guest / anonymous sign-in for seamless cloud sync without Google account
 */
export async function loginAnonymouslyUser(): Promise<User> {
  const cred = await signInAnonymously(auth);
  await syncUserProfile(cred.user);
  return cred.user;
}

/**
 * Sign out of Firebase
 */
export async function logoutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

/**
 * Update user document in Firestore on login
 */
async function syncUserProfile(user: User) {
  if (!user || user.isAnonymous) return;
  try {
    const userRef = doc(db, 'users', user.uid);
    await setDoc(
      userRef,
      {
        id: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'Mario Party Host',
        photoURL: user.photoURL || '',
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not sync user profile to firestore:', err);
  }
}

/**
 * Save custom question deck to Firestore for this user
 */
export async function saveQuestionsToFirestore(
  userId: string,
  theme: string,
  questions: Question[],
  extras?: { lessonGoal?: string; updatedAt?: string; activeBankId?: string; activeBankName?: string }
): Promise<boolean> {
  if (!userId) return false;
  if (isCloudWritePaused()) return false;
  try {
    const questionsData = JSON.stringify(questions);
    const approximateBytes = new Blob([questionsData]).size;
    if (approximateBytes > 950_000) {
      console.warn(
        `Question deck for ${theme} is ${(approximateBytes / 1024 / 1024).toFixed(2)} MB, exceeding Firestore's 1 MB document limit.`
      );
      return false;
    }
    const deckRef = doc(db, 'users', userId, 'questionSets', theme);
    await withTimeout(
      setDoc(
        deckRef,
        {
          id: theme,
          userId: userId,
          title: THEME_UI[(theme as GameTheme)]?.firebaseTitle || `${theme} Custom Questions`,
          theme,
          questionsData,
          updatedAt: extras?.updatedAt || new Date().toISOString(),
          ...(extras?.lessonGoal !== undefined ? { lessonGoal: extras.lessonGoal } : {}),
          ...(extras?.activeBankId !== undefined ? { activeBankId: extras.activeBankId } : {}),
          ...(extras?.activeBankName !== undefined ? { activeBankName: extras.activeBankName } : {}),
        },
        { merge: true }
      ),
      'Saving questions to Firestore'
    );
    return true;
  } catch (err) {
    if (isQuotaOrTimeoutError(err)) {
      tripCloudWriteBreaker(err);
    }
    console.error('Failed to save questions to Firestore:', err);
    return false;
  }
}

/**
 * Load saved custom questions from Firestore for this user
 */
export async function loadQuestionsFromFirestore(
  userId: string,
  theme: string
): Promise<SavedQuestionSet | null> {
  if (!userId) return null;
  try {
    const deckRef = doc(db, 'users', userId, 'questionSets', theme);
    const snap = await withTimeout(getDoc(deckRef), 'Loading questions from Firestore');
    if (snap.exists()) {
      const data = snap.data();
      if (data.questionsData) {
        const parsed = JSON.parse(data.questionsData);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            questions: parsed,
            lessonGoal: typeof data.lessonGoal === 'string' ? data.lessonGoal : undefined,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
            activeBankId:
              typeof data.activeBankId === 'string' && data.activeBankId.trim()
                ? data.activeBankId
                : undefined,
            activeBankName:
              typeof data.activeBankName === 'string' && data.activeBankName.trim()
                ? data.activeBankName
                : undefined,
          };
        }
      }
    }
    return null;
  } catch (err) {
    console.error('Failed to load questions from Firestore:', err);
    return null;
  }
}

function newBankId(): string {
  return `lib${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export interface SaveBankResult {
  saved: CloudQuestionBank | null;
  error?: string;
}

/**
 * Save or update a named question bank to this user's cloud library.
 */
export async function saveQuestionBankToFirestore(
  userId: string,
  bank: { id?: string; name: string; lessonGoal: string; questions: Question[]; folder?: string; description?: string; updatedAt?: string }
): Promise<SaveBankResult> {
  if (!userId) {
    return { saved: null, error: 'User is not signed in' };
  }
  if (isCloudWritePaused()) {
    return { saved: null, error: cloudPauseMessage };
  }
  const name = bank.name.trim().slice(0, 40);
  if (!name) {
    return { saved: null, error: 'Set name cannot be empty' };
  }
  if (!Array.isArray(bank.questions) || bank.questions.length === 0) {
    return { saved: null, error: 'No questions provided to save' };
  }
  const id = bank.id?.trim() || newBankId();
  const saved: CloudQuestionBank = {
    id,
    name,
    lessonGoal: bank.lessonGoal.trim(),
    questions: bank.questions,
    updatedAt: bank.updatedAt || new Date().toISOString(),
    ...(bank.folder !== undefined ? { folder: bank.folder } : {}),
    ...(bank.description !== undefined ? { description: bank.description } : {}),
  };

  const questionsData = JSON.stringify(saved.questions);
  const approximateBytes = new Blob([questionsData]).size;
  if (approximateBytes > 950_000) {
    return {
      saved: null,
      error: `Question set is ${(approximateBytes / 1024 / 1024).toFixed(1)} MB, which exceeds Firestore's 1 MB document limit. Try compressing or removing question images.`,
    };
  }

  try {
    await withTimeout(
      setDoc(
        doc(db, 'users', userId, 'questionSets', id),
        {
          id,
          userId,
          kind: 'library',
          name: saved.name,
          title: saved.name,
          theme: 'universal',
          lessonGoal: saved.lessonGoal,
          questionsData,
          updatedAt: saved.updatedAt,
          // Only written when given, so saving a deck's questions keeps its folder
          ...(bank.folder !== undefined ? { folder: bank.folder } : {}),
          ...(bank.description !== undefined ? { description: bank.description } : {}),
        },
        { merge: true }
      ),
      'Saving question deck to Firestore'
    );
    return { saved };
  } catch (err: any) {
    console.error('Failed to save question bank:', err);
    if (isQuotaOrTimeoutError(err)) {
      tripCloudWriteBreaker(err);
      return {
        saved: null,
        error: cloudPauseMessage,
      };
    }
    return {
      saved: null,
      error: err?.message || 'Could not save question bank to Firestore.',
    };
  }
}

export async function listQuestionBanksFromFirestore(userId: string): Promise<CloudQuestionBank[]> {
  if (!userId) return [];
  try {
    const snap = await withTimeout(
      getDocs(collection(db, 'users', userId, 'questionSets')),
      'Listing question decks from Firestore'
    );
    const banks: CloudQuestionBank[] = [];
    snap.forEach(item => {
      const data = item.data();
      if (data.kind !== 'library') return;
      if (typeof data.questionsData !== 'string' || typeof data.name !== 'string') return;
      try {
        const parsed = JSON.parse(data.questionsData);
        if (!Array.isArray(parsed) || parsed.length === 0) return;
        banks.push({
          id: item.id,
          name: data.name,
          lessonGoal: typeof data.lessonGoal === 'string' ? data.lessonGoal : '',
          questions: parsed,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
          folder: typeof data.folder === 'string' ? data.folder : undefined,
          description: typeof data.description === 'string' ? data.description : undefined,
        });
      } catch {
        // skip a corrupt bank
      }
    });
    banks.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    return banks;
  } catch (err) {
    console.error('Failed to list question banks:', err);
    return [];
  }
}

export async function deleteQuestionBankFromFirestore(userId: string, bankId: string): Promise<boolean> {
  if (!userId || !bankId) return false;
  try {
    await withTimeout(
      deleteDoc(doc(db, 'users', userId, 'questionSets', bankId)),
      'Deleting question deck from Firestore'
    );
    return true;
  } catch (err) {
    console.error('Failed to delete question bank:', err);
    return false;
  }
}
