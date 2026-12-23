import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  X,
  Send,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  Check,
  Loader2,
  Hash,
  ShieldAlert,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { Wallpaper } from '../types.ts';
import {
  GOOGLE_CHAT_CONSOLE_URL,
  GoogleChatApiError,
  GoogleChatMessage,
  GoogleChatSpace,
  listChatSpaces,
  listSpaceMessages,
  sendChatMessage,
} from '../lib/googleChat.ts';

interface GoogleChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPrompt: string;
  currentBatch: Wallpaper[];
  selectedWallpaper?: Wallpaper | null;
}

export const GoogleChatModal: React.FC<GoogleChatModalProps> = ({
  isOpen,
  onClose,
  currentPrompt,
  currentBatch,
  selectedWallpaper,
}) => {
  const { user, accessToken, signInWithGoogle } = useAuth();

  const [spaces, setSpaces] = useState<GoogleChatSpace[]>([]);
  const [isLoadingSpaces, setIsLoadingSpaces] = useState<boolean>(false);
  const [selectedSpace, setSelectedSpace] = useState<GoogleChatSpace | null>(null);

  const [messages, setMessages] = useState<GoogleChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);

  const [draftMessage, setDraftMessage] = useState<string>('');
  const [pendingConfirm, setPendingConfirm] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [sendSuccess, setSendSuccess] = useState<boolean>(false);

  const [apiError, setApiError] = useState<{
    message: string;
    isAppNotConfigured?: boolean;
    isAuthError?: boolean;
    consoleUrl?: string;
  } | null>(null);

  // Build default draft message when modal opens or selected wallpaper changes
  useEffect(() => {
    if (!isOpen) return;
    const focusWp = selectedWallpaper || currentBatch[0];
    const ratio = focusWp?.aspectRatio || '9:16';
    const size = focusWp?.imageSize || '2K';
    const text = selectedWallpaper
      ? `VibePaper wallpaper concept (${ratio} • ${size}):\n"${selectedWallpaper.prompt}"\n${window.location.href}`
      : `VibePaper batch (${currentBatch.length} variations • ${ratio} • ${size}):\n"${currentPrompt}"\n${window.location.href}`;
    setDraftMessage(text);
    setPendingConfirm(false);
    setSendSuccess(false);
  }, [isOpen, currentPrompt, currentBatch, selectedWallpaper]);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof GoogleChatApiError) {
      setApiError({
        message: err.message,
        isAppNotConfigured: err.isAppNotConfigured,
        isAuthError: err.isAuthError,
        consoleUrl: err.consoleUrl,
      });
    } else {
      setApiError({
        message: err instanceof Error ? err.message : 'Unable to reach Google Chat.',
      });
    }
  }, []);

  const loadSpaces = useCallback(async () => {
    if (!accessToken) return;
    setIsLoadingSpaces(true);
    setApiError(null);
    try {
      const result = await listChatSpaces(accessToken);
      setSpaces(result);
    } catch (err) {
      setSpaces([]);
      handleError(err);
    } finally {
      setIsLoadingSpaces(false);
    }
  }, [accessToken, handleError]);

  const loadMessages = useCallback(
    async (space: GoogleChatSpace) => {
      if (!accessToken) return;
      setSelectedSpace(space);
      setIsLoadingMessages(true);
      setApiError(null);
      setPendingConfirm(false);
      try {
        const result = await listSpaceMessages(accessToken, space.name);
        setMessages(result);
      } catch (err) {
        setMessages([]);
        handleError(err);
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [accessToken, handleError]
  );

  useEffect(() => {
    if (isOpen && user && accessToken) {
      loadSpaces();
    }
  }, [isOpen, user, accessToken, loadSpaces]);

  if (!isOpen) return null;

  const getSpaceLabel = (space: GoogleChatSpace) =>
    space.displayName || space.name.replace('spaces/', 'Space ');

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSpace || !draftMessage.trim() || !accessToken) return;
    setPendingConfirm(true);
    setApiError(null);
  };

  const handleConfirmSend = async () => {
    if (!selectedSpace || !draftMessage.trim() || !accessToken) return;
    setIsSending(true);
    setApiError(null);
    try {
      const sent = await sendChatMessage(accessToken, selectedSpace.name, draftMessage.trim());
      setMessages((prev) => [...prev, sent]);
      setPendingConfirm(false);
      setSendSuccess(true);
      setTimeout(() => setSendSuccess(false), 3000);
    } catch (err) {
      setPendingConfirm(false);
      handleError(err);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in text-left">
      <div className="relative w-full max-w-lg bg-neutral-900/95 border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-neutral-950/60 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>Google Chat</span>
                <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                  Workspace
                </span>
              </h3>
              <p className="text-[11px] text-neutral-400 truncate">
                Browse spaces and share wallpaper vibes with your team
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Chat"
            className="w-8 h-8 rounded-full bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center text-neutral-400 hover:text-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Error Banner */}
          {apiError && (
            <div
              className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
                apiError.isAppNotConfigured
                  ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
                  : 'bg-rose-950/40 border-rose-500/30 text-rose-200'
              }`}
            >
              <div className="flex items-start space-x-2">
                {apiError.isAppNotConfigured ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1.5 flex-1">
                  <p className="font-semibold">
                    {apiError.isAppNotConfigured
                      ? 'One-Time Google Chat App Setup Required'
                      : apiError.isAuthError
                      ? 'Workspace Permission Needed'
                      : 'Google Chat Error'}
                  </p>
                  <p className="leading-relaxed opacity-90">{apiError.message}</p>
                  {apiError.isAppNotConfigured && (
                    <a
                      href={apiError.consoleUrl || GOOGLE_CHAT_CONSOLE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-semibold text-[11px] transition-colors mt-1"
                    >
                      <span>Configure Chat App in Cloud Console</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {apiError.isAuthError && (
                    <button
                      type="button"
                      onClick={() => signInWithGoogle()}
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-[11px] transition-colors mt-1"
                    >
                      <span>Reconnect Google Account</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {!user || !accessToken ? (
            <div className="p-5 rounded-2xl bg-neutral-950/70 border border-white/10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-sm font-bold text-white">Connect Google Chat</h4>
                <p className="text-xs text-neutral-400 leading-relaxed max-w-sm mx-auto">
                  Sign in with a Business or Enterprise Google Workspace account to view your Chat
                  spaces and share wallpaper prompts directly.
                </p>
              </div>

              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl bg-white text-neutral-900 hover:bg-neutral-100 font-semibold text-xs transition-all shadow-sm active:scale-95"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </button>

              <div className="pt-2 border-t border-white/5 text-[11px] text-neutral-500 space-y-1 text-left">
                <p className="font-medium text-neutral-400">Before using Google Chat:</p>
                <p>• Consumer @gmail.com accounts are not supported by the Google Chat API.</p>
                <p>
                  • Your Cloud project needs a one-time Chat app setup in{' '}
                  <a
                    href={GOOGLE_CHAT_CONSOLE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    Google Cloud Console
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                  .
                </p>
              </div>
            </div>
          ) : !selectedSpace ? (
            /* Spaces List View */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Your Chat Spaces
                </h4>
                <button
                  type="button"
                  onClick={loadSpaces}
                  disabled={isLoadingSpaces}
                  className="inline-flex items-center space-x-1 text-[11px] text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingSpaces ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {isLoadingSpaces ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-12 rounded-2xl bg-neutral-800/50 border border-white/5 animate-pulse"
                    />
                  ))}
                </div>
              ) : spaces.length === 0 ? (
                <div className="p-6 rounded-2xl bg-neutral-950/60 border border-white/5 text-center space-y-1.5">
                  <p className="text-xs font-semibold text-neutral-300">No spaces found</p>
                  <p className="text-[11px] text-neutral-500">
                    {apiError
                      ? 'Resolve the notice above, then click Refresh.'
                      : 'You are not a member of any accessible Google Chat spaces yet.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {spaces.map((space) => (
                    <button
                      key={space.name}
                      type="button"
                      onClick={() => loadMessages(space)}
                      className="w-full flex items-center justify-between p-3 rounded-2xl bg-neutral-950/60 hover:bg-neutral-800/80 border border-white/5 hover:border-emerald-500/30 transition-all text-left group"
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                          <Hash className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {getSpaceLabel(space)}
                          </p>
                          <p className="text-[10px] text-neutral-500 font-mono">
                            {space.spaceType || space.type || 'SPACE'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        Open →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Selected Space Messages + Composer */
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSpace(null);
                    setMessages([]);
                    setPendingConfirm(false);
                  }}
                  className="inline-flex items-center space-x-1.5 text-xs text-neutral-300 hover:text-white transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span className="font-semibold truncate max-w-[200px]">
                    {getSpaceLabel(selectedSpace)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => loadMessages(selectedSpace)}
                  disabled={isLoadingMessages}
                  className="inline-flex items-center space-x-1 text-[11px] text-emerald-400 hover:text-emerald-300"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingMessages ? 'animate-spin' : ''}`} />
                  <span>Reload</span>
                </button>
              </div>

              {/* Recent Messages */}
              <div className="rounded-2xl bg-neutral-950/70 border border-white/5 p-3 space-y-2.5 max-h-48 overflow-y-auto">
                {isLoadingMessages ? (
                  <div className="flex items-center justify-center py-6 text-neutral-400 text-xs space-x-2">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    <span>Loading messages...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <p className="text-center text-[11px] text-neutral-500 py-6">
                    No recent messages in this space.
                  </p>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.name}
                      className="p-2.5 rounded-xl bg-neutral-900/90 border border-white/5 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[10px] text-neutral-400">
                        <span className="font-semibold text-emerald-300">
                          {msg.sender?.displayName || 'Workspace User'}
                        </span>
                        {msg.createTime && (
                          <span>
                            {new Date(msg.createTime).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-neutral-200 whitespace-pre-wrap break-words">
                        {msg.text || '(No text content)'}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {/* Message Composer or Explicit Confirmation Step */}
              {pendingConfirm ? (
                <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 space-y-3">
                  <p className="text-xs font-bold text-white">
                    Confirm sending message to {getSpaceLabel(selectedSpace)}?
                  </p>
                  <p className="text-[11px] text-neutral-300 bg-neutral-950/70 p-2.5 rounded-xl border border-white/10 whitespace-pre-wrap break-words">
                    {draftMessage}
                  </p>
                  <div className="flex items-center justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setPendingConfirm(false)}
                      disabled={isSending}
                      className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmSend}
                      disabled={isSending}
                      className="inline-flex items-center space-x-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all disabled:opacity-50"
                    >
                      {isSending ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Sending...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Confirm & Send</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRequestSend} className="space-y-2.5">
                  <label className="text-[11px] font-semibold text-neutral-300 block">
                    Share current wallpaper vibe to {getSpaceLabel(selectedSpace)}
                  </label>
                  <textarea
                    value={draftMessage}
                    onChange={(e) => setDraftMessage(e.target.value)}
                    rows={3}
                    placeholder="Write a message to post in this Google Chat space..."
                    className="w-full bg-neutral-950 border border-white/10 focus:border-emerald-500 rounded-2xl p-3 text-xs text-white placeholder-neutral-500 resize-none outline-none"
                  />
                  <div className="flex items-center justify-between">
                    {sendSuccess ? (
                      <span className="inline-flex items-center space-x-1 text-xs text-emerald-400 font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        <span>Message sent</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-neutral-500">
                        You will be asked to confirm before sending.
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={!draftMessage.trim() || isSending}
                      className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all active:scale-95 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send to Space</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
