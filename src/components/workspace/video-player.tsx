"use client";

import { ExternalLink, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { usePlayer } from "./player-context";
import { loadYouTubeApi, playerErrorFa, type YTPlayer } from "./youtube-api";

/**
 * Embedded player (official IFrame API, privacy-enhanced youtube-nocookie host). Once it is
 * ready, the current time is sampled every 250 ms into the player context.
 */
export function VideoPlayer({ youtubeId, title }: { youtubeId: string; title: string }) {
  const controller = usePlayer();
  const wrapper = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ status: "loading" | "ready" } | { status: "error"; message: string; canRetry: boolean }>({
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let player: YTPlayer | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    // If the embed never becomes ready (blocked network, extension), offer YouTube instead of a spinner forever.
    const readyTimeout = setTimeout(
      () =>
        setState((s) =>
          s.status === "loading" ? { status: "error", message: "پخش‌کنندهٔ یوتیوب آماده نشد. اتصال اینترنت را بررسی کنید.", canRetry: true } : s,
        ),
      20_000,
    );
    const sample = () => {
      const t = player?.getCurrentTime();
      if (typeof t === "number") controller.time.set(Math.round(t * 1000));
    };

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !mount.current) return;
        const target = document.createElement("div");
        mount.current.replaceChildren(target);
        player = new YT.Player(target, {
          videoId: youtubeId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin, cc_load_policy: 0 },
          events: {
            onReady: (e) => {
              clearTimeout(readyTimeout);
              controller.attach(e.target, wrapper.current);
              setState({ status: "ready" });
              // Sample continuously, not only while playing, so scrubbing a paused video also moves
              // the transcript highlight. getCurrentTime() reads a local value; the store only
              // notifies subscribers when the time actually changes.
              timer = setInterval(sample, 250);
            },
            onStateChange: sample,
            onError: (e) => setState({ status: "error", message: playerErrorFa(e.data), canRetry: false }),
          },
        });
      })
      .catch(
        () =>
          !cancelled && setState({ status: "error", message: "پخش‌کنندهٔ یوتیوب بارگذاری نشد. اتصال اینترنت را بررسی کنید.", canRetry: true }),
      );

    return () => {
      cancelled = true;
      clearInterval(timer);
      clearTimeout(readyTimeout);
      controller.attach(null, null);
      player?.destroy();
    };
  }, [youtubeId, controller, attempt]);

  return (
    <div ref={wrapper} className="relative aspect-video w-full scroll-mt-20 overflow-hidden rounded-lg bg-ink-900">
      <div ref={mount} className="absolute inset-0 [&_iframe]:size-full" aria-label={`پخش‌کنندهٔ ویدیو: ${title}`} />
      {state.status === "loading" && (
        <div className="absolute inset-0 grid place-items-center text-white/80">
          <Spinner />
        </div>
      )}
      {state.status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
          <p className="text-body">{state.message}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {state.canRetry && (
              <button
                type="button"
                onClick={() => {
                  setState({ status: "loading" });
                  setAttempt((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-body hover:bg-white/25"
              >
                <RotateCcw className="size-4 rtl:-scale-x-100" aria-hidden /> تلاش دوباره
              </button>
            )}
            <a
              href={`https://www.youtube.com/watch?v=${youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-body hover:bg-white/25"
            >
              مشاهده در یوتیوب <ExternalLink className="size-4" aria-hidden />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
