import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { registrationOpen } from "@/lib/auth/registration";
import { db, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);
afterEach(() => {
  delete process.env.ALLOW_REGISTRATION;
  resetEnvCache();
});

describe("owner-only registration", () => {
  it("is open until the first account exists, then closed", async () => {
    expect(await registrationOpen(db)).toBe(true);
    await makeUser("owner");
    expect(await registrationOpen(db)).toBe(false);
  });

  it("ALLOW_REGISTRATION=true keeps it open", async () => {
    await makeUser("owner");
    process.env.ALLOW_REGISTRATION = "true";
    resetEnvCache();
    expect(await registrationOpen(db)).toBe(true);
  });
});
