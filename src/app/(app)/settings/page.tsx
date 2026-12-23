import { Suspense } from "react";
import { connection } from "next/server";
import {
  clearSecretAction,
  saveBot,
  saveKeys,
  saveMail,
  saveNotify,
  saveSearch,
  sendTestMailAction,
  testAiAction,
  testImapAction,
  testSmtpAction,
  testTelegramAction,
} from "../../actions";
import { ActionButton, ActionForm, FormActionButton } from "@/components/client";
import { Card, Field, PageHeader, Spinner, Toggle } from "@/components/ui";
import { getSectionForUi, type SectionName } from "@/lib/config";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" subtitle="Change everything here, no code changes needed" />
      <Suspense fallback={<Spinner />}>
        <Content />
      </Suspense>
    </>
  );
}

function Secret({ section, name, label, isSet, hint, placeholder }: { section: SectionName; name: string; label: string; isSet: boolean; hint?: string; placeholder?: string }) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <input
          name={name}
          type="password"
          autoComplete="new-password"
          placeholder={isSet ? "•••••••• saved (enter a new value to change it)" : placeholder ?? "Not set"}
          className="input"
        />
        {isSet && (
          <ActionButton action={clearSecretAction.bind(null, section, name)} showResult={false} className="btn-secondary btn-sm shrink-0" confirm={`Remove ${label}?`}>
            Clear
          </ActionButton>
        )}
      </div>
    </Field>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

