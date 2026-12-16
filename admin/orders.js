/* Cipi Dashboard — pesanan, invoice, pembayaran. */

/* ---------- daftar pesanan ---------- */
const ORDER_TABS = [["all", "Semua"], ["dup", "⚠ Duplikat?"], ["menunggu_konfirmasi", "Baru"], ["dikonfirmasi", "Dikonfirmasi"], ["menunggu_pembayaran", "Menunggu bayar"], ["proses", "Diproses"], ["selesai", "Selesai"], ["dibatalkan", "Batal"]];
const inTab = (o, t) => t === "all" || (t === "dup" ? isDupFlag(o) : t === "proses" ? ["pembayaran_terverifikasi", "diproses"].includes(o.status) : o.status === t);
A.pages.orders = {
  render(el) {
    let tab = A.orderFilter || "all"; A.orderFilter = null; let term = "";
    el.innerHTML = `<div class="pagehead"><h2>Pesanan</h2><button class="btn pink sm" id="addManual">+ Pesanan manual</button></div>
      <input id="oSearch" type="search" placeholder="🔍 Cari kode, nama, WhatsApp, produk, username…" style="margin-bottom:8px">
      <div class="tabs" id="oTabs"></div><div id="oList"></div>`;
    const draw = () => {
      $("oTabs").innerHTML = ORDER_TABS.map(([k, l]) => `<button class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}<i>${S.orders.filter(o => inTab(o, k)).length}</i></button>`).join("");
      $("oTabs").querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.t; draw(); }));
      const t = term.toLowerCase();
      const list = S.orders.filter(o => inTab(o, tab)).filter(o => !t || [o.order_code, o.customer_name, o.whatsapp, o.product_name, o.package_name, JSON.stringify(o.form_data)].join(" ").toLowerCase().includes(t));
      $("oList").innerHTML = list.length ? list.slice(0, 200).map(o => orderRowHTML(o)).join("") : `<div class="empty"><img src="../assets/mascot/mascot-confused.webp" alt="">Tidak ada pesanan di sini.</div>`;
      bindOrderRows($("oList"));
    };
    $("oSearch").addEventListener("input", e => { term = e.target.value.trim(); draw(); });
    $("addManual").addEventListener("click", () => openManualOrder());
    draw(); A.redraw = draw;
  }
};

/* ---------- panel penanda duplikat di detail pesanan ---------- */
function dupBanner(o) {
  const first = dupOf(o), rel = dupRelated(o);
  if (isDupFlag(o)) {
    return `<div class="notice warn" id="dupBox"><b>⚠ Kemungkinan pesanan duplikat.</b> Nomor WhatsApp, paket, dan data game sama dengan pesanan <b>${esc(first.order_code)}</b> (${esc(STATUS[first.status] ? STATUS[first.status].label : first.status)}, ${ago(first.created_at)}). Ini hanya penanda; cek ke pelanggan dulu sebelum membatalkan.
      <div class="row" style="margin-top:8px"><button class="btn ghost sm" data-dupopen="${esc(first.id)}">Lihat ${esc(first.order_code)}</button><button class="btn ghost sm" data-dupok="1">Bukan duplikat</button><button class="btn danger sm" data-dupcancel="1">Batalkan sebagai duplikat</button></div>${dupHasColumns() ? "" : `<div class="hint">Tanda “bukan duplikat” hanya tersimpan di browser ini (kolom database dari 08 belum dipasang).</div>`}</div>`;
  }
  if (rel.length) return `<div class="notice" id="dupBox">Ada ${rel.length} pesanan lain yang mirip (nomor WA, paket, dan data game sama dalam 24 jam): ${rel.map(x => `<a href="#" data-dupopen="${esc(x.id)}">${esc(x.order_code)}</a>`).join(", ")}.</div>`;
  return "";
}

