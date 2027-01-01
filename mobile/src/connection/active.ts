import type { Connection } from "./server";

const forgotten = new WeakSet<Connection>();

export function retireConnection(connection: Connection): void {
  forgotten.add(connection);
}

export function connectionIsActive(connection: Connection): boolean {
  return !forgotten.has(connection);
}
