/* Website Order CipiStore — membaca katalog dari database & mengirim permintaan pesanan. */
const { sb, configured, esc, rp, SECRET, waLink, C, mediaUrl, loadRewards, loadPromos, promoLive, ticketHTML } = window.CIPI;
const $ = id => document.getElementById(id);
const DEFAULT_SLIDES = $("slides").innerHTML;          // banner bawaan, dipakai jika Dashboard belum punya banner aktif
const setText = (id, t) => { const e = $(id); if (e) e.textContent = t; };
const setHref = (id, u) => { const e = $(id); if (e) e.href = u; };      // aman jika elemen tidak ada

let cats = [], products = [], settings = {}, storeOpen = true;
let pendingCoupon = "", currentCategory = "Semua", current = null, chosenId = null, pickTab = "", busy = false;

const waNumber = () => settings.whatsapp_number || C.WHATSAPP_FALLBACK || "";

/* ---------- status paket / produk ---------- */
function pkgStatus(k) {
  if (k.price == null || k.stock_status === "coming_soon") return "soon";
  if (k.stock_status === "sold_out" || (k.stock_qty != null && k.stock_qty <= 0)) return "sold";
  return "ok";
}
const stLabel = { ok: "Available", sold: "Sold Out", soon: "Coming Soon" };
function buildProducts(prods, pkgs) {
  const catById = new Map(cats.map(c => [c.id, c]));
  return prods.map(p => {
    const packages = pkgs.filter(k => k.product_id === p.id).map(k => ({ ...k, st: pkgStatus(k) }));
    const sts = packages.map(k => k.st);
    const labels = new Set((p.labels || []).map(x => String(x).toLowerCase().trim()));
    return {
      ...p, labels, packages,
      group: (catById.get(p.category_id) || {}).name || "Lainnya",
      status: sts.includes("ok") ? "ok" : (sts.includes("sold") && !sts.includes("soon") ? "sold" : "soon")
    };
  });
}
const minPrice = p => { const n = p.packages.filter(k => k.st === "ok").map(k => k.price); return n.length ? Math.min(...n) : null; };
const showPrice = k => k.price != null ? rp(k.price) : "Harga segera";

/* ---------- tampilan katalog ---------- */
function iconHTML(p) {
  const emoji = esc(p.icon || "🛍️");
  if (!p.image) return `<span class="ic">${emoji}</span>`;
  return `<span class="ic"><img src="${esc(mediaUrl(p.image))}" alt="${esc(p.name)}" loading="lazy" onerror="this.parentNode.textContent=this.dataset.e" data-e="${emoji}"></span>`;
}
function cardHTML(p) {
  const mp = minPrice(p), idx = products.indexOf(p), disabled = p.status !== "ok";
  const L = p.labels;
  const badges = [L.has("best seller") || L.has("bestseller") ? '<span class="badge best">⭐ Terlaris!</span>' : "",
    L.has("new") || L.has("baru") ? '<span class="badge new">Baru!</span>' : "",
    L.has("promo") ? '<span class="badge promo">Promo</span>' : ""].join("");
  const mini = p.status === "sold" ? '<img class="mini" src="assets/mascot/mascot-crying.webp" alt="" loading="lazy">' : "";
  const priceTxt = mp !== null ? `<small>mulai dari</small>${rp(mp)}` : (p.status === "sold" ? "Stok habis" : "Harga segera");
  return `<article class="prod ${disabled ? "dim" : ""}">
    <div class="thumb">${badges ? `<div class="badges">${badges}</div>` : ""}${iconHTML(p)}${mini}</div>
    <div class="prod-top"><span class="st ${p.status}">${stLabel[p.status]}</span></div>
    <div class="cat-label">${esc(p.group)}</div>
    <h3>${esc(p.name)}</h3>
    <p>${esc(p.description || "Detail produk segera hadir.")}</p>
    <div class="prod-bottom"><div class="price">${priceTxt}</div>
    <button class="btn sm block" data-open="${idx}">Detail Produk</button></div>
  </article>`;
}
const bindCards = root => root.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => openProduct(products[+b.dataset.open])));

