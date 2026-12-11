// Раз в день напоминает в Telegram о важных датах (дни рождения, годовщины).
// Секреты в Supabase: BOT_TOKEN — токен бота, CRON_SECRET — пароль для запуска.
const BOT = Deno.env.get("BOT_TOKEN") ?? "";
const SECRET = Deno.env.get("CRON_SECRET") ?? "";
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const APP_URL = "https://s000008867.github.io/garderob/";

async function send(chat: number, text: string) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chat,
      text,
      reply_markup: { inline_keyboard: [[{ text: "Открыть вишлист", web_app: { url: APP_URL } }]] },
    }),
  });
  return r.ok;
}

function daysLeft(date: string, today: number): number {
  const [, m, d] = String(date).split("-").map(Number);
  const y = new Date(today).getUTCFullYear();
  let next = Date.UTC(y, m - 1, d);
  if (next < today) next = Date.UTC(y + 1, m - 1, d);
  return Math.round((next - today) / 864e5);
}

Deno.serve(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  if (!SECRET || q.get("key") !== SECRET) return new Response("forbidden", { status: 403 });
  if (!BOT) return new Response("BOT_TOKEN is not set", { status: 500 });

  const r = await fetch(`${SB_URL}/rest/v1/spaces?select=code,data`, {
    headers: { apikey: SR, Authorization: `Bearer ${SR}` },
  });
  if (!r.ok) return new Response("db error " + r.status, { status: 500 });
  const spaces: any[] = await r.json();

  const msk = new Date(Date.now() + 3 * 3600e3);
  const today = Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate());
  const test = q.get("test") === "1";
  let sent = 0;

  for (const sp of spaces) {
    const d = sp.data || {};
    const prof: any[] = d.prof || [];
    const people: string[] = d.people || ["Он", "Она"];
    const del = d.del || {};
    const can = (i: number) => prof[i]?.tg && prof[i]?.notify;

    if (test) {
      for (const i of [0, 1]) if (can(i) && await send(prof[i].tg, "Напоминания из «Нашего шкафа» работают ✅")) sent++;
      continue;
    }
    for (const ev of (d.dates || [])) {
      if (!ev?.date || del[ev.id] >= (ev.m || 0)) continue;
      const left = daysLeft(ev.date, today);
      if (![7, 1, 0].includes(left)) continue;
      const whose = ev.who === 2 ? "" : ` — ${people[ev.who] ?? ""}`;
      const when = left === 7 ? "Через неделю" : left === 1 ? "Завтра" : "Сегодня";
      const tail = ev.who === 2 ? (left === 0 ? " 💞" : "") : left === 0 ? " 🎉" : " Самое время выбрать подарок 🎁";
      const text = `${when}: ${ev.title}${whose}.${tail}`;
      const to = ev.who === 2 ? [0, 1] : [1 - ev.who];
      for (const i of to) if (can(i) && await send(prof[i].tg, text)) sent++;
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { "Content-Type": "application/json" } });
});
