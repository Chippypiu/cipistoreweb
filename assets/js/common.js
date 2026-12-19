/* Fungsi bersama: koneksi database, format, label status. */
(function () {
  const C = window.CIPI_CONFIG || {};
  const persist = !!window.CIPI_PERSIST;           // true hanya di Cipi Dashboard (simpan sesi login)
  const configured = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase);
  const sb = configured
    ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
        auth: { persistSession: persist, autoRefreshToken: persist, detectSessionInUrl: false }
      })
    : null;

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rp = n => "Rp" + Number(n || 0).toLocaleString("id-ID");
  const TZ = "Asia/Makassar";   // WITA
  const fmtDate = d => d ? new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }) : "-";
  const fmtDateTime = d => d ? new Date(d).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).replace(".", ":") : "-";
  const dayKey = d => new Date(d).toLocaleDateString("sv-SE", { timeZone: TZ });       // YYYY-MM-DD (WITA)

  const STATUS = {
    menunggu_konfirmasi: { label: "Menunggu Konfirmasi", tone: "wait" },
    dikonfirmasi: { label: "Dikonfirmasi", tone: "info" },
    menunggu_pembayaran: { label: "Menunggu Pembayaran", tone: "wait" },
    pembayaran_terverifikasi: { label: "Pembayaran Terverifikasi", tone: "ok" },
    diproses: { label: "Diproses", tone: "info" },
    selesai: { label: "Selesai", tone: "done" },
    dibatalkan: { label: "Dibatalkan", tone: "bad" }
  };
  const STATUS_ORDER = ["menunggu_konfirmasi", "dikonfirmasi", "menunggu_pembayaran", "pembayaran_terverifikasi", "diproses", "selesai"];
  const PAY = {
    belum_bayar: { label: "Belum Bayar", tone: "wait" },
    terverifikasi: { label: "Terverifikasi", tone: "ok" },
    dibatalkan: { label: "Dibatalkan", tone: "bad" }
  };
  const SECRET = /(password|passwd|\bpass\b|kata\s*sandi|\botp\b|kode\s*verif)/i;
  const waNorm = v => { let d = String(v || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "62" + d.slice(1); else if (d.startsWith("8")) d = "62" + d; return d; };
  const waLink = (num, text) => `https://wa.me/${waNorm(num)}${text ? "?text=" + encodeURIComponent(text) : ""}`;
  const chip = (map, key) => { const s = map[key] || { label: key, tone: "info" }; return `<span class="chip ${s.tone}">${esc(s.label)}</span>`; };

  // Gambar bisa berupa: file bawaan project ("assets/..."), URL penuh, atau path Supabase Storage ("products/abc.webp").
  const mediaUrl = v => {
    v = String(v || "").trim();
    if (!v) return "";
    if (/^(https:\/\/|assets\/|\.\.\/)/.test(v)) return v;
    if (/^[A-Za-z0-9_\-\/]+\.(webp|png|jpe?g)$/i.test(v) && C.SUPABASE_URL) return C.SUPABASE_URL.replace(/\/$/, "") + "/storage/v1/object/public/cipi-media/" + v;
    return "";
  };
  // Rewards dari database (tabel "rewards", migration 04). null = gagal/tabel belum ada -> halaman memakai isi bawaan di HTML.
  // Array kosong = admin sengaja menyembunyikan semuanya -> tampil kosong, bukan isi lama.
  async function loadRewards() {
    if (!sb) return null;
    try { const r = await sb.from("rewards").select("*").order("sort").order("created_at"); return r.error ? null : r.data.filter(x => x.active !== false); } catch (e) { return null; }   // RLS sudah menyaring; ini lapis kedua
  }
  // Promo & Update dari database (tabel "promos", migration 05). null = gagal/tabel belum ada -> bagian Promo disembunyikan.
  // Promo tampil hanya bila aktif DAN mulai <= sekarang < berakhir (tanggal kosong = tanpa batas). Aturan sama dengan RLS di database (05).
  const promoLive = (p, now = Date.now()) => p.active !== false && (!p.starts_at || new Date(p.starts_at).getTime() <= now) && (!p.ends_at || new Date(p.ends_at).getTime() > now);
  async function loadPromos() {
    if (!sb) return null;
    try { const r = await sb.from("promos").select("*").order("sort").order("created_at"); return r.error ? null : r.data.filter(x => promoLive(x)); } catch (e) { return null; }   // RLS sudah menyaring; ini lapis kedua
  }
  const ticketHTML = (r, i) => r.code
    ? `<button class="ticket t${i % 2 + 1}" type="button" data-code="${esc(r.code)}" aria-label="Salin kode ${esc(r.code)}"><div class="tk-main"><b>${esc(r.title || r.code)}</b><span>${esc(r.detail)}</span><small>${esc(r.note)}</small></div><div class="tk-act">SALIN</div></button>`
    : `<div class="ticket t${i % 2 + 1}" style="cursor:default"><div class="tk-main" style="border-right:0"><b>${esc(r.title)}</b><span>${esc(r.detail)}</span><small>${esc(r.note)}</small></div></div>`;
  const infoCardHTML = r => `<div class="card pg-card"><h3>${esc(r.title)}</h3>${r.detail ? `<p class="reward" style="margin:0">${esc(r.detail)}</p>` : ""}${r.note ? `<p class="hint">${esc(r.note)}</p>` : ""}</div>`;
  window.CIPI = { loadRewards, loadPromos, promoLive, ticketHTML, infoCardHTML, C, configured, sb, mediaUrl, esc, rp, fmtDate, fmtDateTime, dayKey, STATUS, STATUS_ORDER, PAY, SECRET, waNorm, waLink, chip, TZ };
})();
