import { expect, test } from "bun:test";
import { serialQueue } from "./serial";

test("a refresh reads choices only after an earlier update saves them", async () => {
  const queue = serialQueue();
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let choices = ["charging-complete"];
  let refreshed: string[] = [];
  const update = queue(async () => {
    await delayed;
    choices = [];
  });
  const refresh = queue(async () => {
    refreshed = [...choices];
  });
  release();
  await Promise.all([update, refresh]);
  expect(refreshed).toEqual([]);
});

test("a failed registration does not block later updates", async () => {
  const queue = serialQueue();
  const failed = queue(async () => {
    throw new Error("offline");
  });
  let ran = false;
  const next = queue(async () => {
    ran = true;
  });
  await expect(failed).rejects.toThrow("offline");
  await next;
  expect(ran).toBe(true);
});
