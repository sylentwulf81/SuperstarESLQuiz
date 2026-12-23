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

const POPUP_REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
]);

/**
 * Capture an OAuth Drive access token if the user just returned from a redirect sign-in.
 */
export async function consumeGoogleRedirectToken(): Promise<{ error?: string }> {
  try {
    const result = await getRedirectResult(auth);
    if (!result) {
      return {};
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setDriveAccessToken(credential.accessToken, result.user.email);
    }
    return {};
  } catch (err: any) {
    const code = err?.code || 'unknown';
    const message = err?.message || String(err);
    return { error: `${code}: ${message}` };
  }
}

/**
 * Sign in with Google (requests Google Drive `drive.file` scope for deck sync)
 */
export async function loginWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setDriveAccessToken(credential.accessToken, result.user.email);
    }
    return result.user;
  } catch (error: any) {
    const code = error?.code || 'unknown';

    if (!POPUP_REDIRECT_FALLBACK_CODES.has(code)) {
      throw error;
    }

    await signInWithRedirect(auth, googleProvider);
    return null;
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
