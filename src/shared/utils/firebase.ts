import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  type User,
  signInAnonymously,
} from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  DRIVE_SCOPE,
  clearDriveAccessToken,
  setDriveAccessToken,
  type SavedQuestionSet,
  type CloudQuestionBank,
  type SaveBankResult,
} from './googleDrive';

export type { SavedQuestionSet, CloudQuestionBank, SaveBankResult };

// Initialize Firebase App (Auth only; decks are stored locally + in user's Google Drive)
// On production Vercel host, use same-origin authDomain so signInWithRedirect works
// without third-party storage partitioning blocking the hidden auth iframe.
const SAME_ORIGIN_AUTH_HOSTS = new Set(['altgamehub.vercel.app']);
const effectiveAuthDomain =
  typeof window !== 'undefined' && SAME_ORIGIN_AUTH_HOSTS.has(window.location.host)
    ? window.location.host
    : firebaseConfig.authDomain;

const app = !getApps().length
  ? initializeApp({ ...firebaseConfig, authDomain: effectiveAuthDomain })
  : getApp();

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(DRIVE_SCOPE);
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const AUTH_DEBUG_LOG_KEY = 'superstar_auth_debug_log_v1';

const POPUP_REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
]);

export interface AuthDebugEntry {
  at: string;
  stage: string;
  origin: string;
  code?: string;
  message?: string;
  detail?: string;
}

function recordAuthLog(entry: Omit<AuthDebugEntry, 'at' | 'origin'>): void {
  const full: AuthDebugEntry = {
    at: new Date().toISOString(),
    origin: typeof window !== 'undefined' ? window.location.origin : 'unknown',
    ...entry,
  };
  try {
    const existing = JSON.parse(localStorage.getItem(AUTH_DEBUG_LOG_KEY) || '[]');
    const next = Array.isArray(existing) ? [...existing.slice(-9), full] : [full];
    localStorage.setItem(AUTH_DEBUG_LOG_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  const tag = `[SuperstarAuth:${full.stage}]`;
  if (full.code || full.message) {
    console.error(tag, full);
  } else {
    console.info(tag, full);
  }
}

export function getAuthDebugLog(): AuthDebugEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(AUTH_DEBUG_LOG_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Capture an OAuth Drive access token if the user just returned from a redirect sign-in.
 */
export async function consumeGoogleRedirectToken(): Promise<{ error?: string }> {
  try {
    const result = await getRedirectResult(auth);
    if (!result) {
      const prior = getAuthDebugLog();
      if (prior.length > 0) {
        console.info('[SuperstarAuth:history] Previous auth logs (survived reload):', prior);
      }
      return {};
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setDriveAccessToken(credential.accessToken, result.user.email);
    }
    recordAuthLog({
      stage: 'redirect_success',
      detail: `email=${result.user.email ?? 'none'} hasDriveToken=${Boolean(credential?.accessToken)}`,
    });
    return {};
  } catch (err: any) {
    const code = err?.code || 'unknown';
    const message = err?.message || String(err);
    recordAuthLog({ stage: 'redirect_error', code, message });
    return { error: `${code}: ${message}` };
  }
}

/**
 * Sign in with Google (requests Google Drive `drive.file` scope for deck sync)
 */
export async function loginWithGoogle(): Promise<User | null> {
  recordAuthLog({ stage: 'popup_start', detail: 'Calling signInWithPopup' });
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setDriveAccessToken(credential.accessToken, result.user.email);
    }
    recordAuthLog({
      stage: 'popup_success',
      detail: `email=${result.user.email ?? 'none'} hasDriveToken=${Boolean(credential?.accessToken)}`,
    });
    return result.user;
  } catch (error: any) {
    const code = error?.code || 'unknown';
    const message = error?.message || String(error);
    recordAuthLog({ stage: 'popup_error', code, message });

    if (!POPUP_REDIRECT_FALLBACK_CODES.has(code)) {
      throw error;
    }

    recordAuthLog({
      stage: 'redirect_fallback',
      detail: `Popup blocked/unsupported (${code}); falling back to signInWithRedirect`,
    });
    try {
      await signInWithRedirect(auth, googleProvider);
      return null;
    } catch (redirectErr: any) {
      recordAuthLog({
        stage: 'redirect_start_error',
        code: redirectErr?.code || 'unknown',
        message: redirectErr?.message || String(redirectErr),
      });
      throw redirectErr;
    }
  }
}

/**
 * Optional guest / anonymous sign-in
 */
export async function loginAnonymouslyUser(): Promise<User> {
  const cred = await signInAnonymously(auth);
  return cred.user;
}

/**
 * Sign out of Firebase and clear any cached Google Drive OAuth token
 */
export async function logoutUser(): Promise<void> {
  clearDriveAccessToken();
  await firebaseSignOut(auth);
}
