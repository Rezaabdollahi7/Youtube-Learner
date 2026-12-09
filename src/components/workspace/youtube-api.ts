/** Minimal typings and loader for the official YouTube IFrame Player API. */

export interface YTPlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  destroy(): void;
}

export interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      host?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number; BUFFERING: number };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTNamespace> | null = null;

/** Loads https://www.youtube.com/iframe_api once. Rejects on network failure or after 15 s. */
export function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (loading) return loading;
  loading = new Promise<YTNamespace>((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error("YouTube player API timed out")), 15_000);
    const fail = (err: Error) => {
      clearTimeout(timer);
      loading = null;
      reject(err);
    };
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      clearTimeout(timer);
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      script.remove();
      fail(new Error("YouTube player API failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Persian message for the player's error codes. */
export function playerErrorFa(code: number): string {
  if (code === 101 || code === 150 || code === 153) return "صاحب این ویدیو اجازهٔ پخش آن را خارج از یوتیوب نداده است.";
  if (code === 100) return "این ویدیو حذف شده یا خصوصی است.";
  return "پخش ویدیو ممکن نشد.";
}