function renderCats() {
  $("cats").innerHTML = cats.map(c => `<button class="cat ${c.name === currentCategory ? "on" : ""}" data-go="${esc(c.name)}"><span class="ico">${esc(c.icon)}</span><b>${esc(c.name)}</b><small>${esc(c.subtitle)}</small></button>`).join("");
  $("cats").querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { setCat(b.dataset.go); $("productGrid").scrollIntoView({ behavior: "smooth", block: "start" }); }));
  $("filters").innerHTML = ["Semua", ...cats.map(c => c.name)].map(n => `<button class="filter ${n === currentCategory ? "on" : ""}" data-category="${esc(n)}">${esc(n)}</button>`).join("");
}
function renderCatalog(msg) {
  const g = $("productGrid");
  if (msg) { g.innerHTML = `<div class="empty"><img src="assets/mascot/mascot-crying.webp" alt="">${esc(msg)}</div>`; return; }
  const q = $("searchInput").value.trim().toLowerCase();
  const list = products.filter(p => (currentCategory === "Semua" || p.group === currentCategory) && [p.name, p.description, p.group].join(" ").toLowerCase().includes(q));
  if (!products.length) { renderCatalog("Katalog sedang disiapkan. Produk akan segera hadir ya!"); return; }
  if (!list.length) { renderCatalog("Produk tidak ditemukan. Coba kata kunci atau kategori lain ya."); return; }
  g.innerHTML = list.map(cardHTML).join(""); bindCards(g);
}
function renderPicks() {
  const sets = {
    "Unggulan": products.filter(p => p.featured),
    "Best Seller": products.filter(p => p.labels.has("best seller") || p.labels.has("bestseller")),
    "Baru": products.filter(p => p.labels.has("new") || p.labels.has("baru"))
  };
  const avail = Object.keys(sets).filter(k => sets[k].length);
  $("pilihan").hidden = !avail.length;
  if (!avail.length) return;
  if (!avail.includes(pickTab)) pickTab = avail[0];
  $("pickTabs").innerHTML = avail.map(k => `<button class="tab ${k === pickTab ? "on" : ""}" data-tab="${k}">${k === "Baru" ? "New Arrivals" : k}</button>`).join("");
  $("pickTabs").querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { pickTab = b.dataset.tab; renderPicks(); }));
  $("pickGrid").innerHTML = sets[pickTab].map(cardHTML).join(""); bindCards($("pickGrid"));
}
function renderAll() { renderCats(); renderCatalog(); renderPicks(); }

