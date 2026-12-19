/* Tombol "Tes Koneksi Telegram" di Dashboard. Hanya admin; hanya mengembalikan berhasil/gagal. */
import { isAdminToken, sendTelegram, telegramReady, supabaseReady } from "../lib/notify.mjs";
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
export default async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "Method Not Allowed" }, 405);
  if (!supabaseReady()) return json({ ok: false, error: "Server belum dikonfigurasi (SUPABASE_URL / SERVICE_ROLE)" });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!(await isAdminToken(token))) return json({ ok: false, error: "Hanya admin yang boleh menguji" }, 403);
  if (!telegramReady()) return json({ ok: false, error: "Bot Token / Chat ID belum diatur di Netlify" });
  const r = await sendTelegram("✅ <b>Tes koneksi CipiStore</b>\nTelegram terhubung dengan Dashboard.");
  return json(r.ok ? { ok: true } : { ok: false, error: r.error });
};
