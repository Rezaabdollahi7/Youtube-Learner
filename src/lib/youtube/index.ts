import "server-only";
import { env } from "@/config/env";
import { DataApiMetadataProvider, OEmbedMetadataProvider, type MetadataProvider } from "./metadata";

/** Data API when YOUTUBE_API_KEY is set (adds duration/live checks), otherwise oEmbed. */
export function getMetadataProvider(): MetadataProvider {
  const key = env().YOUTUBE_API_KEY;
  return key ? new DataApiMetadataProvider(key) : new OEmbedMetadataProvider();
}
