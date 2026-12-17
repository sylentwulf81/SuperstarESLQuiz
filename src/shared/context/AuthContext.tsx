import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth, loginWithGoogle, loginAnonymouslyUser, logoutUser, saveQuestionsToFirestore, loadQuestionsFromFirestore, saveQuestionBankToFirestore, listQuestionBanksFromFirestore, deleteQuestionBankFromFirestore, SavedQuestionSet, CloudQuestionBank } from '@/shared/utils/firebase';
import { Question, GameTheme } from '@/shared/types';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isLoggedIn: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: string | null;
  loginWithGoogle: () => Promise<void>;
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
    updatedAt?: string;
  }) => Promise<{ success: boolean; bank?: CloudQuestionBank; error?: string }>;
  listQuestionBanks: () => Promise<CloudQuestionBank[]>;
  deleteQuestionBank: (bankId: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const userRef = useRef<User | null>(user);
  userRef.current = user;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      userRef.current = currentUser;
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLoginGoogle = useCallback(async () => {
    try {
      setSyncStatus('syncing');
      await loginWithGoogle();
      setSyncStatus('synced');
    } catch (err) {
      console.error('Login error:', err);
      setSyncStatus('error');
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
    if (!currentUser) return false;
    setSyncStatus('syncing');
    try {
      const success = await saveQuestionsToFirestore(currentUser.uid, theme, questions, extras);
      if (success) {
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return true;
      }
      setSyncStatus('error');
      return false;
    } catch {
      setSyncStatus('error');
      return false;
    }
  }, []);

  const handleSaveBank = useCallback(async (
    bank: { id?: string; name: string; lessonGoal: string; questions: Question[]; folder?: string; description?: string; updatedAt?: string }
  ): Promise<{ success: boolean; bank?: CloudQuestionBank; error?: string }> => {
    const currentUser = userRef.current;
    if (!currentUser) return { success: false, error: 'Sign in to save sets to your Cloud Library' };
    setSyncStatus('syncing');
    try {
      const { saved, error } = await saveQuestionBankToFirestore(currentUser.uid, bank);
      if (saved) {
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return { success: true, bank: saved };
      }
      setSyncStatus('error');
      return { success: false, error: error || 'Could not save question bank' };
    } catch (err: any) {
      setSyncStatus('error');
      return { success: false, error: err?.message || 'Could not save question bank' };
    }
  }, []);

  const handleListBanks = useCallback(async (): Promise<CloudQuestionBank[]> => {
    const currentUser = userRef.current;
    if (!currentUser) return [];
    return listQuestionBanksFromFirestore(currentUser.uid);
  }, []);

  const handleDeleteBank = useCallback(async (bankId: string): Promise<boolean> => {
    const currentUser = userRef.current;
    if (!currentUser) return false;
    const success = await deleteQuestionBankFromFirestore(currentUser.uid, bankId);
    if (!success) setSyncStatus('error');
    return success;
  }, []);

  const handleLoadQuestions = useCallback(async (theme: GameTheme): Promise<SavedQuestionSet | null> => {
    const currentUser = userRef.current;
    if (!currentUser) return null;
    setSyncStatus('syncing');
    try {
      const deck = await loadQuestionsFromFirestore(currentUser.uid, theme);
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
      syncStatus,
      lastSyncedAt,
      loginWithGoogle: handleLoginGoogle,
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
      syncStatus,
      lastSyncedAt,
      handleLoginGoogle,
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
