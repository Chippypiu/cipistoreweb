/* ===== PENGATURAN KONEKSI DATABASE =====
   Isi dua nilai ini dari Supabase > Project Settings > API:
   - Project URL            -> SUPABASE_URL
   - anon / public key      -> SUPABASE_ANON_KEY   (aman dipublikasikan; data dilindungi aturan RLS)
   JANGAN PERNAH menaruh "service_role" key di file ini. */
window.CIPI_CONFIG = {
  SUPABASE_URL: "https://tyzhvbacjrgnvqatykeg.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR5emh2YmFjanJnbnZxYXR5a2VnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMDEwOTIsImV4cCI6MjExMjU3NzA5Mn0.LiMco6RaBs9rAwWqs9mRN38EDLHaap4FlOw7uJZe49w",
  WHATSAPP_FALLBACK: "6285178236707"   // dipakai hanya jika pengaturan toko belum terbaca
};
