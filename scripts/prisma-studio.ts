/**
 * Opens Prisma Studio on the direct (unpooled) Neon URL when available.
 * Long-lived Studio sessions often hit ECONNRESET on the pooler endpoint.
 */
import "dotenv/config";
import { spawn } from "node:child_process";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL (or DATABASE_URL_UNPOOLED) is missing.");
  process.exit(1);
}

const child = spawn("npx", ["prisma", "studio"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
});

child.on("exit", (code) => process.exit(code ?? 1));
