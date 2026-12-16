/* Cipi Dashboard — inti: state, helper, modal, pemuatan data, navigasi, halaman Ringkasan. */
const { sb, esc, rp, fmtDate, fmtDateTime, dayKey, STATUS, PAY, SECRET, chip, waLink, waNorm, configured, C } = window.CIPI;
const $ = id => document.getElementById(id);
const COUNTED = ["pembayaran_terverifikasi", "diproses", "selesai"];   // dihitung sebagai penjualan
const S = { orders: [], invoices: [], payments: [], methods: [], categories: [], products: [], packages: [], costs: {}, expenses: [], testimonials: [], banners: [], rewards: [], rewardsMissing: false, promos: [], promosMissing: false, settings: {} };
const A = { pages: {}, page: "dash" };
const PUBLIC_KEYS = new Set(["store_name", "store_status", "announcement", "promo_title", "promo_text", "whatsapp_number", "admin_hours", "closed_note"]);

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
  const [orders, invoices, payments, methods, cats, prods, pkgs, costs, settings, expenses, testi, banners, rewards, promos] = await Promise.all([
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
    q(sb.from("promos").select("*").order("sort").order("created_at")).catch(() => null)     // null bila migration 05 belum dijalankan
  ]);
  Object.assign(S, { orders, invoices, payments, methods, categories: cats, products: prods, packages: pkgs, expenses, testimonials: testi, banners, rewards: rewards || [], rewardsMissing: rewards === null, promos: promos || [], promosMissing: promos === null });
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
  ["products", "🛍️", "Produk & Harga"], ["stock", "📦", "Stok"], ["news", "📣", "Pengumuman"], ["promos", "🏷️", "Promo"], ["banners", "🖼️", "Banner"], ["rewards", "🎁", "Rewards"], ["testi", "💬", "Testimoni"], ["finance", "📊", "Keuangan"], ["settings", "⚙️", "Pengaturan"]
];
const MOBILE_MAIN = ["dash", "orders", "invoices", "products"];
const pendingCount = () => S.orders.filter(o => o.status === "menunggu_konfirmasi").length;
function paintShell() {
  const open = String(setting("store_status", "OPEN")).toUpperCase() === "OPEN";
  $("storePill").textContent = open ? "● TOKO OPEN" : "● TOKO CLOSED"; $("storePill").classList.toggle("closed", !open);
  const n = pendingCount();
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
  const k = (location.hash.replace(/^#\//, "") || "dash").split("?")[0];
  A.page = (k === "menu" || A.pages[k]) ? k : "dash";
  render();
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
  return S.orders.filter(o => COUNTED.includes(o.status)).filter(o => { const k = dayKey(o.paid_at || o.created_at); return k >= fromKey && k <= toKey; });
}
function orderRowHTML(o, extra) {
  const isNew = o.status === "menunggu_konfirmasi";
  return `<div class="item${isNew ? " is-new" : ""}" data-order="${o.id}"><div class="l"><b>${isNew ? '<span class="newtag">BARU</span>' : ""}${esc(o.product_name)} · ${esc(o.package_name)}</b><small>${esc(o.customer_name || "Tanpa nama")} · ${esc(o.order_code)} · ${ago(o.created_at)}${o.source === "whatsapp_manual" ? " · WA" : ""}</small></div><div class="r"><b>${rp(o.total)}</b>${chip(STATUS, o.status)}${dupBadge(o)}${extra || ""}</div></div>`;
}
function bindOrderRows(root) { root.querySelectorAll("[data-order]").forEach(r => r.addEventListener("click", () => openOrder(r.dataset.order))); }
A.pages.dash = {
  render(el) {
    const today = dayKey(new Date()), month = today.slice(0, 7);
    const sToday = salesBetween(today, today), sMonth = salesBetween(month + "-01", month + "-31");
    const sum = a => a.reduce((t, o) => t + o.total, 0);
    const cnt = st => S.orders.filter(o => o.status === st).length;
    const todo = S.orders.filter(o => ["menunggu_konfirmasi", "pembayaran_terverifikasi", "diproses"].includes(o.status)).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).slice(0, 8);
    const lowStock = S.packages.filter(k => { const p = prodOf(k.product_id); return p && p.active && k.active && ((k.stock_status === "sold_out") || (k.stock_qty != null && k.stock_qty <= 2 && k.stock_status === "available")); }).slice(0, 6);
    el.innerHTML = `<div class="pagehead"><h2>Ringkasan</h2><button class="btn pink sm" id="addManual">+ Pesanan manual</button></div>
      <div class="kpis">
        <div class="kpi click" data-go="orders?menunggu_konfirmasi"><small>Perlu konfirmasi</small><b>${cnt("menunggu_konfirmasi")}</b></div>
        <div class="kpi click ${S.orders.some(isDupFlag) ? "warnk" : ""}" data-go="orders?dup"><small>Kemungkinan duplikat</small><b>${S.orders.filter(isDupFlag).length}</b></div>
        <div class="kpi click" data-go="orders?menunggu_pembayaran"><small>Menunggu pembayaran</small><b>${cnt("menunggu_pembayaran")}</b></div>
        <div class="kpi click" data-go="orders?proses"><small>Perlu diproses</small><b>${cnt("pembayaran_terverifikasi") + cnt("diproses")}</b></div>
        <div class="kpi"><small>Selesai hari ini</small><b>${S.orders.filter(o => o.status === "selesai" && o.completed_at && dayKey(o.completed_at) === today).length}</b></div>
        <div class="kpi"><small>Penjualan hari ini</small><b>${rp(sum(sToday))}</b></div>
        <div class="kpi"><small>Penjualan bulan ini</small><b>${rp(sum(sMonth))}</b></div>
        <div class="kpi"><small>Transaksi bulan ini</small><b>${sMonth.length}</b></div>
        <div class="kpi click" data-go="stock"><small>Stok perlu dicek</small><b>${lowStock.length}</b></div>
      </div>
      <h3 style="margin:6px 0 8px">Perlu tindakan</h3>
      <div id="todo">${todo.length ? todo.map(o => orderRowHTML(o)).join("") : `<div class="empty"><img src="../assets/mascot/mascot-heart.webp" alt="">Semua beres! Belum ada pesanan yang menunggu.</div>`}</div>
      ${lowStock.length ? `<h3 style="margin:14px 0 8px">Stok perlu dicek</h3>${lowStock.map(k => `<div class="item" data-go="stock"><div class="l"><b>${esc((prodOf(k.product_id) || {}).name)} · ${esc(k.nominal)}</b></div><div class="r"><span class="chip ${k.stock_status === "sold_out" ? "bad" : "wait"}">${k.stock_status === "sold_out" ? "Sold Out" : "Sisa " + k.stock_qty}</span></div></div>`).join("")}` : ""}`;
    bindOrderRows(el);
    el.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { A.orderFilter = b.dataset.go.includes("?") ? b.dataset.go.split("?")[1] : null; location.hash = "#/" + b.dataset.go.split("?")[0]; }));
    $("addManual").addEventListener("click", () => openManualOrder());
    A.redraw = () => render();
  }
};
