/**
 * Set a new password for an existing account (there is no reset e-mail in this single-user app):
 *   npm run user:password -- you@example.com
 * Prompts for the password without echoing it. Reads DATABASE_URL from .env.
 */
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
if (existsSync(".env")) process.loadEnvFile(".env");

const { PrismaClient } = await import("@prisma/client");
const { hashPassword } = await import("../src/lib/auth/password");
const { passwordSchema } = await import("../src/lib/validation/auth");

// One interface, read line by line: works typed in a terminal (without echo) and piped.
const tty = Boolean(process.stdin.isTTY);
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
if (tty) (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {}; // typed characters are not shown
const lines = rl[Symbol.asyncIterator]();
async function ask(question: string): Promise<string> {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  process.stdout.write("\n");
  if (done) throw new Error("No input");
  return value;
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run user:password -- you@example.com");
  process.exit(1);
}
const db = new PrismaClient();
try {
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error(`No account with e-mail ${email}`);
  const password = await ask("New password: ");
  const valid = passwordSchema.safeParse(password);
  if (!valid.success) throw new Error(valid.error.issues[0]?.message ?? "Invalid password");
  if ((await ask("Repeat it: ")) !== password) throw new Error("The passwords do not match");
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
  console.log("Password updated. Existing sessions stay signed in until they expire.");
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  rl.close();
  await db.$disconnect();
}
