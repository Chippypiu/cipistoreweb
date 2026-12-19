/* Berjalan otomatis tiap 10 menit di server Netlify (tidak perlu Dashboard terbuka). */
import { loadSettings, scan, flush, supabaseReady } from "../lib/notify.mjs";

export default async () => {
  if (!supabaseReady()) return new Response("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diatur", { status: 500 });
  try {
    const settings = await loadSettings();
    const s = await scan(settings);
    const f = await flush(settings);
    console.log("notify-scheduled", JSON.stringify({ scan: s, flush: f }));
    return new Response("ok");
  } catch (e) { console.error("notify-scheduled gagal:", e.message); return new Response("gagal", { status: 500 }); }
};
export const config = { schedule: "*/10 * * * *" };
