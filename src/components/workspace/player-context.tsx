"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { YTPlayer } from "./youtube-api";

/** Current playback time, outside React state so only subscribers re-render. */
class TimeStore {
  private ms = 0;
  private listeners = new Set<() => void>();
  get = () => this.ms;
  set(ms: number) {
    if (ms === this.ms) return;
    this.ms = ms;
    for (const l of this.listeners) l();
  }
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
}

export interface PlayerController {
  /**
   * Seek and play. Scrolls the player into view if it is mostly off-screen. A seek made
   * before the player is ready is remembered and applied once it is.
   */
  seekTo: (ms: number) => void;
  /** Exact playback time now (reads the player when it is ready). */
  getCurrentMs: () => number;
  /** Called by the player component. */
  attach: (player: YTPlayer | null, container: HTMLElement | null) => void;
  time: TimeStore;
}

const Ctx = createContext<PlayerController | null>(null);

/**
 * `onSeek` runs after every seek, e.g. to close the mobile chat sheet so the video is visible.
 */
export function PlayerProvider({ children, onSeek }: { children: ReactNode; onSeek?: () => void }) {
  const player = useRef<YTPlayer | null>(null);
  const container = useRef<HTMLElement | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const onSeekRef = useRef(onSeek);
  useEffect(() => {
    onSeekRef.current = onSeek;
  }, [onSeek]);
  const time = useMemo(() => new TimeStore(), []);

  const seekTo = useCallback(
    (ms: number) => {
      time.set(ms);
      const p = player.current;
      if (p) {
        p.seekTo(ms / 1000, true);
        p.playVideo();
      } else pendingSeek.current = ms;
      onSeekRef.current?.();
      const el = container.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
        if (visible < r.height / 2) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [time],
  );

  const controller = useMemo<PlayerController>(
    () => ({
      seekTo,
      getCurrentMs: () => {
        // The player itself is exact; the store can be up to one sample (250 ms) behind.
        const t = player.current?.getCurrentTime();
        return typeof t === "number" ? Math.round(t * 1000) : time.get();
      },
      attach: (p, el) => {
        player.current = p;
        container.current = el;
        if (p && pendingSeek.current !== null) {
          // seekTo on a cued video starts playback (if the browser allows autoplay).
          p.seekTo(pendingSeek.current / 1000, true);
          pendingSeek.current = null;
        }
      },
      time,
    }),
    [seekTo, time],
  );

  return <Ctx.Provider value={controller}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerController {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePlayer outside PlayerProvider");
  return c;
}

/** Playback time rounded down to `stepMs`, so a component re-renders at most once per step. */
export function useCurrentMs(stepMs = 500): number {
  const { time } = usePlayer();
  const get = () => Math.floor(time.get() / stepMs) * stepMs;
  return useSyncExternalStore(time.subscribe, get, () => 0);
}