/* ---------- detail produk & form pesanan ---------- */
function openProduct(p) {
  current = p; chosenId = null;
  const m = $("modalBody");
  const pk = p.packages.map(k => {
    const sisa = k.st === "ok" && k.stock_qty != null && k.stock_qty <= 5 ? `<em class="sisa" style="color:#b7791f">Sisa ${k.stock_qty}</em>` : "";
    return `<button class="pkg" data-pkg="${k.id}" ${k.st !== "ok" ? "disabled" : ""}><b>${esc(k.nominal)}</b><span>${showPrice(k)}</span>${k.st === "sold" ? "<em>Sold Out</em>" : (k.st === "soon" ? '<em class="soon">Coming Soon</em>' : sisa)}</button>`;
  }).join("");
  let notice = "";
  if (p.status === "sold") notice = `<div class="stat-box"><img src="assets/mascot/mascot-crying.webp" alt="Maskot sedih"><p class="hint">Yah, produk ini sedang Sold Out. Cek lagi nanti ya!</p></div>`;
  else if (p.status === "soon") notice = `<div class="stat-box"><p class="hint">Produk ini belum bisa dipesan. Harga dan paket akan segera tersedia ✦</p></div>`;
  else if (!storeOpen) notice = `<div class="notice warn">Toko sedang <b>CLOSED</b>. Kamu tetap bisa kirim permintaan pesanan; admin memeriksanya saat toko buka. Jangan bayar dulu sebelum ada konfirmasi.</div>`;
  m.innerHTML = `<div class="mhead"><div class="thumb">${iconHTML(p)}</div><div><span class="st ${p.status}">${stLabel[p.status]}</span><h3 id="mTitle">${esc(p.name)}</h3><div class="hint" style="margin:0">${esc(p.group)}</div></div></div>
    <p class="mdesc">${esc(p.description || "")}</p>
    ${p.estimasi ? `<div class="hint">⏱ Estimasi proses: ${esc(p.estimasi)}</div>` : ""}
    <div class="lbl">Pilih paket</div>${p.packages.length ? `<div class="pkgs">${pk}</div>` : '<p class="hint">Paket belum tersedia.</p>'}
    ${p.ketentuan ? `<div class="lbl">Ketentuan</div><div class="hint" style="font-size:13px">${esc(p.ketentuan)}</div>` : ""}
    ${notice}<div id="orderArea"></div>`;
  m.querySelectorAll("[data-pkg]:not(:disabled)").forEach(b => b.addEventListener("click", () => {
    chosenId = b.dataset.pkg;
    m.querySelectorAll(".pkg").forEach(x => x.classList.toggle("on", x === b));
    renderForm();
  }));
  const okPk = p.packages.filter(k => k.st === "ok");
  if (okPk.length === 1) m.querySelector(`[data-pkg="${okPk[0].id}"]`).click();
  $("modalBack").classList.add("show"); document.body.style.overflow = "hidden";
}
function formFields(t) {
  if (t === "roblox") return `<label class="field"><span>Username Roblox *</span><input id="f1" maxlength="20" autocomplete="off" autocapitalize="off" placeholder="contoh: usernamekamu"><div class="hint">Cukup username. Jangan tulis password.</div></label>`;
  if (t === "mlbb") return `<div class="two"><label class="field"><span>User ID *</span><input id="f1" inputmode="numeric" maxlength="20" autocomplete="off" placeholder="contoh: 12345678"></label><label class="field"><span>Server ID *</span><input id="f2" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="contoh: 1234"></label></div>`;
  return `<label class="field"><span>Catatan (opsional)</span><input id="f1" maxlength="200" autocomplete="off" placeholder="hanya jika memang diperlukan admin"></label>`;
}
function renderForm(keep) {
  const d = keep || {};
  $("orderArea").innerHTML = `<div class="lbl">Data pesanan</div>
    <label class="field"><span>Nama panggilan (opsional)</span><input id="fname" maxlength="30" autocomplete="off" placeholder="biar admin enak manggilnya"></label>
    ${formFields(current.form_type)}
    <label class="field"><span>Kode kupon (opsional)</span><input id="fcoupon" maxlength="20" autocomplete="off" autocapitalize="characters" placeholder="contoh: CIPINEW"><div class="hint">Diskon dipasang admin di invoice.</div></label>
    <label class="field"><span>Nomor WhatsApp *</span><input id="fwa" type="tel" inputmode="tel" maxlength="18" autocomplete="tel" placeholder="contoh: 081234567890"><div class="hint">Dipakai admin untuk konfirmasi pesanan. Tidak ditampilkan ke publik.</div></label>
    <div class="honey" aria-hidden="true"><label>Website<input id="fhp" tabindex="-1" autocomplete="off"></label></div>
    <div class="safe"><img src="assets/mascot/mascot-pointing.webp" alt=""><div>Jangan pernah tulis <b>password</b> atau <b>kode OTP</b> di sini ya.</div></div>
    <div class="err" id="err"></div>
    <button class="btn pink block" id="toSummary">Lihat Ringkasan →</button>`;
  [["fname", d.name], ["f1", d.v1], ["f2", d.v2], ["fwa", d.wa], ["fcoupon", d.coupon !== undefined ? d.coupon : pendingCoupon]].forEach(([id, v]) => { if (v && $(id)) $(id).value = v; });
  $("toSummary").addEventListener("click", renderSummary);
  $("orderArea").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function collect() {
  const v = id => ($(id)?.value || "").trim();
  const d = { name: v("fname"), v1: v("f1"), v2: v("f2"), wa: v("fwa"), hp: v("fhp"), coupon: v("fcoupon").toUpperCase() };
  const t = current.form_type, digits = d.wa.replace(/\D/g, "");
  let err = "";
  if (SECRET.test([d.name, d.v1, d.v2].join(" "))) err = "Terdeteksi kata password/OTP. Hapus dulu ya, kami tidak pernah memintanya.";
  else if (t === "roblox" && !/^[A-Za-z0-9_]{3,20}$/.test(d.v1)) err = "Username Roblox 3-20 karakter: huruf, angka, atau garis bawah.";
  else if (t === "mlbb" && !/^\d{5,20}$/.test(d.v1)) err = "User ID hanya berisi angka (minimal 5 digit).";
  else if (t === "mlbb" && !/^\d{1,10}$/.test(d.v2)) err = "Server ID hanya berisi angka.";
  else if (d.coupon && !/^[A-Z0-9]{3,20}$/.test(d.coupon)) err = "Kode kupon hanya huruf dan angka.";
  else if (!/^(0|62|\+62)?8\d{8,12}$/.test(d.wa.replace(/[\s-]/g, "")) || digits.length < 9) err = "Nomor WhatsApp belum valid. Contoh: 081234567890";
  d.err = err; return d;
}
function renderSummary() {
  const d = collect();
  if (d.err) { $("err").textContent = d.err; return; }
  const p = current, pk = p.packages.find(k => k.id === chosenId);
  const rows = [["Produk", p.name], ["Kategori", p.group], ["Paket", pk.nominal]];
  if (d.name) rows.push(["Nama", d.name]);
  if (p.form_type === "roblox") rows.push(["Username Roblox", d.v1]);
  else if (p.form_type === "mlbb") rows.push(["User ID", d.v1], ["Server ID", d.v2]);
  else if (d.v1) rows.push(["Catatan", d.v1]);
  if (d.coupon) rows.push(["Kupon", d.coupon]);
  rows.push(["WhatsApp", d.wa]);
  $("orderArea").innerHTML = `<div class="sum"><h4>🧾 Ringkasan pesanan</h4><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join("")}<div class="tot"><span>Total</span><span>${showPrice(pk)}</span></div></dl></div>
    <div class="notice">Pesanan akan dicatat terlebih dahulu, lalu WhatsApp CipiStore terbuka dengan pesan otomatis. Kamu tinggal menekan <b>Kirim</b> di WhatsApp. Admin akan memeriksa dan mengonfirmasi pesananmu. <b>Jangan bayar</b> sebelum ada konfirmasi dan invoice.</div>
    <div class="err" id="err"></div>
    <div class="row" style="margin-top:10px"><button class="btn ghost" id="backForm">← Ubah</button><button class="btn" id="sendOrder" style="flex:1">Pesan via WhatsApp</button></div>`;
  $("backForm").addEventListener("click", () => renderForm(d));
  $("sendOrder").addEventListener("click", () => submitOrder(d));
  $("orderArea").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
let memKey = "";
const validKey = v => /^[A-Za-z0-9_-]{16,64}$/.test(v || "");
// Kunci perangkat: 128 bit acak dari crypto.getRandomValues (CSPRNG browser). Tanpa crypto yang aman, TIDAK ada kunci
// (server lalu menganggap permintaan tanpa bukti kepemilikan); tidak pernah memakai Math.random.
function newKey() {
  if (!(window.crypto && crypto.getRandomValues)) return "";
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, "0")).join("");
}
function clientKey() {            // tanda acak per perangkat, bukan data pribadi; "" = tidak ada kunci
  try { let k = localStorage.getItem("cipi_client_key"); if (!validKey(k)) { k = newKey(); if (k) localStorage.setItem("cipi_client_key", k); } return k; }
  catch (e) { if (!memKey) memKey = newKey(); return memKey; }   // penyimpanan diblokir: kunci hanya bertahan selama halaman terbuka
}
// Fungsi create_order versi 06 belum ada di database (PostgREST: PGRST202 / Postgres: 42883). Hanya kode ini yang
// boleh memicu pesanan tanpa kunci; pesan error lain TIDAK pernah memicu percobaan ulang tanpa kunci.
const fnMissing = e => !!e && (e.code === "PGRST202" || e.code === "42883");
async function submitOrder(d) {
  if (busy) return;
  const btn = $("sendOrder");
  if (d.hp) { showDone({ order_code: "CIPI-000000-XXXX", token: "" }, d, true); return; } // bot (honeypot terisi)

  // Buka tab kosong saat masih berada dalam klik pengguna agar tidak diblokir browser.
  if (!navigator.onLine) { $("err").textContent = "Kamu sedang offline, jadi pesanan belum tersimpan. Hubungkan internet lalu tekan tombol lagi."; return; }
  const waTab = window.open("about:blank", "_blank");
  if (waTab) waTab.opener = null;

  busy = true;
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span> Menyimpan pesanan…';
  const form = current.form_type === "roblox" ? { username: d.v1 } : current.form_type === "mlbb" ? { user_id: d.v1, server_id: d.v2 } : {};
  const args = {
    p_package_id: chosenId, p_customer_name: d.name, p_whatsapp: d.wa, p_form: form,
    p_note: [current.form_type === "app" ? d.v1 : "", d.coupon ? "Kupon: " + d.coupon : ""].filter(Boolean).join(" | "),
  };
  const key = clientKey();
  if (key) args.p_client_key = key;   // v7: tanda perangkat ini; server memakainya agar permintaan kembar hanya "dikenali" oleh pengirim aslinya
  let { data, error } = await sb.rpc("create_order", args);
  // Database belum diperbarui ke migrasi 06 (fungsi 6 argumen belum ada): fungsi belum dijalankan sama sekali, jadi aman
  // mencoba versi lama tanpa kunci. Kegagalan lain (jaringan, validasi, penolakan kembar) TIDAK dicoba ulang diam-diam.
  if (error && args.p_client_key && fnMissing(error)) {
    console.warn("create_order versi 06 belum terpasang; memakai versi lama tanpa kunci perangkat.");
    delete args.p_client_key; ({ data, error } = await sb.rpc("create_order", args));
  }
  busy = false;

  if (error) {
    if (waTab && !waTab.closed) waTab.close();
    btn.disabled = false;
    btn.textContent = "Pesan via WhatsApp";
    showOrderError(error, d);
    return;
  }

  // pesanan sudah tersimpan: minta server mengirim notifikasi Telegram sekarang (gagal pun tidak memengaruhi pesanan)
  try { if (location.protocol === "https:") fetch("/.netlify/functions/notify-flush", { method: "POST", keepalive: true }).catch(() => {}); } catch (e) {}
  const details = orderLines(d, data.order_code).concat("Mohon konfirmasi pesanan dan total pembayarannya. Saya belum melakukan pembayaran.");
  const waUrl = waNumber() ? waLink(waNumber(), details.join("\n")) : "";
  const waOpened = Boolean(waTab && waUrl);
  if (waOpened) waTab.location.href = waUrl;
  else if (waTab && !waTab.closed) waTab.close();

  showDone(data, d, false, waOpened, waUrl);
}
function orderLines(d, code) {
  return [
    "Halo CipiStore! Saya ingin memesan melalui website.",
    code ? `Kode pesanan: ${code}` : "",
    `Nama: ${d.name || "-"}`,
    `Produk: ${current.name}`,
    `Paket: ${current.packages.find(k => k.id === chosenId)?.nominal || ""}`,
    current.form_type === "roblox" ? `Username Roblox: ${d.v1}` : "",
    current.form_type === "mlbb" ? `User ID: ${d.v1}` : "",
    current.form_type === "mlbb" ? `Server ID: ${d.v2}` : "",
    current.form_type === "app" && d.v1 ? `Catatan: ${d.v1}` : "",
    d.coupon ? `Kode kupon: ${d.coupon}` : "",
    `Nomor WhatsApp saya: ${d.wa}`
  ].filter(Boolean);
}
// Pesan error pesanan. Untuk penolakan "pesanan kembar" (perangkat/kunci berbeda, mis. data browser dihapus), pelanggan
// tidak mendapat kode/token dari server, jadi diberi jalan keluar: kirim detail pesanan ke admin lewat WhatsApp.
function showOrderError(error, d) {
  const msg = (error && error.message) || "Gagal menyimpan pesanan. Coba lagi ya.";
  const box = $("err");
  if (!/masih menunggu konfirmasi admin/i.test(msg)) { box.textContent = /failed to fetch|network|load failed/i.test(msg) ? "Koneksi terputus. Periksa internetmu lalu tekan tombol lagi; pesanan tidak akan tercatat dua kali." : msg; return; }
  const url = waNumber() ? waLink(waNumber(), orderLines(d, "").concat("Pesanan ini sudah pernah saya kirim lewat website, mohon dicek statusnya.").join("\n")) : "";
  box.innerHTML = `${esc(msg)}${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">Kirim detail ke WhatsApp CipiStore</a>` : ""}`;
}
function showDone(res, d, fake, waOpened = false, waUrl = "") {
  if (res.token && !fake) { try { localStorage.setItem("cipi_last_order", JSON.stringify({ code: res.order_code, token: res.token })); showLast(); } catch (e) {} }
  burst();
  const link = res.token ? `${location.origin}${location.pathname.replace(/[^/]*$/, "")}invoice.html?t=${res.token}` : "";
  $("modalBody").innerHTML = `<div class="done-box"><img src="assets/mascot/mascot-heart.webp" alt="Maskot CipiStore membentuk hati">
    <h3>${fake ? "Permintaan diterima! ♡" : res.duplicate ? "Pesananmu sudah tercatat ♡" : "Pesanan berhasil dicatat! ♡"}</h3><div class="codebox" id="codeTxt">${esc(res.order_code)}</div>
    <p class="hint" style="margin:0">Simpan kode ini ya.</p></div>
    <div class="notice">${fake ? "Terima kasih." : `${res.duplicate ? "Pesanan yang sama persis masih menunggu konfirmasi, jadi kami <b>tidak membuat pesanan baru</b> (kodenya tetap sama). " : ""}<b>Belum perlu bayar.</b> Pesananmu sudah tercatat. ${waOpened ? "WhatsApp CipiStore sudah dibuka dengan detail pesanan. Tekan <b>Kirim</b> di WhatsApp agar admin menerima chat-mu." : "Silakan tekan tombol WhatsApp di bawah untuk mengirim detail pesanan ke admin."} Admin akan memeriksa dan mengonfirmasi pesananmu sebelum pembayaran.`}</div>
    ${storeOpen ? "" : '<div class="notice warn">Toko sedang CLOSED, jadi pesananmu masuk antrean dan diperiksa admin saat toko buka.</div>'}
    ${settings.admin_hours ? `<p class="hint">Jam admin: ${esc(settings.admin_hours)}</p>` : ""}
    <div class="row" style="flex-direction:column;align-items:stretch;margin-top:12px">
      ${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Lihat Status Pesanan</a><button class="btn ghost" id="copyLink">Salin tautan status</button>` : ""}
      ${waUrl ? `<a class="btn ghost" href="${esc(waUrl)}" target="_blank" rel="noopener">Buka WhatsApp CipiStore</a>` : ""}
    </div>`;
  const cl = $("copyLink");
  if (cl) cl.addEventListener("click", async () => { try { await navigator.clipboard.writeText(link); cl.textContent = "Tautan tersalin ✓"; } catch (e) { prompt("Salin tautan ini:", link); } });
}
function closeModal() { $("modalBack").classList.remove("show"); document.body.style.overflow = ""; }

