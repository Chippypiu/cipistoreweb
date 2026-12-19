/* Cipi Dashboard — menu Promo & Update (tabel "promos", database/05_v7_promos.sql).
   Website membaca daftar ini langsung, jadi perubahan tampil tanpa unggah ulang.
   Tanggal mulai/berakhir diisi dalam WITA (Asia/Makassar) dan disimpan sebagai waktu absolut (timestamptz). */

const PROMO_KINDS = { diskon: "Promo", produk_baru: "Produk Baru", pengumuman: "Info" };
// Aturan tautan SAMA dengan CHECK di database (05): https://…, #bagian, /, /halaman, atau nama.html — tanpa spasi/backslash/“//”.
const PROMO_LINK_RE = /^(https:\/\/[^\s\\]+|#[A-Za-z0-9_-]+|\/|\/[^\/\s\\][^\s\\]*|[A-Za-z0-9._-]+\.html([?#][^\s\\]*)?)$/;
const promoKindLabel = k => PROMO_KINDS[k] || k;

/* ---------- tanggal (WITA) ---------- */
const WIB = "Asia/Makassar";   // WITA
// ISO/timestamptz -> nilai <input type="datetime-local"> dalam WITA ("2026-12-15T14:30")
function promoToInput(iso) {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d)) return "";
  return d.toLocaleString("sv-SE", { timeZone: WIB, hour12: false }).replace(" ", "T").slice(0, 16);
}
// nilai input (dianggap WITA) -> ISO UTC. Kosong = null. Tidak bergantung zona waktu perangkat admin.
function promoFromInput(v) {
  v = String(v || "").trim(); if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return undefined;     // undefined = format salah
  const d = new Date(v + ":00+08:00"); return isNaN(d) ? undefined : d.toISOString();
}
// Status tampil di website pada saat `now` (sama dengan aturan RLS: aktif DAN mulai <= sekarang < berakhir)
function promoState(p, now = Date.now()) {
  if (!p.active) return { tone: "gray", text: "Disembunyikan", live: false };
  if (p.starts_at && new Date(p.starts_at) > now) return { tone: "info", text: "Terjadwal · mulai " + fmtDateTime(p.starts_at) + " WITA", live: false };
  if (p.ends_at && new Date(p.ends_at) <= now) return { tone: "bad", text: "Berakhir " + fmtDateTime(p.ends_at) + " WITA", live: false };
  return { tone: "ok", text: p.ends_at ? "Tampil · sampai " + fmtDateTime(p.ends_at) + " WITA" : "Tampil", live: true };
}
const promoErrText = e => {
  const m = String((e && e.message) || e || "");
  if (/promos_period_ok/i.test(m)) return "Tanggal berakhir harus setelah tanggal mulai.";
  if (/violates check constraint/i.test(m) && /link/i.test(m)) return "Tautan tidak diterima database. Pakai https://…, #bagian, /halaman, atau nama.html.";
  if (/violates check constraint/i.test(m)) return "Salah satu isian terlalu panjang atau tidak valid.";
  if (/row-level security|permission denied/i.test(m)) return "Akun ini tidak punya izin mengubah promo. Pastikan masuk sebagai admin.";
  if (/does not exist|schema cache|PGRST205|42P01/i.test(m)) return "Tabel Promo belum ada. Jalankan database/05_v7_promos.sql di Supabase dulu.";
  return m || "Gagal menyimpan.";
};

