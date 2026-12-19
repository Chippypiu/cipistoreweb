/* CipiStore — logika notifikasi (dipakai Netlify Functions).
   RAHASIA hanya dibaca dari Environment Variables Netlify:
     SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, SITE_URL
   Tidak ada rahasia di frontend. Pesan galat TIDAK pernah memuat token. */

export const TZ = "Asia/Makassar";   // WITA

const env = (k) => (process.env[k] || "").trim();
export const telegramReady = () => !!(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_CHAT_ID"));
export const supabaseReady = () => !!(env("SUPABASE_URL") && env("SUPABASE_SERVICE_ROLE_KEY"));

/* ---------- pengaturan (disimpan di tabel store_settings oleh Dashboard) ---------- */
export const DEFAULTS = {
  tg_enabled: "1", tg_new_order: "1", tg_unpaid: "1", tg_late: "1", tg_expiry: "1",
  tg_exp7: "1", tg_exp3: "1", tg_exp1: "1",
  unpaid_after_hours: "6", late_grace_minutes: "30",
  dash_enabled: "1", dash_new_order: "1", dash_unpaid: "1", dash_late: "1", dash_expiry: "1"
};
const on = (s, k) => String(s[k] ?? DEFAULTS[k]) === "1";
const intOr = (v, d, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : d; };

/* ---------- Supabase REST (service role, hanya di server) ---------- */
async function rest(path, { method = "GET", body, headers = {} } = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(env("SUPABASE_URL").replace(/\/$/, "") + "/rest/v1/" + path, {
    method,
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status} pada ${path.split("?")[0]}`);
  return text ? JSON.parse(text) : null;
}
export async function loadSettings() {
  const rows = await rest("store_settings?select=key,value");
  return { ...DEFAULTS, ...Object.fromEntries((rows || []).map((r) => [r.key, r.value])) };
}

/* ---------- waktu (WITA) ---------- */
const dateKey = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d);        // YYYY-MM-DD
const fmtWita = (v) => v ? new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(v)).replace(/\./g, ":") + " WITA" : "";
export const daysBetween = (fromKey, toKey) => Math.round((Date.parse(toKey + "T00:00:00Z") - Date.parse(fromKey + "T00:00:00Z")) / 86400000);

/* ---------- aturan bisnis (murni, bisa diuji) ---------- */
const COUNTED = ["pembayaran_terverifikasi", "diproses", "selesai"];
export const isPaid = (o) => o.payment_status === "terverifikasi" || (o.payment_status !== "dibatalkan" && o.source === "whatsapp_manual" && COUNTED.includes(o.status));
export const isOpen = (o) => !["selesai", "dibatalkan"].includes(o.status);
export const workLabel = (o) => o.status === "dibatalkan" ? "Dibatalkan" : o.status === "selesai" ? "Selesai" : o.is_delayed ? "Delay" : o.status === "diproses" ? "Diproses" : "Menunggu";
/* Pengingat expired: pilih ambang AKTIF terkecil yang sudah tercapai (H-7/H-3/H-1). Satu kejadian = satu pengingat. */
export function expiryThreshold(daysLeft, enabled /* mis. [7,3,1] */) {
  if (daysLeft < 0) return null;
  const hit = enabled.filter((d) => daysLeft <= d).sort((a, b) => a - b);
  return hit.length ? hit[0] : null;
}

/* ---------- 1) pemindaian: membuat notifikasi (anti-duplikat lewat dedupe_key unik) ---------- */
const COLS = "id,order_code,customer_name,product_name,package_name,total,status,payment_status,source,created_at,estimated_at,expires_on,is_delayed";
async function insertNotifs(list) {
  if (!list.length) return 0;
  await rest("notifications?on_conflict=dedupe_key", { method: "POST", body: list, headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
  return list.length;
}
const who = (o) => `${o.order_code || ""} · ${o.product_name || ""} - ${o.package_name || ""} · ${o.customer_name || "Tanpa nama"}`;

export async function scan(settings, now = new Date()) {
  const out = { unpaid: 0, late: 0, expiry: 0, errors: [] };
  const iso = (ms) => new Date(ms).toISOString();
  const wantUnpaid = on(settings, "tg_unpaid") || on(settings, "dash_unpaid");
  const wantLate = on(settings, "tg_late") || on(settings, "dash_late");
  const wantExpiry = on(settings, "tg_expiry") || on(settings, "dash_expiry");

  if (wantUnpaid) try {
    const hours = intOr(settings.unpaid_after_hours, 6, 1, 720);
    const rows = await rest(`orders?select=${COLS}&status=not.in.(selesai,dibatalkan)&payment_status=neq.terverifikasi&created_at=gte.${iso(now - 7 * 864e5)}&created_at=lte.${iso(now - hours * 36e5)}&limit=200`);
    out.unpaid = await insertNotifs(rows.filter((o) => isOpen(o) && !isPaid(o)).map((o) => ({
      type: "unpaid", order_id: o.id, title: "Pesanan belum dibayar", body: who(o), dedupe_key: "unpaid:" + o.id
    })));
  } catch (e) { out.errors.push("unpaid: " + e.message); }

  if (wantLate) try {
    const grace = intOr(settings.late_grace_minutes, 30, 0, 10080);
    const rows = await rest(`orders?select=${COLS}&status=not.in.(selesai,dibatalkan)&estimated_at=not.is.null&estimated_at=lt.${iso(now - grace * 6e4)}&created_at=gte.${iso(now - 90 * 864e5)}&limit=200`);
    out.late = await insertNotifs(rows.filter(isOpen).map((o) => ({
      type: "late", order_id: o.id, title: "Pesanan terlambat", body: who(o) + " · estimasi " + fmtWita(o.estimated_at),
      dedupe_key: "late:" + o.id + ":" + Date.parse(o.estimated_at)      // estimasi diubah => peringatan baru boleh muncul
    })));
  } catch (e) { out.errors.push("late: " + e.message); }

  if (wantExpiry) try {
    const today = dateKey(now), enabled = [7, 3, 1].filter((d) => on(settings, "tg_exp" + d));
    const horizon = dateKey(new Date(now.getTime() + 8 * 864e5));
    const rows = await rest(`orders?select=${COLS}&status=neq.dibatalkan&expires_on=gte.${today}&expires_on=lte.${horizon}&limit=300`);
    const list = [];
    for (const o of rows) {
      const left = daysBetween(today, o.expires_on);
      const d = expiryThreshold(left, enabled.length ? enabled : [7, 3, 1]);   // bila semua H-x mati di Telegram, Dashboard tetap memakai jadwal bawaan
      if (d == null) continue;
      list.push({ type: "expiry", order_id: o.id, title: `Expired ${left === 0 ? "hari ini" : "H-" + left}`, body: who(o) + " · expired " + o.expires_on,
        dedupe_key: `expiry:${o.id}:${o.expires_on}:${d}` });          // tanggal expired berubah => jadwal baru
    }
    out.expiry = await insertNotifs(list);
  } catch (e) { out.errors.push("expiry: " + e.message); }
  return out;
}

/* ---------- 2) Telegram ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const rp = (n) => "Rp" + Number(n || 0).toLocaleString("id-ID");
const clean = (msg) => String(msg || "").split(env("TELEGRAM_BOT_TOKEN") || "\u0000").join("***").slice(0, 200);

export async function sendTelegram(html) {
  if (!telegramReady()) return { ok: false, error: "Bot Token / Chat ID belum diatur di Netlify" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env("TELEGRAM_CHAT_ID"), text: html, parse_mode: "HTML", disable_web_page_preview: true })
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.ok) return { ok: true };
    return { ok: false, error: clean(j.description || "Telegram menolak (HTTP " + res.status + ")") };
  } catch (e) { return { ok: false, error: "Tidak bisa menghubungi Telegram" }; }
}

const HEAD = { new_order: "🛍️ <b>Pesanan baru (website)</b>", unpaid: "💸 <b>Pesanan belum dibayar</b>", late: "⏰ <b>Pesanan terlambat</b>", expiry: "📅 <b>Pengingat expired</b>" };
export function formatMessage(n, o) {
  const link = env("SITE_URL") ? env("SITE_URL").replace(/\/$/, "") + "/admin/#/orders?o=" + o.id : "";
  const lines = [HEAD[n.type] || "<b>Notifikasi</b>"];
  if (n.type === "expiry") lines.push(esc(n.title));
  lines.push(
    `No: <b>${esc(o.order_code)}</b>`, `Pelanggan: ${esc(o.customer_name || "Tanpa nama")}`,
    `Produk: ${esc(o.product_name)} · ${esc(o.package_name)}`, `Total: ${rp(o.total)}`,
    `Pembayaran: ${isPaid(o) ? "Lunas" : "Belum Bayar"}`, `Status: ${workLabel(o)}`, `Dipesan: ${fmtWita(o.created_at)}`
  );
  if (o.estimated_at) lines.push(`Estimasi selesai: ${fmtWita(o.estimated_at)}`);
  if (o.expires_on) lines.push(`Expired: ${esc(o.expires_on)}`);
  if (link) lines.push(`<a href="${esc(link)}">Buka di Dashboard</a>`);
  return lines.join("\n");
}

/* ---------- 3) pengiriman: setiap notifikasi diklaim atomik, jadi tidak pernah terkirim ganda ---------- */
export async function flush(settings, now = new Date()) {
  const out = { sent: 0, failed: 0, skipped: 0 };
  // pulihkan klaim yang menggantung >10 menit (fungsi terhenti di tengah jalan)
  await rest(`notifications?tg_status=eq.sending&tg_claimed_at=lt.${new Date(now - 10 * 6e4).toISOString()}`, { method: "PATCH", body: { tg_status: "failed", tg_error: "Terputus saat mengirim" } });
  const rows = await rest(`notifications?select=*&or=(tg_status.eq.pending,and(tg_status.eq.failed,tg_attempts.lt.3))&created_at=gte.${new Date(now - 48 * 36e5).toISOString()}&order=id.asc&limit=20`);
  if (!rows.length) return out;
  const ids = [...new Set(rows.map((r) => r.order_id).filter(Boolean))];
  const orders = ids.length ? await rest(`orders?select=${COLS}&id=in.(${ids.join(",")})`) : [];
  const byId = new Map(orders.map((o) => [String(o.id), o]));
  const patch = (id, body, extra = "") => rest(`notifications?id=eq.${id}${extra}`, { method: "PATCH", body, headers: { Prefer: "return=representation" } });

  // Notifikasi sejenis untuk pesanan yang sama yang menunggu bersamaan (mis. estimasi/expired diubah sebelum terkirim):
  // kirim hanya yang terbaru, supaya admin tidak menerima pesan kembar.
  const newest = new Map();
  for (const n of rows) { const k = n.type + ":" + n.order_id; if (!newest.has(k) || n.id > newest.get(k)) newest.set(k, n.id); }
  for (const n of rows) {
    const o = byId.get(String(n.order_id));
    if (n.order_id && newest.get(n.type + ":" + n.order_id) !== n.id) { await patch(n.id, { tg_status: "skipped", tg_error: "Digantikan notifikasi yang lebih baru" }, "&tg_status=in.(pending,failed)"); out.skipped++; continue; }
    const typeOn = on(settings, "tg_" + n.type) && (n.type !== "expiry" || [7, 3, 1].some((d) => on(settings, "tg_exp" + d)));
    let skip = "";
    if (!on(settings, "tg_enabled")) skip = "Telegram dinonaktifkan";
    else if (!typeOn) skip = "Jenis notifikasi dinonaktifkan";
    else if (!o) skip = "Pesanan tidak ditemukan";
    else if (n.type === "unpaid" && (isPaid(o) || !isOpen(o))) skip = "Sudah dibayar/ditutup";
    else if (n.type === "late" && !isOpen(o)) skip = "Pesanan sudah ditutup";
    else if (n.type === "expiry" && o.status === "dibatalkan") skip = "Pesanan dibatalkan";
    else if (n.type === "expiry") { const d = Number((n.dedupe_key.split(":")[3])); if (d && !on(settings, "tg_exp" + d)) skip = `Pengingat H-${d} dinonaktifkan`; }
    if (skip) { await patch(n.id, { tg_status: "skipped", tg_error: skip }, "&tg_status=in.(pending,failed)"); out.skipped++; continue; }

    const claimed = await patch(n.id, { tg_status: "sending", tg_claimed_at: now.toISOString(), tg_attempts: n.tg_attempts + 1 }, "&tg_status=in.(pending,failed)");
    if (!claimed || !claimed.length) continue;                    // sudah diklaim proses lain
    const r = await sendTelegram(formatMessage(n, o));
    if (r.ok) { await patch(n.id, { tg_status: "sent", tg_sent_at: new Date().toISOString(), tg_error: null }); out.sent++; }
    else { await patch(n.id, { tg_status: "failed", tg_error: r.error }); out.failed++; }   // hanya mencatat; status pesanan tidak disentuh
  }
  return out;
}

/* ---------- verifikasi admin untuk fungsi yang dipanggil Dashboard ---------- */
export async function isAdminToken(token) {
  if (!token) return false;
  try {
    const key = env("SUPABASE_ANON_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
    const res = await fetch(env("SUPABASE_URL").replace(/\/$/, "") + "/rest/v1/rpc/is_admin", {
      method: "POST", headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: "{}"
    });
    return res.ok && (await res.json()) === true;
  } catch (e) { return false; }
}
