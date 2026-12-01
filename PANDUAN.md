# Panduan Memasang Aplikasi "Fokus" (v3)

Susunannya sama seperti Buku Keuangan:

```
Aplikasi Fokus (GitHub Pages, di iPhone & laptop) ⇄ Apps Script ⇄ Google Sheets "Fokus" + Google Calendar ⇄ Claude
```

**Yang tersambung ke Google Calendar:**
- Jadwalmu dari semua kalender yang tampil di Google Calendar muncul di Beranda (kartu agenda berwarna) dan di tab Jadwal.
- Tombol "Aku lagi kosong" otomatis menghitung **berapa lama kamu luang sampai jadwal berikutnya**.
- Tugas yang kamu jadwalkan (isi tanggal + jam, atau ketuk jam kosong di tab Jadwal) masuk ke kalender baru bernama **"Fokus"** dengan ikon 🎯. Kalender utamamu tidak diubah.

---

## Tahap 0 — Coba dulu di laptop (2 menit)

1. Buka folder ini, klik dua kali `index.html` (terbuka di browser).
2. Pilih **"Coba dulu tanpa sambungan"**.
3. Tekan **"Aku lagi kosong"** dan coba alurnya.

Data mode coba hanya tersimpan di browser itu. Nanti saat disambungkan ke Google Sheets, data ini ikut dipindahkan.

---

## Tahap 1 — Siapkan Google Sheets (5 menit)

1. Buka sheets.google.com, buat spreadsheet kosong, beri nama **Fokus**.
2. Menu **Ekstensi → Apps Script**.
3. Hapus semua isi editor, lalu tempel seluruh isi file `Code.gs`. Klik ikon simpan (💾).
4. Di atas, pilih fungsi **setupAwal**, lalu klik **Jalankan**.
   - Google akan meminta izin untuk **Spreadsheet** dan **Google Calendar**: klik **Tinjau izin**, pilih akunmu, lalu **Lanjutan → Buka Fokus (tidak aman) → Izinkan**. Peringatan ini muncul karena skripnya buatanmu sendiri, bukan dari Google.
   - setupAwal juga membuat kalender baru bernama **Fokus** di Google Calendar-mu, folder **Fokus – Lampiran** di Google Drive (untuk file PDF lomba/bab tesis), dan mengatur zona waktu ke Asia/Jakarta.
   - Karena itu Google akan meminta izin **Drive** juga. Skrip hanya membuat dan membaca file di folder lampirannya sendiri.
   - **Sudah pernah memasang versi sebelumnya?** Tempel ulang Code.gs, jalankan setupAwal lagi (tab "Item" akan ditambahkan, data lama aman), lalu **Terapkan → Kelola deployment → ✏️ → Versi: Baru → Terapkan**.
5. Buka **Log eksekusi**. Ada tulisan `Kode rahasia kamu: xxxxx`. **Salin dan simpan** kode itu (jangan dibagikan ke siapa pun).
6. Klik **Terapkan (Deploy) → Deployment baru**:
   - Jenis: **Aplikasi web**
   - Jalankan sebagai: **Saya**
   - Yang memiliki akses: **Siapa saja**
   - Klik **Terapkan**, lalu salin **URL aplikasi web** (berakhiran `/exec`).

> "Siapa saja" artinya alamatnya bisa dihubungi, tapi tanpa kode rahasia tidak ada yang bisa membaca atau mengubah datamu.

---

## Tahap 2 — Tayangkan di GitHub Pages (5 menit)

1. Di github.com, klik **New repository**, beri nama **Fokus**, pilih **Public**, lalu **Create**.
2. Klik **uploading an existing file**, lalu unggah file-file ini:
   `index.html`, `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`
   (**Jangan** unggah `Code.gs` dan `PANDUAN.md`. Keduanya tidak perlu tayang.)
3. Klik **Commit changes**.
4. Buka **Settings → Pages**. Di "Branch", pilih **main** dan **/(root)**, lalu **Save**.
5. Tunggu 1–2 menit. Aplikasi tayang di: **https://abiedly.github.io/Fokus/**

---

## Tahap 3 — Pasang di iPhone

1. Buka alamat di atas lewat **Safari**.
2. Tombol **Bagikan (□↑) → Tambahkan ke Layar Utama**.
3. Buka ikon **Fokus**, lalu masukkan **URL `/exec`** dan **kode rahasia**, kemudian tekan **Sambungkan**.

---

## Tahap 4 — Hubungkan dengan Claude

Kirim link spreadsheet "Fokus" ke Claude. Setelah itu kamu bisa bilang:
- *"Ini semua yang harus kukerjakan untuk tesis: … pecah jadi tugas kecil dan masukkan ke Fokus."*
- *"Review Fokus minggu ini."*
- *"Tambah tugas khot: latihan huruf jim, 20 menit, ringan."*

Setelah Claude menambah tugas, tekan **⚙︎ → Muat ulang data** di aplikasi (atau tutup lalu buka lagi).

