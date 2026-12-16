/* Halaman Cipi Rewards & Lacak Pesanan. Data pesanan hanya lewat token rahasia (RPC get_tracking). */
const { sb, configured, esc, rp, fmtDateTime, STATUS, STATUS_ORDER, chip, waLink, C, loadRewards, ticketHTML, infoCardHTML } = window.CIPI;
const $ = id => document.getElementById(id);
const page = document.body.dataset.page;
let waNum = C.WHATSAPP_FALLBACK || "";
let timer = null, lastJSON = "";

const parseToken = v => { v = String(v || "").trim(); const m = v.match(/[?&]t=([A-Za-z0-9]{20,})/); if (m) return m[1]; return /^[A-Za-z0-9]{20,}$/.test(v) ? v : ""; };
const lastToken = () => { try { const o = JSON.parse(localStorage.getItem("cipi_last_order") || "null"); return (o && o.token) || ""; } catch (e) { return ""; } };
async function fetchTracking(token) { const { data, error } = await sb.rpc("get_tracking", { p_token: token }); if (error) throw error; return data; }

/* 5 slot stempel. Kelipatan 5 = kartu penuh (tetap 5/5 sampai ada order selesai berikutnya). */
function stampHTML(total) {
  const full = total > 0 && total % 5 === 0, filled = full ? 5 : total % 5, cards = Math.floor(total / 5);
  const slots = Array.from({ length: 5 }, (_, k) => `<span class="slot ${k < filled ? "on" : ""}" aria-label="Stempel ${k + 1} ${k < filled ? "terisi" : "kosong"}"><span aria-hidden="true">${k < filled ? "✦" : "·"}</span></span>`).join("");
  const msg = full ? "Kartu penuh! 🎉 Klaim hadiahmu lewat WhatsApp." : filled === 0 ? "Belum ada stempel. Selesaikan order pertamamu ya!" : `Tinggal ${5 - filled} stempel lagi untuk hadiah.`;
  return `<div class="slots" aria-label="${filled} dari 5 stempel">${slots}</div><p class="stamp-msg"><b>${filled}/5</b> stempel${cards && !full ? ` · ${cards} kartu sebelumnya sudah penuh` : ""}</p><p class="hint" style="text-align:center">${msg}</p>`;
}

/* ---------- Lacak Pesanan ---------- */
function trackHTML(d, token) {
  const at = {}; (d.events || []).forEach(e => { at[e.status] = e.at; });
  const idx = STATUS_ORDER.indexOf(d.status), cancelled = d.status === "dibatalkan";
  const steps = STATUS_ORDER.map((k, i) => {
    const done = !cancelled && i <= idx, cur = !cancelled && i === idx;
    return `<li class="${done ? "done" : ""} ${cur ? "cur" : ""}"><b>${esc(STATUS[k].label)}</b><small>${at[k] ? fmtDateTime(at[k]) : done ? "" : "Menunggu"}</small></li>`;
  }).join("");
  const wa = waLink(waNum, `Halo CipiStore, saya mau tanya pesanan ${d.order_code}.`);
  return `<div class="card pg-card"><div class="trk-head"><div><small>Kode pesanan</small><h2>${esc(d.order_code)}</h2></div>${chip(STATUS, d.status)}</div>
    <p style="margin:6px 0 0"><b>${esc(d.product_name)}</b> · ${esc(d.package_name)}</p><p class="hint" style="margin:2px 0 0">Total ${rp(d.total)} · dibuat ${fmtDateTime(d.created_at)}</p></div>
    ${cancelled ? `<div class="notice warn">Pesanan ini dibatalkan${d.cancelled_at ? " pada " + fmtDateTime(d.cancelled_at) : ""}. Hubungi admin lewat WhatsApp jika ada yang kurang jelas.</div>` : `<div class="card pg-card"><h3>Perjalanan pesanan</h3><ol class="tl">${steps}</ol></div>`}
    ${d.estimasi && !cancelled && d.status !== "selesai" ? `<div class="notice">⏱ Estimasi proses: <b>${esc(d.estimasi)}</b>. Ini hanya perkiraan; status berubah setelah admin benar-benar memprosesnya.</div>` : ""}
    <div class="card pg-card"><h3>Stempel Cipi Rewards</h3>${stampHTML(d.stamps_total || 0)}<p style="text-align:center;margin:8px 0 0"><a class="btn ghost sm" href="rewards.html">Lihat Cipi Rewards</a></p></div>
    <div class="row" style="flex-direction:column;align-items:stretch;gap:8px"><a class="btn" href="invoice.html?t=${encodeURIComponent(token)}">Buka Invoice</a><a class="btn ghost" href="${esc(wa)}" target="_blank" rel="noopener">Chat Admin di WhatsApp</a></div>
    <p class="hint" style="text-align:center">Halaman ini diperbarui otomatis.</p>`;
}
async function showTracking(token, quiet) {
  const out = $("trkOut");
  try {
    const d = await fetchTracking(token);
    if (!d || !d.found) { clearInterval(timer); out.innerHTML = `<div class="notice warn">Pesanan tidak ditemukan. Periksa lagi tautan atau tokennya ya.</div>`; return; }
    if (d.store && d.store.whatsapp_number) { waNum = d.store.whatsapp_number; $("navContact").href = waLink(waNum, "Halo CipiStore, saya ingin bertanya."); }
    const j = JSON.stringify(d); if (j === lastJSON && quiet) return; lastJSON = j;
    out.innerHTML = trackHTML(d, token);
    clearInterval(timer);
    if (!["selesai", "dibatalkan"].includes(d.status)) timer = setInterval(() => { if (!document.hidden) showTracking(token, true); }, 30000);
  } catch (e) { if (!quiet) out.innerHTML = `<div class="notice warn">Belum bisa memuat status. Coba lagi sebentar ya.</div>`; }
}
function initTrack() {
  const go = () => {
    const t = parseToken($("trkInput").value);
    $("trkErr").textContent = t ? "" : "Tautan atau token tidak dikenali. Salin tautan status lengkap dari admin.";
    if (t) { lastJSON = ""; history.replaceState(null, "", "lacak.html?t=" + t); showTracking(t); }
  };
  $("trkGo").addEventListener("click", go);
  $("trkInput").addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  const t = parseToken(location.search) || parseToken(new URLSearchParams(location.search).get("t")) || lastToken();
  if (t) showTracking(t);
}

