import "server-only";
import { prisma } from "./db";

/** DB lock so two overlapping cron runs can't send duplicate emails. */
export async function withLock<T>(name: string, ttlMs: number, fn: () => Promise<T>): Promise<T | null> {
  const now = new Date();
  const until = new Date(now.getTime() + ttlMs);
  let acquired = false;
  try {
    await prisma.lock.create({ data: { name, until } });
    acquired = true;
  } catch {
    // Row exists: take it only if it has expired (atomic updateMany)
    const r = await prisma.lock.updateMany({ where: { name, until: { lt: now } }, data: { until } });
    acquired = r.count === 1;
  }
  if (!acquired) return null;
  try {
    return await fn();
  } finally {
    await prisma.lock.update({ where: { name }, data: { until: new Date(0) } }).catch(() => {});
  }
}
