/* Menu hamburger layar penuh (HP/tablet). Hanya perilaku tampilan: buka/tutup, kunci gulir latar, tombol Tutup, Esc.
   Tombol ☰ sendiri masih ditangani store.js / pages.js (menambah/menghapus kelas "open"); berkas ini hanya mengikuti kelas itu. */
(function () {
  var nav = document.getElementById("navlinks"), btn = document.getElementById("menuBtn"), close = document.getElementById("navClose");
  if (!nav || !btn) return;
  function sync() {
    var open = nav.classList.contains("open");
    document.body.classList.toggle("menu-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
    if (open && close) setTimeout(function () { close.focus({ preventScroll: true }); }, 60);
  }
  function shut(focusBtn) { nav.classList.remove("open"); sync(); if (focusBtn) btn.focus({ preventScroll: true }); }
  new MutationObserver(sync).observe(nav, { attributes: true, attributeFilter: ["class"] });
  if (close) close.addEventListener("click", function () { shut(true); });
  nav.querySelectorAll("a").forEach(function (a) { a.addEventListener("click", function () { shut(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && nav.classList.contains("open")) shut(true); });
  window.addEventListener("resize", function () { if (window.innerWidth > 980 && nav.classList.contains("open")) shut(false); });
})();
