/* Cipi Dashboard — Rewards: kupon, hadiah kartu stempel, dan jenis reward lain.
   Tabel "rewards" (migration 04). Website membaca daftar ini langsung, jadi perubahan tampil tanpa redeploy. */

const REWARD_KINDS = { coupon: "Kupon", stamp: "Hadiah stempel", other: "Lainnya" };
const rewardKindLabel = k => REWARD_KINDS[k] || k;

A.pages.rewards = {
  render(el) {
    if (S.rewardsMissing) {
      el.innerHTML = `<div class="pagehead"><h2>Rewards</h2></div>
        <div class="notice warn">Tabel Rewards belum ada di database. Jalankan <b>supabase/04_v6_rewards_dedupe.sql</b> di Supabase SQL Editor, lalu muat ulang halaman ini. Sebelum itu, website memakai kupon bawaan.</div>`;
      return;
    }
    el.innerHTML = `<div class="pagehead"><h2>Rewards</h2><button class="btn pink sm" id="rAdd">+ Reward</button></div>
      <div class="hint">Kupon tampil di beranda dan halaman Cipi Rewards. Hadiah stempel tampil di kartu stempel. Jenis “Lainnya” tampil sebagai kartu info biasa. Aturan penghitungan stempel (1 stempel per order selesai min. Rp15.000, 5 stempel = 1 kartu) diatur di database dan tidak berubah dari sini.</div>
      <div id="rList"></div>`;
    const draw = () => {
      const list = S.rewards;
      $("rList").innerHTML = list.map((r, i) => `<div class="item" style="cursor:default">
        <div class="l"><b>${r.code ? esc(r.code) + " · " : ""}${esc(r.title)}</b><small>${esc(rewardKindLabel(r.kind))}${r.detail ? " · " + esc(r.detail) : ""}</small></div>
        <div class="r"><span class="chip ${r.active ? "ok" : "gray"}">${r.active ? "Tampil" : "Sembunyi"}</span>
        <button class="btn ghost sm" data-up="${r.id}" ${i === 0 ? "disabled" : ""} aria-label="Naikkan">↑</button><button class="btn ghost sm" data-dn="${r.id}" ${i === list.length - 1 ? "disabled" : ""} aria-label="Turunkan">↓</button>
        <button class="btn ghost sm" data-ed="${r.id}">Ubah</button></div></div>`).join("") || `<div class="empty">Belum ada reward. Tekan “+ Reward” untuk menambah.</div>`;
      $("rList").querySelectorAll("[data-ed]").forEach(x => x.addEventListener("click", () => openReward(S.rewards.find(r => r.id === x.dataset.ed), draw)));
      const mv = dir => x => x.addEventListener("click", async () => { const ok = await guard(() => moveRow("rewards", S.rewards, x.dataset[dir === -1 ? "up" : "dn"], dir)); if (ok) { await guard(refreshAll); draw(); } });
      $("rList").querySelectorAll("[data-up]").forEach(mv(-1)); $("rList").querySelectorAll("[data-dn]").forEach(mv(1));
    };
    $("rAdd").addEventListener("click", () => openReward(null, draw));
    draw();
  }
};

function openReward(r, done) {
  const isNew = !r; r = r || { kind: "coupon", code: "", title: "", detail: "", note: "", sort: S.rewards.length + 1, active: true };
  const kinds = { ...REWARD_KINDS }; if (!kinds[r.kind]) kinds[r.kind] = r.kind;        // jenis custom dari database tetap bisa diubah
  const api = openModal(isNew ? "Reward baru" : "Ubah reward", `
    <label class="field"><span>Jenis</span><select id="rwKind">${Object.entries(kinds).map(([k, l]) => `<option value="${esc(k)}" ${k === r.kind ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
    <label class="field" id="rwCodeBox"><span>Kode kupon * (yang disalin pelanggan)</span><input id="rwCode" value="${esc(r.code)}" maxlength="30" placeholder="contoh: CIPIHEMAT" autocapitalize="characters"></label>
    <label class="field"><span>Judul *</span><input id="rwTitle" value="${esc(r.title)}" maxlength="60" placeholder="contoh: CIPIHEMAT atau Hadiah 5 stempel"></label>
    <label class="field"><span>Isi / syarat singkat</span><input id="rwDetail" value="${esc(r.detail)}" maxlength="200" placeholder="contoh: Diskon 15% · maks. Rp2.000"></label>
    <label class="field"><span>Catatan kecil</span><input id="rwNote" value="${esc(r.note)}" maxlength="200" placeholder="contoh: Min. belanja Rp50.000"></label>
    <label class="chk"><input type="checkbox" id="rwOn" ${r.active ? "checked" : ""}> Tampilkan di website</label>
    <div class="hint">Kupon hanya penanda yang pelanggan tulis saat memesan. Diskonnya tetap kamu pasang manual di invoice.</div>
    <div class="err" id="rwErr"></div>
    <div class="row"><button class="btn grow" id="rwSave">Simpan</button>${isNew ? "" : '<button class="btn danger" id="rwDel">Hapus</button>'}</div>`);
  const sync = () => { $("rwCodeBox").hidden = $("rwKind").value !== "coupon"; };
  $("rwKind").addEventListener("change", sync); sync();
  $("rwSave").addEventListener("click", async () => {
    const kind = $("rwKind").value;
    const row = { kind, code: kind === "coupon" ? $("rwCode").value.trim().toUpperCase() : "", title: $("rwTitle").value.trim(), detail: $("rwDetail").value.trim(), note: $("rwNote").value.trim(), active: $("rwOn").checked, sort: r.sort };
    if (kind === "coupon" && !row.title && row.code) row.title = row.code;
    if (!row.title) { $("rwErr").textContent = "Judul wajib diisi."; return; }
    if (kind === "coupon") {
      if (!/^[A-Z0-9_-]{3,30}$/.test(row.code)) { $("rwErr").textContent = "Kode kupon 3–30 karakter: huruf, angka, - atau _ (tanpa spasi)."; return; }
      if (S.rewards.some(x => x.id !== r.id && x.kind === "coupon" && x.code === row.code)) { $("rwErr").textContent = "Kode kupon ini sudah ada."; return; }
    }
    if (window.CIPI.SECRET.test([row.title, row.detail, row.note].join(" "))) { $("rwErr").textContent = "Jangan menulis kata password/OTP di sini."; return; }
    const ok = await guard(async () => { await q(isNew ? sb.from("rewards").insert(row) : sb.from("rewards").update(row).eq("id", r.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Reward tersimpan ✓"); }
  });
  const d = $("rwDel");
  if (d) d.addEventListener("click", async () => {
    if (!confirmBox("Hapus reward ini? Kalau hanya ingin menyembunyikan sementara, matikan “Tampilkan di website”.")) return;
    const ok = await guard(async () => { await q(sb.from("rewards").delete().eq("id", r.id)); return true; });
    if (ok) { api.close(); await guard(refreshAll); done(); toast("Reward dihapus"); }
  });
}
