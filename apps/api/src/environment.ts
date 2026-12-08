import { existsSync } from "node:fs";
import dotenv from "dotenv";

// The source is in src, and the emitted module is one level deeper in dist/src.
const packageDirectory = existsSync(new URL("../package.json", import.meta.url))
  ? new URL("../", import.meta.url)
  : new URL("../../", import.meta.url);

dotenv.config({ path: new URL("../../.env", packageDirectory), quiet: true });
