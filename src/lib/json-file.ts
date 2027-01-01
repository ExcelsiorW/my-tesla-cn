import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { processWide } from "./sqlite";

const writes = processWide("json-file-writes", () => ({
  queue: Promise.resolve() as Promise<unknown>,
}));

export async function readJsonFile(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function updateJsonFile(
  path: string,
  update: (current: unknown) => unknown,
): Promise<void> {
  const write = writes.queue.then(async () => {
    const next = update(await readJsonFile(path));
    if (next === undefined) return;
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomUUID()}.tmp`;
    const file = await open(temporary, "wx", 0o600);
    try {
      try {
        await file.writeFile(`${JSON.stringify(next, null, 2)}\n`);
      } finally {
        await file.close();
      }
      await rename(temporary, path);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  });
  writes.queue = write.catch(() => undefined);
  return write;
}