/* ---------- detail pesanan ---------- */
function identityRows(o) {
  const f = o.form_data || {};
  if (o.form_type === "roblox") return [["Username Roblox", f.username]];
  if (o.form_type === "mlbb") return [["User ID", f.user_id], ["Server ID", f.server_id]];
  return [];
}
function openOrder(id) {
  const api = openModal("Detail pesanan", "", { wide: true });
  let events = null;
  async function loadEvents() { try { events = await q(sb.from("order_events").select("*").eq("order_id", id).order("at")); } catch (e) { events = []; } const tl = api.body.querySelector("#tl"); if (tl) tl.innerHTML = tlHTML(); }
  const tlHTML = () => (events || []).map(e => `<li><b>${esc((STATUS[e.to_status] || {}).label || e.to_status)}</b><small>${fmtDateTime(e.at)} · ${esc(e.actor)}${e.note ? " · " + esc(e.note) : ""}</small></li>`).join("") || '<li class="hint">Memuat…</li>';

  async function afterChange(msg) { await guard(refreshAll); await loadEvents(); draw(); if (msg) toast(msg); render_if_page(); }
  const render_if_page = () => { if (["orders", "dash", "invoices", "payments"].includes(A.page)) render(); };
  async function setStatus(o, status, note, extra = {}) {
    await guard(async () => { await q(sb.from("orders").update({ status, status_note: note || null, ...extra }).eq("id", o.id)); await afterChange("Status: " + STATUS[status].label); });
  }
  api.draw = draw;

  function draw() {
    const o = S.orders.find(x => x.id === id); if (!o) { api.close(); return; }
    const inv = invOf(o), m = methodOf(o), st = o.status, paid = COUNTED.includes(st);
    const acts = [];
    if (st === "menunggu_konfirmasi") acts.push(["confirm", "✅ Konfirmasi pesanan", "pink"], ["invoice", "💌 Buat invoice", "ghost"]);
    if (st === "dikonfirmasi") acts.push(["invoice", "💌 Buat invoice", "pink"]);
    if (st === "menunggu_pembayaran") acts.push(["verify", "✅ Verifikasi pembayaran", "pink"], ["invoice", "✏️ Ubah invoice", "ghost"]);
    if (st === "pembayaran_terverifikasi") acts.push(["process", "⚙️ Mulai proses", "pink"], ["voidpay", "↩︎ Batalkan verifikasi", "ghost"]);
    if (st === "diproses") acts.push(["done", "🎉 Tandai selesai", "pink"]);
    if (st === "dibatalkan") acts.push(["reopen", "↩︎ Buka kembali", "ghost"]);
    if (!["selesai", "dibatalkan"].includes(st)) acts.push(["cancel", "✖ Batalkan pesanan", "danger"]);
    const ids = identityRows(o);
    const cp = v => v ? `<button class="copy" data-copy="${esc(v)}" title="Salin">📋</button>` : "";
    const key = TPL_FOR[st], msgText = fillTpl(tplText(key), o);
    const missing = inv && m && !(m.kind === "qris" ? m.qris_image : m.account_no) ? `<div class="notice warn">Metode bayar “${esc(m.label)}” belum lengkap (nomor/QRIS kosong). Lengkapi di Pembayaran › Metode bayar.</div>` : "";
    api.body.innerHTML = `
      <div class="row" style="justify-content:space-between"><div><h3 style="font-size:20px">${esc(o.order_code)}</h3><div class="hint">${fmtDateTime(o.created_at)} · ${o.source === "whatsapp_manual" ? "Manual dari WhatsApp" : "Website"}</div></div><div style="text-align:right">${chip(STATUS, st)}<br>${chip(PAY, o.payment_status)}</div></div>
      ${dupBanner(o)}
      <div class="kv">
        <div><small>Pelanggan</small><b>${esc(o.customer_name || "-")}</b></div>
        <div><small>WhatsApp</small><b>${o.whatsapp ? `<a href="${esc(waLink(o.whatsapp))}" target="_blank" rel="noopener">${esc(o.whatsapp)}</a>` : "-"}</b>${cp(o.whatsapp)}</div>
        ${ids.map(([l, v]) => `<div><small>${l}</small><b>${esc(v || "-")}</b>${cp(v)}</div>`).join("")}
        ${o.customer_note ? `<div class="full"><small>Catatan pelanggan</small><b>${esc(o.customer_note)}</b></div>` : ""}
        <div class="full"><small>Produk</small><b>${esc(o.product_name)} · ${esc(o.package_name)}</b></div>
        <div><small>Harga</small><b>${rp(o.unit_price * o.qty)}</b></div>
        <div><small>Diskon / biaya admin</small><b>− ${rp(o.discount)} / + ${rp(o.admin_fee)}</b></div>
        <div><small>Total tagihan</small><b>${rp(o.total)}</b></div>
        <div><small>Modal · Untung</small><b>${o.cost != null ? rp(o.cost) + " · " + rp(o.total - o.cost) : "belum diisi"}</b></div>
        ${inv ? `<div><small>Invoice</small><b>${esc(inv.invoice_no)}</b></div><div><small>Metode bayar</small><b>${esc(m ? m.label : "-")}</b></div>` : ""}
      </div>${missing}
      ${inv ? `<div class="row"><a class="btn ghost sm" href="${esc(invoiceUrl(o))}" target="_blank" rel="noopener">Buka invoice ↗</a><button class="btn ghost sm" id="cpLink">Salin tautan</button></div>` : ""}
      <div class="sec">Langkah berikutnya</div>
      <div class="row" id="acts">${acts.map(([k, l, c]) => `<button class="btn ${c}" data-act="${k}">${l}</button>`).join("") || '<span class="hint">Pesanan selesai.</span>'}</div>
      ${st === "menunggu_pembayaran" ? `<div class="notice">Pembayaran hanya diverifikasi manual oleh admin. Jangan anggap screenshot sebagai bukti bayar; cek mutasi DANA/GoPay/Bank Jago/QRIS dulu.</div>` : ""}
      <div class="sec">Pesan WhatsApp</div>
      <textarea id="msg" class="msgbox">${esc(msgText)}</textarea>
      <div class="row" style="margin-top:6px"><a class="btn pink" id="waSend" target="_blank" rel="noopener" ${o.whatsapp ? "" : 'aria-disabled="true"'}>💬 Kirim lewat WhatsApp</a><button class="btn ghost sm" id="msgReset">Reset teks</button></div>
      ${o.whatsapp ? "" : '<div class="hint">Nomor WhatsApp pelanggan belum ada.</div>'}
      <div class="sec">Catatan admin & data</div>
      <label class="field"><span>Catatan internal (tidak tampil ke pelanggan)</span><textarea id="adminNote">${esc(o.admin_note)}</textarea></label>
      <details><summary class="btn ghost sm" style="display:inline-flex">✏️ Edit data pesanan</summary>
        <div class="g2"><label class="field"><span>Nama</span><input id="eName" value="${esc(o.customer_name)}" maxlength="30"></label><label class="field"><span>WhatsApp</span><input id="eWa" value="${esc(o.whatsapp)}" inputmode="tel"></label></div>
        <div class="g2">${o.form_type === "roblox" ? `<label class="field"><span>Username Roblox</span><input id="eF1" value="${esc((o.form_data || {}).username || "")}"></label>` : ""}${o.form_type === "mlbb" ? `<label class="field"><span>User ID</span><input id="eF1" value="${esc((o.form_data || {}).user_id || "")}"></label><label class="field"><span>Server ID</span><input id="eF2" value="${esc((o.form_data || {}).server_id || "")}"></label>` : ""}</div>
        <div class="g2"><label class="field"><span>Harga satuan (Rp)</span><input id="ePrice" inputmode="numeric" value="${o.unit_price}" ${paid ? "disabled" : ""}></label><label class="field"><span>Modal (Rp)</span><input id="eCost" inputmode="numeric" value="${o.cost ?? ""}" placeholder="kosong = belum diisi"></label></div>
      </details>
      <div class="row end" style="margin-top:8px"><button class="btn" id="saveData">Simpan catatan & data</button></div>
      <div class="sec">Ubah status manual (lanjutan)</div>
      <div class="row"><select id="manSt" style="flex:1">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === st ? "selected" : ""}>${v.label}</option>`).join("")}</select><button class="btn ghost sm" id="manGo">Ubah</button></div>
      <div class="sec">Riwayat</div><ul class="tl" id="tl">${tlHTML()}</ul>`;
    const b = api.body;
    b.querySelectorAll("[data-copy]").forEach(x => x.addEventListener("click", () => copyText(x.dataset.copy)));
    b.querySelectorAll("[data-dupopen]").forEach(x => x.addEventListener("click", e => { e.preventDefault(); openOrder(x.dataset.dupopen); }));
    const dOk = b.querySelector("[data-dupok]"); if (dOk) dOk.addEventListener("click", async () => { await guard(async () => { await dupMarkReviewed(o); await afterChange("Ditandai bukan duplikat ✓"); }); });
    const dCancel = b.querySelector("[data-dupcancel]");
    if (dCancel) dCancel.addEventListener("click", async () => {
      const first = dupOf(o); if (!first) return;
      if (!confirmBox(`Batalkan pesanan ${o.order_code} sebagai duplikat dari ${first.order_code}?\nPelanggan tidak diberi tahu otomatis; kamu yang memutuskan kirim pesan WhatsApp.`)) return;
      await setStatus(o, "dibatalkan", "Dibatalkan admin: duplikat dari " + first.order_code, { cancel_reason: "Pesanan ganda dengan " + first.order_code });
    });
    const upd = () => { const t = $("msg").value; const a = $("waSend"); a.href = o.whatsapp ? waLink(o.whatsapp, t) : "#"; }; upd(); $("msg").addEventListener("input", upd);
    $("msgReset").addEventListener("click", () => { $("msg").value = msgText; upd(); });
    const cl = $("cpLink"); if (cl) cl.addEventListener("click", () => copyText(invoiceUrl(o)));
    b.querySelectorAll("[data-act]").forEach(x => x.addEventListener("click", async () => {
      const k = x.dataset.act;
      if (k === "confirm") await setStatus(o, "dikonfirmasi", "Pesanan dikonfirmasi admin");
      else if (k === "invoice") openInvoiceForm(o, api, afterChange);
      else if (k === "verify") openVerifyForm(o, afterChange);
      else if (k === "process") await setStatus(o, "diproses", "Pesanan mulai diproses");
      else if (k === "done") await setStatus(o, "selesai", "Pesanan selesai");
      else if (k === "reopen") await setStatus(o, "menunggu_konfirmasi", "Pesanan dibuka kembali", { cancel_reason: "" });
      else if (k === "voidpay") {
        const pay = S.payments.find(p => p.order_id === o.id && p.status === "terverifikasi");
        if (!pay) { toast("Data pembayaran tidak ditemukan. Gunakan ubah status manual.", true); return; }
        const why = prompt("Alasan membatalkan verifikasi?"); if (why === null) return;
        await guard(async () => { await q(sb.rpc("admin_void_payment", { p_payment_id: pay.id, p_reason: why })); await afterChange("Verifikasi dibatalkan"); });
      } else if (k === "cancel") {
        const why = prompt(paid ? "Pesanan ini SUDAH dibayar. Urus pengembalian dana secara manual.\n\nAlasan pembatalan?" : "Alasan pembatalan (akan masuk pesan WhatsApp)?"); if (why === null) return;
        await setStatus(o, "dibatalkan", why || "Dibatalkan admin", { cancel_reason: why || "" });
      }
    }));
    $("manGo").addEventListener("click", async () => { const v = $("manSt").value; if (v === st) return; if (!confirmBox(`Ubah status ke “${STATUS[v].label}” secara manual?`)) return; await setStatus(o, v, "Diubah manual oleh admin"); });
    $("saveData").addEventListener("click", async () => {
      const patch = { admin_note: $("adminNote").value.trim() };
      if ($("eName")) {
        const nm = $("eName").value.trim(), wa = $("eWa").value.trim();
        if (SECRET.test(nm)) { toast("Nama mengandung kata password/OTP", true); return; }
        patch.customer_name = nm; patch.whatsapp = wa ? waNorm(wa) : "";
        const fd = { ...(o.form_data || {}) };
        if (o.form_type === "roblox" && $("eF1")) fd.username = $("eF1").value.trim();
        if (o.form_type === "mlbb" && $("eF1")) { fd.user_id = $("eF1").value.trim(); fd.server_id = $("eF2").value.trim(); }
        patch.form_data = fd;
        const pr = num($("ePrice").value); if (!paid && pr != null && pr >= 0) patch.unit_price = pr;
        patch.cost = $("eCost").value.trim() === "" ? null : num($("eCost").value);
      }
      await guard(async () => { await q(sb.from("orders").update(patch).eq("id", id)); await afterChange("Tersimpan ✓"); });
    });
  }
  draw(); loadEvents();
}

/* ---------- form invoice ---------- */
function openInvoiceForm(o, parent, after) {
  const inv = invOf(o), usable = S.methods.filter(m => m.active);
  const api = openModal(inv ? "Ubah invoice" : "Buat invoice", `
    <p class="hint">${esc(o.product_name)} · ${esc(o.package_name)} — harga ${rp(o.unit_price * o.qty)}</p>
    <label class="field"><span>Metode pembayaran *</span><select id="iMethod"><option value="">— pilih —</option>${usable.map(m => `<option value="${m.id}" ${inv && inv.payment_method_id === m.id ? "selected" : ""}>${esc(m.label)}${(m.kind === "qris" ? !m.qris_image : !m.account_no) ? " (belum lengkap)" : ""}</option>`).join("")}</select></label>
    <div class="g2"><label class="field"><span>Diskon (Rp)</span><input id="iDisc" inputmode="numeric" value="${o.discount}"></label><label class="field"><span>Nama voucher (opsional)</span><input id="iVou" value="${esc(o.voucher_code)}" maxlength="30"></label></div>
    <label class="field"><span>Biaya admin (Rp)</span><input id="iFee" inputmode="numeric" value="${o.admin_fee}"></label>
    <label class="field"><span>Catatan di invoice (opsional)</span><input id="iNote" value="${esc(inv ? inv.note : "")}" maxlength="160"></label>
    <div class="notice" id="iTot"></div><div class="err" id="iErr"></div>
    <div class="notice warn">Invoice baru terlihat pelanggan lewat tautan khusus. Instruksi bayar & QRIS tampil di invoice setelah diterbitkan, jadi pastikan pesanan sudah kamu konfirmasi ke pelanggan.</div>
    <button class="btn block" id="iGo" style="width:100%">${inv ? "Simpan invoice" : "Terbitkan invoice"}</button>`);
  const tot = () => { const t = Math.max(o.unit_price * o.qty - (num($("iDisc").value) || 0) + (num($("iFee").value) || 0), 0); $("iTot").innerHTML = `Total tagihan: <b>${rp(t)}</b>`; };
  ["iDisc", "iFee"].forEach(i => $(i).addEventListener("input", tot)); tot();
  $("iGo").addEventListener("click", async () => {
    if (!$("iMethod").value) { $("iErr").textContent = "Pilih metode pembayaran dulu."; return; }
    const disc = num($("iDisc").value) || 0, fee = num($("iFee").value) || 0;
    if (disc < 0 || fee < 0) { $("iErr").textContent = "Diskon dan biaya admin tidak boleh negatif."; return; }
    if (SECRET.test($("iNote").value + $("iVou").value)) { $("iErr").textContent = "Teks mengandung kata password/OTP."; return; }
    $("iGo").disabled = true;
    const ok = await guard(async () => { await q(sb.rpc("admin_issue_invoice", { p_order_id: o.id, p_method_id: $("iMethod").value, p_discount: disc, p_voucher: $("iVou").value, p_admin_fee: fee, p_note: $("iNote").value })); return true; });
    if (!ok) { $("iGo").disabled = false; return; }
    api.close(); if (after) await after("Invoice diterbitkan ✓");
  });
}

/* ---------- verifikasi pembayaran ---------- */
function openVerifyForm(o, after) {
  const m = methodOf(o);
  const api = openModal("Verifikasi pembayaran", `
    <div class="notice warn">Cek dulu mutasi / saldo masuk di DANA, GoPay, Bank Jago, atau QRIS. Screenshot dari pelanggan bukan bukti yang cukup.</div>
    <p class="hint">${esc(o.order_code)} · total tagihan <b>${rp(o.total)}</b></p>
    <label class="field"><span>Metode pembayaran</span><input id="vMethod" value="${esc(m ? m.label : "")}" maxlength="40" list="mlist"><datalist id="mlist">${S.methods.map(x => `<option value="${esc(x.label)}">`).join("")}</datalist></label>
    <label class="field"><span>Nominal yang masuk (Rp)</span><input id="vAmt" inputmode="numeric" value="${o.total}"></label>
    <label class="field"><span>Catatan (mis. jam masuk, 4 digit akhir ref)</span><input id="vNote" maxlength="120"></label>
    <div class="err" id="vErr"></div><button class="btn block" id="vGo" style="width:100%">Ya, pembayaran sudah masuk</button>`);
  $("vGo").addEventListener("click", async () => {
    const amt = num($("vAmt").value);
    if (amt == null || amt < 0) { $("vErr").textContent = "Isi nominal yang benar."; return; }
    if (amt !== o.total && !confirmBox(`Nominal ${rp(amt)} berbeda dari tagihan ${rp(o.total)}. Tetap verifikasi?`)) return;
    $("vGo").disabled = true;
    const ok = await guard(async () => { await q(sb.rpc("admin_verify_payment", { p_order_id: o.id, p_method: $("vMethod").value, p_amount: amt, p_note: $("vNote").value })); return true; });
    if (!ok) { $("vGo").disabled = false; return; }
    api.close(); if (after) await after("Pembayaran terverifikasi ✓");
  });
}

/* ---------- pesanan manual (dari WhatsApp) ---------- */
function openManualOrder() {
  const prods = S.products.filter(p => p.active);
  const api = openModal("Pesanan manual", `
    <p class="hint">Untuk pesanan yang masuk lewat WhatsApp, supaya semua transaksi tercatat di satu tempat.</p>
    <label class="field"><span>Produk</span><select id="mProd">${prods.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}<option value="custom">➕ Lainnya (tulis sendiri)</option></select></label>
    <div id="mPkgBox"></div>
    <div class="g2"><label class="field"><span>Nama pelanggan</span><input id="mName" maxlength="30"></label><label class="field"><span>WhatsApp</span><input id="mWa" inputmode="tel" placeholder="0812…"></label></div>
    <div id="mIdBox"></div>
    <div class="g2"><label class="field"><span>Harga (Rp) *</span><input id="mPrice" inputmode="numeric"></label><label class="field"><span>Modal (Rp)</span><input id="mCost" inputmode="numeric" placeholder="opsional"></label></div>
    <label class="field"><span>Status awal</span><select id="mSt"><option value="menunggu_konfirmasi">Menunggu Konfirmasi</option><option value="dikonfirmasi" selected>Dikonfirmasi</option><option value="pembayaran_terverifikasi">Pembayaran Terverifikasi (sudah dibayar)</option><option value="diproses">Diproses</option><option value="selesai">Selesai (catat riwayat)</option></select></label>
    <label class="field"><span>Catatan internal</span><input id="mNote" maxlength="200"></label>
    <div class="err" id="mErr"></div><button class="btn block" id="mGo" style="width:100%">Simpan pesanan</button>`);
  const cur = () => S.products.find(p => p.id === $("mProd").value);
  function drawProd() {
    const p = cur(), custom = !p;
    const pk = p ? S.packages.filter(k => k.product_id === p.id && k.active) : [];
    $("mPkgBox").innerHTML = custom
      ? `<div class="g2"><label class="field"><span>Nama produk *</span><input id="mCName" maxlength="60"></label><label class="field"><span>Paket / nominal *</span><input id="mCPkg" maxlength="60"></label></div>`
      : `<label class="field"><span>Paket</span><select id="mPkg"><option value="">— tulis sendiri —</option>${pk.map(k => `<option value="${k.id}">${esc(k.nominal)}${k.price != null ? " · " + rp(k.price) : ""}</option>`).join("")}</select></label><div id="mPkgOwn"></div>`;
    const t = custom ? "app" : p.form_type;
    $("mIdBox").innerHTML = t === "roblox" ? `<label class="field"><span>Username Roblox</span><input id="mF1"></label>` : t === "mlbb" ? `<div class="g2"><label class="field"><span>User ID</span><input id="mF1" inputmode="numeric"></label><label class="field"><span>Server ID</span><input id="mF2" inputmode="numeric"></label></div>` : "";
    const sel = $("mPkg");
    const own = () => { $("mPkgOwn").innerHTML = sel && !sel.value ? `<label class="field"><span>Nama paket *</span><input id="mOwnPkg" maxlength="60"></label>` : ""; };
    if (sel) { sel.addEventListener("change", () => { own(); const k = pkgOf(sel.value); if (k) { $("mPrice").value = k.price ?? ""; $("mCost").value = S.costs[k.id] ?? ""; } }); own(); if (pk[0]) { sel.value = pk[0].id; sel.dispatchEvent(new Event("change")); } }
  }
  $("mProd").addEventListener("change", drawProd); drawProd();
  $("mGo").addEventListener("click", async () => {
    const p = cur(), price = num($("mPrice").value), err = t => { $("mErr").textContent = t; };
    let pname, kname, pid = null, kid = null, ftype = "app", cat = "";
    if (p) { pname = p.name; pid = p.id; ftype = p.form_type; cat = (S.categories.find(c => c.id === p.category_id) || {}).name || ""; const k = pkgOf($("mPkg").value); if (k) { kname = k.nominal; kid = k.id; } else kname = ($("mOwnPkg") || {}).value?.trim(); }
    else { pname = $("mCName").value.trim(); kname = $("mCPkg").value.trim(); cat = "Lainnya"; }
    if (!pname || !kname) return err("Nama produk dan paket wajib diisi.");
    if (price == null || price < 0) return err("Isi harga yang benar.");
    const nm = $("mName").value.trim(), note = $("mNote").value.trim();
    if (SECRET.test(nm + " " + note)) return err("Teks mengandung kata password/OTP.");
    const fd = {}; if (ftype === "roblox") fd.username = ($("mF1").value || "").trim(); if (ftype === "mlbb") { fd.user_id = ($("mF1").value || "").trim(); fd.server_id = ($("mF2").value || "").trim(); }
    const wa = $("mWa").value.trim();
    $("mGo").disabled = true;
    const row = await guard(async () => q(sb.from("orders").insert({
      order_code: "", token: "", source: "whatsapp_manual", status: $("mSt").value, product_id: pid, package_id: kid, product_name: pname, category_name: cat,
      package_name: kname, form_type: ftype, unit_price: price, cost: $("mCost").value.trim() === "" ? null : num($("mCost").value),
      customer_name: nm, whatsapp: wa ? waNorm(wa) : "", form_data: fd, admin_note: note
    }).select().single()));
    if (!row) { $("mGo").disabled = false; return; }
    api.close(); await guard(refreshAll); render(); toast("Pesanan tercatat ✓"); openOrder(row.id);
  });
}

/* ---------- halaman Invoice ---------- */
A.pages.invoices = {
  render(el) {
    const withInv = S.orders.filter(o => invOf(o)).sort((a, b) => new Date(invOf(b).issued_at) - new Date(invOf(a).issued_at));
    const ready = S.orders.filter(o => o.status === "dikonfirmasi" && !invOf(o));
    const row = o => { const i = invOf(o); return `<div class="item" data-order="${o.id}"><div class="l"><b>${esc(i.invoice_no)} · ${esc(o.customer_name || "Tanpa nama")}</b><small>${esc(o.product_name)} · ${esc(o.package_name)} · ${fmtDate(i.issued_at)}</small></div><div class="r"><b>${rp(o.total)}</b>${chip(STATUS, o.status)}<span class="row"><button class="btn ghost sm" data-copy="${esc(invoiceUrl(o))}">Salin tautan</button></span></div></div>`; };
    el.innerHTML = `<div class="pagehead"><h2>Invoice</h2></div>
      ${ready.length ? `<h3 style="margin:4px 0 8px">Siap dibuatkan invoice</h3>${ready.map(o => orderRowHTML(o)).join("")}` : ""}
      <h3 style="margin:10px 0 8px">Invoice terbit (${withInv.length})</h3>
      ${withInv.length ? withInv.map(row).join("") : `<div class="empty"><img src="../assets/mascot/mascot-pointing.webp" alt="">Belum ada invoice. Buat dari detail pesanan setelah pesanan dikonfirmasi.</div>`}`;
    bindOrderRows(el);
    el.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); copyText(b.dataset.copy); }));
  }
};

/* ---------- halaman Pembayaran ---------- */
A.pages.payments = {
  render(el) {
    let tab = A.payTab || "wait"; 
    el.innerHTML = `<div class="pagehead"><h2>Pembayaran</h2></div><div class="tabs" id="pTabs"></div><div id="pBody"></div>`;
    const waiting = () => S.orders.filter(o => o.status === "menunggu_pembayaran");
    const draw = () => {
      A.payTab = tab;
      $("pTabs").innerHTML = [["wait", `Menunggu verifikasi<i>${waiting().length}</i>`], ["hist", "Riwayat"], ["methods", "Metode bayar"]].map(([k, l]) => `<button class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}</button>`).join("");
      $("pTabs").querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.t; draw(); }));
      const body = $("pBody");
      if (tab === "wait") {
        body.innerHTML = `<div class="notice">Pesanan yang sudah diberi invoice dan menunggu pembayaran. Verifikasi hanya setelah uang benar-benar masuk.</div>` + (waiting().length ? waiting().map(o => `<div class="item" data-order="${o.id}"><div class="l"><b>${esc(o.customer_name || "Tanpa nama")} · ${esc(o.order_code)}</b><small>${esc(o.product_name)} · ${esc(o.package_name)} · ${esc((methodOf(o) || {}).label || "metode ?")}</small></div><div class="r"><b>${rp(o.total)}</b><button class="btn pink sm" data-verify="${o.id}">Verifikasi</button></div></div>`).join("") : `<div class="empty"><img src="../assets/mascot/mascot-heart.webp" alt="">Tidak ada yang menunggu verifikasi.</div>`);
        bindOrderRows(body);
        body.querySelectorAll("[data-verify]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const o = S.orders.find(x => x.id === b.dataset.verify); openVerifyForm(o, async msg => { await guard(refreshAll); render(); toast(msg); }); }));
      } else if (tab === "hist") {
        body.innerHTML = S.payments.length ? `<div class="card tw"><table><tr><th>Waktu</th><th>Pesanan</th><th>Metode</th><th>Nominal</th><th>Status</th></tr>${S.payments.map(p => { const o = S.orders.find(x => x.id === p.order_id); return `<tr><td>${fmtDateTime(p.verified_at)}</td><td>${o ? `<a href="#" data-o="${o.id}">${esc(o.order_code)}</a>` : "-"}</td><td>${esc(p.method_label || "-")}</td><td>${rp(p.amount)}</td><td>${chip({ terverifikasi: { label: "Terverifikasi", tone: "ok" }, dibatalkan: { label: "Dibatalkan", tone: "bad" } }, p.status)}</td></tr>`; }).join("")}</table></div>` : `<div class="empty">Belum ada pembayaran terverifikasi.</div>`;
        body.querySelectorAll("[data-o]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); openOrder(a.dataset.o); }));
      } else {
        body.innerHTML = `<div class="row end"><button class="btn pink sm" id="mAdd">+ Metode baru</button></div>` + S.methods.map(m => `<div class="item" data-m="${m.id}"><div class="l"><b>${esc(m.label)}</b><small>${m.kind === "qris" ? (m.qris_image ? "QRIS: " + esc(m.qris_image) : "QRIS belum diisi") : (m.account_no ? esc(m.account_no) + " a.n. " + esc(m.account_name) : "Nomor belum diisi")}</small></div><div class="r"><span class="chip ${m.active ? "ok" : "gray"}">${m.active ? "Aktif" : "Nonaktif"}</span></div></div>`).join("");
        $("mAdd").addEventListener("click", () => openMethod());
        body.querySelectorAll("[data-m]").forEach(r => r.addEventListener("click", () => openMethod(S.methods.find(m => m.id === r.dataset.m))));
      }
    };
    draw();
  }
};
function openMethod(m) {
  const n = !m; m = m || { label: "", kind: "ewallet", account_no: "", account_name: "", qris_image: "", instructions: "", active: true, sort: S.methods.length + 1 };
  const api = openModal(n ? "Metode bayar baru" : "Ubah metode bayar", `
    <label class="field"><span>Nama *</span><input id="pmLabel" value="${esc(m.label)}" maxlength="40"></label>
    <label class="field"><span>Jenis</span><select id="pmKind"><option value="ewallet">E-wallet</option><option value="bank">Bank</option><option value="qris">QRIS</option></select></label>
    <div id="pmAcct"><div class="g2"><label class="field"><span>Nomor</span><input id="pmNo" value="${esc(m.account_no)}" inputmode="numeric"></label><label class="field"><span>Atas nama</span><input id="pmName" value="${esc(m.account_name)}"></label></div></div>
    <div id="pmQr"><div class="field"><span>Gambar QRIS</span><div id="pmImgBox"></div></div></div>
    <label class="field"><span>Petunjuk tambahan (tampil di invoice)</span><input id="pmIns" value="${esc(m.instructions)}" maxlength="160"></label>
    <label class="chk"><input type="checkbox" id="pmOn" ${m.active ? "checked" : ""}> Aktif (bisa dipilih di invoice)</label>
    <div class="err" id="pmErr"></div>
    <div class="row"><button class="btn grow" id="pmSave">Simpan</button>${n ? "" : '<button class="btn danger" id="pmDel">Hapus</button>'}</div>`);
  $("pmKind").value = m.kind;
  const qrisPick = imagePicker($("pmImgBox"), { value: m.qris_image, folder: "qris", lossless: true, hint: "Diunggah APA ADANYA tanpa dikompres, supaya tetap bisa dipindai. Pakai PNG/WebP yang tajam, maks 5 MB." });
  const sync = () => { const k = $("pmKind").value; $("pmQr").hidden = k !== "qris"; $("pmAcct").hidden = k === "qris"; }; $("pmKind").addEventListener("change", sync); sync();
  $("pmSave").addEventListener("click", async () => {
    const row = { label: $("pmLabel").value.trim(), kind: $("pmKind").value, account_no: $("pmNo").value.trim(), account_name: $("pmName").value.trim(), qris_image: qrisPick.get(), instructions: $("pmIns").value.trim(), active: $("pmOn").checked, sort: m.sort };
    if (!row.label) { $("pmErr").textContent = "Nama wajib diisi."; return; }
    if (SECRET.test(Object.values(row).join(" "))) { $("pmErr").textContent = "Jangan isi password/PIN/OTP di sini."; return; }
    const ok = await guard(async () => { await q(n ? sb.from("payment_methods").insert(row) : sb.from("payment_methods").update(row).eq("id", m.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); render(); toast("Tersimpan ✓"); }
  });
  const d = $("pmDel"); if (d) d.addEventListener("click", async () => { if (!confirmBox("Hapus metode ini? Invoice lama yang memakainya akan kehilangan metode.")) return; const ok = await guard(async () => { await q(sb.from("payment_methods").delete().eq("id", m.id)); return true; }); if (ok) { api.close(); await guard(refreshAll); render(); } });
}