/* ---------- pengaturan toko, promo, testimoni ---------- */
function applySettings(s) {
  settings = s;
  storeOpen = String(s.store_status || "OPEN").trim().toUpperCase() === "OPEN";
  $("storeStatus").classList.toggle("closed", !storeOpen);
  $("storeStatusText").textContent = storeOpen ? "TOKO OPEN" : "TOKO CLOSED";
  $("closedNotice").classList.toggle("show", !storeOpen);
  if (s.closed_note) $("closedText").textContent = s.closed_note;
  $("hours").hidden = !s.admin_hours; if (s.admin_hours) $("hours").textContent = "Admin aktif " + s.admin_hours;
  renderMarquee();
  const wa = waLink(waNumber(), "Halo CipiStore, saya ingin bertanya.");
  setHref("csFab", wa); setHref("stampWa", waLink(waNumber(), "Halo CipiStore, saya mau tanya soal Kartu Stempel."));
  setHref("contactLink", wa); setHref("navContact", wa);
}
function renderTesti(rows) {
  const box = $("testiBox");
  if (rows && rows.length) box.innerHTML = '<div class="testi">' + rows.slice(0, 6).map(t => `<div class="note">${t.image ? `<img class="timg" src="${esc(mediaUrl(t.image))}" alt="Foto testimoni pelanggan" loading="lazy">` : ""}${t.text ? `<p>“${esc(t.text)}”</p>` : ""}<small>— ${esc(t.name || "Pelanggan CipiStore")}${t.product ? ` · ${esc(t.product)}` : ""}</small></div>`).join("") + "</div>";
  else box.innerHTML = '<div class="testi-empty"><img src="assets/mascot/mascot-heart.webp" alt="Maskot CipiStore membentuk hati" loading="lazy"><p>Terima kasih sudah mampir! Testimoni asli dari pelanggan (dengan izin mereka) akan ditampilkan di sini.</p></div>';
}

