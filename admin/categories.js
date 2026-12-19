/* Cipi Dashboard — Kategori dinamis: tambah, ubah nama, urutkan, aktif/nonaktif, hapus aman.
   Website membaca tabel categories langsung, jadi katalog pelanggan dan form produk ikut berubah tanpa edit kode.
   Produk terhubung lewat category_id (bukan nama), dan pesanan lama menyimpan salinan nama kategori saat transaksi. */

const catUsage = id => S.products.filter(p => p.category_id === id).length;
const catHasActive = () => !S.categories.length || Object.prototype.hasOwnProperty.call(S.categories[0], "active");
const catSorted = () => [...S.categories].sort((a, b) => (a.sort - b.sort) || String(a.name).localeCompare(String(b.name)));
const friendlyDb = e => /row-level security|permission denied|42501/i.test(e && e.message || "") ? "Belum diizinkan oleh database. Jalankan database/09_dashboard_v9.sql dulu." : (e && e.message) || "Terjadi kesalahan";
async function catGuard(fn, okMsg) { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(friendlyDb(e), true); return undefined; } }

async function catMove(i, dir) {
  const list = catSorted(), j = i + dir; if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await catGuard(async () => { for (let k = 0; k < list.length; k++) if (list[k].sort !== k + 1) await q(sb.from("categories").update({ sort: k + 1 }).eq("id", list[k].id)); await refreshAll(); });
  render();
}

