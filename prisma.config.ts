import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx scripts/seed.ts",
  },
  datasource: {
    // `prisma generate` doesn't need a DB, so use process.env instead of env() (which throws when unset)
    url: process.env.DATABASE_URL ?? "",
  },
});