A.pages.promos = {
  render(el) {
    if (S.promosMissing) {
      el.innerHTML = `<div class="pagehead"><h2>Promo</h2></div>
        <div class="notice warn">Tabel Promo belum ada di database. Jalankan <b>database/05_v7_promos.sql</b> di Supabase SQL Editor (lihat PASANG_DAN_ROLLBACK), lalu muat ulang halaman ini. Sebelum itu, bagian “Promo &amp; Update” di website otomatis tersembunyi.</div>`;
      return;
    }
    el.innerHTML = `<div class="pagehead"><h2>Promo</h2><button class="btn pink sm" id="pAdd">+ Promo</button></div>
      <div class="hint">Promo tampil di bagian “Promo &amp; Update” dan di slide banner ke-2 (promo paling atas). Atur urutan dengan panah. Tanggal diisi dalam <b>WITA</b>. Promo yang disembunyikan, belum mulai, atau sudah berakhir tidak terlihat pelanggan, tetapi tetap tersimpan di sini.</div>
      <div id="pList"></div>`;
    const draw = () => {
      const list = S.promos, now = Date.now();
      $("pList").innerHTML = list.map((p, i) => {
        const st = promoState(p, now);
        return `<div class="item prow" style="cursor:default" data-promo="${p.id}">
          <div class="l"><b>${esc(p.title)}</b><small>${esc(promoKindLabel(p.kind))}${p.body ? " · " + esc(p.body) : ""}</small><small><span class="chip ${st.tone}">${esc(st.text)}</span></small></div>
          <div class="r">
            <button class="btn ghost sm" data-up="${p.id}" ${i === 0 ? "disabled" : ""} aria-label="Naikkan">↑</button><button class="btn ghost sm" data-dn="${p.id}" ${i === list.length - 1 ? "disabled" : ""} aria-label="Turunkan">↓</button>
            <button class="btn ghost sm" data-tg="${p.id}">${p.active ? "Sembunyikan" : "Tampilkan"}</button>
            <button class="btn ghost sm" data-ed="${p.id}">Ubah</button></div></div>`;
      }).join("") || `<div class="empty"><img src="../assets/mascot/mascot-wink.webp" alt="">Belum ada promo. Tekan “+ Promo” untuk menambah. Selama kosong, bagian Promo di website tersembunyi.</div>`;
      const L = $("pList");
      L.querySelectorAll("[data-ed]").forEach(x => x.addEventListener("click", () => openPromo(S.promos.find(p => p.id === x.dataset.ed), draw)));
      L.querySelectorAll("[data-tg]").forEach(x => x.addEventListener("click", async () => {
        const p = S.promos.find(r => r.id === x.dataset.tg); if (!p) return;
        const ok = await guard(async () => { try { await q(sb.from("promos").update({ active: !p.active }).eq("id", p.id)); } catch (e) { throw new Error(promoErrText(e)); } return true; });
        if (ok) { await guard(refreshAll); draw(); toast(p.active ? "Promo disembunyikan" : "Promo ditampilkan ✓"); }
      }));
      const mv = dir => x => x.addEventListener("click", async () => {
        const ok = await guard(() => moveRow("promos", S.promos, x.dataset[dir === -1 ? "up" : "dn"], dir));
        if (ok) { await guard(refreshAll); draw(); }
      });
      L.querySelectorAll("[data-up]").forEach(mv(-1)); L.querySelectorAll("[data-dn]").forEach(mv(1));
    };
    $("pAdd").addEventListener("click", () => openPromo(null, draw));
    draw(); A.redraw = draw;           // redraw otomatis tiap 30 detik: status "Terjadwal/Berakhir" ikut diperbarui
  }
};

