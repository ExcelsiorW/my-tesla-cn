import { capacityHistoryQuery } from "../lib/battery-capacity-sql";
import { openTeslaMate } from "../lib/database-client";
import { isDemoMode } from "../lib/demo/mode";
import { batteryCapacity } from "../lib/insights";

async function report(carId: number) {
  const sql = openTeslaMate();
  try {
    const { capacity, usableKwhNew } = await capacityHistoryQuery(
      sql,
      carId,
      "rated",
    );
    const health = batteryCapacity(capacity, usableKwhNew)?.healthPercent;
    const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
    return {
      healthPercent: health == null ? null : Number(format.format(health)),
    };
  } finally {
    await sql.end({ timeout: 2 });
  }
}

const carId = Number(process.argv[2]);
if (isDemoMode() || !Number.isSafeInteger(carId) || carId <= 0) {
  console.error("Specify a valid car ID on a live My Tesla server.");
  process.exitCode = 1;
} else {
  try {
    console.log(JSON.stringify(await report(carId)));
  } catch {
    console.error("Battery health is unavailable.");
    process.exitCode = 1;
  }
}
