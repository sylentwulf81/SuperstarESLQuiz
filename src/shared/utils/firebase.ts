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
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(DRIVE_SCOPE);
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

/**
 * Capture an OAuth Drive access token if the user just returned from a redirect sign-in.
 */
export async function consumeGoogleRedirectToken(): Promise<void> {
  try {
    const result = await getRedirectResult(auth);
    if (!result) return;
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setDriveAccessToken(credential.accessToken, result.user.email);
    }
  } catch (err) {
    console.warn('Redirect sign-in token check failed:', err);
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
