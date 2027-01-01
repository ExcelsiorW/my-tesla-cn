import { connection } from "next/server";
import { database } from "@/lib/database";
import { createHealthProbe } from "@/lib/health";

const probe = createHealthProbe(() => database()`select 1`);

export async function GET() {
  await connection();
  const { httpStatus, body } = await probe();
  return Response.json(body, {
    status: httpStatus,
    headers: { "Cache-Control": "no-store" },
  });
}
