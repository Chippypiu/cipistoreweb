/* Cipi Dashboard — login & mulai aplikasi. */
let pollTimer = null, lastPendingIds = null;
function showLogin(msg) { $("appView").hidden = true; $("loginView").hidden = false; $("cfgWarn").hidden = configured; $("lgErr").textContent = msg || ""; }
async function isAdmin() { const { data, error } = await sb.rpc("is_admin"); return !error && data === true; }
async function start() {
  $("loginView").hidden = true; $("appView").hidden = false;
  await guard(refreshAll);
  lastPendingIds = new Set(S.orders.filter(o => o.status === "menunggu_konfirmasi").map(o => o.id));
  window.addEventListener("hashchange", route); route();
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (document.hidden) return;
    const seenN = new Set(S.notifs.map(n => n.id));
    try { await refreshAll(); } catch (e) { return; }
    const freshN = visibleNotifs().filter(n => !seenN.has(n.id) && !n.read_at);
    if (freshN.length && seenN.size + freshN.length > 0) toast(`🔔 ${freshN.length} notifikasi baru`);
    const pendingIds = S.orders.filter(o => o.status === "menunggu_konfirmasi").map(o => o.id);
    const newOrders = lastPendingIds ? pendingIds.filter(id => !lastPendingIds.has(id)) : [];
    if (newOrders.length) toast(`🔔 Ada ${newOrders.length} pesanan baru masuk!`);
    lastPendingIds = new Set(pendingIds);
    if (A.redraw && !$("modals").children.length) A.redraw();
  }, 30000);
}
async function login() {
  const email = $("lgEmail").value.trim(), pass = $("lgPass").value;
  if (!email || !pass) { $("lgErr").textContent = "Isi email dan password."; return; }
  $("lgBtn").disabled = true; $("lgErr").textContent = "";
  const { error } = await sb.auth.signInWithPassword({ email, password: pass });
  if (error) { $("lgBtn").disabled = false; $("lgErr").textContent = "Email atau password salah."; return; }
  if (!(await isAdmin())) { await sb.auth.signOut(); $("lgBtn").disabled = false; $("lgErr").textContent = "Akun ini belum terdaftar sebagai admin."; return; }
  $("lgPass").value = ""; $("lgBtn").disabled = false; start();
}
(async function boot() {
  $("lgBtn").addEventListener("click", login);
  $("lgPass").addEventListener("keydown", e => { if (e.key === "Enter") login(); });
  if (!configured) { showLogin(); return; }
  sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") { clearInterval(pollTimer); showLogin(); } });
  const { data: { session } } = await sb.auth.getSession();
  if (session && await isAdmin()) start(); else showLogin();
})();