/* ---------- muat data ---------- */
async function loadData(first) {
  if (!configured) { $("setupBanner").classList.add("show"); applySettings({}); renderCats(); renderCatalog("Website belum terhubung ke database."); renderTesti([]); return; }
  const [c, p, k, s, t, bn, pr] = await Promise.all([
    sb.from("categories").select("*").order("sort"),
    sb.from("products").select("*").order("sort"),
    sb.from("product_packages").select("*").order("sort"),
    sb.from("store_settings").select("key,value"),
    sb.from("testimonials").select("*").order("sort").order("created_at", { ascending: false }).limit(6),
    sb.from("banners").select("*").order("sort"),
    loadPromos()
  ]);
  if (c.error || p.error || k.error) {
    if (first) { applySettings({}); renderCats(); renderCatalog("Katalog belum bisa dimuat. Coba muat ulang halaman ya."); renderTesti([]); }
    return;
  }
  const allCats = c.data;
  cats = allCats.filter(x => x.active !== false);                                  // kategori nonaktif disembunyikan dari pelanggan
  const hidden = new Set(allCats.filter(x => x.active === false).map(x => x.id));
  products = buildProducts(p.data.filter(x => !hidden.has(x.category_id)), k.data);
  applySettings(s.error ? {} : Object.fromEntries(s.data.map(x => [x.key, x.value])));
  if (first || !$("modalBack").classList.contains("show")) { renderAll(); }
  renderTesti(t.error ? [] : t.data);
  applyPromos(pr);                              // null (tabel belum ada / gagal) atau kosong = bagian Promo & Update tersembunyi
  renderBanners(bn.error ? [] : bn.data);       // tabel banner belum ada / kosong = banner bawaan
  applyRewards();
}

