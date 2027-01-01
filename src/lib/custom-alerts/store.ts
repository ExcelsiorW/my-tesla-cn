import "server-only";
import { dataFile } from "../data-file";
import { readJsonFile, updateJsonFile } from "../json-file";
import type { AlertHistory, AlertRule } from "./model";
import { compactAlertHistory } from "./engine";

type OwnedRule = AlertRule & { userId: string };
export type AlertStore = {
  version: 1;
  rules: OwnedRule[];
  disconnectedAt: number | null;
  history: (AlertHistory & {
    userId: string;
    carId: number;
    sentAt?: string;
  })[];
};

function storeOf(input: unknown): AlertStore {
  if (!input || typeof input !== "object")
    return { version: 1, rules: [], history: [], disconnectedAt: null };
  const value = input as Partial<AlertStore>;
  return {
    version: 1,
    rules: Array.isArray(value.rules) ? value.rules : [],
    history: Array.isArray(value.history) ? value.history : [],
    disconnectedAt:
      typeof value.disconnectedAt === "number" &&
      Number.isFinite(value.disconnectedAt)
        ? value.disconnectedAt
        : null,
  };
}

const path = () => dataFile(process.env, "custom-alerts.json");
export async function readAlertStore(): Promise<AlertStore> {
  return storeOf(await readJsonFile(path()));
}
export async function changeAlertStore(
  change: (store: AlertStore) => void | false,
): Promise<void> {
  await updateJsonFile(path(), (input) => {
    const store = storeOf(input);
    if (change(store) === false) return;
    store.history = compactAlertHistory(store.history, store.rules);
    return store;
  });
}
