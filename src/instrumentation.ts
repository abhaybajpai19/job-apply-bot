// On a local PC / VPS / Render (an always-on server), set ENABLE_INTERNAL_CRON=true and the app
// runs the bot cycle itself every 5 minutes. On Vercel, leave it false and use an external cron.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.ENABLE_INTERNAL_CRON !== "true") return;
  const { startScheduler } = await import("./lib/scheduler");
  startScheduler();
}
