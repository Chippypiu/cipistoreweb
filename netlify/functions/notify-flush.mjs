/* Dipanggil website setelah pesanan tersimpan agar Telegram terkirim cepat. Tidak memakai data dari browser:
   hanya mengirim notifikasi yang SUDAH ada di database dan berstatus menunggu, jadi aman dipanggil siapa pun. */
import { loadSettings, flush, supabaseReady } from "../lib/notify.mjs";
let last = 0;
export default async (req) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  if (!supabaseReady()) return new Response("{}", { status: 200 });
  if (Date.now() - last < 5000) return new Response("{}", { status: 200 });      // batasi frekuensi
  last = Date.now();
  try { await flush(await loadSettings()); } catch (e) { console.error("notify-flush:", e.message); }
  return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
};
