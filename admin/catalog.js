/* Cipi Dashboard — produk & harga, stok, pengumuman. */

const LABELS = [["best seller", "⭐ Best Seller"], ["new", "New"], ["promo", "Promo"]];
const STOCK_OPTS = [["available", "Available"], ["sold_out", "Sold Out"], ["coming_soon", "Coming Soon"]];

/* ---------- Produk & Harga ---------- */
A.pages.products = {
  render(el) {
    let term = "";
    el.innerHTML = `<div class="pagehead"><h2>Produk & Harga</h2><button class="btn pink sm" id="pAdd">+ Produk</button></div>
      <input id="pSearch" type="search" placeholder="🔍 Cari produk…" style="margin-bottom:10px"><div id="pList"></div>`;
    const draw = () => {
      const list = S.products.filter(p => !term || p.name.toLowerCase().includes(term.toLowerCase()));
      $("pList").innerHTML = list.map(p => {
        const pk = S.packages.filter(k => k.product_id === p.id), cat = S.categories.find(c => c.id === p.category_id);
        const prices = pk.filter(k => k.price != null).map(k => k.price);
        return `<div class="item" data-p="${p.id}"><div class="l"><b>${esc(p.icon)} ${esc(p.name)}</b><small>${esc(cat ? cat.name : "-")} · ${pk.length} paket${prices.length ? " · mulai " + rp(Math.min(...prices)) : " · harga belum diisi"}</small></div><div class="r"><span class="chip ${p.active ? "ok" : "gray"}">${p.active ? "Tampil" : "Disembunyikan"}</span></div></div>`;
      }).join("") || `<div class="empty">Belum ada produk.</div>`;
      $("pList").querySelectorAll("[data-p]").forEach(r => r.addEventListener("click", () => openProduct(S.products.find(p => p.id === r.dataset.p))));
    };
    $("pSearch").addEventListener("input", e => { term = e.target.value.trim(); draw(); });
    $("pAdd").addEventListener("click", () => openProduct(null));
    draw();
  }
};
function openProduct(p) {
  const isNew = !p;
  p = p || { name: "", category_id: (S.categories.find(c => c.active !== false) || S.categories[0] || {}).id, description: "", icon: "🛍️", image: "", labels: [], featured: false, estimasi: "", ketentuan: "", form_type: "app", active: true, sort: S.products.length + 1 };
  let rows = (isNew ? [] : S.packages.filter(k => k.product_id === p.id)).map(k => ({ ...k, cost: S.costs[k.id] ?? "" }));
  const removed = [];
  const api = openModal(isNew ? "Produk baru" : "Ubah produk", `
    <label class="field"><span>Nama produk *</span><input id="fName" value="${esc(p.name)}" maxlength="60"></label>
    <div class="g2"><label class="field"><span>Kategori</span><select id="fCat">${S.categories.filter(c => c.active !== false || c.id === p.category_id).map(c => `<option value="${c.id}" ${c.id === p.category_id ? "selected" : ""}>${esc(c.name)}${c.active === false ? " (nonaktif)" : ""}</option>`).join("")}</select></label>
    <label class="field"><span>Form pesanan</span><select id="fType"><option value="roblox">Roblox (username)</option><option value="mlbb">Mobile Legends (User ID + Server ID)</option><option value="app">Aplikasi (catatan opsional)</option></select></label></div>
    <label class="field"><span>Deskripsi</span><textarea id="fDesc" maxlength="300">${esc(p.description)}</textarea></label>
    <label class="field"><span>Emoji ikon (dipakai jika belum ada foto)</span><input id="fIcon" value="${esc(p.icon)}" maxlength="4"></label>
    <div class="field"><span>Foto produk</span><div id="fImgBox"></div></div>
    <div class="g2"><label class="field"><span>Estimasi proses</span><input id="fEst" value="${esc(p.estimasi)}" placeholder="contoh: 5-15 menit"></label><label class="field"><span>Urutan tampil</span><input id="fSort" inputmode="numeric" value="${p.sort}"></label></div>
    <label class="field"><span>Ketentuan</span><input id="fKet" value="${esc(p.ketentuan)}" maxlength="200"></label>
    <div class="row">${LABELS.map(([k, l]) => `<label class="chk"><input type="checkbox" data-lbl="${k}" ${(p.labels || []).includes(k) ? "checked" : ""}> ${l}</label>`).join("")}<label class="chk"><input type="checkbox" id="fFeat" ${p.featured ? "checked" : ""}> Pilihan Cipi</label><label class="chk"><input type="checkbox" id="fOn" ${p.active ? "checked" : ""}> Tampil di website</label></div>
    <div class="sec">Paket, harga & stok</div>
    <div class="hint">Kosongkan harga bila belum ditentukan; paket tanpa harga otomatis Coming Soon dan tidak bisa dipesan. Modal hanya terlihat admin.</div>
    <div class="tw"><table id="pkgT"></table></div>
    <button class="btn ghost sm" id="addPkg" style="margin-top:8px">+ Tambah paket</button>
    <div class="err" id="fErr"></div>
    <div class="row" style="margin-top:10px"><button class="btn grow" id="fSave">Simpan</button>${isNew ? "" : '<button class="btn danger" id="fDel">Hapus produk</button>'}</div>`, { wide: true });
  $("fType").value = p.form_type;
  const imgPick = imagePicker($("fImgBox"), { value: p.image, folder: "products", hint: "Dari galeri HP. JPG, PNG, atau WebP, maks 5 MB (foto besar diperkecil otomatis)." });
  function drawRows() {
    $("pkgT").innerHTML = `<tr><th>Paket / nominal</th><th>Harga</th><th>Modal</th><th>Status</th><th>Qty</th><th></th></tr>` + rows.map((r, i) => `<tr>
      <td><input data-i="${i}" data-f="nominal" value="${esc(r.nominal)}" style="min-width:110px"></td>
      <td><input data-i="${i}" data-f="price" inputmode="numeric" value="${r.price ?? ""}" style="min-width:84px"></td>
      <td><input data-i="${i}" data-f="cost" inputmode="numeric" value="${r.cost ?? ""}" style="min-width:84px"></td>
      <td><select data-i="${i}" data-f="stock_status">${STOCK_OPTS.map(([k, l]) => `<option value="${k}" ${r.stock_status === k ? "selected" : ""}>${l}</option>`).join("")}</select></td>
      <td><input data-i="${i}" data-f="stock_qty" inputmode="numeric" value="${r.stock_qty ?? ""}" placeholder="∞" style="width:64px"></td>
      <td><button class="x" data-rm="${i}" title="Hapus paket">×</button></td></tr>`).join("");
    $("pkgT").querySelectorAll("[data-f]").forEach(inp => inp.addEventListener("input", () => { rows[+inp.dataset.i][inp.dataset.f] = inp.value; }));
    $("pkgT").querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => { const r = rows[+b.dataset.rm]; if (r.id) removed.push(r.id); rows.splice(+b.dataset.rm, 1); drawRows(); }));
  }
  drawRows();
  $("addPkg").addEventListener("click", () => { rows.push({ nominal: "", price: "", cost: "", stock_status: "coming_soon", stock_qty: "", active: true, sort: rows.length + 1 }); drawRows(); });
  $("fSave").addEventListener("click", async () => {
    const err = t => { $("fErr").textContent = t; };
    const name = $("fName").value.trim(); if (!name) return err("Nama produk wajib diisi.");
    for (const r of rows) {
      if (!String(r.nominal).trim()) return err("Ada paket yang namanya kosong.");
      const pr = String(r.price).trim() === "" ? null : num(r.price);
      if (pr !== null && pr <= 0) return err(`Harga “${r.nominal}” harus lebih dari 0.`);
      if (r.stock_status === "available" && pr === null) return err(`Paket “${r.nominal}” tidak bisa Available tanpa harga.`);
    }
    const prow = { name, category_id: $("fCat").value || null, description: $("fDesc").value.trim(), icon: $("fIcon").value.trim() || "🛍️", image: imgPick.get(), form_type: $("fType").value,
      estimasi: $("fEst").value.trim(), ketentuan: $("fKet").value.trim(), sort: num($("fSort").value) || 0, featured: $("fFeat").checked, active: $("fOn").checked,
      labels: [...api.body.querySelectorAll("[data-lbl]")].filter(x => x.checked).map(x => x.dataset.lbl) };
    $("fSave").disabled = true;
    const ok = await guard(async () => {
      const saved = isNew ? await q(sb.from("products").insert(prow).select().single()) : (await q(sb.from("products").update(prow).eq("id", p.id).select().single()));
      if (removed.length) await q(sb.from("product_packages").delete().in("id", removed));
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const body = { product_id: saved.id, nominal: String(r.nominal).trim(), price: String(r.price).trim() === "" ? null : num(r.price), stock_status: r.stock_status,
          stock_qty: String(r.stock_qty ?? "").trim() === "" ? null : Math.max(0, num(r.stock_qty)), active: true, sort: i + 1 };
        const pk = r.id ? await q(sb.from("product_packages").update(body).eq("id", r.id).select().single()) : await q(sb.from("product_packages").insert(body).select().single());
        const c = String(r.cost ?? "").trim() === "" ? null : num(r.cost);
        if (c === null) await q(sb.from("package_costs").delete().eq("package_id", pk.id));
        else await q(sb.from("package_costs").upsert({ package_id: pk.id, cost: Math.max(0, c) }, { onConflict: "package_id" }));
      }
      return true;
    });
    if (!ok) { $("fSave").disabled = false; return; }
    api.close(); await guard(refreshAll); render(); toast("Produk tersimpan ✓ (langsung tampil di website)");
  });
  const d = $("fDel"); if (d) d.addEventListener("click", async () => {
    if (!confirmBox(`Hapus produk “${p.name}” beserta semua paketnya? Pesanan lama tetap tersimpan. (Untuk menyembunyikan saja, matikan “Tampil di website”.)`)) return;
    const ok = await guard(async () => { await q(sb.from("products").delete().eq("id", p.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); render(); toast("Produk dihapus"); }
  });
}

/* ---------- Stok ---------- */
A.pages.stock = {
  render(el) {
    let term = "";
    el.innerHTML = `<div class="pagehead"><h2>Stok</h2></div><div class="notice">Ubah status atau jumlah lalu tersimpan otomatis dan langsung terbaca website. Kosongkan jumlah bila stok tidak dihitung.</div>
      <input id="sSearch" type="search" placeholder="🔍 Cari produk / paket…" style="margin-bottom:10px"><div id="sBody"></div>`;
    const draw = () => {
      const t = term.toLowerCase();
      const groups = S.products.map(p => ({ p, pk: S.packages.filter(k => k.product_id === p.id).filter(k => !t || (p.name + " " + k.nominal).toLowerCase().includes(t)) })).filter(g => g.pk.length);
      $("sBody").innerHTML = groups.length ? groups.map(g => `<div class="card"><h3>${esc(g.p.icon)} ${esc(g.p.name)}</h3><div class="tw"><table>${g.pk.map(k => `<tr><td><b>${esc(k.nominal)}</b><div class="hint">${k.price != null ? rp(k.price) : "harga belum diisi"}</div></td>
        <td><select data-k="${k.id}" data-f="stock_status">${STOCK_OPTS.map(([v, l]) => `<option value="${v}" ${k.stock_status === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>
        <td><input data-k="${k.id}" data-f="stock_qty" inputmode="numeric" value="${k.stock_qty ?? ""}" placeholder="∞" style="width:70px"></td></tr>`).join("")}</table></div></div>`).join("")
        : `<div class="empty"><img src="../assets/mascot/mascot-confused.webp" alt="">Belum ada paket. Tambahkan di Produk & Harga.</div>`;
      $("sBody").querySelectorAll("[data-k]").forEach(inp => inp.addEventListener("change", async () => {
        const k = pkgOf(inp.dataset.k), f = inp.dataset.f; let v = inp.value;
        if (f === "stock_qty") v = v.trim() === "" ? null : Math.max(0, num(v));
        const patch = { [f]: v };
        const ok = await guard(async () => { await q(sb.from("product_packages").update(patch).eq("id", k.id)); return true; });
        if (ok) { k[f] = v; toast("Stok tersimpan ✓"); } else draw();
      }));
    };
    $("sSearch").addEventListener("input", e => { term = e.target.value.trim(); draw(); });
    draw();
  }
};

/* ---------- Pengumuman toko ---------- */
// v8: isian "Promo (judul/isi)" lama DIPINDAH ke menu Promo. Halaman ini hanya mengatur status toko, bar pengumuman, pesan CLOSED, dan jam admin.
// Pengaturan lama promo_title / promo_text tidak dihapus dan tidak lagi diubah dari sini.
A.pages.news = {
  render(el) {
    const legacy = (setting("promo_title") || "").trim();
    el.innerHTML = `<div class="pagehead"><h2>Pengumuman</h2></div>
      <div class="card"><h3>Status toko</h3>
        <label class="field"><span>Status toko</span><select id="nStatus"><option value="OPEN">OPEN</option><option value="CLOSED">CLOSED</option></select></label>
        <label class="field"><span>Pesan saat toko CLOSED <i id="nClosedN" class="cnt"></i></span><input id="nClosed" value="${esc(setting("closed_note"))}" maxlength="200"><div class="hint">Pelanggan tetap bisa mengirim permintaan; pesan ini memberi tahu bahwa pesanan masuk antrean.</div></label>
        <label class="field"><span>Jam aktif admin (opsional, contoh 09.00–21.00)</span><input id="nHours" value="${esc(setting("admin_hours"))}" maxlength="40"></label></div>
      <div class="card"><h3>Teks pengumuman berjalan</h3>
        <label class="field"><span>Teks pengumuman (chip & teks berjalan di website) <i id="nAnnN" class="cnt"></i></span><input id="nAnn" value="${esc(setting("announcement"))}" maxlength="160"><div class="hint">Kosongkan untuk menyembunyikan pengumuman.</div></label>
        <div class="pvwrap"><small>Pratinjau</small><div class="pvcard"><span id="nPv"></span></div></div></div>
      <div class="notice">Promo dan info produk baru kini diatur di menu <a href="#/promos"><b>🏷️ Promo</b></a> (bisa dijadwalkan dan diurutkan).${legacy ? ` Teks promo lama (“${esc(legacy.slice(0, 40))}${legacy.length > 40 ? "…" : ""}”) sudah tidak dipakai website; salin ke menu Promo bila masih perlu.` : ""}</div>
      <div class="err" id="nErr"></div><button class="btn" id="nSave">Simpan & terbitkan</button>`;
    $("nStatus").value = String(setting("store_status", "OPEN")).toUpperCase() === "OPEN" ? "OPEN" : "CLOSED";
    const upd = () => { $("nAnnN").textContent = $("nAnn").value.length + "/160"; $("nClosedN").textContent = $("nClosed").value.length + "/200"; $("nPv").textContent = $("nAnn").value.trim() || "(tidak ada pengumuman — bagian ini tersembunyi di website)"; };
    ["nAnn", "nClosed"].forEach(i => $(i).addEventListener("input", upd)); upd();
    $("nSave").addEventListener("click", async () => {
      const txt = [$("nAnn").value, $("nClosed").value, $("nHours").value].join(" ");
      if (SECRET.test(txt)) { $("nErr").textContent = "Jangan menulis password/OTP di teks publik."; return; }
      $("nErr").textContent = "";
      await guard(() => saveSettings({ store_status: $("nStatus").value, announcement: $("nAnn").value.trim(), closed_note: $("nClosed").value.trim(), admin_hours: $("nHours").value.trim() }), "Tersimpan & tayang di website ✓");
    });
  }
};
