const { sb, configured, esc, rp, fmtDate, fmtDateTime, STATUS, STATUS_ORDER, PAY, chip, waLink, C } = window.CIPI;
const $ = id => document.getElementById(id);
const token = new URLSearchParams(location.search).get("t") || "";
let timer = null, lastJSON = "";

function msgCard(img, title, text) {
  $("box").innerHTML = `<div class="card"><img src="assets/mascot/${img}.webp" alt=""><h2>${esc(title)}</h2><p class="hint">${esc(text)}</p></div>`;
  $("actions").hidden = true;
}
function identity(d) {
  const f = d.form_data || {};
  if (d.form_type === "roblox") return [["Username Roblox", f.username]];
  if (d.form_type === "mlbb") return [["User ID", f.user_id], ["Server ID", f.server_id]];
  return d.customer_note ? [["Catatan", d.customer_note]] : [];
}
function footText(d) {
  switch (d.status) {
    case "menunggu_konfirmasi": return "Pesananmu sudah kami terima ♡ Admin akan memeriksa dan menghubungimu lewat WhatsApp. Belum perlu bayar ya.";
    case "dikonfirmasi": return "Pesananmu sudah dikonfirmasi admin. Invoice dan instruksi pembayaran segera dikirim.";
    case "menunggu_pembayaran": return "Silakan bayar sesuai instruksi di atas. Setelah bayar, kabari admin lewat WhatsApp. Admin akan memeriksa pembayaran secara manual.";
    case "pembayaran_terverifikasi": return "Pembayaran sudah diverifikasi admin, terima kasih! Pesananmu segera diproses ♡";
    case "diproses": return "Pesananmu sedang diproses admin. Mohon ditunggu sebentar ya ♡";
    case "selesai": return "Pesanan selesai. Terima kasih sudah belanja di CipiStore! ♡";
    case "dibatalkan": return "Pesanan ini dibatalkan. Hubungi admin jika ada yang perlu ditanyakan.";
  }
  return "";
}
const mascotFor = s => (s === "selesai" || s === "pembayaran_terverifikasi" || s === "diproses") ? "mascot-heart" : s === "dibatalkan" ? "mascot-crying" : s === "menunggu_pembayaran" ? "mascot-donut" : "mascot-wink";