> Catatan: tugas yang ditambahkan Claude langsung ke spreadsheet dengan kolom `jadwal` terisi belum otomatis masuk ke Google Calendar. Buka tugas itu di aplikasi lalu tekan **Simpan** sekali, atau sambungkan konektor Google Calendar di Claude supaya Claude bisa membuat acaranya langsung.

---

## Cara kerja tombol "Aku lagi kosong"

Aplikasi memilihkan **satu** tugas berdasarkan:
1. **Deadline** tugas atau proyek (paling dekat = paling didahulukan)
2. **Prioritas proyek** (1 Utama, 2 Penting, 3 Kalau sempat)
3. **Waktu yang kamu punya**: tugas harus muat di waktu itu
4. **Kondisi**: kalau *capek*, hanya tugas *ringan*; kalau *segar*, tugas *berat* didahulukan
5. **Alat yang ada**: tugas laptop tidak muncul kalau kamu cuma pegang HP
6. Tugas yang sudah lama menunggu diberi sedikit tambahan nilai

Kamu boleh **melewati sekali saja**, supaya tidak kembali ke kebiasaan memilih-milih.

## Tombol "Aku tahu mau ngapain" (baru di v8)

Untuk saat kamu **sudah tahu** mau mengerjakan apa. Ada di Beranda (di bawah "Aku lagi kosong"), di tombol **+**, di tombol **✓ Catat** di setiap ruang, dan di samping kiri desktop.
- **▶ Mulai sekarang**: pilih ruang, tulis kegiatannya (atau ketuk tugas/proyek yang sudah ada), pilih lamanya → timer langsung jalan.
- **✓ Sudah kukerjakan**: catat kegiatan yang sudah selesai (boleh tanggal kemarin). Kalau yang dipilih video/lomba, bisa sekalian **geser tahapnya**.
Semua masuk ke heatmap, Laporan, dan target hari aktif bulanan.

## Tenggat terdekat (baru di v8)
Beranda menampilkan **cincin hitung mundur** untuk semua tenggat 2 bulan ke depan (lomba, video, amanah, tahapan tesis, dan tugas berdeadline). Merah = ≤ 3 hari, kuning = ≤ 7 hari, hijau = masih lama. Ketuk cincin untuk membuka kartunya.

## Tips menulis tugas yang bagus
- Mulai dengan kata kerja dan buat spesifik: *"Tulis 300 kata subbab 2.3"*, bukan *"Tesis"*.
- Usahakan **≤ 45 menit**. Kalau lebih, pecah jadi beberapa tugas.
- Sediakan selalu beberapa tugas **ringan ≤ 15 menit** sebagai pengganti scroll.
- Di kolom tambah tugas, **satu baris = satu tugas**, jadi kamu bisa menempel banyak sekaligus.

## Kalau mengubah Code.gs nanti
Setelah mengedit, pilih **Terapkan → Kelola deployment → ✏️ → Versi: Baru → Terapkan**. URL `/exec` tetap sama.

## Ruang Fokus (menu ◈ di HP, atau bagian "Ruang fokus" di samping kiri desktop)

| Ruang | Isinya |
|---|---|
| **Kaligrafi** | 6 jenis khot (Riq'ah, Diwany, Diwany Jaly, Nasta'liq, Naskhi, Tsulust) dengan status, progres %, dan catatan "sampai mana pelajarannya"; **Perlombaan** (tabel di desktop): nama lomba, batas, gaya, link web, **file lampiran (PDF/Word/gambar)**, dan proses pengerjaan Daftar → Sketching → Tashih → Tanfidz → Tartish → Terkirim → Pengumuman; tombol **"Rencana mundur"** memecah tahap yang tersisa (Sketching → … → Kirim karya) jadi tugas dengan tenggat bertahap sampai H-1; setiap lomba punya **cincin hitung mundur** sisa hari |
| **Tesis** | 5 bab (status Belum mulai → Draf → Bimbingan → Revisi → ACC, progres %, catatan, link/file bab); persentase total tesis; **tahapan menuju lulus** (seminar proposal → sidang → yudisium → publikasi) dengan hitung mundur ke sidang; **catatan bimbingan** |
| **Pengabdian** | Proyek multimedia (misalnya Video PG) dengan tahap Ide → Naskah → Syuting → Editing → Revisi → Tayang, cincin hitung mundur, dan tombol **"Rencana mundur"**; amanah dibagi **bertenggat** (dengan cincin) dan **rutin & berjalan**; yang sudah tayang/selesai dilipat di bawah |
| **Editing Video** | Skill motion graphics (bintang & progres), software (After Effects, Premiere, DaVinci Resolve, CapCut), progres belajar (kursus/tutorial + link), dan penunjang performa (hardware, plugin, preset, aset) |

Setiap ruang punya tombol **"Kerjakan 1 tugas"** (timer untuk tugas terpenting), **"✓ Catat"** (catat kegiatan di ruang itu), dan deretan **"Tenggat di ruang ini"**. Semua isi ruang tersimpan di tab **Item** pada spreadsheet, jadi Claude bisa membaca dan memperbaruinya (misalnya: *"update progres Bab 2 jadi 60%, catatannya subbab 2.4 belum"*).
