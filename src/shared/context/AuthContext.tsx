import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { toast } from 'sonner';
import {
  auth,
  consumeGoogleRedirectToken,
  loginWithGoogle,
  loginAnonymouslyUser,
  logoutUser,
} from '@/shared/utils/firebase';
import {
  type SavedQuestionSet,
  type CloudQuestionBank,
  DRIVE_TOKEN_STORAGE_KEY,
  deleteQuestionBankFromDrive,
  getDriveFolderUrl,
  hasValidDriveToken,
  listQuestionBanksFromDrive,
  loadQuestionsFromDrive,
  onDriveAuthExpired,
  preloadGisScript,
  requestDriveTokenInteractive,
  saveQuestionBankToDrive,
  saveQuestionsToDrive,
} from '@/shared/utils/googleDrive';
import { DeckFormat, Question, GameTheme } from '@/shared/types';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isLoggedIn: boolean;
  driveConnected: boolean;
  driveFolderUrl: string | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: string | null;
  loginWithGoogle: () => Promise<void>;
  reconnectDrive: () => Promise<boolean>;
  loginAsGuest: () => Promise<void>;
  logout: () => Promise<void>;
  saveQuestionsCloud: (
    theme: GameTheme,
    questions: Question[],
    extras?: { lessonGoal?: string; updatedAt?: string; activeBankId?: string; activeBankName?: string }
  ) => Promise<boolean>;
  loadQuestionsCloud: (theme: GameTheme) => Promise<SavedQuestionSet | null>;
  saveQuestionBank: (bank: {
    id?: string;
    name: string;
    lessonGoal: string;
    questions: Question[];
    folder?: string;
    description?: string;
    format?: DeckFormat;
    updatedAt?: string;
  }) => Promise<{ success: boolean; bank?: CloudQuestionBank; error?: string }>;
  listQuestionBanks: () => Promise<CloudQuestionBank[]>;
  deleteQuestionBank: (bankId: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const isPopupCancelledError = (err: unknown): boolean => {
  const code = (err as { code?: string } | null)?.code;
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveFolderUrl, setDriveFolderUrl] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const userRef = useRef<User | null>(user);
  userRef.current = user;

  useEffect(() => {
    void consumeGoogleRedirectToken().then((res) => {
      if (res?.error) {
        toast.error('Google sign-in failed after redirect', {
          description: res.error,
          duration: 10000,
        });
      }
      const current = userRef.current;
      if (current && !current.isAnonymous && hasValidDriveToken(current.email)) {
        setDriveConnected(true);
        setDriveFolderUrl(getDriveFolderUrl(current.uid));
      }
    });

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      userRef.current = currentUser;
      setUser(currentUser);
      setLoading(false);

      if (!currentUser || currentUser.isAnonymous) {
        setDriveConnected(false);
        setDriveFolderUrl(null);
        return;
      }

      preloadGisScript();
      setDriveFolderUrl(getDriveFolderUrl(currentUser.uid));
      setDriveConnected(hasValidDriveToken(currentUser.email));
    });

    const unsubDriveExpired = onDriveAuthExpired(() => {
      setDriveConnected(false);
    });

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== DRIVE_TOKEN_STORAGE_KEY) return;
      const current = userRef.current;
      if (!current || current.isAnonymous) {
        setDriveConnected(false);
        return;
      }
      setDriveConnected(hasValidDriveToken(current.email));
      setDriveFolderUrl(getDriveFolderUrl(current.uid));
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      unsubAuth();
      unsubDriveExpired();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // The Drive pass lapses on a clock (about 55 minutes) with no event, so keep checking.
  // Sign-in itself is unaffected.
  useEffect(() => {
    if (!user || user.isAnonymous) return;
    const check = () => setDriveConnected(hasValidDriveToken(user.email));
    const interval = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [user]);

  const handleLoginGoogle = useCallback(async () => {
    try {
      setSyncStatus('syncing');
      const signedInUser = await loginWithGoogle();
      const target = signedInUser || userRef.current;
      if (target && !target.isAnonymous) {
        const connected = hasValidDriveToken(target.email);
        setDriveConnected(connected);
        setDriveFolderUrl(getDriveFolderUrl(target.uid));
        setSyncStatus(connected ? 'synced' : 'idle');
      } else {
        setSyncStatus('idle');
      }
    } catch (err: any) {
      if (isPopupCancelledError(err)) {
        setSyncStatus('idle');
        toast.info('Sign-in cancelled');
        return;
      }
      console.error('Login error:', err);
      const code = err?.code || '';
      toast.error('Google sign-in failed', {
        description: code ? `${code}: ${err?.message || 'Check console logs'}` : (err?.message || 'Check console logs'),
        duration: 10000,
      });
      setSyncStatus('error');
    }
  }, []);

  const handleReconnectDrive = useCallback(async (): Promise<boolean> => {
    try {
      setSyncStatus('syncing');
      const current = userRef.current;
      if (current && !current.isAnonymous) {
        const token = await requestDriveTokenInteractive(current.email);
        if (token) {
          setDriveConnected(true);
          setDriveFolderUrl(getDriveFolderUrl(current.uid));
          setSyncStatus('synced');
          return true;
        }
      }
      const signedInUser = await loginWithGoogle();
      const target = signedInUser || userRef.current;
      const connected = Boolean(target && !target.isAnonymous && hasValidDriveToken(target.email));
      setDriveConnected(connected);
      if (target) {
        setDriveFolderUrl(getDriveFolderUrl(target.uid));
      }
      setSyncStatus(connected ? 'synced' : 'idle');
      return connected;
    } catch (err: any) {
      if (isPopupCancelledError(err)) {
        setSyncStatus('idle');
        toast.info('Sign-in cancelled');
        return false;
      }
      console.error('Drive reconnect error:', err);
      const code = err?.code || '';
      toast.error('Google sign-in failed', {
        description: code ? `${code}: ${err?.message || 'Check console logs'}` : (err?.message || 'Check console logs'),
        duration: 10000,
      });
      setSyncStatus('error');
      return false;
    }
  }, []);

  const handleLoginGuest = useCallback(async () => {
    try {
      await loginAnonymouslyUser();
    } catch (err) {
      console.error('Guest login error:', err);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logoutUser();
      setDriveConnected(false);
      setDriveFolderUrl(null);
      setSyncStatus('idle');
      setLastSyncedAt(null);
    } catch (err) {
      console.error('Logout error:', err);
    }
  }, []);

  const handleSaveQuestions = useCallback(async (
    theme: GameTheme,
    questions: Question[],
    extras?: { lessonGoal?: string; updatedAt?: string; activeBankId?: string; activeBankName?: string }
  ): Promise<boolean> => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.isAnonymous) return false;
    setSyncStatus('syncing');
    try {
      const success = await saveQuestionsToDrive(
        currentUser.uid,
        theme,
        questions,
        extras,
        currentUser.email
      );
      if (success) {
        setDriveConnected(true);
        setDriveFolderUrl(getDriveFolderUrl(currentUser.uid));
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return true;
      }
      setDriveConnected(hasValidDriveToken(currentUser.email));
      setSyncStatus('error');
      return false;
    } catch {
      setDriveConnected(hasValidDriveToken(currentUser.email));
      setSyncStatus('error');
      return false;
    }
  }, []);

  const handleSaveBank = useCallback(async (
    bank: { id?: string; name: string; lessonGoal: string; questions: Question[]; folder?: string; description?: string; format?: DeckFormat; updatedAt?: string }
  ): Promise<{ success: boolean; bank?: CloudQuestionBank; error?: string }> => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.isAnonymous) {
      return { success: false, error: 'Sign in with Google Drive to save sets to your Drive.' };
    }
    setSyncStatus('syncing');
    try {
      const { saved, error } = await saveQuestionBankToDrive(currentUser.uid, bank, currentUser.email);
      if (saved) {
        setDriveConnected(true);
        setDriveFolderUrl(getDriveFolderUrl(currentUser.uid));
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return { success: true, bank: saved };
      }
      setDriveConnected(hasValidDriveToken(currentUser.email));
      setSyncStatus('error');
      return { success: false, error: error || 'Could not save question deck to Google Drive' };
    } catch (err: any) {
      setDriveConnected(hasValidDriveToken(currentUser.email));
      setSyncStatus('error');
      return { success: false, error: err?.message || 'Could not save question deck to Google Drive' };
    }
  }, []);

  const handleListBanks = useCallback(async (): Promise<CloudQuestionBank[]> => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.isAnonymous) return [];
    const banks = await listQuestionBanksFromDrive(currentUser.uid, currentUser.email);
    setDriveConnected(hasValidDriveToken(currentUser.email));
    setDriveFolderUrl(getDriveFolderUrl(currentUser.uid));
    return banks;
  }, []);

  const handleDeleteBank = useCallback(async (bankId: string): Promise<boolean> => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.isAnonymous) return false;
    const success = await deleteQuestionBankFromDrive(currentUser.uid, bankId, currentUser.email);
    if (!success) setSyncStatus('error');
    return success;
  }, []);

  const handleLoadQuestions = useCallback(async (theme: GameTheme): Promise<SavedQuestionSet | null> => {
    const currentUser = userRef.current;
    if (!currentUser || currentUser.isAnonymous) return null;
    setSyncStatus('syncing');
    try {
      const deck = await loadQuestionsFromDrive(currentUser.uid, theme, currentUser.email);
      setDriveConnected(hasValidDriveToken(currentUser.email));
      setDriveFolderUrl(getDriveFolderUrl(currentUser.uid));
      if (deck) {
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return deck;
      }
      setSyncStatus('idle');
      return null;
    } catch {
      setSyncStatus('error');
      return null;
    }
  }, []);

  const isLoggedIn = Boolean(user && !user.isAnonymous);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      loading,
      isLoggedIn,
      driveConnected,
      driveFolderUrl,
      syncStatus,
      lastSyncedAt,
      loginWithGoogle: handleLoginGoogle,
      reconnectDrive: handleReconnectDrive,
      loginAsGuest: handleLoginGuest,
      logout: handleLogout,
      saveQuestionsCloud: handleSaveQuestions,
      loadQuestionsCloud: handleLoadQuestions,
      saveQuestionBank: handleSaveBank,
      listQuestionBanks: handleListBanks,
      deleteQuestionBank: handleDeleteBank,
    }),
    [
      user,
      loading,
      isLoggedIn,
      driveConnected,
      driveFolderUrl,
      syncStatus,
      lastSyncedAt,
      handleLoginGoogle,
      handleReconnectDrive,
      handleLoginGuest,
      handleLogout,
      handleSaveQuestions,
      handleLoadQuestions,
      handleSaveBank,
      handleListBanks,
      handleDeleteBank,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
