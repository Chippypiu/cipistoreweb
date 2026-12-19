# CipiStore v9 — panduan singkat (lewat HP)

1. Supabase > SQL Editor: buka `database/09_dashboard_v9.sql`, tempel, jalankan (aman diulang, hanya menambah).
2. Netlify > Site configuration > Environment variables, isi:
   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, SITE_URL
   (opsional: SUPABASE_ANON_KEY)
3. GitHub (aplikasi/web di HP): ganti isi repo dengan isi ZIP ini (index.html di root repo, folder netlify/ ikut), commit ke branch utama.
4. Netlify otomatis deploy. Lalu Dashboard > Notifikasi > Pengaturan > "Tes koneksi Telegram".
Jangan taruh service_role key atau token Telegram di file mana pun di repo.
