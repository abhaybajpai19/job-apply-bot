# Job Apply Bot

Finds jobs that match your profile, scores them, finds an HR email, and applies by email with your resume attached. Replies are tracked from your inbox, and a dashboard shows how it's going.

**Stack:** Next.js 16 · Prisma 7 + PostgreSQL · Nodemailer (SMTP) · ImapFlow (IMAP) · Claude API (optional) · Tailwind · Recharts

## How it works

1. **Discover** (every N hours): fetch jobs from JSearch (LinkedIn/Naukri/Indeed via Google Jobs), Adzuna, Remotive and RemoteOK.
2. **Filter**: drop old, senior, blacklisted, wrong-location or too-much-experience jobs, and jobs at your current company.
3. **Score**: keyword overlap with your skills; if a Claude key is set, the AI also scores the fit and writes a 2-3 line personalized intro.
4. **Find email**: from the job description, else Hunter.io (optional). No email found → **Manual apply** tab.
5. **Send**: with review mode ON, jobs wait for your approval. The bot sends 1 email per run inside your send window, with random gaps and a daily limit. The resume and template are picked by tags.
6. **Track**: IMAP reads replies, matches them to applications (by thread or company domain), and classifies them (interview / rejected / need info / bounced).
7. **Notify**: optional Telegram alerts and a daily summary.

## Setup

```bash
npm install
cp .env.example .env        # then fill in the values (see below)
npm run db:push             # create tables
npm run db:seed             # starting profile, search settings, 3 mail templates
npm run dev                 # http://localhost:3000
```

### `.env`

| Variable | What |
|---|---|
| `DATABASE_URL` | Postgres URL. Free: [neon.tech](https://neon.tech). For local testing only: `npx prisma dev -n jobbot --detach` prints a local URL |
| `ADMIN_PASSWORD` | UI login password |
| `APP_SECRET` | 32+ random chars, encrypts saved passwords/keys. Don't change it later |
| `CRON_SECRET` | Protects `/api/cron` |
| `ENABLE_INTERNAL_CRON` | `true` = the app runs the bot every 5 min itself (PC/VPS/Render). `false` on Vercel |

### In the app

1. **Profile & Resume**: check your details, upload your PDF resume(s) with tags.
2. **Settings → Mail**: Gmail → turn on 2-Step Verification → create an App Password at myaccount.google.com/apppasswords. Save, then **Send test mail to me**.
3. **Settings → API keys**: JSearch (RapidAPI, free plan) and/or Adzuna (free). Claude key optional (Haiku is the cheap option).
4. **Settings → Bot**: keep **Review mode ON** at first, then turn the bot ON.
5. Dashboard → **Find jobs now**.

## Running automatically

- **Always-on server** (your PC, a VPS, Render): `ENABLE_INTERNAL_CRON=true`.
- **Vercel / serverless**: create a job on [cron-job.org](https://cron-job.org) every 10 min calling
  `https://YOUR-APP/api/cron?key=CRON_SECRET`, or use the included GitHub Actions workflow
  (set repo secrets `APP_URL` and `CRON_SECRET`).

## Scripts

| Command | |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run db:push` | Sync the schema to the DB |
| `npm run db:seed` | Fill empty settings + default templates |
| `npm run db:studio` | Browse the DB |
| `npm test` | Logic self-tests (no DB/network) |

## Good to know

- Keep the daily limit around 20-25 and personalize templates, or Gmail may flag you as spam.
- Only 20-30% of job posts expose an email. The rest are in **Jobs → Manual apply** with a link.
- Don't scrape or auto-apply on LinkedIn/Naukri directly: it's against their terms and can get your account banned.
