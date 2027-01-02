import { readdir, rm } from "node:fs/promises";
import path from "node:path";

const dist = process.env.NEXT_DIST_DIR || ".next";
const media = path.join(dist, "static", "media");

let entries = [];
try {
  entries = await readdir(media);
} catch {
  entries = [];
}

const removals = entries
  .filter((name) => /^maplibre-gl.*-dev\..*\.mjs$/.test(name))
  .map((name) => rm(path.join(media, name), { force: true }));

if (process.env.INCLUDE_DEMO_DB?.trim() === "0") {
  removals.push(
    rm(path.join(dist, "standalone", "node_modules", "@electric-sql"), {
      recursive: true,
      force: true,
    }),
  );
}

await Promise.all(removals);
