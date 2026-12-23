import cron from "node-cron";
import { runCycle } from "./bot";

const g = globalThis as unknown as { __jabScheduler?: boolean };

export function startScheduler() {
  if (g.__jabScheduler) return;
  g.__jabScheduler = true;
  cron.schedule("*/5 * * * *", async () => {
    try {
      const r = await runCycle();
      if (r.send?.action && r.send.action !== "none") console.log("[bot]", JSON.stringify(r.send));
      if (r.error) console.error("[bot] error:", r.error);
    } catch (e) {
      console.error("[bot] cycle crashed:", e);
    }
  });
  console.log("[bot] internal scheduler started (every 5 min)");
}