function openPromo(p, done) {
  const isNew = !p;
  p = p || { kind: "diskon", title: "", body: "", link: "", link_label: "", active: true, starts_at: null, ends_at: null, sort: (S.promos.reduce((m, x) => Math.max(m, x.sort || 0), 0)) + 1 };
  const api = openModal(isNew ? "Promo baru" : "Ubah promo", `
    <label class="field"><span>Jenis (menentukan label di kartu)</span><select id="pKind">${Object.entries(PROMO_KINDS).map(([k, l]) => `<option value="${k}" ${k === p.kind ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
    <label class="field"><span>Judul * <i id="pTitleN" class="cnt"></i></span><input id="pTitle" value="${esc(p.title)}" maxlength="80" placeholder="contoh: Diskon Robux akhir tahun"></label>
    <label class="field"><span>Isi singkat <i id="pBodyN" class="cnt"></i></span><textarea id="pBody" maxlength="300" style="min-height:70px" placeholder="contoh: Berlaku untuk pesanan lewat website">${esc(p.body)}</textarea></label>
    <div class="g2">
      <label class="field"><span>Tautan (opsional)</span><input id="pLink" value="${esc(p.link)}" maxlength="300" placeholder="https://… atau #produk" autocapitalize="off"></label>
      <label class="field"><span>Teks tombol tautan</span><input id="pLinkLabel" value="${esc(p.link_label)}" maxlength="30" placeholder="Lihat"></label>
    </div>
    <div class="g2">
      <label class="field"><span>Mulai tampil (WITA, kosong = langsung)</span><input id="pStart" type="datetime-local" value="${promoToInput(p.starts_at)}"></label>
      <label class="field"><span>Berakhir (WITA, kosong = tanpa batas)</span><input id="pEnd" type="datetime-local" value="${promoToInput(p.ends_at)}"></label>
    </div>
    <label class="chk"><input type="checkbox" id="pOn" ${p.active ? "checked" : ""}> Tampilkan di website</label>
    <div class="hint">Promo hanya informasi. Diskon sebenarnya tetap kamu pasang manual di invoice. Jangan menulis password/OTP.</div>
    <div class="pvwrap"><small>Pratinjau</small><div class="pvcard"><span class="pvlabel" id="pvLabel"></span><b id="pvTitle"></b><p id="pvBody"></p><span class="pvlink" id="pvLink"></span></div></div>
    <div class="err" id="pErr"></div>
    <div class="row"><button class="btn grow" id="pSave">Simpan</button>${isNew ? "" : '<button class="btn danger" id="pDel">Hapus</button>'}</div>`);
  const upd = () => {
    $("pTitleN").textContent = $("pTitle").value.length + "/80"; $("pBodyN").textContent = $("pBody").value.length + "/300";
    $("pvLabel").textContent = promoKindLabel($("pKind").value); $("pvTitle").textContent = $("pTitle").value || "(judul)";
    $("pvBody").textContent = $("pBody").value; $("pvBody").hidden = !$("pBody").value;
    const l = $("pLink").value.trim(); $("pvLink").textContent = l ? ($("pLinkLabel").value.trim() || "Lihat") + " ›" : ""; $("pvLink").hidden = !l;
  };
  ["pKind", "pTitle", "pBody", "pLink", "pLinkLabel"].forEach(i => { $(i).addEventListener("input", upd); $(i).addEventListener("change", upd); }); upd();
  $("pSave").addEventListener("click", async () => {
    const err = m => { $("pErr").textContent = m; };
    const title = $("pTitle").value.trim(), body = $("pBody").value.trim(), link = $("pLink").value.trim(), linkLabel = $("pLinkLabel").value.trim();
    const starts = promoFromInput($("pStart").value), ends = promoFromInput($("pEnd").value);
    if (!title) return err("Judul wajib diisi.");
    if (title.length > 80 || body.length > 300 || linkLabel.length > 30) return err("Ada isian yang terlalu panjang.");
    if (link && (link.length > 300 || !PROMO_LINK_RE.test(link))) return err("Tautan harus berawalan https://, #bagian, /halaman, atau nama.html (tanpa spasi).");
    if (starts === undefined || ends === undefined) return err("Format tanggal tidak dikenali. Pilih lewat kalender.");
    if (starts && ends && new Date(ends) <= new Date(starts)) return err("Tanggal berakhir harus setelah tanggal mulai.");
    if (SECRET.test([title, body, link, linkLabel].join(" "))) return err("Jangan menulis kata password/OTP di sini.");
    if ($("pOn").checked && ends && new Date(ends) <= new Date() && !confirmBox("Tanggal berakhir sudah lewat, jadi promo ini TIDAK akan tampil di website. Tetap simpan?")) return;
    err("");
    const row = { kind: $("pKind").value, title, body, link, link_label: link ? linkLabel : "", active: $("pOn").checked, starts_at: starts, ends_at: ends, sort: p.sort };
    $("pSave").disabled = true;
    const ok = await guard(async () => { try { await q(isNew ? sb.from("promos").insert(row) : sb.from("promos").update(row).eq("id", p.id)); } catch (e) { throw new Error(promoErrText(e)); } return true; });
    $("pSave").disabled = false;
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Promo tersimpan ✓"); }
  });
  const d = $("pDel");
  if (d) d.addEventListener("click", async () => {
    if (!confirmBox("Hapus promo ini permanen? Kalau hanya ingin menyembunyikan sementara, matikan “Tampilkan di website”.")) return;
    const ok = await guard(async () => { try { await q(sb.from("promos").delete().eq("id", p.id)); } catch (e) { throw new Error(promoErrText(e)); } return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Promo dihapus"); }
  });
}