function payBox(d) {
  const m = d.payment_method;
  if (d.status !== "menunggu_pembayaran" || !m) return "";
  let h = `<div class="paybox"><div class="sec" style="margin:0">Cara bayar: ${esc(m.label)}</div>`;
  if (m.kind === "qris") {
    if (m.qris_image) { const qsrc = window.CIPI.mediaUrl(m.qris_image); h += `<a href="${esc(qsrc)}" target="_blank" rel="noopener" title="Ketuk untuk memperbesar"><img class="qr" src="${esc(qsrc)}" alt="QRIS CipiStore" onerror="this.outerHTML='<p class=hint>QRIS belum tersedia di halaman ini. Minta QRIS ke admin lewat WhatsApp.</p>'"></a><p class="hint no-print"><a href="${esc(qsrc)}" download="QRIS-CipiStore.png">⬇ Simpan QRIS</a> · ketuk gambar untuk memperbesar</p>`; }
    h += `<p class="hint">Ini QRIS statis: ketik nominal sendiri, bayar tepat <b>${rp(d.total)}</b>.</p>`;
  } else {
    if (m.account_no) h += `<div class="acct">${esc(m.account_no)}</div><button class="btn ghost no-print" id="copyAcct" style="min-height:38px;padding:6px 14px">Salin nomor</button>`;
    if (m.account_name) h += `<div class="hint">a.n. <b>${esc(m.account_name)}</b></div>`;
    h += `<p class="hint">Transfer tepat <b>${rp(d.total)}</b>.</p>`;
  }
  if (m.instructions) h += `<p class="hint">${esc(m.instructions)}</p>`;
  return h + `</div><div class="warn">Pastikan nama penerima sesuai. Pembayaran hanya sah jika sudah diverifikasi admin; screenshot bukan bukti bayar otomatis.</div>`;
}
function render(d) {
  const st = STATUS[d.status] || { label: d.status, tone: "info" };
  const idx = STATUS_ORDER.indexOf(d.status);
  const stamp = d.status === "selesai" ? '<div class="stamp done">SELESAI</div>' : d.status === "dibatalkan" ? '<div class="stamp bad">BATAL</div>'
    : ["pembayaran_terverifikasi", "diproses"].includes(d.status) ? '<div class="stamp">LUNAS</div>' : "";
  const ids = identity(d).filter(x => x[1]);
  const methodLbl = d.payment_method ? d.payment_method.label : "—";
  const early = ["menunggu_konfirmasi", "dikonfirmasi"].includes(d.status);
  $("box").innerHTML = `<div class="nota">
    <div class="nhead"><img src="assets/mascot/${mascotFor(d.status)}.webp" alt=""><div><h1>${d.invoice_no ? "Invoice" : "Pesanan"}</h1><p>CipiStore · A Little Place for Big Dreams</p></div></div>
    <span class="invno">${esc(d.invoice_no || d.order_code)}</span>
    <div class="chips"><span class="chip ${st.tone}">Pesanan: ${esc(st.label)}</span>${chip(PAY, d.payment_status).replace('class="chip', 'class="chip').replace(">", ">Bayar: ")}</div>
    ${d.status === "dibatalkan" ? "" : `<div class="steps" aria-hidden="true">${STATUS_ORDER.map((_, i) => `<i class="${i <= idx ? "on" : ""}"></i>`).join("")}</div>`}
    ${stamp}
    <div class="sec">Detail pesanan</div>
    <div class="kv">
      <div><small>Kode pesanan</small><b>${esc(d.order_code)}</b></div>
      <div><small>Tanggal pesanan</small><b>${fmtDate(d.created_at)}</b></div>
      <div><small>Pelanggan</small><b>${esc(d.customer_name || "-")}</b></div>
      <div><small>WhatsApp</small><b>${esc(d.wa_masked || "-")}</b></div>
      ${ids.map(x => `<div ${ids.length === 1 ? 'class="full"' : ""}><small>${esc(x[0])}</small><b>${esc(x[1])}</b></div>`).join("")}
      <div><small>Metode bayar</small><b>${esc(methodLbl)}</b></div>
      <div><small>${d.paid_at ? "Dibayar" : "Tanggal invoice"}</small><b>${d.paid_at ? fmtDateTime(d.paid_at) : (d.issued_at ? fmtDate(d.issued_at) : "-")}</b></div>
    </div>
    <div class="sec">Produk</div>
    <div class="item"><div><b>${esc(d.product_name)}</b><small>${esc(d.package_name)}${d.qty > 1 ? " × " + d.qty : ""}</small></div><b>${rp(d.subtotal)}</b></div>
    <div class="sum">
      <div><span>Subtotal</span><span>${rp(d.subtotal)}</span></div>
      ${d.discount > 0 ? `<div class="minus"><span>Diskon${d.voucher_code ? " (" + esc(d.voucher_code) + ")" : ""}</span><span>− ${rp(d.discount)}</span></div>` : ""}
      ${d.admin_fee > 0 ? `<div><span>Biaya admin</span><span>${rp(d.admin_fee)}</span></div>` : ""}
    </div>
    <div class="total"><span>Total tagihan</span><b>${rp(d.total)}</b></div>
    ${early ? `<div class="warn">Belum perlu membayar. Tunggu konfirmasi admin dan invoice resmi dulu ya.</div>` : ""}
    ${payBox(d)}
    ${d.invoice_note ? `<div class="info">${esc(d.invoice_note)}</div>` : ""}
    <div class="foot"><img src="assets/mascot/${mascotFor(d.status)}.webp" alt=""><div>${esc(footText(d))}<br><span style="color:var(--muted)">Bantuan: WhatsApp ${esc((d.store && d.store.whatsapp_number) || C.WHATSAPP_FALLBACK || "")}${d.store && d.store.admin_hours ? " · " + esc(d.store.admin_hours) : ""}</span></div></div>
  </div>`;
  const ca = $("copyAcct");
  if (ca) ca.addEventListener("click", async () => { try { await navigator.clipboard.writeText(d.payment_method.account_no); ca.textContent = "Tersalin ✓"; } catch (e) {} });
  const wa = (d.store && d.store.whatsapp_number) || C.WHATSAPP_FALLBACK || "";
  $("waBtn").href = waLink(wa, `Halo CipiStore, saya ingin bertanya soal pesanan ${d.order_code}.`);
  $("actions").hidden = false;
  document.title = `${d.invoice_no || d.order_code} — CipiStore`;
}
async function load(first) {
  if (!configured) { msgCard("mascot-confused", "Belum terhubung ke database", "Isi config.js dulu (lihat PANDUAN)."); return; }
  if (token.length < 20) { msgCard("mascot-confused", "Tautan tidak lengkap", "Minta admin mengirim ulang tautan invoice ya."); return; }
  const { data, error } = await sb.rpc("get_invoice", { p_token: token });
  if (error) { if (first) msgCard("mascot-crying", "Invoice belum bisa dibuka", "Coba muat ulang halaman ini sebentar lagi."); return; }
  if (!data || !data.found) { msgCard("mascot-confused", "Invoice tidak ditemukan", "Tautan mungkin salah atau terpotong. Minta admin mengirim ulang ya."); clearInterval(timer); return; }
  const j = JSON.stringify(data);
  if (j !== lastJSON) { lastJSON = j; render(data); }
  $("live").textContent = "Status diperbarui otomatis · terakhir cek " + new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: window.CIPI.TZ });
  if (["selesai", "dibatalkan"].includes(data.status)) clearInterval(timer);
}
$("printBtn").addEventListener("click", () => window.print());
load(true);
timer = setInterval(() => { if (!document.hidden) load(false); }, 30000);
