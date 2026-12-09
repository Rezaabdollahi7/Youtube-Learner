import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Authenticated encryption for secrets stored in the database (AI provider API keys).
 * AES-256-GCM with a key derived (HKDF-SHA256) from a server secret, so a database dump alone
 * does not reveal the keys. Format: "v1:<iv>:<tag>:<ciphertext>", base64url parts.
 *
 * Changing the server secret makes stored values unreadable (they must be entered again);
 * decryption then fails loudly instead of returning garbage.
 */
const VERSION = "v1";
const INFO = "youtube-learner:ai-provider-api-key";

function keyFrom(secret: string): Buffer {
  if (!secret || secret.length < 16) throw new Error("Encryption secret is missing or too short (need 16+ characters)");
  return Buffer.from(hkdfSync("sha256", secret, "", INFO, 32));
}

export function encryptSecret(plaintext: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(":");
}

export class SecretDecryptError extends Error {
  constructor(message = "Stored secret cannot be decrypted (was the server secret changed?)") {
    super(message);
    this.name = "SecretDecryptError";
  }
}

export function decryptSecret(sealed: string, secret: string): string {
  const [version, iv, tag, ct] = sealed.split(":");
  if (version !== VERSION || !iv || !tag || ct === undefined) throw new SecretDecryptError("Unknown secret format");
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new SecretDecryptError();
  }
}
