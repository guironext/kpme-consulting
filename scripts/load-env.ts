// Side-effect import: load the same env files as Next.js (.env.local wins over .env). Must be imported first.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ quiet: true });
