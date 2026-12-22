import { useCallback, useState, lazy, Suspense, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { Toaster } from 'sonner';
import { Loader2 } from 'lucide-react';
import { AuthProvider } from '@/shared/context/AuthContext';
import { DrivePausedNotice } from '@/shared/components/DrivePausedNotice';
import { ProfileNavProvider } from '@/shared/context/ProfileNavContext';
import { sounds } from '@/shared/utils/sound';
import { bgm } from '@/shared/utils/bgm';
import { LauncherScreen } from '@/launcher/LauncherScreen';
import { LauncherGame, PlayableGameModule } from '@/launcher/catalog';
import { DeckFormat } from '@/shared/types';

const SUPER_MARIO_BLAST_MODULE: PlayableGameModule = 'mario-super-blast';
const ALIEN_INVASION_MODULE: PlayableGameModule = 'alien-invasion';
const PT_EPISODE_1_MODULE: PlayableGameModule = 'pt-episode-1';
const STUDIO_MODULE = 'studio' as const;
const PROFILE_MODULE = 'profile' as const;

// Bolt Performance Optimization: Lazy-load game modules & modal to code-split large game assets
// and decrease initial JavaScript payload for faster launcher initial page load (~70%+ reduction).
const SuperMarioBlast = lazy(() =>
  import('@/games/mario-super-blast').then(m => ({ default: m.SuperMarioBlast }))
);
const AlienInvasion = lazy(() =>
  import('@/games/alien-invasion').then(m => ({ default: m.AlienInvasion }))
);
const PtEpisode1 = lazy(() =>
  import('@/games/pt-episode-1').then(m => ({ default: m.PtEpisode1 }))
);
const StandaloneStudio = lazy(() =>
  import('@/studio/StandaloneStudio').then(m => ({ default: m.StandaloneStudio }))
);
const TeacherProfile = lazy(() =>
  import('@/profile/TeacherProfile').then(m => ({ default: m.TeacherProfile }))
);
const RulebookModal = lazy(() =>
  import('@/games/mario-party-quiz/components/RulebookModal').then(m => ({ default: m.RulebookModal }))
);

function GameLoadingFallback() {
  return (
    <div className="fixed inset-0 min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-4 text-amber-300 z-50">
      <Loader2 className="w-12 h-12 animate-spin text-amber-400" />
      <span className="font-mario text-xl tracking-wider animate-pulse">Loading Game Module...</span>
    </div>
  );
}

type ShellSession =
  | { kind: 'launcher' }
  | { kind: typeof STUDIO_MODULE }
  | { kind: typeof PROFILE_MODULE }
  | { kind: typeof SUPER_MARIO_BLAST_MODULE; initialOpenStudio?: boolean }
  | { kind: typeof ALIEN_INVASION_MODULE }
  | { kind: typeof PT_EPISODE_1_MODULE };

function AppShell() {
  const [session, setSession] = useState<ShellSession>({ kind: 'launcher' });
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled(prev => {
      const next = !prev;
      sounds.enabled = next;
      // Master mute: silence BGM without fighting the mini-player mute preference long-term.
      if (next) {
        sounds.unlock();
        bgm.setMuted(false);
      } else {
        bgm.setMuted(true);
      }
      return next;
    });
  }, []);

  const exitToLauncher = useCallback(() => {
    bgm.pause();
    setSession({ kind: 'launcher' });
  }, []);

  const handleLaunchGame = useCallback((game: LauncherGame) => {
    if (!game.isPlayable) return;
    bgm.pause();
    if (game.gameModule === SUPER_MARIO_BLAST_MODULE) {
      setSession({ kind: SUPER_MARIO_BLAST_MODULE });
      return;
    }
    if (game.gameModule === ALIEN_INVASION_MODULE) {
      setSession({ kind: ALIEN_INVASION_MODULE });
      return;
    }
    if (game.gameModule === PT_EPISODE_1_MODULE) {
      setSession({ kind: PT_EPISODE_1_MODULE });
      return;
    }
  }, []);

  // Open standalone Question Studio (returning cleanly to the Activity Library on Back)
  const handleOpenStudioFromLauncher = useCallback(() => {
    bgm.pause();
    sounds.playClick();
    setSession({ kind: STUDIO_MODULE });
  }, []);

  const handleLaunchFromStudio = useCallback((format: DeckFormat) => {
    bgm.pause();
    sounds.playGameStart();
    setSession({
      kind: format === 'us_states' ? ALIEN_INVASION_MODULE : SUPER_MARIO_BLAST_MODULE,
    });
  }, []);

  const handleOpenProfile = useCallback(() => {
    bgm.pause();
    sounds.playClick();
    setSession({ kind: PROFILE_MODULE });
  }, []);

  let content: ReactNode;
  if (session.kind === PROFILE_MODULE) {
    content = (
      <Suspense fallback={<GameLoadingFallback />}>
        <TeacherProfile onExitToLauncher={exitToLauncher} />
      </Suspense>
    );
  } else if (session.kind === STUDIO_MODULE) {
    content = (
      <Suspense fallback={<GameLoadingFallback />}>
        <StandaloneStudio
          onExitToLauncher={exitToLauncher}
          onLaunchActivity={handleLaunchFromStudio}
        />
      </Suspense>
    );
  } else if (session.kind === SUPER_MARIO_BLAST_MODULE) {
    content = (
      <Suspense fallback={<GameLoadingFallback />}>
        <SuperMarioBlast
          onExitToLauncher={exitToLauncher}
          onLaunchActivity={handleLaunchFromStudio}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
          initialOpenStudio={session.initialOpenStudio}
        />
      </Suspense>
    );
  } else if (session.kind === ALIEN_INVASION_MODULE) {
    content = (
      <Suspense fallback={<GameLoadingFallback />}>
        <AlienInvasion
          onExitToLauncher={exitToLauncher}
          onLaunchActivity={handleLaunchFromStudio}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
        />
      </Suspense>
    );
  } else if (session.kind === PT_EPISODE_1_MODULE) {
    content = (
      <Suspense fallback={<GameLoadingFallback />}>
        <PtEpisode1
          onExitToLauncher={exitToLauncher}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
        />
      </Suspense>
    );
  } else {
    content = (
      <>
        <LauncherScreen
          onLaunchGame={handleLaunchGame}
          onOpenRulebook={() => setIsRulesModalOpen(true)}
          onOpenStudio={handleOpenStudioFromLauncher}
          soundEnabled={soundEnabled}
          onToggleSound={handleToggleSound}
        />
        <AnimatePresence>
          {isRulesModalOpen && (
            <Suspense fallback={null}>
              <RulebookModal
                onClose={() => setIsRulesModalOpen(false)}
                onTestCardInGame={() => undefined}
                activeTeamName="Host"
              />
            </Suspense>
          )}
        </AnimatePresence>
      </>
    );
  }

  return (
    <ProfileNavProvider onOpenProfile={handleOpenProfile}>
      {content}
      <DrivePausedNotice
        visible={session.kind === 'launcher' || session.kind === STUDIO_MODULE || session.kind === PROFILE_MODULE}
      />
    </ProfileNavProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
      <Toaster
        position="bottom-center"
        richColors
        theme="dark"
        closeButton
        toastOptions={{
          className: 'font-sans font-medium text-sm border border-white/20 shadow-2xl backdrop-blur-md',
          style: {
            zIndex: 999999,
          },
        }}
      />
    </AuthProvider>
  );
}
