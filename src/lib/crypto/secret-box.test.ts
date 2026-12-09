import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, SecretDecryptError } from "./secret-box";

const SECRET = "a-server-secret-of-enough-length";

describe("secret box", () => {
  it("round-trips and never stores the plaintext", () => {
    const sealed = encryptSecret("sk-test-123", SECRET);
    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain("sk-test-123");
    expect(decryptSecret(sealed, SECRET)).toBe("sk-test-123");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("x", SECRET)).not.toBe(encryptSecret("x", SECRET));
  });

  it("fails loudly with the wrong secret or a tampered value", () => {
    const sealed = encryptSecret("sk-test-123", SECRET);
    expect(() => decryptSecret(sealed, "another-secret-of-enough-length")).toThrow(SecretDecryptError);
    const parts = sealed.split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join(":"), SECRET)).toThrow(SecretDecryptError);
    expect(() => decryptSecret("garbage", SECRET)).toThrow(SecretDecryptError);
  });

  it("refuses a missing or short secret", () => {
    expect(() => encryptSecret("x", "")).toThrow(/secret/);
    expect(() => encryptSecret("x", "short")).toThrow(/secret/);
  });
});
