"use client";

import { Timestamp } from "@/components/ui/timestamp";
import { usePlayer } from "./player-context";

/** A timestamp chip that seeks the workspace player. */
export function SeekTimestamp({ ms, className }: { ms: number; className?: string }) {
  const { seekTo } = usePlayer();
  return <Timestamp ms={ms} onSeek={seekTo} className={className} />;
}
