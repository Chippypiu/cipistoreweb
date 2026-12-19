/* Cipi Dashboard — Pusat Notifikasi + Pengaturan Notifikasi (Telegram & Dashboard).
   Notifikasi disimpan di tabel "notifications" (migration 09) dan dibuat oleh database/Netlify Functions,
   jadi tidak hilang saat Dashboard dimuat ulang dan tetap tercatat saat Dashboard ditutup. */

const NOTIF_TYPES = {
  new_order: { icon: "🛍️", label: "Pesanan baru website", key: "dash_new_order" },
  unpaid: { icon: "💸", label: "Belum dibayar", key: "dash_unpaid" },
  late: { icon: "⏰", label: "Terlambat", key: "dash_late" },
  expiry: { icon: "📅", label: "Pengingat expired", key: "dash_expiry" }
};
const flagOn = (k, d = "1") => String(setting(k, d)) === "1";
const dashOn = () => flagOn("dash_enabled");
const visibleNotifs = () => dashOn() ? S.notifs.filter(n => NOTIF_TYPES[n.type] && flagOn(NOTIF_TYPES[n.type].key)) : [];
const unreadCount = () => visibleNotifs().filter(n => !n.read_at).length;
function paintBell() {
  const b = $("bell"); if (!b) return;
  const n = unreadCount();
  b.hidden = !dashOn();
  b.querySelector(".bdg").textContent = n > 99 ? "99+" : n; b.querySelector(".bdg").hidden = !n;
  b.setAttribute("aria-label", n ? `Notifikasi, ${n} belum dibaca` : "Notifikasi");
}
const TG_LABEL = { pending: "menunggu dikirim", sending: "mengirim…", sent: "terkirim", failed: "gagal", skipped: "tidak dikirim" };

async function markRead(ids) {
  if (!ids.length) return;
  const now = new Date().toISOString();
  await q(sb.from("notifications").update({ read_at: now }).in("id", ids));
  S.notifs.forEach(n => { if (ids.includes(n.id)) n.read_at = now; });
  paintBell();
}

A.pages.notifs = {
  render(el) {
    let tab = A.notifTab || "unread";
    el.innerHTML = `<div class="pagehead"><h2>Notifikasi</h2></div><div class="tabs" id="nTabs"></div><div id="nBody"></div>`;
    const draw = () => {
      A.notifTab = tab;
      const vis = visibleNotifs(), unread = vis.filter(n => !n.read_at), hist = vis.filter(n => n.read_at);
      $("nTabs").innerHTML = [["unread", `Belum dibaca<i>${unread.length}</i>`], ["hist", "Riwayat"], ["set", "Pengaturan"]].map(([k, l]) => `<button class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}</button>`).join("");
      $("nTabs").querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.t; draw(); }));
      const body = $("nBody");
      if (tab === "set") { drawNotifSettings(body); return; }
      if (S.notifMissing) { body.innerHTML = `<div class="notice warn">Tabel notifikasi belum ada. Jalankan <b>database/09_dashboard_v9.sql</b> di Supabase.</div>`; return; }
      if (!dashOn()) { body.innerHTML = `<div class="notice">Notifikasi Dashboard sedang dimatikan. Aktifkan di tab Pengaturan.</div>`; return; }
      const list = tab === "unread" ? unread : hist.slice(0, 100);
      const row = n => { const t = NOTIF_TYPES[n.type], o = S.orders.find(x => String(x.id) === String(n.order_id));
        return `<div class="item ${n.read_at ? "" : "is-new"}" data-n="${n.id}"><div class="l"><b>${t.icon} ${esc(n.title)}</b><small>${esc(n.body)}</small>
          <small>${ago(n.created_at)} · ${wita(n.created_at)} · Telegram: ${TG_LABEL[n.tg_status] || esc(n.tg_status)}${n.tg_status === "failed" || n.tg_status === "skipped" ? ` (${esc(n.tg_error || "")})` : ""}</small></div>
          <div class="r">${n.read_at ? "" : '<span class="newtag">BARU</span>'}${o ? '<span class="hint">Buka ›</span>' : ""}</div></div>`; };
      body.innerHTML = (tab === "unread" && unread.length ? `<div class="row end" style="margin-bottom:8px"><button class="btn ghost sm" id="nAll">✓ Tandai semua dibaca</button></div>` : "")
        + (list.length ? list.map(row).join("") : `<div class="empty"><img src="../assets/mascot/mascot-heart.webp" alt="">${tab === "unread" ? "Tidak ada notifikasi baru." : "Belum ada riwayat notifikasi."}</div>`);
      const all = body.querySelector("#nAll");
      if (all) all.addEventListener("click", async () => { await guard(() => markRead(unread.map(n => n.id)), "Semua ditandai dibaca"); draw(); });
      body.querySelectorAll("[data-n]").forEach(r => r.addEventListener("click", async () => {
        const n = S.notifs.find(x => String(x.id) === r.dataset.n); if (!n) return;
        if (!n.read_at) await guard(() => markRead([n.id]));
        const o = S.orders.find(x => String(x.id) === String(n.order_id));
        if (o) openOrder(o.id); else toast("Pesanan terkait sudah tidak tersedia", true);
        draw();
      }));
    };
    draw(); A.redraw = draw;
  }
};

