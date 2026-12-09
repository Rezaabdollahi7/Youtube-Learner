"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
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
  /** Seek and play. Scrolls the player into view if it is mostly off-screen. */
  seekTo: (ms: number) => void;
  getCurrentMs: () => number;
  /** Called by the player component. */
  attach: (player: YTPlayer | null, container: HTMLElement | null) => void;
  time: TimeStore;
}

const Ctx = createContext<PlayerController | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const player = useRef<YTPlayer | null>(null);
  const container = useRef<HTMLElement | null>(null);
  const time = useMemo(() => new TimeStore(), []);

  const seekTo = useCallback(
    (ms: number) => {
      time.set(ms);
      const p = player.current;
      if (p) {
        p.seekTo(ms / 1000, true);
        p.playVideo();
      }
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
      getCurrentMs: () => time.get(),
      attach: (p, el) => {
        player.current = p;
        container.current = el;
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
