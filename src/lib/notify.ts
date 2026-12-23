import "server-only";
import type { NotifyConfig } from "./config";

/** Send a Telegram message. Get the token from @BotFather and your chat id from @userinfobot. */
export async function telegram(cfg: NotifyConfig, text: string): Promise<void> {
  if (!cfg.telegramBotToken || !cfg.telegramChatId) return;
  const res = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: cfg.telegramChatId, text, disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`Telegram error ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
