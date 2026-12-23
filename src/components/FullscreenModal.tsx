import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Download,
  Sparkles,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  Share2,
  Check,
  Heart,
  Play,
  Pause,
  Eye,
  EyeOff,
  MessageSquare,
} from 'lucide-react';
import { Wallpaper } from '../types.ts';
import { LockScreenOverlay } from './LockScreenOverlay.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { uploadWallpaperToGoogleDrive } from '../lib/firestore.ts';

interface FullscreenModalProps {
  wallpapers: Wallpaper[];
  currentIndex: number;
  isOpen: boolean;
  autoStartSlideshow?: boolean;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
  onRemix: (wallpaper: Wallpaper) => void;
  onOpen3DStudio?: (wallpaper: Wallpaper) => void;
  onShareToChat?: (wallpaper: Wallpaper) => void;
  favoriteIds?: Set<string>;
  onToggleFavorite?: (wallpaper: Wallpaper) => void;
}

const SLIDE_DURATIONS = [3000, 5000, 8000] as const;

export const FullscreenModal: React.FC<FullscreenModalProps> = ({
  wallpapers,
  currentIndex,
  isOpen,
  autoStartSlideshow = false,
  onClose,
  onSelectIndex,
  onRemix,
  onOpen3DStudio,
  onShareToChat,
  favoriteIds,
  onToggleFavorite,
}) => {
  const { user, accessToken, signInWithGoogle } = useAuth();

  const [showLockScreen, setShowLockScreen] = useState<boolean>(!autoStartSlideshow);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);
  const [shareSuccess, setShareSuccess] = useState<boolean>(false);

  // Slideshow state
  const [isSlideshowPlaying, setIsSlideshowPlaying] = useState<boolean>(autoStartSlideshow);
  const [slideDuration, setSlideDuration] = useState<number>(5000);
  const [slideProgress, setSlideProgress] = useState<number>(0);
  const [hideChrome, setHideChrome] = useState<boolean>(false);
  const progressStartRef = useRef<number>(Date.now());

  // Live Video Animation State (gemini-omni-1.2-flash)
  const [isAnimatingVideo, setIsAnimatingVideo] = useState<boolean>(false);
  const [liveVideoUrl, setLiveVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  // Ambient Soundtrack State (lyria-3-clip-preview)
  const [isGeneratingMusic, setIsGeneratingMusic] = useState<boolean>(false);
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [isPlayingMusic, setIsPlayingMusic] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Google Drive Upload State (inline confirmation instead of window.confirm)
  const [isSavingDrive, setIsSavingDrive] = useState<boolean>(false);
  const [driveSuccess, setDriveSuccess] = useState<boolean>(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [pendingDriveConfirm, setPendingDriveConfirm] = useState<boolean>(false);

  const hasMultiple = Boolean(wallpapers && wallpapers.length > 1);

  // Reset slideshow state when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      setIsSlideshowPlaying(Boolean(autoStartSlideshow && wallpapers.length > 1));
      setShowLockScreen(!autoStartSlideshow);
      setHideChrome(false);
      setSlideProgress(0);
      progressStartRef.current = Date.now();
      setPendingDriveConfirm(false);
      setDriveError(null);
      setVideoError(null);
    } else {
      setIsSlideshowPlaying(false);
      setLiveVideoUrl(null);
    }
  }, [isOpen, autoStartSlideshow, wallpapers.length]);

  const goToNext = useCallback(() => {
    if (!wallpapers || wallpapers.length === 0) return;
    const next = (currentIndex + 1) % wallpapers.length;
    onSelectIndex(next);
    setSlideProgress(0);
    progressStartRef.current = Date.now();
  }, [currentIndex, wallpapers, onSelectIndex]);

  const goToPrev = useCallback(() => {
    if (!wallpapers || wallpapers.length === 0) return;
    const prev = (currentIndex - 1 + wallpapers.length) % wallpapers.length;
    onSelectIndex(prev);
    setSlideProgress(0);
    progressStartRef.current = Date.now();
  }, [currentIndex, wallpapers, onSelectIndex]);

  // Auto-playing slideshow timer & smooth progress bar
  useEffect(() => {
    if (!isOpen || !isSlideshowPlaying || !hasMultiple || liveVideoUrl) {
      return;
    }

    progressStartRef.current = Date.now();
    setSlideProgress(0);

    const tickInterval = window.setInterval(() => {
      const elapsed = Date.now() - progressStartRef.current;
      const pct = Math.min(100, (elapsed / slideDuration) * 100);
      setSlideProgress(pct);

      if (elapsed >= slideDuration) {
        progressStartRef.current = Date.now();
        setSlideProgress(0);
        onSelectIndex((currentIndex + 1) % wallpapers.length);
      }
    }, 50);

    return () => window.clearInterval(tickInterval);
  }, [isOpen, isSlideshowPlaying, hasMultiple, liveVideoUrl, slideDuration, currentIndex, wallpapers.length, onSelectIndex]);

  // Keyboard shortcuts: Space (play/pause), ArrowLeft/ArrowRight, Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && hasMultiple) {
        goToNext();
      } else if (e.key === 'ArrowLeft' && hasMultiple) {
        goToPrev();
      } else if (e.key === ' ' && hasMultiple) {
        e.preventDefault();
        setIsSlideshowPlaying((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, hasMultiple, goToNext, goToPrev, onClose]);

  if (!isOpen || !wallpapers || wallpapers.length === 0) return null;

  const currentWallpaper = wallpapers[currentIndex] || wallpapers[0];

  const fallbackCopyToClipboard = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(
          `VibePaper Phone Wallpaper: "${currentWallpaper.prompt}" - ${window.location.href}`
        );
      }
      setShareSuccess(true);
      setTimeout(() => setShareSuccess(false), 2500);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
    }
  };

  const handleShare = async () => {
    const title = 'VibePaper Phone Wallpaper';
    const text = `Check out this AI-generated phone wallpaper: "${currentWallpaper.prompt}" (${currentWallpaper.aspectRatio})`;
    const url = window.location.href;

    if (navigator.share) {
      try {
        let sharedFile: File | null = null;
        if (currentWallpaper.imageUrl.startsWith('data:image/')) {
          try {
            const res = await fetch(currentWallpaper.imageUrl);
            const blob = await res.blob();
            const file = new File([blob], 'vibepaper.png', { type: blob.type || 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              sharedFile = file;
            }
          } catch (e) {
            console.warn('Could not prepare image file for sharing:', e);
          }
        }

        if (sharedFile) {
          await navigator.share({
            title,
            text,
            files: [sharedFile],
          });
        } else {
          await navigator.share({
            title,
            text: `${text}\n${url}`,
            url,
          });
        }

        setShareSuccess(true);
        setTimeout(() => setShareSuccess(false), 2500);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.warn('Share error, falling back to clipboard:', err);
          fallbackCopyToClipboard();
        }
      }
    } else {
      fallbackCopyToClipboard();
    }
  };

  const handleAnimateVideo = async () => {
    setIsSlideshowPlaying(false);
    setIsAnimatingVideo(true);
    setVideoError(null);
    try {
      const response = await fetch('/api/animate-wallpaper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: currentWallpaper.prompt,
          imageUrl: currentWallpaper.imageUrl,
          aspectRatio: currentWallpaper.aspectRatio === '16:9' ? '16:9' : '9:16',
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to animate wallpaper into video');
      }
      setLiveVideoUrl(data.videoUrl);
    } catch (err: any) {
      console.error('Animation error:', err);
      setVideoError(err.message || 'Video generation failed');
    } finally {
      setIsAnimatingVideo(false);
    }
  };

  const handleSaveToDriveClick = async () => {
    setDriveError(null);
    if (!user || !accessToken) {
      await signInWithGoogle();
      return;
    }
    setPendingDriveConfirm(true);
  };

  const handleConfirmDriveUpload = async () => {
    if (!accessToken) return;
    setIsSavingDrive(true);
    setDriveError(null);
    try {
      await uploadWallpaperToGoogleDrive(accessToken, currentWallpaper);
      setDriveSuccess(true);
      setPendingDriveConfirm(false);
      setTimeout(() => setDriveSuccess(false), 3000);
    } catch (err: any) {
      console.error('Google Drive save error:', err);
      setPendingDriveConfirm(false);
      setDriveError(err.message || 'Could not save to Google Drive. Check permissions.');
    } finally {
      setIsSavingDrive(false);
    }
  };

  const handleGenerateMusic = async () => {
    setIsGeneratingMusic(true);
    try {
      const response = await fetch('/api/generate-ambient-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: currentWallpaper.prompt }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate ambient soundtrack');
      }
      setMusicUrl(data.audioUrl);
      setIsPlayingMusic(true);
    } catch (err: any) {
      console.error('Music error:', err);
    } finally {
      setIsGeneratingMusic(false);
    }
  };

  const handleDownload = () => {
    try {
      const link = document.createElement('a');
      link.href = currentWallpaper.imageUrl;
      const sanitized = currentWallpaper.prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 30);
      link.download = `vibepaper-${sanitized}-var${currentWallpaper.variationIndex || currentIndex + 1}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2500);
    } catch (err) {
      console.error('Download error:', err);
    }
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    goToPrev();
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    goToNext();
  };

  const toggleSlideshow = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!hasMultiple) return;
    setLiveVideoUrl(null);
    setIsSlideshowPlaying((prev) => !prev);
  };

  const isFav = favoriteIds ? favoriteIds.has(currentWallpaper.id) : !!currentWallpaper.isFavorite;

  return (
    <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-2xl flex items-center justify-center select-none overflow-hidden animate-fade-in">
      {/* Blurred Ambient Fullscreen Backdrop */}
      <img
        key={`bg-${currentWallpaper.id}`}
        src={currentWallpaper.imageUrl}
        alt=""
        aria-hidden="true"
        className={`fixed inset-0 w-full h-full object-cover blur-[80px] opacity-30 scale-125 pointer-events-none transition-opacity duration-700 ${
          isSlideshowPlaying ? 'opacity-40' : 'opacity-25'
        }`}
      />

      {/* Story-Style Segmented Slideshow Progress Bar */}
      {hasMultiple && (
        <div
          className={`fixed top-2 inset-x-4 max-w-xl mx-auto z-50 flex items-center gap-1.5 transition-opacity duration-300 ${
            hideChrome ? 'opacity-60' : 'opacity-100'
          }`}
        >
          {wallpapers.map((wp, idx) => {
            const fillPct =
              idx < currentIndex
                ? 100
                : idx === currentIndex
                ? isSlideshowPlaying
                  ? slideProgress
                  : 100
                : 0;
            return (
              <button
                key={wp.id || idx}
                type="button"
                aria-label={`Jump to variation ${idx + 1}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectIndex(idx);
                  setSlideProgress(0);
                  progressStartRef.current = Date.now();
                }}
                className="flex-1 h-1 rounded-full bg-white/20 overflow-hidden cursor-pointer hover:bg-white/30 transition-colors"
              >
                <div
                  className="h-full bg-gradient-to-r from-violet-400 to-fuchsia-400 rounded-full transition-[width] duration-75 ease-linear"
                  style={{ width: `${fillPct}%` }}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Top Header Floating Bar */}
      <div
        className={`absolute top-6 inset-x-4 max-w-2xl mx-auto z-40 flex items-center justify-between gap-2 transition-all duration-300 ${
          hideChrome ? 'opacity-0 -translate-y-4 pointer-events-none' : 'opacity-100 translate-y-0 pointer-events-auto'
        }`}
      >
        <div className="flex items-center space-x-2 bg-neutral-900/80 backdrop-blur-xl border border-white/10 px-3 py-1.5 rounded-full shadow-lg">
          <span
            className={`w-2 h-2 rounded-full ${
              isSlideshowPlaying ? 'bg-fuchsia-400 animate-ping' : 'bg-violet-400 animate-pulse'
            }`}
          />
          <span className="text-xs font-semibold text-white tracking-wide whitespace-nowrap">
            {currentWallpaper.variationIndex || currentIndex + 1} / {wallpapers.length}
          </span>
          <span className="hidden sm:inline text-[10px] text-neutral-400 font-mono px-1.5 py-0.5 rounded bg-white/10">
            {currentWallpaper.aspectRatio}
          </span>
          <span className="hidden sm:inline text-[10px] text-neutral-400 font-mono px-1.5 py-0.5 rounded bg-white/10">
            {currentWallpaper.imageSize || '2K'}
          </span>
        </div>

        <div className="flex items-center space-x-1.5">
          {/* Slideshow Play / Pause Button */}
          {hasMultiple && (
            <button
              type="button"
              onClick={toggleSlideshow}
              title={isSlideshowPlaying ? 'Pause slideshow (Space)' : 'Play immersive slideshow (Space)'}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                isSlideshowPlaying
                  ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-fuchsia-400/60 shadow-lg shadow-fuchsia-500/25'
                  : 'bg-neutral-900/80 text-neutral-200 border-white/10 hover:bg-neutral-800'
              }`}
            >
              {isSlideshowPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current text-fuchsia-400" />
                  <span className="hidden sm:inline">Slideshow</span>
                </>
              )}
            </button>
          )}

          {/* Duration Cycle Button (shown when slideshow active) */}
          {hasMultiple && isSlideshowPlaying && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const idx = SLIDE_DURATIONS.indexOf(slideDuration as (typeof SLIDE_DURATIONS)[number]);
                const next = SLIDE_DURATIONS[(idx + 1) % SLIDE_DURATIONS.length];
                setSlideDuration(next);
                progressStartRef.current = Date.now();
                setSlideProgress(0);
              }}
              title="Change slide duration"
              className="px-2.5 py-1.5 rounded-full text-[11px] font-mono font-semibold bg-neutral-900/80 hover:bg-neutral-800 border border-white/10 text-violet-300 transition-colors"
            >
              {slideDuration / 1000}s
            </button>
          )}

          {/* Hide / Show UI Chrome for Immersive View */}
          <button
            type="button"
            onClick={() => setHideChrome(true)}
            title="Hide controls for immersive view"
            className="w-8 h-8 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-white/10 flex items-center justify-center text-neutral-300 hover:text-white transition-colors"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>

          {/* Toggle Lock Screen Simulation */}
          <button
            type="button"
            onClick={() => setShowLockScreen(!showLockScreen)}
            title="Toggle Lock Screen simulation"
            className={`flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
              showLockScreen
                ? 'bg-violet-600/90 text-white border-violet-400 shadow-lg shadow-violet-500/25'
                : 'bg-neutral-900/80 text-neutral-300 border-white/10 hover:bg-neutral-800'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Lock Screen</span>
          </button>

          {/* Close Modal */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fullscreen view"
            className="w-8 h-8 rounded-full bg-neutral-900/80 hover:bg-neutral-800 border border-white/15 flex items-center justify-center text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Floating Unhide Button when Chrome is hidden */}
      {hideChrome && (
        <button
          type="button"
          onClick={() => setHideChrome(false)}
          className="fixed bottom-5 right-5 z-50 flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white text-xs font-medium transition-all"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Show Controls</span>
        </button>
      )}

      {/* Main Wallpaper Canvas Viewport */}
      <div
        onClick={() => setHideChrome((prev) => !prev)}
        className="relative w-full h-full flex items-center justify-center p-2 sm:p-6 cursor-pointer"
      >
        {/* Phone Mockup Frame Container */}
        <div
          className={`relative overflow-hidden shadow-2xl border border-white/10 bg-neutral-950 flex items-center justify-center transition-all duration-500 ${
            hideChrome
              ? 'max-h-[94vh] max-w-[96vw] rounded-[28px]'
              : 'max-h-[82vh] max-w-[92vw] rounded-[36px]'
          } ${
            currentWallpaper.aspectRatio === '9:16'
              ? 'aspect-[9/16] w-full max-w-[420px]'
              : currentWallpaper.aspectRatio === '1:1'
              ? 'aspect-square w-full max-w-[520px]'
              : currentWallpaper.aspectRatio === '16:9'
              ? 'aspect-[16/9] w-full max-w-[740px]'
              : 'aspect-[9/16] w-full max-w-[420px]'
          }`}
        >
          {/* Ambient Glow */}
          <img
            src={currentWallpaper.imageUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover blur-3xl opacity-30 scale-110 pointer-events-none"
          />

          {/* High-Resolution Wallpaper with smooth transition & gentle Ken Burns zoom in slideshow */}
          <img
            key={currentWallpaper.id}
            src={currentWallpaper.imageUrl}
            alt={currentWallpaper.prompt}
            className={`relative z-10 w-full h-full object-cover transition-transform ease-out motion-reduce:transition-none motion-reduce:transform-none animate-fade-in ${
              isSlideshowPlaying ? 'scale-[1.06]' : 'scale-100'
            }`}
            style={{
              transitionDuration: isSlideshowPlaying ? `${slideDuration}ms` : '300ms',
            }}
          />

          {/* Optional Phone Lock Screen Simulation Overlay */}
          {showLockScreen && !liveVideoUrl && (
            <LockScreenOverlay prompt={currentWallpaper.prompt} />
          )}

          {/* If Live Video is active, show video layer */}
          {liveVideoUrl && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-30 bg-black flex flex-col items-center justify-center"
            >
              <video
                src={liveVideoUrl}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              <div className="absolute top-3 right-3 z-40 flex items-center space-x-2">
                <span className="text-[10px] bg-red-600/90 text-white font-mono px-2 py-0.5 rounded-full animate-pulse">
                  LIVE MOTION
                </span>
                <button
                  type="button"
                  onClick={() => setLiveVideoUrl(null)}
                  className="w-7 h-7 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Previous Variation Chevron */}
        {hasMultiple && !hideChrome && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous variation"
            className="absolute left-2 sm:left-8 z-40 w-11 h-11 rounded-full bg-neutral-900/70 hover:bg-neutral-800/90 border border-white/15 flex items-center justify-center text-white backdrop-blur-md shadow-xl transition-transform active:scale-95"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {/* Next Variation Chevron */}
        {hasMultiple && !hideChrome && (
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next variation"
            className="absolute right-2 sm:right-8 z-40 w-11 h-11 rounded-full bg-neutral-900/70 hover:bg-neutral-800/90 border border-white/15 flex items-center justify-center text-white backdrop-blur-md shadow-xl transition-transform active:scale-95"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Inline Drive Upload Confirmation Modal */}
      {pendingDriveConfirm && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-3xl bg-neutral-900 border border-white/15 p-5 space-y-3 shadow-2xl text-left">
            <h4 className="text-sm font-bold text-white">Save to Google Drive?</h4>
            <p className="text-xs text-neutral-300 leading-relaxed">
              Upload variation #{currentWallpaper.variationIndex || currentIndex + 1} (
              {currentWallpaper.aspectRatio}) to your Google Drive?
            </p>
            <p className="text-[11px] text-neutral-400 truncate font-mono bg-neutral-950/70 px-3 py-2 rounded-xl border border-white/10">
              "{currentWallpaper.prompt}"
            </p>
            <div className="flex items-center justify-end space-x-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDriveConfirm(false)}
                disabled={isSavingDrive}
                className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-200 font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDriveUpload}
                disabled={isSavingDrive}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs text-white font-semibold disabled:opacity-50"
              >
                {isSavingDrive ? 'Uploading...' : 'Confirm Upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ambient Audio Player if active */}
      {musicUrl && (
        <audio
          ref={audioRef}
          src={musicUrl}
          autoPlay
          loop
          onPlay={() => setIsPlayingMusic(true)}
          onPause={() => setIsPlayingMusic(false)}
        />
      )}

      {/* Bottom Action Dock */}
      <div
        className={`absolute bottom-4 inset-x-4 max-w-lg mx-auto z-40 space-y-2 transition-all duration-300 ${
          hideChrome ? 'opacity-0 translate-y-6 pointer-events-none' : 'opacity-100 translate-y-0 pointer-events-auto'
        }`}
      >
        {/* Status Error Notice */}
        {(videoError || driveError) && (
          <div className="px-3 py-2 rounded-2xl bg-rose-950/70 border border-rose-500/30 text-rose-200 text-[11px] text-center">
            {driveError || videoError}
          </div>
        )}

        {/* Multimodal Quick Tools Row */}
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleAnimateVideo}
            disabled={isAnimatingVideo}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-neutral-900/90 hover:bg-neutral-800 border border-cyan-500/30 text-cyan-300 text-xs font-medium transition-all shadow-md active:scale-95"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isAnimatingVideo ? 'animate-spin' : ''}`} />
            <span>{isAnimatingVideo ? 'Synthesizing Video...' : 'Live Motion'}</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateMusic}
            disabled={isGeneratingMusic}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-neutral-900/90 hover:bg-neutral-800 border border-fuchsia-500/30 text-fuchsia-300 text-xs font-medium transition-all shadow-md active:scale-95"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isGeneratingMusic ? 'animate-spin' : ''}`} />
            <span>
              {isGeneratingMusic
                ? 'Composing...'
                : isPlayingMusic
                ? 'Audio Playing'
                : 'Vibe Audio'}
            </span>
          </button>

          {onOpen3DStudio && (
            <button
              type="button"
              onClick={() => onOpen3DStudio(currentWallpaper)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-neutral-900/90 hover:bg-neutral-800 border border-violet-500/30 text-violet-300 text-xs font-medium transition-all shadow-md active:scale-95"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>3D Studio</span>
            </button>
          )}
        </div>

        {/* Primary Action Buttons */}
        <div className="bg-neutral-950/90 backdrop-blur-2xl border border-white/15 rounded-3xl p-2.5 sm:p-3 shadow-2xl flex items-center justify-between gap-2">
          {/* Favorite Toggle */}
          <button
            type="button"
            onClick={() => onToggleFavorite?.(currentWallpaper)}
            title={isFav ? 'Remove from favorites' : 'Save to favorites'}
            className={`w-11 h-11 rounded-2xl border flex items-center justify-center transition-all active:scale-95 shrink-0 ${
              isFav
                ? 'bg-rose-600 text-white border-rose-400 shadow-md shadow-rose-500/30'
                : 'bg-neutral-800/90 hover:bg-neutral-700/90 border-white/10 text-neutral-300 hover:text-rose-400'
            }`}
          >
            <Heart className={`w-5 h-5 ${isFav ? 'fill-current' : ''}`} />
          </button>

          {/* Share Button */}
          <button
            type="button"
            onClick={handleShare}
            title={shareSuccess ? 'Shared / Copied to clipboard!' : 'Share wallpaper'}
            className={`w-11 h-11 rounded-2xl border flex items-center justify-center transition-all active:scale-95 shrink-0 ${
              shareSuccess
                ? 'bg-emerald-600 text-white border-emerald-400 shadow-md shadow-emerald-500/30'
                : 'bg-neutral-800/90 hover:bg-neutral-700/90 border-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            {shareSuccess ? (
              <Check className="w-5 h-5 text-white animate-bounce" />
            ) : (
              <Share2 className="w-5 h-5 text-violet-400" />
            )}
          </button>

          {/* Share to Google Chat */}
          {onShareToChat && (
            <button
              type="button"
              onClick={() => {
                setIsSlideshowPlaying(false);
                onShareToChat(currentWallpaper);
              }}
              title="Share to Google Chat"
              className="w-11 h-11 rounded-2xl border border-white/10 bg-neutral-800/90 hover:bg-neutral-700/90 text-emerald-400 hover:text-emerald-300 flex items-center justify-center transition-all active:scale-95 shrink-0"
            >
              <MessageSquare className="w-5 h-5" />
            </button>
          )}

          {/* Google Drive Save */}
          <button
            type="button"
            onClick={handleSaveToDriveClick}
            disabled={isSavingDrive}
            title="Save wallpaper directly to Google Drive"
            className="w-11 h-11 rounded-2xl border border-white/10 bg-neutral-800/90 hover:bg-neutral-700/90 text-neutral-300 hover:text-white flex items-center justify-center transition-all active:scale-95 shrink-0"
          >
            {driveSuccess ? (
              <Check className="w-5 h-5 text-emerald-400" />
            ) : isSavingDrive ? (
              <Sparkles className="w-5 h-5 text-amber-400 animate-spin" />
            ) : (
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7.71 3.5L1.15 15l3.43 6 6.55-11.5M9.73 15L6.3 21h13.12l3.43-6M22.85 15l-6.57-11.5H9.72l6.56 11.5" />
              </svg>
            )}
          </button>

          {/* Remix Button */}
          <button
            type="button"
            onClick={() => onRemix(currentWallpaper)}
            className="flex-1 flex items-center justify-center space-x-1.5 py-2.5 sm:py-3 px-2.5 rounded-2xl bg-neutral-800/90 hover:bg-neutral-700/90 border border-white/10 text-white font-medium text-xs sm:text-sm transition-all active:scale-[0.98] group"
          >
            <Sparkles className="w-4 h-4 text-violet-400 group-hover:rotate-12 transition-transform shrink-0" />
            <span className="truncate">Remix</span>
          </button>

          {/* Download Button */}
          <button
            type="button"
            onClick={handleDownload}
            className={`flex-1 flex items-center justify-center space-x-1.5 py-2.5 sm:py-3 px-2.5 rounded-2xl font-semibold text-xs sm:text-sm transition-all shadow-lg active:scale-[0.98] ${
              downloadSuccess
                ? 'bg-emerald-600 text-white shadow-emerald-500/25'
                : 'bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white shadow-violet-600/30'
            }`}
          >
            {downloadSuccess ? (
              <>
                <Check className="w-4 h-4 animate-bounce shrink-0" />
                <span>Saved!</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Download</span>
              </>
            )}
          </button>
        </div>

        {/* Wallpaper Prompt Preview Line */}
        <p className="text-center text-[10px] text-white/50 truncate font-mono px-4">
          "{currentWallpaper.prompt}"
        </p>
      </div>
    </div>
  );
};