async function Content() {
  await connection();
  const [search, mail, bot, keys, notify] = await Promise.all([
    getSectionForUi("search"),
    getSectionForUi("mail"),
    getSectionForUi("bot"),
    getSectionForUi("keys"),
    getSectionForUi("notify"),
  ]);
  const s = search.data;
  const m = mail.data;
  const b = bot.data;
  const k = keys.data;
  const n = notify.data;

  return (
    <div className="space-y-6">
      {/* ---------------- BOT ---------------- */}
      <Card title="Bot" description="When it runs, how many emails, review mode">
        <ActionForm action={saveBot} submitLabel="Save bot settings">
          <div className="grid gap-4 md:grid-cols-2">
            <Toggle name="enabled" defaultChecked={b.enabled} label="Bot ON" hint="When OFF it neither searches for jobs nor sends emails" />
            <Toggle name="reviewMode" defaultChecked={b.reviewMode} label="Review mode" hint="ON: jobs land in the Review tab first and are emailed only after you approve them. Keep this ON at first" />
            <Toggle name="aiPersonalize" defaultChecked={b.aiPersonalize} label="AI personalized intro ({ai_intro})" hint="When OFF, a simple skills sentence is used instead" />
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-4">
            <Field label="Daily mail limit" hint="20-25 is safe (keeps Gmail from flagging you as spam)">
              <input name="dailyLimit" type="number" min={1} max={100} defaultValue={b.dailyLimit} className="input" />
            </Field>
            <Field label="Min gap (minutes)">
              <input name="minGapMinutes" type="number" min={1} defaultValue={b.minGapMinutes} className="input" />
            </Field>
            <Field label="Max gap (minutes)" hint="Random gap between emails">
              <input name="maxGapMinutes" type="number" min={1} defaultValue={b.maxGapMinutes} className="input" />
            </Field>
            <Field label="Company cooldown (days)" hint="Don't email the same company again for this many days">
              <input name="companyCooldownDays" type="number" min={0} defaultValue={b.companyCooldownDays} className="input" />
            </Field>
            <Field label="Send start hour (0-23)">
              <input name="sendStartHour" type="number" min={0} max={23} defaultValue={b.sendStartHour} className="input" />
            </Field>
            <Field label="Send end hour (0-24)">
              <input name="sendEndHour" type="number" min={1} max={24} defaultValue={b.sendEndHour} className="input" />
            </Field>
            <Field label="Timezone">
              <input name="timezone" defaultValue={b.timezone} className="input" />
            </Field>
            <div>
              <span className="label">Send days</span>
              <div className="flex flex-wrap gap-2 pt-1">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1 text-xs text-slate-700">
                    <input type="checkbox" name="sendDays" value={i} defaultChecked={b.sendDays.includes(i)} className="accent-indigo-600" />
                    {d}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <Toggle name="followUpEnabled" defaultChecked={b.followUpEnabled} label="Follow-up mail" hint="If there is no reply, send a reminder in the same thread (counts toward the daily limit)" />
            <div className="mt-4 grid gap-4 md:grid-cols-4">
              <Field label="After how many days">
                <input name="followUpAfterDays" type="number" min={1} defaultValue={b.followUpAfterDays} className="input" />
              </Field>
              <Field label="Max follow-ups">
                <input name="maxFollowUps" type="number" min={0} max={3} defaultValue={b.maxFollowUps} className="input" />
              </Field>
              <Field label="Follow-up subject" className="md:col-span-2">
                <input name="followUpSubject" defaultValue={b.followUpSubject} className="input" />
              </Field>
              <Field label="Follow-up body" className="md:col-span-4" hint="The same placeholders work: {hr_name}, {role}, {company}, {name}…">
                <textarea name="followUpBody" rows={6} defaultValue={b.followUpBody} className="input" />
              </Field>
            </div>
          </div>
        </ActionForm>
      </Card>

      {/* ---------------- SEARCH ---------------- */}
      <Card title="Job search" description="What to look for and what to skip">
        <ActionForm action={saveSearch} submitLabel="Save search settings">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Roles / keywords" hint="Separated by commas or new lines">
              <textarea name="keywords" rows={4} defaultValue={s.keywords.join("\n")} className="input" />
            </Field>
            <Field label="Locations" hint="City names. Use the toggle below for remote jobs">
              <textarea name="locations" rows={4} defaultValue={s.locations.join("\n")} className="input" />
            </Field>
            <Field label="Skip keywords (skip if in the title)">
              <textarea name="skipKeywords" rows={3} defaultValue={s.skipKeywords.join(", ")} className="input" />
            </Field>
            <Field label="Boost keywords (raise the score)">
              <textarea name="boostKeywords" rows={3} defaultValue={s.boostKeywords.join(", ")} className="input" />
            </Field>
            <Field label="Blacklist companies" className="md:col-span-2">
              <input name="blacklistCompanies" defaultValue={s.blacklistCompanies.join(", ")} className="input" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-4">
            <Field label="Min experience">
              <input name="minExp" type="number" min={0} defaultValue={s.minExp} className="input" />
            </Field>
            <Field label="Max experience" hint="Jobs asking for more than this are skipped">
              <input name="maxExp" type="number" min={0} defaultValue={s.maxExp} className="input" />
            </Field>
            <Field label="Min match score (0-100)">
              <input name="minScore" type="number" min={0} max={100} defaultValue={s.minScore} className="input" />
            </Field>
            <Field label="AI call threshold" hint="Below this keyword score, no AI call is made (saves money)">
              <input name="aiMinKeywordScore" type="number" min={0} max={100} defaultValue={s.aiMinKeywordScore} className="input" />
            </Field>
            <Field label="Max job age (days)">
              <input name="maxAgeDays" type="number" min={1} defaultValue={s.maxAgeDays} className="input" />
            </Field>
            <Field label="Max new jobs per run">
              <input name="maxJobsPerRun" type="number" min={1} defaultValue={s.maxJobsPerRun} className="input" />
            </Field>
            <Field label="Search every N hours">
              <input name="discoverEveryHours" type="number" min={1} defaultValue={s.discoverEveryHours} className="input" />
            </Field>
            <Field label="Country code" hint="in = India">
              <input name="country" defaultValue={s.country} className="input" />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-6">
            <Toggle name="includeRemote" defaultChecked={s.includeRemote} label="Include remote jobs" />
            <Toggle name="src_jsearch" defaultChecked={s.sources.jsearch} label="JSearch" hint="LinkedIn/Naukri/Indeed (needs a key)" />
            <Toggle name="src_adzuna" defaultChecked={s.sources.adzuna} label="Adzuna" hint="India jobs (needs a key)" />
            <Toggle name="src_remotive" defaultChecked={s.sources.remotive} label="Remotive" hint="Remote, free" />
            <Toggle name="src_remoteok" defaultChecked={s.sources.remoteok} label="RemoteOK" hint="Remote, free" />
          </div>
        </ActionForm>
      </Card>

      {/* ---------------- MAIL ---------------- */}
      <Card title="Mail (SMTP + IMAP)" description="Gmail: turn on 2-Step Verification, then create a 16-character App Password at myaccount.google.com/apppasswords. Your normal password won't work. You can test before saving: the tests use what's typed in the form">
        <ActionForm
          action={saveMail}
          submitLabel="Save mail settings"
        >
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="SMTP host">
              <input name="smtpHost" defaultValue={m.smtpHost} className="input" />
            </Field>
            <Field label="SMTP port" hint="465 (SSL) or 587 (STARTTLS)">
              <input name="smtpPort" type="number" defaultValue={m.smtpPort} className="input" />
            </Field>
            <Field label="Email / username" className="md:col-span-2">
              <input name="smtpUser" type="email" defaultValue={m.smtpUser} className="input" />
            </Field>
            <div className="md:col-span-2">
              <Secret section="mail" name="smtpPass" label="Password / App password" isSet={mail.secretsSet.smtpPass} />
            </div>
            <Field label="From name">
              <input name="fromName" defaultValue={m.fromName} className="input" placeholder="Abhay Bajpai" />
            </Field>
            <div className="flex items-end pb-2">
              <Toggle name="smtpSecure" defaultChecked={m.smtpSecure} label="SSL (port 465)" />
            </div>
            <div className="rounded-md border border-indigo-100 bg-indigo-50/50 p-4 md:col-span-4">
              <div className="text-sm font-medium text-slate-900">Test SMTP</div>
              <p className="mt-0.5 text-xs text-slate-500">Uses the values above (no need to save first). Send a test email to any address to confirm delivery.</p>
              <div className="mt-3 flex flex-wrap items-start gap-2">
                <input name="testTo" type="email" placeholder="Send test email to… (e.g. a friend or your other inbox)" defaultValue={m.smtpUser} className="input max-w-sm" aria-label="Test email recipient" />
                <FormActionButton action={sendTestMailAction} className="btn-primary">
                  Send test email
                </FormActionButton>
                <FormActionButton action={testSmtpAction}>Check connection only</FormActionButton>
              </div>
              <div className="mt-2">
                <Toggle name="testAttachResume" label="Attach my default resume to the test email" />
              </div>
            </div>
            <Field label="IMAP host" hint="Used to read replies">
              <input name="imapHost" defaultValue={m.imapHost} className="input" />
            </Field>
            <Field label="IMAP port">
              <input name="imapPort" type="number" defaultValue={m.imapPort} className="input" />
            </Field>
            <div className="md:col-span-2">
              <Secret section="mail" name="imapPass" label="IMAP password (optional)" isSet={mail.secretsSet.imapPass} hint="Empty = same as the SMTP password" />
            </div>
            <div className="flex items-end pb-2">
              <Toggle name="imapSecure" defaultChecked={m.imapSecure} label="IMAP SSL" />
            </div>
            <div className="md:col-span-4">
              <FormActionButton action={testImapAction}>Test IMAP (reply tracking)</FormActionButton>
            </div>
            <Field label="CC (optional)">
              <input name="cc" defaultValue={m.cc} className="input" />
            </Field>
            <div className="flex items-end pb-2 md:col-span-2">
              <Toggle name="bccSelf" defaultChecked={m.bccSelf} label="BCC me on every email" />
            </div>
            <Field label="Signature ({signature})" className="md:col-span-4">
              <textarea name="signature" rows={4} defaultValue={m.signature} className="input" />
            </Field>
          </div>
        </ActionForm>
      </Card>

      {/* ---------------- KEYS ---------------- */}
      <Card title="API keys" description="Stored encrypted in the database">
        <ActionForm
          action={saveKeys}
          submitLabel="Save keys"
          extraButtons={<ActionButton action={testAiAction}>Test AI</ActionButton>}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Secret section="keys" name="anthropicKey" label="Anthropic (Claude) API key" isSet={keys.secretsSet.anthropicKey} hint="From platform.claude.com. Empty = keyword matching only (free)" />
            <Field label="AI model" hint="Opus = best quality. Haiku = ~40x cheaper and good enough for simple matching">
              <select name="aiModel" defaultValue={k.aiModel} className="input">
                <option value="claude-opus-5-5">Claude Opus 5.5 (best, ~₹2-3 per job)</option>
                <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (balanced, ~₹1 per job)</option>
                <option value="claude-haiku-5-5">Claude Haiku 5.5 (sabse sasta, ~₹0.1 per job)</option>
              </select>
            </Field>
            <Secret section="keys" name="jsearchKey" label="JSearch key (RapidAPI)" isSet={keys.secretsSet.jsearchKey} hint="rapidapi.com → JSearch → Subscribe (free plan)" />
            <Secret section="keys" name="hunterKey" label="Hunter.io key (optional)" isSet={keys.secretsSet.hunterKey} hint="Finds HR emails. Free plan: ~25 searches/month" />
            <Field label="Adzuna App ID" hint="developer.adzuna.com (free)">
              <input name="adzunaAppId" defaultValue={k.adzunaAppId} className="input" />
            </Field>
            <Secret section="keys" name="adzunaAppKey" label="Adzuna App Key" isSet={keys.secretsSet.adzunaAppKey} />
          </div>
        </ActionForm>
      </Card>

      {/* ---------------- NOTIFY ---------------- */}
      <Card title="Notifications (Telegram)" description="Create a bot with @BotFather in Telegram (it gives you the token), send /start to your bot, then get your chat id from @userinfobot">
        <ActionForm action={saveNotify} submitLabel="Save notifications" extraButtons={<ActionButton action={testTelegramAction}>Send test message</ActionButton>}>
          <div className="grid gap-4 md:grid-cols-3">
            <Secret section="notify" name="telegramBotToken" label="Bot token" isSet={notify.secretsSet.telegramBotToken} />
            <Field label="Chat ID">
              <input name="telegramChatId" defaultValue={n.telegramChatId} className="input" />
            </Field>
            <Field label="Daily summary time (hour)">
              <input name="summaryHour" type="number" min={0} max={23} defaultValue={n.summaryHour} className="input" />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-6">
            <Toggle name="dailySummary" defaultChecked={n.dailySummary} label="Daily summary" />
            <Toggle name="alertOnReply" defaultChecked={n.alertOnReply} label="Instant alert on a reply / interview" />
          </div>
        </ActionForm>
      </Card>

      <Card title="Automatic run (cron)" description="Two ways to run the bot automatically">
        <div className="space-y-2 text-sm text-slate-600">
          <p>
            <b>1. Local PC / VPS / Render:</b> set <code className="rounded bg-slate-100 px-1">ENABLE_INTERNAL_CRON=true</code> in <code className="rounded bg-slate-100 px-1">.env</code>. The app runs itself every 5 minutes.
          </p>
          <p>
            <b>2. Vercel / free hosting:</b> create a job on cron-job.org that runs every 10 minutes:
            <br />
            <code className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs">https://YOUR-APP-URL/api/cron?key=CRON_SECRET</code>
          </p>
          <p className="text-xs text-slate-400">Each run: job search (every {s.discoverEveryHours} hours) → 1 email (respecting the gap and daily limit) → inbox check (every 20 min) → daily summary.</p>
        </div>
      </Card>
    </div>
  );
}