A.pages.categories = {
  render(el) {
    const list = catSorted();
    el.innerHTML = `<div class="pagehead"><h2>Kategori</h2><button class="btn pink sm" id="cAdd">+ Kategori</button></div>
      <div class="notice">Kategori tampil di katalog website dan menjadi pilihan di form produk. Kategori nonaktif disembunyikan dari pelanggan (produknya ikut tersembunyi) tetapi datanya tetap aman.${catHasActive() ? "" : " <b>Fitur aktif/nonaktif butuh migration 09.</b>"}</div>
      ${list.length ? list.map((c, i) => `<div class="item" data-c="${c.id}"><div class="l"><b>${esc(c.icon || "")} ${esc(c.name)}</b><small>${catUsage(c.id)} produk${c.subtitle ? " · " + esc(c.subtitle) : ""}</small></div>
        <div class="r"><span class="chip ${c.active === false ? "gray" : "ok"}">${c.active === false ? "Nonaktif" : "Aktif"}</span>
        <span class="row"><button class="btn ghost sm" data-up="${i}" aria-label="Naik" ${i === 0 ? "disabled" : ""}>▲</button><button class="btn ghost sm" data-down="${i}" aria-label="Turun" ${i === list.length - 1 ? "disabled" : ""}>▼</button></span></div></div>`).join("") : `<div class="empty">Belum ada kategori.</div>`}`;
    $("cAdd").addEventListener("click", () => openCategory(null));
    el.querySelectorAll("[data-c]").forEach(r => r.addEventListener("click", () => openCategory(S.categories.find(c => c.id === r.dataset.c))));
    el.querySelectorAll("[data-up]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); catMove(+b.dataset.up, -1); }));
    el.querySelectorAll("[data-down]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); catMove(+b.dataset.down, 1); }));
  }
};

function openCategory(c) {
  const isNew = !c; c = c || { name: "", icon: "✨", subtitle: "", active: true };
  const api = openModal(isNew ? "Kategori baru" : "Ubah kategori", `
    <div class="g2"><label class="field"><span>Nama kategori *</span><input id="cName" value="${esc(c.name)}" maxlength="30"></label>
    <label class="field"><span>Emoji ikon</span><input id="cIcon" value="${esc(c.icon || "")}" maxlength="4"></label></div>
    <label class="field"><span>Keterangan singkat (tampil di kartu kategori)</span><input id="cSub" value="${esc(c.subtitle || "")}" maxlength="50"></label>
    ${catHasActive() ? `<label class="chk"><input type="checkbox" id="cOn" ${c.active !== false ? "checked" : ""}> Aktif (tampil di website)</label>` : ""}
    ${isNew ? "" : `<div class="hint">${catUsage(c.id)} produk memakai kategori ini. Mengubah nama otomatis ikut ke semua produk; pesanan lama tetap memakai nama saat transaksi.</div>`}
    <div class="err" id="cErr"></div>
    <div class="row"><button class="btn grow" id="cSave">Simpan</button>${isNew ? "" : '<button class="btn danger" id="cDel">Hapus</button>'}</div>`);
  $("cSave").addEventListener("click", async () => {
    const name = $("cName").value.trim(), err = t => { $("cErr").textContent = t; };
    if (!name) return err("Nama kategori wajib diisi.");
    if (SECRET.test(name + " " + $("cSub").value)) return err("Teks mengandung kata password/OTP.");
    if (S.categories.some(x => x.id !== c.id && String(x.name).trim().toLowerCase() === name.toLowerCase())) return err("Sudah ada kategori dengan nama itu.");
    const row = { name, icon: $("cIcon").value.trim() || "✨", subtitle: $("cSub").value.trim() };
    if (catHasActive()) row.active = $("cOn").checked;
    $("cSave").disabled = true;
    const ok = await catGuard(async () => {
      if (isNew) await q(sb.from("categories").insert({ ...row, sort: S.categories.length + 1 }));
      else await q(sb.from("categories").update(row).eq("id", c.id));
      return true;
    });
    if (!ok) { $("cSave").disabled = false; return; }
    api.close(); await guard(refreshAll); render(); toast("Kategori tersimpan ✓ (langsung tampil di website)");
  });
  const d = $("cDel");
  if (d) d.addEventListener("click", () => {
    const n = catUsage(c.id);
    if (n === 0) {
      if (!confirmBox(`Hapus kategori “${c.name}”? Tidak ada produk yang memakainya.`)) return;
      catGuard(async () => { await q(sb.from("categories").delete().eq("id", c.id)); return true; }).then(async ok => { if (ok) { api.close(); await guard(refreshAll); render(); toast("Kategori dihapus"); } });
      return;
    }
    // masih dipakai produk: tidak boleh dihapus begitu saja
    const others = S.categories.filter(x => x.id !== c.id);
    const m = openModal("Kategori masih dipakai", `<p>Kategori “${esc(c.name)}” dipakai <b>${n} produk</b>, jadi tidak dihapus langsung. Pilih penanganan yang aman:</p>
      ${others.length ? `<label class="field"><span>Pindahkan produk ke kategori</span><select id="mvTo">${catSorted().filter(x => x.id !== c.id).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></label>
      <button class="btn danger block" id="mvGo" style="width:100%">Pindahkan ${n} produk lalu hapus kategori</button>` : `<div class="notice warn">Belum ada kategori lain untuk menampung produk.</div>`}
      ${catHasActive() ? `<button class="btn ghost block" id="offGo" style="width:100%;margin-top:8px">Nonaktifkan saja (produk tidak hilang)</button>` : ""}`);
    const mv = m.body.querySelector("#mvGo");
    if (mv) mv.addEventListener("click", async () => {
      const to = m.body.querySelector("#mvTo").value, toName = (S.categories.find(x => x.id === to) || {}).name;
      if (!confirmBox(`Pindahkan ${n} produk ke “${toName}” lalu hapus “${c.name}”?`)) return;
      mv.disabled = true;
      const ok = await catGuard(async () => { await q(sb.from("products").update({ category_id: to }).eq("category_id", c.id)); await q(sb.from("categories").delete().eq("id", c.id)); return true; });
      if (!ok) { mv.disabled = false; await guard(refreshAll); return; }
      m.close(); api.close(); await guard(refreshAll); render(); toast("Produk dipindahkan & kategori dihapus");
    });
    const off = m.body.querySelector("#offGo");
    if (off) off.addEventListener("click", async () => {
      const ok = await catGuard(async () => { await q(sb.from("categories").update({ active: false }).eq("id", c.id)); return true; });
      if (ok) { m.close(); api.close(); await guard(refreshAll); render(); toast("Kategori dinonaktifkan"); }
    });
  });
}