/* ---------- Cipi Rewards ---------- */
/* Kupon, hadiah stempel, dan reward jenis lain dari Dashboard > Rewards. Gagal memuat = isi bawaan di HTML tetap tampil. */
async function applyRewards() {
  const list = await loadRewards(); if (!list) return;
  const coupons = list.filter(r => r.kind === "coupon"), st = list.find(r => r.kind === "stamp"), others = list.filter(r => r.kind !== "coupon" && r.kind !== "stamp");
  $("rwCoupons").querySelector(".tickets").innerHTML = coupons.map(ticketHTML).join("");
  $("rwCoupons").hidden = !coupons.length;
  $("rwStamp").hidden = !st;
  if (st) { $("rwStampText").textContent = st.detail || st.title; $("rwStampNote").textContent = st.note; $("rwStampNote").hidden = !st.note; }
  $("rwOther").innerHTML = others.map(infoCardHTML).join("");
}
async function initRewards() {
  const box = $("myStampBody"), t = lastToken();
  document.addEventListener("click", async e => {            // delegasi: kartu kupon bisa dibuat ulang dari database
    const b = e.target.closest(".ticket[data-code]"); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.code); b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); toast("Kode kupon berhasil disalin!"); } catch (e) { toast("Kode kupon: " + b.dataset.code); }
  });
  applyRewards();
  if (!configured || !t) { box.innerHTML = stampHTML(0) + `<p class="hint" style="text-align:center">Stempelmu muncul di sini setelah kamu memesan dari perangkat ini. Sudah pernah order? <a href="lacak.html"><b>Buka Lacak Pesanan</b></a>.</p>`; return; }
  try {
    const d = await fetchTracking(t);
    if (d && d.found) { box.innerHTML = stampHTML(d.stamps_total || 0) + `<p class="hint" style="text-align:center">Dihitung dari order selesai dengan nomor WhatsApp yang sama.</p>`; if (d.store && d.store.whatsapp_number) { waNum = d.store.whatsapp_number; setWa(); } }
    else box.innerHTML = stampHTML(0);
  } catch (e) { box.innerHTML = `<p class="hint">Belum bisa memuat stempel. Coba lagi sebentar ya.</p>`; }
}
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }
function setWa() { const w = waLink(waNum, page === "rewards" ? "Halo CipiStore, saya mau tanya soal Kartu Stempel." : "Halo CipiStore, saya ingin bertanya."); $("navContact").href = w; const c = $("claimWa"); if (c) c.href = w; }

/* ---------- mulai ---------- */
$("menuBtn").addEventListener("click", () => { const o = $("navlinks").classList.toggle("open"); $("menuBtn").setAttribute("aria-expanded", o); });
$("year").textContent = new Date().getFullYear();
(async function () {
  setWa();
  if (configured) { try { const { data } = await sb.from("store_settings").select("key,value").eq("key", "whatsapp_number"); if (data && data[0] && data[0].value) { waNum = data[0].value; setWa(); } } catch (e) {} }
  if (page === "lacak") initTrack(); else if (page === "rewards") initRewards();
})();