/* ---------- event ---------- */
$("searchInput").addEventListener("input", () => renderCatalog());
function setCat(c) { currentCategory = c; document.querySelectorAll(".filter").forEach(x => x.classList.toggle("on", x.dataset.category === c)); document.querySelectorAll(".cat").forEach(x => x.classList.toggle("on", x.dataset.go === c)); renderCatalog(); }
$("filters").addEventListener("click", e => { const b = e.target.closest("[data-category]"); if (b) setCat(b.dataset.category); });
$("closeModal").addEventListener("click", closeModal);
$("modalBack").addEventListener("click", e => { if (e.target.id === "modalBack") closeModal(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });
$("menuBtn").addEventListener("click", () => { const o = $("navlinks").classList.toggle("open"); $("menuBtn").setAttribute("aria-expanded", o); });
document.querySelectorAll("#navlinks a").forEach(a => a.addEventListener("click", () => $("navlinks").classList.remove("open")));
/* Cipi Rewards di beranda: kartu ringkas. Isi (Kupon + Kartu Stempel) hanya tampil setelah "Lihat Rewards" ditekan.
   Hanya tampilan: data dan fungsi Rewards (applyRewards, salin kupon, tautan WhatsApp) tidak diubah. */
function setRewardsOpen(open, scroll) {
  const card = $("rwCard"), panel = $("rwPanel"), btn = $("rwToggle"); if (!card || !panel || !btn) return;
  card.classList.toggle("open", open);
  panel.inert = !open;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  $("rwToggleText").textContent = open ? "Tutup Rewards" : "Lihat Rewards";
  if (open && scroll) setTimeout(() => card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 60);
}
if ($("rwToggle")) {
  $("rwToggle").addEventListener("click", () => setRewardsOpen(!$("rwCard").classList.contains("open"), true));
  document.querySelectorAll('a[href="#rewards"]').forEach(a => a.addEventListener("click", () => setRewardsOpen(true, false)));
  if (location.hash === "#rewards") setRewardsOpen(true, false);
}
$("year").textContent = new Date().getFullYear();
loadData(true);
// perubahan harga/stok/status toko dari Dashboard ikut terbaca (tanpa menutup form yang sedang diisi)
setInterval(() => { if (!document.hidden && !$("modalBack").classList.contains("show")) loadData(false); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("modalBack").classList.contains("show")) loadData(false); });

