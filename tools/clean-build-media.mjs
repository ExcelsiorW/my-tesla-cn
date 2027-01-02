import { readdir, rm } from "node:fs/promises";
import path from "node:path";

const media = path.join(
  process.env.NEXT_DIST_DIR || ".next",
  "static",
  "media",
);

let entries = [];
try {
  entries = await readdir(media);
} catch {
  entries = [];
}

await Promise.all(
  entries
    .filter((name) => /^maplibre-gl.*-dev\..*\.mjs$/.test(name))
    .map((name) => rm(path.join(media, name), { force: true })),
);
