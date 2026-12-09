"use client";

import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { usePlayer } from "./player-context";
import { loadYouTubeApi, playerErrorFa, type YTPlayer } from "./youtube-api";

/**
 * Embedded player (official IFrame API, privacy-enhanced youtube-nocookie host). While it
 * plays, the current time is sampled every 250 ms into the player context.
 */
export function VideoPlayer({ youtubeId, title }: { youtubeId: string; title: string }) {
  const controller = usePlayer();
  const wrapper = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ status: "loading" | "ready" } | { status: "error"; message: string }>({ status: "loading" });

  useEffect(() => {
    let player: YTPlayer | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    // If the embed never becomes ready (blocked network, extension), offer YouTube instead of a spinner forever.
    const readyTimeout = setTimeout(
      () => setState((s) => (s.status === "loading" ? { status: "error", message: "پخش‌کنندهٔ یوتیوب آماده نشد. اتصال اینترنت را بررسی کنید." } : s)),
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
            },
            onStateChange: (e) => {
              clearInterval(timer);
              sample();
              if (e.data === YT.PlayerState.PLAYING) timer = setInterval(sample, 250);
            },
            onError: (e) => setState({ status: "error", message: playerErrorFa(e.data) }),
          },
        });
      })
      .catch(() => !cancelled && setState({ status: "error", message: "پخش‌کنندهٔ یوتیوب بارگذاری نشد. اتصال اینترنت را بررسی کنید." }));

    return () => {
      cancelled = true;
      clearInterval(timer);
      clearTimeout(readyTimeout);
      controller.attach(null, null);
      player?.destroy();
    };
  }, [youtubeId, controller]);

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
          <a
            href={`https://www.youtube.com/watch?v=${youtubeId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-body hover:bg-white/25"
          >
            مشاهده در یوتیوب <ExternalLink className="size-4" aria-hidden />
          </a>
        </div>
      )}
    </div>
  );
}
