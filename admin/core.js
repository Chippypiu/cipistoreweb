/* Cipi Dashboard — inti: state, helper, modal, pemuatan data, navigasi, halaman Ringkasan. */
const { sb, esc, rp, fmtDate, fmtDateTime, dayKey, STATUS, PAY, SECRET, chip, waLink, waNorm, configured, C } = window.CIPI;
const $ = id => document.getElementById(id);
const COUNTED = ["pembayaran_terverifikasi", "diproses", "selesai"];   // dihitung sebagai penjualan
const S = { orders: [], invoices: [], payments: [], methods: [], categories: [], products: [], packages: [], costs: {}, expenses: [], testimonials: [], banners: [], rewards: [], rewardsMissing: false, promos: [], promosMissing: false, notifs: [], notifMissing: false, migrated: false, settings: {} };
const A = { pages: {}, page: "dash" };
const PUBLIC_KEYS = new Set(["store_name", "store_status", "announcement", "promo_title", "promo_text", "whatsapp_number", "admin_hours", "closed_note"]);

/* ---------- status pengerjaan & pembayaran (lapisan di atas alur 7 tahap lama) ----------
   Alur lama (orders.status) tetap dipakai invoice/lacak. Dashboard menampilkan:
   Status pesanan: Menunggu · Diproses · Delay · Selesai · Dibatalkan   |   Pembayaran: Belum Bayar · Lunas
   Pembayaran TIDAK pernah berubah otomatis karena status pengerjaan berubah. */
const WORK = { menunggu: { label: "Menunggu", tone: "wait" }, diproses: { label: "Diproses", tone: "info" }, delay: { label: "Delay", tone: "bad" }, selesai: { label: "Selesai", tone: "done" }, dibatalkan: { label: "Dibatalkan", tone: "bad" } };
const PAY2 = { belum: { label: "Belum Bayar", tone: "wait" }, lunas: { label: "Lunas", tone: "ok" } };
// Lunas = pembayaran terverifikasi. Pesanan manual lama (dibuat sebelum v9) yang berstatus terbayar tanpa catatan pembayaran tetap dihitung Lunas.
const isPaid = o => o.payment_status === "terverifikasi" || (o.payment_status !== "dibatalkan" && o.source === "whatsapp_manual" && COUNTED.includes(o.status));
const isSale = o => isPaid(o) && o.status !== "dibatalkan";
const isOpen = o => !["selesai", "dibatalkan"].includes(o.status);
const workKey = o => o.status === "dibatalkan" ? "dibatalkan" : o.status === "selesai" ? "selesai" : o.is_delayed ? "delay" : o.status === "diproses" ? "diproses" : "menunggu";
const workChip = o => chip(WORK, workKey(o));
const payChip = o => chip(PAY2, isPaid(o) ? "lunas" : "belum");
const lateGraceMs = () => Math.max(0, parseInt(setting("late_grace_minutes", "30"), 10) || 0) * 60000;
const isLate = o => isOpen(o) && !!o.estimated_at && Date.now() > new Date(o.estimated_at).getTime() + lateGraceMs();
const lateChip = o => isLate(o) ? '<span class="chip bad">Terlambat</span>' : "";
// Waktu (WITA, tetap UTC+8): nilai <input datetime-local> <-> ISO
const TZW = "Asia/Makassar";
const toLocalInput = iso => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("sv-SE", { timeZone: TZW, hour12: false }).replace(" ", "T").slice(0, 16); };
const fromLocalInput = v => { v = String(v || "").trim(); if (!v) return null; if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return undefined; const d = new Date(v + ":00+08:00"); return isNaN(d) ? undefined : d.toISOString(); };
const wita = d => fmtDateTime(d) + " WITA";
function fmtDuration(ms) {
  if (ms == null || isNaN(ms) || ms < 0) return "-";
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d ? d + " hari" : "", h ? h + " jam" : "", (mm || (!d && !h)) ? mm + " menit" : ""].filter(Boolean).join(" ");
}
// Durasi aktual = waktu selesai - waktu pengerjaan dimulai (otomatis). Bila belum selesai: berjalan sejak dimulai.
const workDuration = o => o.started_at ? (o.completed_at ? { text: fmtDuration(new Date(o.completed_at) - new Date(o.started_at)), done: true } : (o.status === "diproses" ? { text: fmtDuration(Date.now() - new Date(o.started_at)) + " (berjalan)", done: false } : null)) : null;