/* ---------- chip pengumuman ---------- */
function renderMarquee() {
  const a = $("annChip"); a.hidden = !settings.announcement; if (settings.announcement) a.textContent = settings.announcement;
}
/* ---------- banner slider (banner dari Dashboard atau bawaan) ---------- */
const slider = { i: 0, t: null, x0: null, sig: null };
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const safeHref = v => /^(https:\/\/|#|\/(?!\/)|[A-Za-z0-9._-]+\.html)/.test(v || "") ? v : "";
function sliderGo(k) {
  const slides = $("slides"), n = slides.children.length || 1;
  slider.i = ((k % n) + n) % n; slides.style.transform = `translateX(-${slider.i * 100}%)`;
  [...$("dots").children].forEach((d, x) => d.classList.toggle("on", x === slider.i));
}
function sliderPlay() {
  clearInterval(slider.t);
  if ($("slides").children.length > 1 && !reducedMotion()) slider.t = setInterval(() => sliderGo(slider.i + 1), 5500);
}
function initSlider() {
  const n = $("slides").children.length, dots = $("dots");
  dots.innerHTML = Array.from({ length: n }, (_, k) => `<button aria-label="Banner ${k + 1}"></button>`).join("");
  dots.hidden = n < 2;
  [...dots.children].forEach((d, k) => d.addEventListener("click", () => { sliderGo(k); sliderPlay(); }));
  sliderGo(0); sliderPlay();
}
function renderBanners(rows) {
  const sig = JSON.stringify((rows || []).map(r => [r.id, r.image_desktop, r.image_mobile, r.link, r.sort]));
  if (sig === slider.sig) return;                       // tidak ada perubahan: jangan ganggu slider yang sedang jalan
  slider.sig = sig;
  const slides = $("slides");
  if (!rows || !rows.length) { slides.innerHTML = DEFAULT_SLIDES; applyPromoToSlide(); initSlider(); return; }
  slides.innerHTML = rows.map((r, k) => {
    const pic = `<picture>${r.image_mobile ? `<source media="(max-width:760px)" srcset="${esc(mediaUrl(r.image_mobile))}">` : ""}<img src="${esc(mediaUrl(r.image_desktop))}" alt="${esc(r.title || "Banner CipiStore")}" ${k ? 'loading="lazy"' : ""} draggable="false"></picture>`;
    const href = safeHref(r.link);
    return `<article class="slide imgslide">${href ? `<a href="${esc(href)}" ${/^https:/.test(href) ? 'target="_blank" rel="noopener"' : ""}>${pic}</a>` : pic}</article>`;
  }).join("");
  initSlider();
}
(function () {
  const box = $("slider");
  box.addEventListener("touchstart", e => { slider.x0 = e.touches[0].clientX; clearInterval(slider.t); }, { passive: true });
  box.addEventListener("touchend", e => { if (slider.x0 !== null) { const dx = e.changedTouches[0].clientX - slider.x0; if (Math.abs(dx) > 40) sliderGo(slider.i + (dx < 0 ? 1 : -1)); } slider.x0 = null; sliderPlay(); });
  box.addEventListener("mouseenter", () => clearInterval(slider.t)); box.addEventListener("mouseleave", sliderPlay);
  initSlider(); renderMarquee();
})();

/* ---------- toast, kupon, pesanan terakhir, hati ---------- */
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }
document.addEventListener("click", async e => {            // delegasi: kartu kupon bisa dibuat ulang dari database
  const b = e.target.closest(".ticket[data-code]"); if (!b) return;
  const code = b.dataset.code; pendingCoupon = code;
  try { await navigator.clipboard.writeText(code); toast("Kode kupon berhasil disalin!"); } catch (e) { toast("Kode kupon: " + code + " (salin manual ya)"); }
  b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop");
});
/* Cipi Rewards (satu kartu): Kupon + Kartu Stempel dari Dashboard > Rewards.
   Gagal memuat = isi bawaan di HTML tetap tampil. Admin menyembunyikan semua kupon = bagian Kupon hilang, Kartu Stempel tetap ada. */
