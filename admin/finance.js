/* Cipi Dashboard — keuangan & pengaturan. */

const addDays = (key, n) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monthRange = key => { const y = +key.slice(0, 4), m = +key.slice(5, 7); return [key.slice(0, 7) + "-01", new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)]; };
const csvCell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = rows => rows.map(r => r.map(csvCell).join(",")).join("\r\n");

A.pages.finance = {
  render(el) {
    const today = dayKey(new Date());
    let preset = A.finPreset || "month", from = A.finFrom, to = A.finTo;
    function applyPreset() {
      if (preset === "today") [from, to] = [today, today];
      else if (preset === "7") [from, to] = [addDays(today, -6), today];
      else if (preset === "month") [from, to] = monthRange(today);
      else if (preset === "last") [from, to] = monthRange(addDays(today.slice(0, 7) + "-01", -1));
      else { from = from || addDays(today, -29); to = to || today; }
    }
    el.innerHTML = `<div class="pagehead"><h2>Keuangan</h2><div class="row"><button class="btn ghost sm" id="exO">⬇ CSV pesanan</button><button class="btn ghost sm" id="exE">⬇ CSV pengeluaran</button></div></div>
      <div class="tabs" id="fTabs"></div><div class="row" id="fCustom" style="margin-bottom:10px" hidden><input type="date" id="fFrom" style="width:auto"><span>s/d</span><input type="date" id="fTo" style="width:auto"></div><div id="fBody"></div>`;
    const data = () => {
      const sales = S.orders.filter(o => COUNTED.includes(o.status)).filter(o => { const k = dayKey(o.paid_at || o.created_at); return k >= from && k <= to; });
      const exps = S.expenses.filter(e => e.spent_on >= from && e.spent_on <= to);
      return { sales, exps };
    };
    function draw() {
      applyPreset();
      $("fTabs").innerHTML = [["today", "Hari ini"], ["7", "7 hari"], ["month", "Bulan ini"], ["last", "Bulan lalu"], ["custom", "Kustom"]].map(([k, l]) => `<button class="tab ${k === preset ? "on" : ""}" data-p="${k}">${l}</button>`).join("");
      $("fTabs").querySelectorAll("[data-p]").forEach(b => b.addEventListener("click", () => { preset = b.dataset.p; A.finPreset = preset; if (preset === "custom") { A.finFrom = from; A.finTo = to; } draw(); }));
      $("fCustom").hidden = preset !== "custom"; $("fFrom").value = from; $("fTo").value = to;
      const { sales, exps } = data();
      const rev = sales.reduce((t, o) => t + o.total, 0), withCost = sales.filter(o => o.cost != null);
      const cost = withCost.reduce((t, o) => t + o.cost, 0), gross = withCost.reduce((t, o) => t + o.total - o.cost, 0);
      const spend = exps.reduce((t, e) => t + e.amount, 0), net = gross - spend;
      const waitO = S.orders.filter(o => o.status === "menunggu_pembayaran");
      const byP = {}; sales.forEach(o => { const r = byP[o.product_name] ||= { n: 0, sum: 0 }; r.n++; r.sum += o.total; });
      const days = {}; for (let d = from, i = 0; d <= to && i < 62; d = addDays(d, 1), i++) days[d] = 0; sales.forEach(o => { const k = dayKey(o.paid_at || o.created_at); if (k in days) days[k] += o.total; });
      const max = Math.max(1, ...Object.values(days));
      $("fBody").innerHTML = `<div class="kpis">
        <div class="kpi"><small>Penjualan</small><b>${rp(rev)}</b></div><div class="kpi"><small>Transaksi</small><b>${sales.length}</b></div>
        <div class="kpi"><small>Modal (yang diisi)</small><b>${rp(cost)}</b></div><div class="kpi"><small>Untung kotor</small><b>${rp(gross)}</b></div>
        <div class="kpi"><small>Pengeluaran</small><b>${rp(spend)}</b></div><div class="kpi"><small>Laba bersih</small><b>${rp(net)}</b></div>
        <div class="kpi"><small>Menunggu bayar</small><b>${rp(waitO.reduce((t, o) => t + o.total, 0))}</b></div><div class="kpi"><small>Pesanan tanpa modal</small><b>${sales.length - withCost.length}</b></div></div>
      <div class="notice">Penjualan dihitung dari pesanan berstatus Pembayaran Terverifikasi, Diproses, dan Selesai (menurut tanggal verifikasi). Laba bersih = untung kotor − pengeluaran. Jika pembelian stok dicatat sebagai <b>pengeluaran</b> dan modal per pesanan juga diisi, biayanya terhitung dua kali. Pilih salah satu cara.</div>
      <div class="card"><h3>Penjualan per hari</h3><div class="bars">${Object.entries(days).map(([d, v]) => `<div style="height:${Math.max(2, v / max * 100)}%" data-t="${d.slice(5)}: ${rp(v)}"></div>`).join("")}</div></div>
      <div class="card tw"><h3>Per produk</h3>${Object.keys(byP).length ? `<table><tr><th>Produk</th><th>Terjual</th><th>Penjualan</th></tr>${Object.entries(byP).sort((a, b) => b[1].sum - a[1].sum).map(([n, r]) => `<tr><td>${esc(n)}</td><td>${r.n}</td><td>${rp(r.sum)}</td></tr>`).join("")}</table>` : `<p class="hint">Belum ada penjualan di rentang ini.</p>`}</div>
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Pengeluaran</h3><button class="btn pink sm" id="eAdd">+ Catat</button></div>
        ${exps.length ? exps.map(e => `<div class="item" data-e="${e.id}"><div class="l"><b>${esc(e.description)}</b><small>${fmtDate(e.spent_on + "T12:00:00+07:00")} · ${esc(e.category)}</small></div><div class="r"><b>${rp(e.amount)}</b></div></div>`).join("") : `<p class="hint">Belum ada pengeluaran di rentang ini.</p>`}</div>`;
      $("fBody").querySelectorAll("[data-e]").forEach(r => r.addEventListener("click", () => openExpense(S.expenses.find(e => e.id === r.dataset.e), draw)));
      $("eAdd").addEventListener("click", () => openExpense(null, draw));
    }
    $("fFrom").addEventListener("change", e => { from = A.finFrom = e.target.value; draw(); });
    $("fTo").addEventListener("change", e => { to = A.finTo = e.target.value; draw(); });
    $("exO").addEventListener("click", () => {
      const rows = [["Tanggal", "Kode Pesanan", "Pembeli", "Produk", "Paket", "Harga", "Diskon", "Biaya Admin", "Total", "Metode", "Status", "Modal", "Untung", "Catatan"]];
      S.orders.filter(o => { const k = dayKey(o.created_at); return k >= from && k <= to; }).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).forEach(o => {
        const pay = S.payments.find(p => p.order_id === o.id && p.status === "terverifikasi");
        const xs = o.status === "selesai" ? "Selesai" : o.status === "dibatalkan" ? "Dibatalkan" : COUNTED.includes(o.status) ? "Lunas" : "Belum Bayar";
        rows.push([dayKey(o.created_at), o.order_code, o.customer_name, o.product_name, o.package_name, o.unit_price * o.qty, o.discount, o.admin_fee, o.total, (pay && pay.method_label) || (methodOf(o) || {}).label || "", xs, o.cost ?? "", o.cost != null ? o.total - o.cost : "", o.admin_note]);
      });
      download(`CipiStore_pesanan_${from}_${to}.csv`, csv(rows));
    });
    $("exE").addEventListener("click", () => download(`CipiStore_pengeluaran_${from}_${to}.csv`, csv([["Tanggal", "Keperluan", "Jumlah", "Catatan"], ...data().exps.map(e => [e.spent_on, e.description, e.amount, e.note])])));
    draw();
  }
};
function openExpense(e, done) {
  const n = !e; e = e || { spent_on: dayKey(new Date()), category: "Beli stok", description: "", amount: "", note: "" };
  const api = openModal(n ? "Catat pengeluaran" : "Ubah pengeluaran", `
    <div class="g2"><label class="field"><span>Tanggal</span><input type="date" id="xDate" value="${e.spent_on}"></label><label class="field"><span>Kategori</span><input id="xCat" value="${esc(e.category)}" list="xcats" maxlength="30"><datalist id="xcats"><option value="Beli stok"><option value="Biaya platform"><option value="Promo / diskon"><option value="Lainnya"></datalist></label></div>
    <label class="field"><span>Keperluan *</span><input id="xDesc" value="${esc(e.description)}" maxlength="100"></label>
    <label class="field"><span>Jumlah (Rp) *</span><input id="xAmt" inputmode="numeric" value="${e.amount}"></label>
    <label class="field"><span>Catatan</span><input id="xNote" value="${esc(e.note)}" maxlength="160"></label>
    <div class="err" id="xErr"></div><div class="row"><button class="btn grow" id="xSave">Simpan</button>${n ? "" : '<button class="btn danger" id="xDel">Hapus</button>'}</div>`);
  $("xSave").addEventListener("click", async () => {
    const amt = num($("xAmt").value), desc = $("xDesc").value.trim();
    if (!desc || !amt || amt <= 0) { $("xErr").textContent = "Isi keperluan dan jumlah yang benar."; return; }
    const row = { spent_on: $("xDate").value, category: $("xCat").value.trim() || "Lainnya", description: desc, amount: amt, note: $("xNote").value.trim() };
    const ok = await guard(async () => { await q(n ? sb.from("expenses").insert(row) : sb.from("expenses").update(row).eq("id", e.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Tersimpan ✓"); }
  });
  const d = $("xDel"); if (d) d.addEventListener("click", async () => { if (!confirmBox("Hapus pengeluaran ini?")) return; const ok = await guard(async () => { await q(sb.from("expenses").delete().eq("id", e.id)); return true; }); if (ok) { api.close(); await guard(refreshAll); done(); } });
}

/* ---------- Pengaturan toko ---------- */
const TPL_LABEL = { confirm: "Konfirmasi pesanan", invoice: "Kirim invoice", paid: "Pembayaran terverifikasi / diproses", done: "Pesanan selesai", cancel: "Pesanan dibatalkan" };
A.pages.settings = {
  async render(el) {
    const { data: { user } } = await sb.auth.getUser();
    el.innerHTML = `<div class="pagehead"><h2>Pengaturan</h2></div>
      <div class="card"><h3>Toko</h3>
        <label class="field"><span>Nama toko</span><input id="sName" value="${esc(setting("store_name", "CipiStore"))}" maxlength="40"></label>
        <label class="field"><span>Nomor WhatsApp admin (format 62…)</span><input id="sWa" value="${esc(setting("whatsapp_number"))}" inputmode="tel"></label>
        <div class="err" id="sErr"></div><button class="btn" id="sSave">Simpan</button></div>
      <div class="card"><h3>Template pesan WhatsApp</h3><div class="hint">Isi otomatis: {nama} {kode} {produk} {paket} {total} {link} {alasan}. Pesan selalu bisa diedit sebelum dikirim, dan tidak pernah terkirim otomatis.</div>
        ${Object.keys(TPL_LABEL).map(k => `<label class="field"><span>${TPL_LABEL[k]}</span><textarea data-tpl="${k}">${esc(tplText(k))}</textarea></label>`).join("")}
        <div class="row"><button class="btn" id="tSave">Simpan template</button><button class="btn ghost" id="tReset">Kembalikan bawaan</button></div></div>
      <div class="card"><h3>Akun admin</h3><p class="hint">Masuk sebagai <b>${esc(user ? user.email : "-")}</b></p>
        <label class="field"><span>Password baru (min. 8 karakter)</span><input type="password" id="pw1" autocomplete="new-password"></label>
        <div class="err" id="pErr"></div>
        <div class="row"><button class="btn ghost" id="pSave">Ganti password</button><button class="btn danger" id="logout">Keluar</button></div></div>`;
    $("sSave").addEventListener("click", async () => {
      const wa = $("sWa").value.trim(); if (wa && !/^\d{9,16}$/.test(waNorm(wa))) { $("sErr").textContent = "Nomor WhatsApp belum valid."; return; }
      await guard(() => saveSettings({ store_name: $("sName").value.trim() || "CipiStore", whatsapp_number: wa ? waNorm(wa) : "" }), "Tersimpan ✓");
    });
    $("tSave").addEventListener("click", async () => { const o = {}; el.querySelectorAll("[data-tpl]").forEach(t => { o["tpl_" + t.dataset.tpl] = t.value.trim() === TPL_DEFAULT[t.dataset.tpl] ? "" : t.value.trim(); }); await guard(() => saveSettings(o), "Template tersimpan ✓"); });
    $("tReset").addEventListener("click", async () => { if (!confirmBox("Kembalikan semua template ke bawaan?")) return; const o = {}; Object.keys(TPL_LABEL).forEach(k => o["tpl_" + k] = ""); await guard(() => saveSettings(o), "Dikembalikan"); render(); });
    $("pSave").addEventListener("click", async () => {
      const pw = $("pw1").value; if (pw.length < 8) { $("pErr").textContent = "Minimal 8 karakter."; return; }
      const { error } = await sb.auth.updateUser({ password: pw }); if (error) $("pErr").textContent = error.message; else { $("pw1").value = ""; toast("Password diganti ✓"); }
    });
    $("logout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });
  }
};