/* ---------- helper umum ---------- */
async function q(p) { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; }
function toast(msg, bad) {
  const t = document.createElement("div"); t.className = "toast" + (bad ? " err" : ""); t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), bad ? 4500 : 2200);
}
async function guard(fn, okMsg) { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(e.message || "Terjadi kesalahan", true); return undefined; } }
async function copyText(t) { try { await navigator.clipboard.writeText(t); toast("Tersalin ✓"); } catch (e) { prompt("Salin:", t); } }
const num = v => { const n = parseInt(String(v ?? "").replace(/[^\d-]/g, ""), 10); return isNaN(n) ? null : n; };
const setting = (k, d = "") => (S.settings[k] !== undefined ? S.settings[k] : d);
const waAdmin = () => setting("whatsapp_number", C.WHATSAPP_FALLBACK || "");
const invoiceUrl = o => { const u = new URL("../invoice.html", location.href); u.searchParams.set("t", o.token); return u.href; };
const invOf = o => S.invoices.find(i => i.order_id === o.id);
const methodOf = o => { const i = invOf(o); return i && S.methods.find(m => m.id === i.payment_method_id); };
const ago = d => { const s = (Date.now() - new Date(d)) / 1000; if (s < 60) return "baru saja"; if (s < 3600) return Math.floor(s / 60) + " mnt lalu"; if (s < 86400) return Math.floor(s / 3600) + " jam lalu"; return fmtDate(d); };
const pkgOf = id => S.packages.find(k => k.id === id);
const prodOf = id => S.products.find(p => p.id === id);
function pkgStatusLabel(k) { return k.stock_status === "available" ? ((k.stock_qty != null && k.stock_qty <= 0) ? "Habis (qty 0)" : "Available") : k.stock_status === "sold_out" ? "Sold Out" : "Coming Soon"; }
function download(name, text, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- modal bertumpuk ---------- */
function openModal(title, html, opts = {}) {
  const back = document.createElement("div"); back.className = "back";
  back.innerHTML = `<div class="modal ${opts.wide ? "wide" : ""}" role="dialog" aria-modal="true"><div class="mh"><h3>${title}</h3><button class="x" aria-label="Tutup">×</button></div><div class="mb">${html}</div></div>`;
  $("modals").appendChild(back); document.body.style.overflow = "hidden";
  const api = { el: back, body: back.querySelector(".mb"), close() { back.remove(); if (!$("modals").children.length) document.body.style.overflow = ""; if (opts.onClose) opts.onClose(); } };
  back.querySelector(".x").addEventListener("click", api.close);
  back.addEventListener("mousedown", e => { if (e.target === back) api.close(); });
  return api;
}
const confirmBox = (msg) => window.confirm(msg);

/* ---------- pemuatan data ---------- */
async function refreshAll() {
  const [orders, invoices, payments, methods, cats, prods, pkgs, costs, settings, expenses, testi, banners, rewards, promos, notifs] = await Promise.all([
    q(sb.from("orders").select("*").order("created_at", { ascending: false }).limit(2000)),
    q(sb.from("invoices").select("*")),
    q(sb.from("payments").select("*").order("verified_at", { ascending: false }).limit(1000)),
    q(sb.from("payment_methods").select("*").order("sort")),
    q(sb.from("categories").select("*").order("sort")),
    q(sb.from("products").select("*").order("sort")),
    q(sb.from("product_packages").select("*").order("sort")),
    q(sb.from("package_costs").select("*")),
    q(sb.from("store_settings").select("*")),
    q(sb.from("expenses").select("*").order("spent_on", { ascending: false }).limit(2000)),
    q(sb.from("testimonials").select("*").order("sort").order("created_at", { ascending: false })),
    q(sb.from("banners").select("*").order("sort")).catch(() => []),      // [] bila migration 03 belum dijalankan
    q(sb.from("rewards").select("*").order("sort").order("created_at")).catch(() => null),   // null bila migration 04 belum dijalankan
    q(sb.from("promos").select("*").order("sort").order("created_at")).catch(() => null),     // null bila migration 05 belum dijalankan
    q(sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(300)).catch(() => null)   // null bila migration 09 belum dijalankan
  ]);
  Object.assign(S, { orders, invoices, payments, methods, categories: cats, products: prods, packages: pkgs, expenses, testimonials: testi, banners, rewards: rewards || [], rewardsMissing: rewards === null, promos: promos || [], promosMissing: promos === null, notifs: notifs || [], notifMissing: notifs === null, migrated: orders.length ? Object.prototype.hasOwnProperty.call(orders[0], "is_delayed") : S.migrated });
  S.costs = Object.fromEntries(costs.map(c => [c.package_id, c.cost]));
  S.settings = Object.fromEntries(settings.map(s => [s.key, s.value]));
  paintShell();
}
async function saveSettings(obj) {
  const rows = Object.entries(obj).map(([key, value]) => ({ key, value: String(value ?? ""), is_public: PUBLIC_KEYS.has(key), updated_at: new Date().toISOString() }));
  await q(sb.from("store_settings").upsert(rows, { onConflict: "key" }));
  Object.assign(S.settings, Object.fromEntries(rows.map(r => [r.key, r.value])));
  paintShell();
}

/* ---------- penanda KEMUNGKINAN pesanan duplikat ----------
   Dua sumber, digabung:
   (a) tanda dari server: kolom orders.dup_of (diisi fungsi create_order setelah database/08 diaktifkan);
   (b) deteksi di Dashboard (tanpa SQL): nomor WA + paket + data game sama, dibuat dalam 24 jam setelah pesanan lain yang belum dibatalkan.
   Ini hanya PENANDA untuk admin; tidak ada pesanan yang dibatalkan/digabung otomatis. */
const DUP_WINDOW_MS = 24 * 3600 * 1000;
const dupFormKey = f => { f = f || {}; return JSON.stringify(Object.keys(f).sort().map(k => [k, String(f[k] ?? "").trim().toLowerCase()])); };
let dupIdx = { src: null, map: null };
function dupIndex() {
  if (dupIdx.src === S.orders) return dupIdx.map;
  const map = new Map();
  for (const o of S.orders) {
    if (!o.whatsapp || !o.package_id) continue;
    const k = o.whatsapp + "|" + o.package_id + "|" + dupFormKey(o.form_data);
    (map.get(k) || map.set(k, []).get(k)).push(o);
  }
  map.forEach(a => a.sort((x, y) => new Date(x.created_at) - new Date(y.created_at)));
  dupIdx = { src: S.orders, map };
  return map;
}
const dupKeyOf = o => o.whatsapp + "|" + o.package_id + "|" + dupFormKey(o.form_data);
// Pesanan yang menjadi "asli" bagi o (lebih dulu), atau null.
function dupOf(o) {
  if (o.dup_of) { const f = S.orders.find(x => x.id === o.dup_of); if (f) return f; }
  if (!o.whatsapp || !o.package_id) return null;
  const same = dupIndex().get(dupKeyOf(o)) || [];
  let best = null;
  for (const x of same) {
    if (x.id === o.id || x.status === "dibatalkan") continue;
    const dt = new Date(o.created_at) - new Date(x.created_at);
    if (dt > 0 && dt <= DUP_WINDOW_MS) best = x;
  }
  return best;
}
// Semua pesanan serupa lain (sebelum atau sesudah) — untuk panel di detail pesanan.
function dupRelated(o) {
  if (!o.whatsapp || !o.package_id) return [];
  return (dupIndex().get(dupKeyOf(o)) || []).filter(x => x.id !== o.id && Math.abs(new Date(o.created_at) - new Date(x.created_at)) <= DUP_WINDOW_MS);
}
const dupHasColumns = () => S.orders.length > 0 && Object.prototype.hasOwnProperty.call(S.orders[0], "dup_reviewed");
function dupReviewed(o) {
  if (Object.prototype.hasOwnProperty.call(o, "dup_reviewed")) return !!o.dup_reviewed;
  try { return localStorage.getItem("cipi_dup_ok:" + o.id) === "1"; } catch (e) { return false; }
}
async function dupMarkReviewed(o) {
  if (Object.prototype.hasOwnProperty.call(o, "dup_reviewed")) { await q(sb.from("orders").update({ dup_reviewed: true }).eq("id", o.id)); return; }
  try { localStorage.setItem("cipi_dup_ok:" + o.id, "1"); } catch (e) { /* abaikan */ }
}
// true bila pesanan masih terbuka, tampak serupa dengan pesanan lain, dan belum ditinjau admin
const isDupFlag = o => !["selesai", "dibatalkan"].includes(o.status) && !dupReviewed(o) && !!dupOf(o);
const dupBadge = o => isDupFlag(o) ? `<span class="dupchip" title="Mirip pesanan ${esc((dupOf(o) || {}).order_code)}">⚠ Kemungkinan duplikat</span>` : "";

/* ---------- template pesan WhatsApp ---------- */
const TPL_DEFAULT = {
  confirm: "Hi {nama}! 🌸 Pesananmu di CipiStore sudah kami cek dan bisa diproses.\n\nKode: {kode}\nProduk: {produk} - {paket}\nHarga: {total}\n\nInvoice dan cara bayar segera kami kirim ya. Mohon tunggu sebentar ♡",
  invoice: "Hi {nama}! Ini invoice pesananmu ♡\n\nKode: {kode}\nProduk: {produk} - {paket}\nTotal: {total}\n\nBuka invoice & cara bayar di sini:\n{link}\n\nSetelah bayar, kabari kami di chat ini ya. Pembayaran kami cek manual.",
  paid: "Hi {nama}! Pembayaran pesanan {kode} sudah kami verifikasi, terima kasih ♡ Pesananmu segera kami proses.\n\nStatus: {link}",
  done: "Hi {nama}! Pesanan {kode} ({produk} - {paket}) sudah selesai ♡ Terima kasih sudah belanja di CipiStore!\n\n{link}",
  cancel: "Hi {nama}, mohon maaf pesanan {kode} ({produk} - {paket}) kami batalkan. {alasan}\nHubungi kami kalau ada pertanyaan ya."
};
const TPL_FOR = { menunggu_konfirmasi: "confirm", dikonfirmasi: "confirm", menunggu_pembayaran: "invoice", pembayaran_terverifikasi: "paid", diproses: "paid", selesai: "done", dibatalkan: "cancel" };
const tplText = k => setting("tpl_" + k, "") || TPL_DEFAULT[k];
function fillTpl(text, o) {
  return text.replace(/\{nama\}/g, o.customer_name || "kak").replace(/\{kode\}/g, o.order_code).replace(/\{produk\}/g, o.product_name)
    .replace(/\{paket\}/g, o.package_name).replace(/\{total\}/g, rp(o.total)).replace(/\{link\}/g, invoiceUrl(o)).replace(/\{alasan\}/g, o.cancel_reason || "");
}

/* ---------- kerangka: navigasi, status toko ---------- */
const NAV = [
  ["dash", "🏠", "Ringkasan"], ["orders", "🧾", "Pesanan"], ["invoices", "💌", "Invoice"], ["payments", "💳", "Pembayaran"],
  ["products", "🛍️", "Produk & Harga"], ["stock", "📦", "Stok"], ["news", "📣", "Pengumuman"], ["categories", "🗂️", "Kategori"], ["promos", "🏷️", "Promo"], ["banners", "🖼️", "Banner"], ["rewards", "🎁", "Rewards"], ["testi", "💬", "Testimoni"], ["finance", "📊", "Keuangan"], ["notifs", "🔔", "Notifikasi"], ["settings", "⚙️", "Pengaturan"]
];
const MOBILE_MAIN = ["dash", "orders", "invoices", "products"];
const pendingCount = () => S.orders.filter(o => o.status === "menunggu_konfirmasi").length;
function paintShell() {
  const open = String(setting("store_status", "OPEN")).toUpperCase() === "OPEN";
  $("storePill").textContent = open ? "● TOKO OPEN" : "● TOKO CLOSED"; $("storePill").classList.toggle("closed", !open);
  const n = pendingCount();
  paintBell();
  document.title = (n ? `(${n}) ` : "") + "Cipi Dashboard — CipiStore";
  $("side").innerHTML = NAV.map(([k, i, l]) => `<a href="#/${k}" class="${A.page === k ? "on" : ""}"><span>${i}</span>${l}${k === "orders" && n ? `<span class="dot">${n}</span>` : ""}</a>`).join("");
  const main = NAV.filter(x => MOBILE_MAIN.includes(x[0]));
  $("bottomNav").innerHTML = main.map(([k, i, l]) => `<a href="#/${k}" class="${A.page === k ? "on" : ""}"><span class="i">${i}</span>${l.split(" ")[0]}${k === "orders" && n ? `<span class="dot">${n}</span>` : ""}</a>`).join("")
    + `<a href="#/menu" class="${!MOBILE_MAIN.includes(A.page) ? "on" : ""}"><span class="i">☰</span>Menu</a>`;
}
$("storePill").addEventListener("click", async () => {
  const open = String(setting("store_status", "OPEN")).toUpperCase() === "OPEN";
  if (!confirmBox(open ? "Ubah status toko menjadi CLOSED? Pelanggan tetap bisa kirim permintaan, tapi akan masuk antrean." : "Buka toko (OPEN)?")) return;
  await guard(() => saveSettings({ store_status: open ? "CLOSED" : "OPEN" }), open ? "Toko CLOSED" : "Toko OPEN");
  render();
});

function route() {
  const [k0, qs] = (location.hash.replace(/^#\//, "") || "dash").split("?");
  const k = k0;
  A.page = (k === "menu" || A.pages[k]) ? k : "dash";
  render();
  // tautan dari Telegram/notifikasi: #/orders?o=<id> membuka detail pesanan
  const oid = qs && new URLSearchParams(qs).get("o");
  if (oid && S.orders.some(x => String(x.id) === oid)) openOrder(oid);
}
function render() {
  paintShell();
  const el = $("page");
  if (A.page === "menu") {
    el.innerHTML = `<div class="pagehead"><h2>Menu</h2></div>` + NAV.map(([k, i, l]) => `<a class="item" href="#/${k}" style="text-decoration:none"><div class="l"><b>${i} ${l}</b></div><span>›</span></a>`).join("");
    return;
  }
  el.innerHTML = ""; A.redraw = null; A.pages[A.page].render(el);
  window.scrollTo(0, 0);
}

/* ---------- halaman: Ringkasan ---------- */
function salesBetween(fromKey, toKey) {
  return S.orders.filter(isSale).filter(o => { const k = dayKey(o.paid_at || o.created_at); return k >= fromKey && k <= toKey; });
}
function orderRowHTML(o, extra) {
  const isNew = o.status === "menunggu_konfirmasi";
  return `<div class="item${isNew ? " is-new" : ""}" data-order="${o.id}"><div class="l"><b>${isNew ? '<span class="newtag">BARU</span>' : ""}${esc(o.product_name)} · ${esc(o.package_name)}</b><small>${esc(o.customer_name || "Tanpa nama")} · ${esc(o.order_code)} · ${ago(o.created_at)}${o.source === "whatsapp_manual" ? " · WA manual" : ""}</small></div><div class="r"><b>${rp(o.total)}</b><span class="chips">${workChip(o)}${payChip(o)}${lateChip(o)}</span>${dupBadge(o)}${extra || ""}</div></div>`;
}
function bindOrderRows(root) { root.querySelectorAll("[data-order]").forEach(r => r.addEventListener("click", () => openOrder(r.dataset.order))); }
/* Ringkasan penjualan per periode. OMZET = tagihan pesanan yang sudah LUNAS (uang diterima). Belum Bayar dipisah dan
   TIDAK dihitung sebagai uang masuk. Keuntungan hanya dihitung dari pesanan Lunas yang modalnya terisi; sisanya dilaporkan, bukan ditebak. */
const PERIODS = [["today", "Hari ini"], ["7d", "7 hari"], ["month", "Bulan ini"], ["all", "Semua"]];
function periodRange(k) {
  const today = dayKey(new Date());
  if (k === "today") return [today, today];
  if (k === "7d") return [dayKey(Date.now() - 6 * 864e5), today];
  if (k === "month") return [today.slice(0, 7) + "-01", today.slice(0, 7) + "-31"];
  return ["0000-00-00", "9999-99-99"];
}
function summarize(periodKey) {
  const [from, to] = periodRange(periodKey);
  const inP = (o, d) => { const k = dayKey(d); return k >= from && k <= to; };
  const live = S.orders.filter(o => o.status !== "dibatalkan");
  const created = live.filter(o => inP(o, o.created_at));
  const sales = S.orders.filter(isSale).filter(o => inP(o, o.paid_at || o.created_at));
  const unpaid = created.filter(o => !isPaid(o));
  const withCost = sales.filter(o => o.cost != null);
  return {
    omzet: sales.reduce((t, o) => t + o.total, 0), salesCount: sales.length,
    orders: created.length,
    done: created.filter(o => o.status === "selesai").length,
    proc: created.filter(o => o.status === "diproses" && !o.is_delayed).length,
    delay: created.filter(o => isOpen(o) && o.is_delayed).length,
    unpaidCount: unpaid.length, unpaidSum: unpaid.reduce((t, o) => t + o.total, 0),
    profit: withCost.reduce((t, o) => t + (o.total - o.cost), 0), profitN: withCost.length, noCost: sales.length - withCost.length
  };
}
A.pages.dash = {
  render(el) {
    const today = dayKey(new Date());
    const cnt = st => S.orders.filter(o => o.status === st).length;
    const todo = S.orders.filter(o => ["menunggu_konfirmasi", "pembayaran_terverifikasi", "diproses"].includes(o.status)).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).slice(0, 8);
    const lowStock = S.packages.filter(k => { const p = prodOf(k.product_id); return p && p.active && k.active && ((k.stock_status === "sold_out") || (k.stock_qty != null && k.stock_qty <= 2 && k.stock_status === "available")); }).slice(0, 6);
    const late = S.orders.filter(isLate).length;
    A.dashPeriod = A.dashPeriod || "month";
    el.innerHTML = `<div class="pagehead"><h2>Ringkasan</h2><button class="btn pink sm" id="addManual">+ Pesanan manual</button></div>
      ${S.migrated ? "" : `<div class="notice warn">Fitur baru (jadwal, Delay, riwayat, notifikasi) aktif setelah <b>database/09_dashboard_v9.sql</b> dijalankan di Supabase. Sampai itu, Dashboard tetap bekerja seperti biasa.</div>`}
      <div class="kpis">
        <div class="kpi click" data-go="orders?menunggu_konfirmasi"><small>Perlu konfirmasi</small><b>${cnt("menunggu_konfirmasi")}</b></div>
        <div class="kpi click ${S.orders.some(isDupFlag) ? "warnk" : ""}" data-go="orders?dup"><small>Kemungkinan duplikat</small><b>${S.orders.filter(isDupFlag).length}</b></div>
        <div class="kpi click" data-go="orders?menunggu_pembayaran"><small>Menunggu pembayaran</small><b>${cnt("menunggu_pembayaran")}</b></div>
        <div class="kpi click" data-go="orders?proses"><small>Perlu diproses</small><b>${cnt("pembayaran_terverifikasi") + cnt("diproses")}</b></div>
        <div class="kpi click ${late ? "warnk" : ""}" data-go="orders?late"><small>Terlambat</small><b>${late}</b></div>
        <div class="kpi"><small>Selesai hari ini</small><b>${S.orders.filter(o => o.status === "selesai" && o.completed_at && dayKey(o.completed_at) === today).length}</b></div>
        <div class="kpi click" data-go="stock"><small>Stok perlu dicek</small><b>${lowStock.length}</b></div>
      </div>
      <div class="card" id="sumCard"></div>
      <h3 style="margin:6px 0 8px">Perlu tindakan</h3>
      <div id="todo">${todo.length ? todo.map(o => orderRowHTML(o)).join("") : `<div class="empty"><img src="../assets/mascot/mascot-heart.webp" alt="">Semua beres! Belum ada pesanan yang menunggu.</div>`}</div>
      ${lowStock.length ? `<h3 style="margin:14px 0 8px">Stok perlu dicek</h3>${lowStock.map(k => `<div class="item" data-go="stock"><div class="l"><b>${esc((prodOf(k.product_id) || {}).name)} · ${esc(k.nominal)}</b></div><div class="r"><span class="chip ${k.stock_status === "sold_out" ? "bad" : "wait"}">${k.stock_status === "sold_out" ? "Sold Out" : "Sisa " + k.stock_qty}</span></div></div>`).join("")}` : ""}`;
    const drawSum = () => {
      const m = summarize(A.dashPeriod);
      $("sumCard").innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h3 style="margin:0">Ringkasan penjualan</h3><select id="sumP" style="width:auto">${PERIODS.map(([k, l]) => `<option value="${k}" ${k === A.dashPeriod ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="kpis" style="margin-top:10px">
          <div class="kpi"><small>Omzet (sudah Lunas)</small><b>${rp(m.omzet)}</b></div>
          <div class="kpi"><small>Estimasi keuntungan</small><b>${m.profitN ? rp(m.profit) : "-"}</b></div>
          <div class="kpi"><small>Jumlah pesanan</small><b>${m.orders}</b></div>
          <div class="kpi"><small>Selesai</small><b>${m.done}</b></div>
          <div class="kpi"><small>Sedang diproses</small><b>${m.proc}${m.delay ? ` <i class="cnt">+${m.delay} delay</i>` : ""}</b></div>
          <div class="kpi ${m.unpaidCount ? "warnk" : ""}"><small>Belum dibayar</small><b>${m.unpaidCount}</b><small>${rp(m.unpaidSum)} belum diterima</small></div>
        </div>
        <div class="hint">Omzet = pesanan yang sudah Lunas, dihitung dari tanggal bayar. Pesanan Belum Bayar tidak dihitung sebagai uang masuk. Keuntungan = total − modal, hanya dari ${m.profitN} pesanan Lunas yang modalnya terisi${m.noCost ? ` (${m.noCost} pesanan Lunas belum ada modal, tidak ikut dihitung)` : ""}. Jumlah pesanan tidak menghitung yang dibatalkan.</div>`;
      $("sumP").addEventListener("change", e => { A.dashPeriod = e.target.value; drawSum(); });
    };
    drawSum();
    bindOrderRows(el);
    el.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { A.orderFilter = b.dataset.go.includes("?") ? b.dataset.go.split("?")[1] : null; location.hash = "#/" + b.dataset.go.split("?")[0]; }));
    $("addManual").addEventListener("click", () => openManualOrder());
    A.redraw = () => render();
  }
};
