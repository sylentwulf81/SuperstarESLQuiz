import { useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/shared/context/AuthContext';

const TOAST_ID = 'drive-backup-paused';
/** Sign-in and page load report "not connected" for a moment before the Drive pass arrives. */
const SETTLE_MS = 2500;

/**
 * Tells a signed-in teacher that Google Drive backup has paused, with a one-click fix.
 * Only mount as visible on host screens: it must never cover a running activity on the projector.
 */
export function DrivePausedNotice({ visible }: { visible: boolean }) {
  const { loading, isLoggedIn, driveConnected, reconnectDrive } = useAuth();
  const paused = visible && !loading && isLoggedIn && !driveConnected;

  useEffect(() => {
    if (!paused) return;
    const timer = setTimeout(() => {
      toast.warning('Drive backup paused', {
        id: TOAST_ID,
        description: 'You’re still signed in. New changes are saved on this device only until you reconnect.',
        duration: Infinity,
        action: { label: 'Reconnect', onClick: () => void reconnectDrive() },
      });
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      toast.dismiss(TOAST_ID);
    };
  }, [paused, reconnectDrive]);

  return null;
}
