import { z } from "zod";

export const submitVideoSchema = z.object({ url: z.string().trim().min(1).max(2_048) });

/** Our own ids are cuids; reject anything else before touching the database. */
export const videoIdParam = z.string().regex(/^c[a-z0-9]{20,32}$/);