function drawNotifSettings(body) {
  const sw = (k, label, d = "1") => `<label class="chk"><input type="checkbox" data-k="${k}" ${flagOn(k, d) ? "checked" : ""}> ${label}</label>`;
  body.innerHTML = `
    <div class="card"><h3>Telegram</h3>
      <div class="hint">Bot Token & Chat ID disimpan di Netlify (Environment Variables), tidak pernah tampil di sini.</div>
      ${sw("tg_enabled", "Telegram aktif")}
      <div class="sub">
        ${sw("tg_new_order", "Pesanan baru dari website")}
        ${sw("tg_unpaid", "Pengingat belum dibayar")}
        ${sw("tg_late", "Pesanan delay / terlambat")}
        ${sw("tg_expiry", "Pengingat expired")}
        <div class="sub">${sw("tg_exp7", "H-7")}${sw("tg_exp3", "H-3")}${sw("tg_exp1", "H-1")}</div>
      </div>
      <div class="g2"><label class="field"><span>Ingatkan belum dibayar setelah (jam)</span><input id="stUnpaid" inputmode="numeric" value="${esc(setting("unpaid_after_hours", "6"))}"></label>
      <label class="field"><span>Dianggap terlambat setelah estimasi lewat (menit)</span><input id="stLate" inputmode="numeric" value="${esc(setting("late_grace_minutes", "30"))}"></label></div>
      <div class="row"><button class="btn ghost sm" id="tgTest">Tes koneksi Telegram</button><span id="tgRes" class="hint"></span></div></div>
    <div class="card"><h3>Dashboard</h3>
      ${sw("dash_enabled", "Notifikasi Dashboard aktif")}
      <div class="sub">${sw("dash_new_order", "Pesanan baru website")}${sw("dash_unpaid", "Belum dibayar")}${sw("dash_late", "Delay / terlambat")}${sw("dash_expiry", "Pengingat expired")}</div></div>
    <div class="hint">Pengingat berjalan otomatis di server (tiap 10 menit) walau Dashboard ditutup. Waktu memakai WITA. Setiap kejadian hanya diberi satu pengingat.</div>
    <div class="err" id="stErr"></div><button class="btn" id="stSave">Simpan pengaturan</button>`;
  $("stSave").addEventListener("click", async () => {
    const u = parseInt($("stUnpaid").value, 10), l = parseInt($("stLate").value, 10);
    if (!(u >= 1 && u <= 720)) { $("stErr").textContent = "Jam belum dibayar harus 1–720."; return; }
    if (!(l >= 0 && l <= 10080)) { $("stErr").textContent = "Batas terlambat harus 0–10080 menit."; return; }
    $("stErr").textContent = "";
    const o = { unpaid_after_hours: u, late_grace_minutes: l };
    body.querySelectorAll("[data-k]").forEach(c => { o[c.dataset.k] = c.checked ? "1" : "0"; });
    await guard(() => saveSettings(o), "Pengaturan tersimpan ✓");
  });
  $("tgTest").addEventListener("click", async () => {
    const res = $("tgRes"); res.textContent = "Menguji…"; $("tgTest").disabled = true;
    try {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch(new URL("../.netlify/functions/telegram-test", location.href), { method: "POST", headers: { Authorization: "Bearer " + (session ? session.access_token : "") } });
      const j = await r.json().catch(() => ({ ok: false, error: "Fungsi belum aktif (deploy lewat GitHub?)" }));
      res.textContent = j.ok ? "✅ Berhasil, cek pesan di Telegram" : "❌ Gagal: " + (j.error || "tidak diketahui");
    } catch (e) { res.textContent = "❌ Gagal: tidak bisa menghubungi server"; }
    $("tgTest").disabled = false;
  });
}
