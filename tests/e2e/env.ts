/** Shared by playwright.config.ts and the E2E setup. */
export const E2E_PORT = 3100;
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://ytl:ytl@localhost:5432/ytl_e2e?schema=public";
export const OWNER = { email: "owner@e2e.local", password: "Learner2026", name: "مالک" };
export const AUTH_FILE = "test-results/.auth/owner.json";