async function applyRewards() {
  const list = await loadRewards(); if (!list) return;
  const coupons = list.filter(r => r.kind === "coupon" && r.code), st = list.find(r => r.kind === "stamp");
  const pane = $("rwCouponPane"), box = $("homeTickets"), body = $("rwBody"), rw = $("stampReward");
  if (box) box.innerHTML = coupons.map(ticketHTML).join("");
  if (pane) pane.hidden = !coupons.length;
  if (body) body.classList.toggle("solo", !coupons.length);
  if (rw) { rw.hidden = !st; if (st) rw.textContent = st.detail || st.title; }
}
/* Promo & Update (kartu kecil) dari Dashboard > Promo. Tidak ada promo aktif = seluruh bagian (dan menu "Promo") tersembunyi. */
const PROMO_LABEL = { diskon: "Promo", produk_baru: "Produk Baru", pengumuman: "Info" };
let promoRows = [];
const SLIDE2 = { title: $("sPromoTitle") && $("sPromoTitle").textContent, text: $("sPromoText") && $("sPromoText").textContent, btn: $("sPromoBtn") && $("sPromoBtn").textContent, href: $("sPromoBtn") && $("sPromoBtn").getAttribute("href") };
function promoHTML(p) {
  const href = safeHref(p.link), ext = /^https:/.test(href);
  return `<article class="pcard k-${esc(p.kind)}"><span class="plabel">${esc(PROMO_LABEL[p.kind] || "Info")}</span><h3>${esc(p.title)}</h3>${p.body ? `<p>${esc(p.body)}</p>` : ""}${href ? `<a class="plink" href="${esc(href)}" ${ext ? 'target="_blank" rel="noopener"' : ""}>${esc(p.link_label || "Lihat")} ›</a>` : ""}</article>`;
}
function applyPromoToSlide() {            // slide bawaan ke-2: tampilkan promo pertama; tanpa promo, kembali ke teks Rewards
  const t = $("sPromoTitle"), x = $("sPromoText"), b = $("sPromoBtn"); if (!t || !x || !b) return;
  const p = promoRows[0];
  t.textContent = p ? p.title : SLIDE2.title;
  x.textContent = p ? (p.body || "Lihat promo dan info terbaru CipiStore.") : SLIDE2.text;
  b.textContent = p ? "Lihat Promo ✦" : SLIDE2.btn; b.setAttribute("href", p ? "#promo" : SLIDE2.href);
}
let promoSrc = [];
function applyPromos(list) {
  promoSrc = Array.isArray(list) ? list : [];
  promoRows = promoSrc.filter(p => promoLive(p));       // v8: tanggal berakhir dicek lagi di browser (tanpa muat ulang)
  const sec = $("promo"), grid = $("promoGrid"), nav = $("navPromo");
  if (sec) sec.hidden = !promoRows.length;
  if (nav) nav.hidden = !promoRows.length;
  if (grid) grid.innerHTML = promoRows.map(promoHTML).join("");
  applyPromoToSlide();
}
setInterval(() => { if (!document.hidden && promoSrc.length && promoSrc.some(p => promoLive(p) !== promoRows.includes(p))) applyPromos(promoSrc); }, 20000);
function showLast() {
  try { const o = JSON.parse(localStorage.getItem("cipi_last_order") || "null"); const a = $("lastOrder");
    if (o && o.token) { a.href = "lacak.html?t=" + encodeURIComponent(o.token); a.title = o.code; a.hidden = false; } } catch (e) {}
}
showLast();
function burst() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const pics = ["heart", "star", "heart", "star", "bow"];
  for (let k = 0; k < 16; k++) { const s = document.createElement("img"); s.className = "fly"; s.alt = ""; s.src = "assets/deco/" + pics[k % 5] + ".svg";
    s.style.left = (8 + Math.random() * 84) + "vw"; s.style.animationDelay = (Math.random() * .5) + "s"; s.style.width = (18 + Math.random() * 16) + "px";
    document.body.appendChild(s); setTimeout(() => s.remove(), 2600); }
}
