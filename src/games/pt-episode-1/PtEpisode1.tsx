import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';

interface PtEpisode1Props {
  onExitToLauncher: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

export function PtEpisode1({ onExitToLauncher }: PtEpisode1Props) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const focusFrame = () => {
      try {
        iframe.contentWindow?.focus();
      } catch {
        // Ignore cross-origin focus errors
      }
    };
    iframe.addEventListener('load', focusFrame);
    focusFrame();
    return () => {
      iframe.removeEventListener('load', focusFrame);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 bg-black overflow-hidden">
      <iframe
        ref={iframeRef}
        src="/games/pt-episode-1/index.html"
        title="P.T. — Episode 1"
        className="w-full h-full border-0 block bg-black"
        allow="autoplay; fullscreen"
        allowFullScreen
      />

      <button
        type="button"
        onClick={onExitToLauncher}
        title="Return to Activity Hub"
        className="fixed top-3 right-3 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 border border-white/20 text-white/85 text-xs font-medium backdrop-blur-md shadow-lg opacity-30 hover:opacity-100 focus-visible:opacity-100 hover:bg-black/90 hover:border-red-400/60 hover:text-white transition-all cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Hub</span>
      </button>
    </div>
  );
}
