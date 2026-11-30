import { useEffect, useRef, useState } from "react";
import { resolveGameAssetUrl } from "../../engine/assetResolver";
import { soundEngine } from "../../engine/audioManager";

interface IntroCinematicProps {
  onComplete: () => void;
}

const LOCAL_INTRO_VIDEO = "/GAME_ASSETS/UI/INTRO/vanguard_codm_intro.mp4";

export function IntroCinematic({ onComplete }: IntroCinematicProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoSrc, setVideoSrc] = useState<string>(() =>
    resolveGameAssetUrl(LOCAL_INTRO_VIDEO)
  );
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  const finish = () => {
    if (fadingOut) return;
    setFadingOut(true);
    window.setTimeout(onComplete, 380);
  };

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    vid.play().catch(() => {
      // Browser blocked autoplay even muted; allow click or fallback timer
    });

    const timer = window.setInterval(() => {
      if (vid.duration && Number.isFinite(vid.duration)) {
        setProgress(Math.min(100, (vid.currentTime / vid.duration) * 100));
      }
    }, 80);

    // Safety guard so intro never hangs even if video codec stalls
    const safety = window.setTimeout(finish, 8500);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(safety);
    };
  }, []);

  const toggleSound = () => {
    soundEngine.unlock();
    const vid = videoRef.current;
    if (vid) {
      vid.muted = false;
      vid.volume = 0.85;
      vid.play().catch(() => {});
    }
    setMuted(false);
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#05070c] flex flex-col items-center justify-center transition-opacity duration-300 ${
        fadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <video
        ref={videoRef}
        src={videoSrc}
        autoPlay
        muted={muted}
        playsInline
        preload="auto"
        onEnded={finish}
        onError={() => {
          if (videoSrc !== LOCAL_INTRO_VIDEO) {
            setVideoSrc(LOCAL_INTRO_VIDEO);
          } else {
            finish();
          }
        }}
        className="w-full h-full object-cover"
      />

      {/* Cinematic Letterbox & Tactical Story Overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between px-5">
        <div className="font-mono-tech text-[11px] tracking-[0.25em] text-amber-400">
          TRANSMISSION CRYPTÉE // OPÉRATION IRON DAWN
        </div>
        <div className="font-mono-tech text-[11px] text-slate-400">
          VANGUARD STRIKE ENGINE
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex flex-col gap-3">
        <div className="max-w-2xl">
          <div className="text-xs font-mono-tech text-sky-300 uppercase tracking-widest">
            Briefing Tactique
          </div>
          <p className="text-sm sm:text-base text-slate-200 mt-0.5">
            2029 — Les corridors industriels et portuaires sont tombés. Escouade Vanguard déployée : éliminez les forces hostiles et survivez à la zone IA.
          </p>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 h-1 bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-100"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {muted && (
              <button
                type="button"
                onClick={toggleSound}
                className="tactical-panel px-3 py-2 text-xs font-display tracking-wider text-amber-300 border-amber-400/60 cursor-pointer"
              >
                ACTIVER LE SON
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                finish();
              }}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs tracking-wider cursor-pointer"
            >
              PASSER L&apos;INTRO →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
