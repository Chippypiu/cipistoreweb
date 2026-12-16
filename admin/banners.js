/* Cipi Dashboard — Banner website & Testimoni (foto, urutan, tampil/sembunyi). */

/* Tukar urutan dua baris pada tabel lalu simpan nomor urutan yang rapi. */
async function moveRow(table, list, id, dir) {
  const i = list.findIndex(x => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  const arr = list.slice(); [arr[i], arr[j]] = [arr[j], arr[i]];
  await Promise.all(arr.map((x, k) => (x.sort === k + 1 ? null : q(sb.from(table).update({ sort: k + 1 }).eq("id", x.id)))));
  return true;
}
const safeLink = v => v === "" || /^(https:\/\/|#|\/(?!\/)|[A-Za-z0-9._-]+\.html)/.test(v);

/* ---------- Banner ---------- */
A.pages.banners = {
  render(el) {
    el.innerHTML = `<div class="pagehead"><h2>Banner</h2><button class="btn pink sm" id="bAdd">+ Banner</button></div>
      <div class="hint">Banner tampil di bagian atas website dan berganti otomatis. Kalau tidak ada banner aktif, website memakai banner bawaan. Perubahan langsung terlihat tanpa redeploy. Gunakan nuansa biru CipiStore (navy, biru, sky blue, putih) agar selaras dengan maskot dan tampilan toko.</div><div id="bList"></div>`;
    const draw = () => {
      const list = S.banners;
      $("bList").innerHTML = list.map((b, i) => `<div class="item" style="cursor:default"><img class="thumbrow" src="${esc(adminSrc(b.image_desktop))}" alt="" onerror="this.style.visibility='hidden'">
        <div class="l"><b>${esc(b.title || "Banner " + (i + 1))}</b><small>${b.image_mobile ? "Desktop + HP" : "Satu gambar untuk semua layar"}</small></div>
        <div class="r"><span class="chip ${b.active ? "ok" : "gray"}">${b.active ? "Tampil" : "Sembunyi"}</span>
        <button class="btn ghost sm" data-up="${b.id}" ${i === 0 ? "disabled" : ""} aria-label="Naikkan">↑</button><button class="btn ghost sm" data-dn="${b.id}" ${i === list.length - 1 ? "disabled" : ""} aria-label="Turunkan">↓</button>
        <button class="btn ghost sm" data-ed="${b.id}">Ubah</button></div></div>`).join("") || `<div class="empty">Belum ada banner. Website memakai banner bawaan.</div>`;
      $("bList").querySelectorAll("[data-ed]").forEach(x => x.addEventListener("click", () => openBanner(S.banners.find(b => b.id === x.dataset.ed), redo)));
      const mv = dir => x => x.addEventListener("click", async () => { const ok = await guard(() => moveRow("banners", S.banners, x.dataset[dir === -1 ? "up" : "dn"], dir)); if (ok) { await guard(refreshAll); draw(); } });
      $("bList").querySelectorAll("[data-up]").forEach(mv(-1)); $("bList").querySelectorAll("[data-dn]").forEach(mv(1));
    };
    const redo = () => { draw(); };
    $("bAdd").addEventListener("click", () => openBanner(null, redo));
    draw();
  }
};
function openBanner(b, done) {
  const isNew = !b; b = b || { title: "", image_desktop: "", image_mobile: "", link: "", sort: S.banners.length + 1, active: true };
  const api = openModal(isNew ? "Banner baru" : "Ubah banner", `
    <label class="field"><span>Nama banner (hanya untuk kamu)</span><input id="bnTitle" value="${esc(b.title)}" maxlength="60"></label>
    <div class="field"><span>Gambar desktop / tablet *</span><div id="bnD"></div></div>
    <div class="field"><span>Gambar HP (opsional)</span><div id="bnM"></div></div>
    <label class="field"><span>Tautan saat banner diketuk (opsional)</span><input id="bnLink" value="${esc(b.link)}" placeholder="contoh: #produk atau https://..." maxlength="300"></label>
    <label class="chk"><input type="checkbox" id="bnOn" ${b.active ? "checked" : ""}> Tampilkan di website</label>
    <div class="err" id="bnErr"></div>
    <div class="row"><button class="btn grow" id="bnSave">Simpan</button>${isNew ? "" : '<button class="btn danger" id="bnDel">Hapus</button>'}</div>`);
  const pd = imagePicker($("bnD"), { value: b.image_desktop, folder: "banners", hint: "Ukuran saran 1600×560 px (lebar, memanjang). Utamakan navy, biru, sky blue, dan putih. Hindari terlalu banyak warna/ornamen; sisakan ruang aman di tepi." });
  const pm = imagePicker($("bnM"), { value: b.image_mobile, folder: "banners", hint: "Ukuran saran 1200×600 px (2:1). Sesuaikan warna dengan versi desktop. Kosongkan untuk memakai gambar desktop." });
  $("bnSave").addEventListener("click", async () => {
    const row = { title: $("bnTitle").value.trim(), image_desktop: pd.get(), image_mobile: pm.get(), link: $("bnLink").value.trim(), active: $("bnOn").checked, sort: b.sort };
    if (!row.image_desktop) { $("bnErr").textContent = "Gambar desktop wajib diisi."; return; }
    if (!safeLink(row.link)) { $("bnErr").textContent = "Tautan harus diawali https://, #, atau / (atau nama halaman .html)."; return; }
    const ok = await guard(async () => { await q(isNew ? sb.from("banners").insert(row) : sb.from("banners").update(row).eq("id", b.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Banner tersimpan ✓"); }
  });
  const d = $("bnDel");
  if (d) d.addEventListener("click", async () => {
    if (!confirmBox("Hapus banner ini dari daftar? (File gambarnya tetap tersimpan di penyimpanan.) Kalau hanya ingin menyembunyikan, matikan “Tampilkan di website”.")) return;
    const ok = await guard(async () => { await q(sb.from("banners").delete().eq("id", b.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Banner dihapus"); }
  });
}

/* ---------- Testimoni ---------- */
A.pages.testi = {
  render(el) {
    el.innerHTML = `<div class="pagehead"><h2>Testimoni</h2><button class="btn pink sm" id="tAdd">+ Testimoni</button></div>
      <div class="hint">Tampilkan hanya testimoni asli dan dengan izin pelanggan. Foto testimoni disimpan terpisah dari foto produk.</div><div id="tList"></div>`;
    const draw = () => {
      const list = S.testimonials;
      $("tList").innerHTML = list.map((t, i) => `<div class="item" style="cursor:default">${t.image ? `<img class="thumbrow" src="${esc(adminSrc(t.image))}" alt="">` : ""}
        <div class="l"><b>${t.text ? "“" + esc(t.text) + "”" : "(hanya foto)"}</b><small>${esc(t.name)}${t.product ? " · " + esc(t.product) : ""}</small></div>
        <div class="r"><span class="chip ${t.approved ? "ok" : "gray"}">${t.approved ? "Tampil" : "Sembunyi"}</span>
        <button class="btn ghost sm" data-up="${t.id}" ${i === 0 ? "disabled" : ""} aria-label="Naikkan">↑</button><button class="btn ghost sm" data-dn="${t.id}" ${i === list.length - 1 ? "disabled" : ""} aria-label="Turunkan">↓</button>
        <button class="btn ghost sm" data-ed="${t.id}">Ubah</button></div></div>`).join("") || `<div class="empty">Belum ada testimoni.</div>`;
      $("tList").querySelectorAll("[data-ed]").forEach(x => x.addEventListener("click", () => openTesti(S.testimonials.find(t => t.id === x.dataset.ed), draw)));
      const mv = dir => x => x.addEventListener("click", async () => {
        const ok = await guard(async () => { await normalizeSort(); return moveRow("testimonials", S.testimonials, x.dataset[dir === -1 ? "up" : "dn"], dir); });
        if (ok) { await guard(refreshAll); draw(); }
      });
      $("tList").querySelectorAll("[data-up]").forEach(mv(-1)); $("tList").querySelectorAll("[data-dn]").forEach(mv(1));
    };
    // testimoni lama punya sort=0 semua; rapikan jadi 1..n sebelum ditukar
    const normalizeSort = async () => {
      if (new Set(S.testimonials.map(t => t.sort)).size === S.testimonials.length) return;
      await Promise.all(S.testimonials.map((t, k) => q(sb.from("testimonials").update({ sort: k + 1 }).eq("id", t.id))));
      await refreshAll();
    };
    $("tAdd").addEventListener("click", () => openTesti(null, draw));
    draw();
  }
};
function openTesti(t, done) {
  const isNew = !t; t = t || { name: "", text: "", product: "", image: "", approved: true, sort: S.testimonials.length + 1 };
  const api = openModal(isNew ? "Testimoni baru" : "Ubah testimoni", `
    <div class="field"><span>Foto testimoni (opsional)</span><div id="tiImg"></div></div>
    <div class="g2"><label class="field"><span>Nama</span><input id="tiName" value="${esc(t.name)}" maxlength="40" placeholder="Pelanggan CipiStore"></label><label class="field"><span>Produk (opsional)</span><input id="tiProd" value="${esc(t.product)}" maxlength="40"></label></div>
    <label class="field"><span>Isi testimoni (kosongkan jika hanya foto)</span><textarea id="tiText" maxlength="300">${esc(t.text || "")}</textarea></label>
    <label class="chk"><input type="checkbox" id="tiOk" ${t.approved ? "checked" : ""}> Tampilkan di website (pelanggan sudah mengizinkan)</label>
    <div class="err" id="tiErr"></div>
    <div class="row"><button class="btn grow" id="tiSave">Simpan</button>${isNew ? "" : '<button class="btn danger" id="tiDel">Hapus</button>'}</div>`);
  const pk = imagePicker($("tiImg"), { value: t.image, folder: "testimonials", hint: "Screenshot/foto testimoni dari galeri. Pastikan tidak ada data pribadi pelanggan yang terlihat." });
  $("tiSave").addEventListener("click", async () => {
    const row = { name: $("tiName").value.trim() || "Pelanggan CipiStore", product: $("tiProd").value.trim(), text: $("tiText").value.trim(), image: pk.get(), approved: $("tiOk").checked, sort: t.sort };
    if (!row.text && !row.image) { $("tiErr").textContent = "Isi teks atau pilih foto dulu."; return; }
    const ok = await guard(async () => { await q(isNew ? sb.from("testimonials").insert(row) : sb.from("testimonials").update(row).eq("id", t.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Testimoni tersimpan ✓"); }
  });
  const d = $("tiDel");
  if (d) d.addEventListener("click", async () => {
    if (!confirmBox("Hapus testimoni ini? Kalau hanya ingin menyembunyikan, matikan “Tampilkan di website”.")) return;
    const ok = await guard(async () => { await q(sb.from("testimonials").delete().eq("id", t.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Testimoni dihapus"); }
  });
}
