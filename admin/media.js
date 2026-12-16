/* Cipi Dashboard — upload foto ke Supabase Storage (bucket "cipi-media").
   Database hanya menyimpan path file (mis. products/abc.webp), bukan gambarnya. */
const MEDIA_BUCKET = "cipi-media";
const MEDIA_MAX = 5 * 1024 * 1024;                      // sama dengan batas bucket di server
const MEDIA_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/* Alamat gambar untuk pratinjau di Dashboard (folder admin/ berada satu tingkat di bawah root). */
function adminSrc(v) { const u = window.CIPI.mediaUrl(v); return /^assets\//.test(u) ? "../" + u : u; }

/* Cek isi file sebenarnya (bukan hanya ekstensi): JPEG / PNG / WebP. */
async function sniffImage(file) {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const hex = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("89504e47")) return "image/png";
  if (hex.startsWith("52494646") && hex.slice(16, 24) === "57454250") return "image/webp";
  return "";
}

/* Perkecil foto besar dari galeri HP (maks 1600 px) ke WebP supaya website cepat. Gagal = pakai file asli. */
async function shrinkImage(file, maxSide = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 600 * 1024) { bmp.close && bmp.close(); return file; }
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
    const blob = await new Promise(r => c.toBlob(r, "image/webp", 0.88));
    return blob && blob.type === "image/webp" && blob.size < file.size ? blob : file;
  } catch (e) { return file; }
}

/* Unggah satu gambar. lossless=true (untuk QRIS) = file diunggah APA ADANYA, tanpa diperkecil/dikompres. */
async function uploadMedia(file, folder, opts = {}) {
  if (!file) throw new Error("Pilih file dulu.");
  if (file.size > MEDIA_MAX) throw new Error("Ukuran file maksimal 5 MB.");
  const real = await sniffImage(file);
  if (!real || !MEDIA_TYPES[real]) throw new Error("Format harus JPG, JPEG, PNG, atau WebP.");
  let blob = file, type = real;
  if (!opts.lossless) { blob = await shrinkImage(file); type = blob.type || real; }
  const ext = MEDIA_TYPES[type] || MEDIA_TYPES[real];
  const path = `${folder}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(/bucket|not found/i.test(error.message) ? "Bucket penyimpanan belum dibuat. Jalankan supabase/03_v5_upgrade.sql dulu." : "Gagal mengunggah: " + error.message);
  return path;       // file lama sengaja TIDAK dihapus (aman untuk riwayat & backup)
}

/* Kotak pilih foto: pratinjau + tombol Pilih/Ganti/Hapus. Mengembalikan { get() }. */
function imagePicker(host, o) {
  let value = o.value || "";
  host.innerHTML = `<div class="picker"><div class="pv"></div><div class="pb">
    <label class="btn ghost sm">📷 <span class="pl">Pilih foto</span><input type="file" accept="image/jpeg,image/png,image/webp" hidden></label>
    <button type="button" class="btn ghost sm" data-clear>Hapus</button></div>
    ${o.hint ? `<div class="hint">${o.hint}</div>` : ""}<div class="err pe"></div></div>`;
  const pv = host.querySelector(".pv"), pl = host.querySelector(".pl"), pe = host.querySelector(".pe"), inp = host.querySelector("input");
  const paint = () => {
    const src = adminSrc(value);
    pv.innerHTML = src ? `<img src="${esc(src)}" alt="Pratinjau" onerror="this.replaceWith(Object.assign(document.createElement('small'),{textContent:'Gambar tidak ditemukan'}))">` : `<small>Belum ada foto</small>`;
    pl.textContent = value ? "Ganti foto" : "Pilih foto";
    host.querySelector("[data-clear]").hidden = !value;
  };
  inp.addEventListener("change", async () => {
    const f = inp.files[0]; inp.value = ""; if (!f) return;
    pe.textContent = ""; pl.textContent = "Mengunggah…"; inp.disabled = true;
    try { value = await uploadMedia(f, o.folder, { lossless: !!o.lossless }); if (o.onChange) o.onChange(value); toast("Foto terunggah ✓"); }
    catch (e) { pe.textContent = e.message; }
    inp.disabled = false; paint();
  });
  host.querySelector("[data-clear]").addEventListener("click", () => { value = ""; if (o.onChange) o.onChange(value); paint(); });
  paint();
  return { get: () => value };
}
