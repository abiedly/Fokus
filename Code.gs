/**
 * Fokus v3 — backend Google Apps Script (Sheets + Google Calendar + email pengingat)
 * Tempel kode ini di spreadsheet "Fokus": Ekstensi → Apps Script.
 * Lalu jalankan setupAwal() sekali (lihat PANDUAN.md). Aman diulang; data lama tidak terhapus.
 *
 * Kolom setiap tab (Claude juga menulis ke sini lewat konektor Google Sheets):
 *  Proyek : id | nama | warna | prioritas (1/2/3) | deadline (yyyy-mm-dd) | aktif (ya/tidak) | catatan
 *  Tugas  : id | proyekId | judul | durasi (menit) | energi (ringan/berat) | alat (laptop/khot/kamera/hp/bebas)
 *           | deadline | status (todo/done) | dibuat | selesaiPada | menitFokus | catatan | jadwal (yyyy-mm-ddTHH:MM) | eventId
 *           | ingat | dlEventId
 *  Log    : id | tugasId | proyekId | tanggal | menit | waktu
 *  Item   : id | ruang (khot/tesis/abdi/edit) | jenis | judul | status | progres (0-100) | tanggal | link | file (nama|url) | kategori | catatan | urutan
 *           | ingat | dlEventId
 *           jenis per ruang — khot: gaya, lomba · tesis: bab, tahap, catatan · abdi: video, amanah · edit: skill, alat, materi, gear
 *           (Isi awal tiap ruang dibuat otomatis oleh aplikasi saat pertama dibuka.)
 *
 *  ingat     : hari sebelum tenggat untuk diingatkan, mis. "7,3,1,0" (0 = hari H). "tidak" = tanpa pengingat.
 *              Item kosong = bawaan 7,3,1,0. Tugas kosong = tanpa pengingat & tanpa acara kalender.
 *  dlEventId : acara "⏳" seharian di kalender "Fokus" — HANYA diatur server (tenggat_).
 */

const SHEETS = {
  Proyek: ['id', 'nama', 'warna', 'prioritas', 'deadline', 'aktif', 'catatan'],
  Tugas: ['id', 'proyekId', 'judul', 'durasi', 'energi', 'alat', 'deadline', 'status', 'dibuat', 'selesaiPada', 'menitFokus', 'catatan', 'jadwal', 'eventId', 'ingat', 'dlEventId'],
  Log: ['id', 'tugasId', 'proyekId', 'tanggal', 'menit', 'waktu'],
  Item: ['id', 'ruang', 'jenis', 'judul', 'status', 'progres', 'tanggal', 'link', 'file', 'kategori', 'catatan', 'urutan', 'ingat', 'dlEventId']
};
const KOLOM_SERVER = ['eventId', 'dlEventId']; // tidak boleh ditimpa oleh aplikasi
const NAMA_KALENDER = 'Fokus';
const NAMA_FOLDER = 'Fokus – Lampiran';
const URL_APLIKASI = 'https://abiedly.github.io/Fokus/';
const JENIS_TENGGAT = ['lomba', 'video', 'amanah', 'tahap'];
const NAMA_RUANG = { khot: 'Kaligrafi', tesis: 'Tesis', abdi: 'Pengabdian', edit: 'Editing Video' };
const JAM_PENGINGAT = 7; // notifikasi Google Calendar muncul jam 07.00 pada H-n

/* ---------- jalankan SEKALI dari editor ---------- */
function setupAwal() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Jakarta');
  Object.keys(SHEETS).forEach(function (name) {
    const h = SHEETS[name];
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange('A:Z').setNumberFormat('@'); // semua teks, supaya tanggal tidak berubah format
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  const p = ss.getSheetByName('Proyek');
  if (p.getLastRow() < 2) {
    p.getRange(2, 1, 4, 7).setValues([
      ['p-tesis', 'Tesis', '#8a4f5c', '1', '', 'ya', 'Skinner vs Al-Ghazali'],
      ['p-khot', 'Khot', '#e0603f', '2', '', 'ya', 'Khot · latihan & lomba'],
      ['p-abdi', 'Pengabdian (Tugas Pribadi)', '#8f96dc', '2', '', 'ya', 'Tugas pribadi & multimedia'],
      ['p-editing', 'Editing Video (Motion Graphics)', '#2f8f9d', '3', '', 'ya', 'Motion graphics']
    ]);
  }
  ss.getSheets().forEach(function (sh) {
    if (!SHEETS[sh.getName()] && sh.getLastRow() === 0 && ss.getSheets().length > 3) ss.deleteSheet(sh);
  });
  kalenderFokus_(); // memicu izin Google Calendar & membuat kalender "Fokus"
  folderLampiran_(); // memicu izin Google Drive & membuat folder lampiran
  pasangPemicu_();   // memicu izin email & pemicu waktu (ringkasan pagi, review mingguan)
  if (!PropertiesService.getScriptProperties().getProperty('API_KEY')) buatKunci();
  else Logger.log('Kode rahasia sudah ada. Jalankan buatKunci() kalau ingin membuat yang baru.');
  Logger.log('Email pengingat akan dikirim ke: ' + emailSaya_());
}

/** Pemicu harian (±05.30) dan mingguan (Kamis ±20.00). Aman diulang: pemicu lama dihapus dulu. */
function pasangPemicu_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['kirimHarian', 'kirimMingguan'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('kirimHarian').timeBased().everyDays(1).atHour(5).nearMinute(30).inTimezone(tz_()).create();
  ScriptApp.newTrigger('kirimMingguan').timeBased().onWeekDay(ScriptApp.WeekDay.THURSDAY).atHour(20).inTimezone(tz_()).create();
}

/** Membuat (atau mengganti) kode rahasia. Lihat hasilnya di Log eksekusi. */
function buatKunci() {
  const k = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 28);
  PropertiesService.getScriptProperties().setProperty('API_KEY', k);
  Logger.log('Kode rahasia kamu: ' + k);
}

/* ---------- API untuk aplikasi ---------- */
function doGet() {
  return json_({ ok: true, app: 'Fokus API v2' });
}

function doPost(e) {
  let out;
  const lock = LockService.getScriptLock();
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkKey_(req.key);
    const a = req.args || [];
    lock.waitLock(20000);
    switch (req.action) {
      case 'getState': {
        const s = getState_();
        try { s.Kalender = acara_(a[0], a[1]); } catch (err) { s.Kalender = []; s.kalenderError = String(err.message || err); }
        out = { ok: true, data: s };
        break;
      }
      case 'calendar': out = { ok: true, data: acara_(a[0], a[1]) }; break;
      case 'batch': batch_(a[0] || []); out = { ok: true, data: true }; break;
      case 'schedule': out = { ok: true, data: jadwalkan_(a[0]) }; break;
      case 'unschedule': out = { ok: true, data: batalJadwal_(a[0]) }; break;
      case 'upload': out = { ok: true, data: unggah_(a[0], a[1], a[2]) }; break;
      case 'deadline': out = { ok: true, data: tenggat_(a[0], a[1], a[2]) }; break;
      case 'syncDeadlines': out = { ok: true, data: sinkronTenggat_() }; break;
      case 'notif': out = { ok: true, data: infoNotif_() }; break;
      case 'setNotif': simpanNotif_(a[0] || {}); out = { ok: true, data: infoNotif_() }; break;
      case 'testEmail': out = { ok: true, data: kirimHarian_(true) }; break;
      default: throw new Error('Aksi tidak dikenal');
    }
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  return json_(out);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function checkKey_(key) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('fails') || 0);
  if (fails >= 8) throw new Error('Terlalu banyak percobaan salah. Coba lagi 10 menit lagi.');
  const real = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!real) throw new Error('Kode rahasia belum dibuat. Jalankan setupAwal() di editor.');
  if (String(key || '') !== real) {
    cache.put('fails', String(fails + 1), 600);
    throw new Error('Kode rahasia salah');
  }
}

/* ---------- Sheets ---------- */
function sheet_(name) {
  if (!SHEETS[name]) throw new Error('Tab tidak dikenal: ' + name);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('Tab "' + name + '" belum ada. Jalankan setupAwal().');
  return sh;
}

function getState_() {
  const out = {};
  Object.keys(SHEETS).forEach(function (name) {
    const sh = sheet_(name);
    const h = SHEETS[name];
    const n = sh.getLastRow() - 1;
    const rows = n > 0 ? sh.getRange(2, 1, n, h.length).getDisplayValues() : [];
    out[name] = rows.filter(function (r) { return r[0]; }).map(function (r) {
      const o = {}; h.forEach(function (k, i) { o[k] = r[i]; }); return o;
    });
  });
  return out;
}

/** ops: [{a:'upsert', s:'Tugas', r:{...}}, {a:'remove', s:'Tugas', id:'...'}] */
function batch_(ops) {
  if (!Array.isArray(ops) || ops.length > 500) throw new Error('Permintaan tidak valid');
  ops.forEach(function (op) {
    const sh = sheet_(op.s);
    const h = SHEETS[op.s];
    const last = sh.getLastRow();
    const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
    if (op.a === 'upsert') {
      const r = op.r || {};
      if (!r.id) throw new Error('Baris tanpa id');
      const i = ids.indexOf(String(r.id));
      // eventId & dlEventId hanya diatur oleh server (jadwalkan_, tenggat_), jadi pertahankan nilai lama
      KOLOM_SERVER.forEach(function (k) {
        const c = h.indexOf(k);
        if (c < 0) return;
        r[k] = i >= 0 ? sh.getRange(i + 2, c + 1).getDisplayValue() : '';
      });
      const row = h.map(function (k) { return r[k] == null ? '' : String(r[k]).slice(0, 2000); });
      if (i >= 0) sh.getRange(i + 2, 1, 1, h.length).setValues([row]);
      else sh.getRange(last + 1, 1, 1, h.length).setNumberFormat('@').setValues([row]);
    } else if (op.a === 'remove') {
      const j = ids.indexOf(String(op.id));
      if (j >= 0) sh.deleteRow(j + 2);
    } else {
      throw new Error('Operasi tidak dikenal');
    }
  });
}

function cariBaris_(name, id) {
  const sh = sheet_(name), h = SHEETS[name], last = sh.getLastRow();
  if (last >= 2) {
    const rows = sh.getRange(2, 1, last - 1, h.length).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      if (rows[i][0] === String(id)) {
        const o = {}; h.forEach(function (k, j) { o[k] = rows[i][j]; });
        return { sh: sh, row: i + 2, t: o };
      }
    }
  }
  throw new Error((name === 'Tugas' ? 'Tugas' : 'Data') + ' tidak ditemukan');
}
function cariTugas_(id) { return cariBaris_('Tugas', id); }

/* ---------- Google Calendar ---------- */
function tz_() { return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || 'Asia/Jakarta'; }
function fmt_(d) { return Utilities.formatDate(d, tz_(), "yyyy-MM-dd'T'HH:mm"); }
function hari_(s) { return Utilities.parseDate(s, tz_(), 'yyyy-MM-dd'); }

function kalenderFokus_() {
  const ada = CalendarApp.getCalendarsByName(NAMA_KALENDER);
  if (ada.length) return ada[0];
  return CalendarApp.createCalendar(NAMA_KALENDER, { color: CalendarApp.Color.RED, summary: 'Blok kerja dari aplikasi Fokus' });
}

/** Acara dari semua kalender yang tampil di Google Calendar-mu, rentang [dari, sampai]. */
function acara_(dari, sampai) {
  const tz = tz_();
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const start = hari_(dari || today);
  const end = new Date(hari_(sampai || today).getTime() + 86400000);
  if ((end - start) / 86400000 > 120) throw new Error('Rentang terlalu panjang');
  const out = [];
  CalendarApp.getAllCalendars().forEach(function (cal) {
    if (cal.isHidden()) return;
    cal.getEvents(start, end).forEach(function (ev) {
      if (out.length >= 400) return;
      const allDay = ev.isAllDayEvent();
      out.push({
        id: ev.getId(),
        judul: ev.getTitle() || '(tanpa judul)',
        mulai: allDay ? Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') + 'T00:00' : fmt_(ev.getStartTime()),
        selesai: allDay ? Utilities.formatDate(new Date(ev.getAllDayEndDate().getTime() - 1), tz, 'yyyy-MM-dd') + 'T23:59' : fmt_(ev.getEndTime()),
        seharian: allDay,
        kalender: cal.getName(),
        warna: warnaAcara_(ev, cal),
        lokasi: ev.getLocation() || ''
      });
    });
  });
  return out;
}

function warnaAcara_(ev, cal) {
  const map = { '1': '#7986cb', '2': '#33b679', '3': '#8e24aa', '4': '#e67c73', '5': '#f6bf26', '6': '#f4511e', '7': '#039be5', '8': '#616161', '9': '#3f51b5', '10': '#0b8043', '11': '#d50000' };
  const c = ev.getColor();
  return map[c] || cal.getColor() || '#2f8f9d';
}

/** Membuat/memperbarui acara di kalender "Fokus" untuk sebuah tugas yang punya kolom jadwal. */
function jadwalkan_(taskId) {
  const f = cariTugas_(taskId), t = f.t;
  if (!t.jadwal) return batalJadwal_(taskId);
  const cal = kalenderFokus_();
  const mulai = Utilities.parseDate(t.jadwal, tz_(), "yyyy-MM-dd'T'HH:mm");
  const selesai = new Date(mulai.getTime() + (Number(t.durasi) || 25) * 60000);
  const proyek = getState_().Proyek.filter(function (p) { return p.id === t.proyekId; })[0];
  const judul = '🎯 ' + t.judul;
  const desk = 'Dari aplikasi Fokus' + (proyek ? ' — proyek ' + proyek.nama : '') + (t.catatan ? '\n' + t.catatan : '');
  let ev = t.eventId ? cal.getEventById(t.eventId) : null;
  if (ev) { ev.setTime(mulai, selesai); ev.setTitle(judul); ev.setDescription(desk); }
  else ev = cal.createEvent(judul, mulai, selesai, { description: desk });
  f.sh.getRange(f.row, SHEETS.Tugas.indexOf('eventId') + 1).setValue(ev.getId());
  return { eventId: ev.getId() };
}

function batalJadwal_(taskId) {
  let f;
  try { f = cariTugas_(taskId); } catch (e) { return { eventId: '' }; }
  if (f.t.eventId) {
    try { const ev = kalenderFokus_().getEventById(f.t.eventId); if (ev) ev.deleteEvent(); } catch (e) {}
  }
  f.sh.getRange(f.row, SHEETS.Tugas.indexOf('eventId') + 1).setValue('');
  return { eventId: '' };
}

/* ---------- Tenggat: acara "⏳" di kalender Fokus ---------- */
function hariIni_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function sisaHari_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return null;
  return Math.round((hari_(s).getTime() - hari_(hariIni_()).getTime()) / 86400000);
}
function peta_(list) { const m = {}; list.forEach(function (x) { m[x.id] = x; }); return m; }
function tglTenggat_(name, o) { return name === 'Item' ? o.tanggal : o.deadline; }
function selesai_(name, o) {
  if (name === 'Tugas') return o.status === 'done';
  if (o.jenis === 'lomba') return /^(Terkirim|Pengumuman|Menang|Selesai)/.test(o.status || '');
  if (o.jenis === 'video') return o.status === 'Tayang';
  return o.status === 'Selesai';
}
function daftarIngat_(name, o) {
  const v = String(o.ingat || '').trim();
  if (v === 'tidak') return [];
  if (!v) return name === 'Item' ? [7, 3, 1, 0] : [];
  return v.split(',').map(Number).filter(function (n) { return n >= 0 && n <= 28 && Math.floor(n) === n; });
}
/** Item lomba/video/amanah/tahap yang bertanggal selalu dapat acara; tugas hanya bila memilih pengingat. */
function perluAcara_(name, o) {
  const tgl = tglTenggat_(name, o);
  if (sisaHari_(tgl) === null || selesai_(name, o)) return false;
  if (name === 'Item') return JENIS_TENGGAT.indexOf(o.jenis) >= 0;
  return daftarIngat_(name, o).length > 0;
}
function labelTenggat_(name, o, pr) {
  if (name === 'Item') return (NAMA_RUANG[o.ruang] || o.ruang) + ' · ' + ({ lomba: 'lomba', video: 'proyek video', amanah: 'amanah', tahap: 'tahapan tesis' }[o.jenis] || o.jenis);
  const p = pr[o.proyekId];
  return (p ? p.nama : 'Tugas') + ' · tugas';
}
/** Membuat / memperbarui / menghapus acara seharian. Mengembalikan dlEventId baru ('' bila tidak ada acara). */
function pasangAcara_(cal, name, o, pr) {
  let ev = null;
  if (o.dlEventId) { try { ev = cal.getEventById(o.dlEventId); } catch (e) { ev = null; } }
  if (!perluAcara_(name, o)) {
    if (ev) { try { ev.deleteEvent(); } catch (e) {} }
    return '';
  }
  const tgl = hari_(tglTenggat_(name, o));
  const judul = '⏳ ' + o.judul;
  const desk = 'Tenggat dari aplikasi Fokus — ' + labelTenggat_(name, o, pr) + (o.link ? '\n' + o.link : '') + '\n' + URL_APLIKASI;
  if (ev) { ev.setAllDayDate(tgl); ev.setTitle(judul); ev.setDescription(desk); }
  else ev = cal.createAllDayEvent(judul, tgl, { description: desk });
  // acara seharian dimulai 00.00 → H-n jam 07.00 = (n hari − 7 jam) sebelumnya. Hari H diingatkan lewat email pagi.
  ev.removeAllReminders();
  daftarIngat_(name, o).forEach(function (n) { if (n >= 1) ev.addPopupReminder(n * 1440 - JAM_PENGINGAT * 60); });
  return ev.getId();
}
/** Dipanggil aplikasi setiap kali tenggat sebuah Item/Tugas berubah. hapus=true sebelum barisnya dihapus. */
function tenggat_(name, id, hapus) {
  if (name !== 'Item' && name !== 'Tugas') throw new Error('Tab tidak dikenal');
  let f;
  try { f = cariBaris_(name, id); } catch (e) { return { dlEventId: '' }; }
  const o = f.t;
  if (hapus) { o.tanggal = ''; o.deadline = ''; }
  const pr = name === 'Tugas' ? peta_(getState_().Proyek) : {};
  const idBaru = pasangAcara_(kalenderFokus_(), name, o, pr);
  if (idBaru !== o.dlEventId) f.sh.getRange(f.row, SHEETS[name].indexOf('dlEventId') + 1).setValue(idBaru);
  return { dlEventId: idBaru };
}
/** Merapikan semua acara tenggat (dijalankan tiap pagi & dari tombol di Pengaturan). */
function sinkronTenggat_() {
  const cal = kalenderFokus_(), pr = peta_(getState_().Proyek), hasil = { dibuat: 0, diperbarui: 0, dihapus: 0, tetap: 0 };
  ['Item', 'Tugas'].forEach(function (name) {
    const sh = sheet_(name), h = SHEETS[name], n = sh.getLastRow() - 1, col = h.indexOf('dlEventId') + 1;
    if (n < 1) return;
    sh.getRange(2, 1, n, h.length).getDisplayValues().forEach(function (r, i) {
      if (!r[0]) return;
      const o = {}; h.forEach(function (k, j) { o[k] = r[j]; });
      const mau = perluAcara_(name, o);
      if (!mau && !o.dlEventId) return;
      if (mau && o.dlEventId) {
        let ev = null;
        try { ev = cal.getEventById(o.dlEventId); } catch (e) { ev = null; }
        if (ev && ev.isAllDayEvent() && Utilities.formatDate(ev.getAllDayStartDate(), tz_(), 'yyyy-MM-dd') === tglTenggat_(name, o) && ev.getTitle() === '⏳ ' + o.judul) { hasil.tetap++; return; }
      }
      const idBaru = pasangAcara_(cal, name, o, pr);
      if (!mau) hasil.dihapus++; else if (o.dlEventId) hasil.diperbarui++; else hasil.dibuat++;
      if (idBaru !== o.dlEventId) sh.getRange(i + 2, col).setValue(idBaru);
    });
  });
  return hasil;
}

/* ---------- Email: pengingat, ringkasan pagi, review mingguan ---------- */
function emailSaya_() { return Session.getEffectiveUser().getEmail(); }
function bacaNotif_() {
  let o = {};
  try { o = JSON.parse(PropertiesService.getScriptProperties().getProperty('NOTIF') || '{}'); } catch (e) { o = {}; }
  return { pagi: o.pagi !== false, mingguan: o.mingguan !== false };
}
function simpanNotif_(baru) {
  const n = bacaNotif_();
  if (typeof baru.pagi === 'boolean') n.pagi = baru.pagi;
  if (typeof baru.mingguan === 'boolean') n.mingguan = baru.mingguan;
  PropertiesService.getScriptProperties().setProperty('NOTIF', JSON.stringify(n));
}
function infoNotif_() {
  const n = bacaNotif_(), h = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  n.email = emailSaya_();
  n.pemicu = h.indexOf('kirimHarian') >= 0 && h.indexOf('kirimMingguan') >= 0;
  return n;
}

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function tglIndo_(s, pakaiHari) { const d = hari_(s); return (pakaiHari ? HARI_ID[d.getDay()] + ', ' : '') + d.getDate() + ' ' + BULAN_ID[d.getMonth()]; }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function sisaTeks_(n) { return n < 0 ? 'lewat ' + (-n) + ' hr' : n === 0 ? 'HARI INI' : n === 1 ? 'besok' : 'H-' + n; }
function warnaSisa_(n) { return n < 0 ? '#c0392b' : n <= 3 ? '#d4532f' : n <= 7 ? '#b8902a' : '#5e8c45'; }

/** Semua tenggat yang belum selesai (Item lomba/video/amanah/tahap + tugas terbuka berdeadline). */
function daftarTenggat_(s, pr) {
  const out = [];
  s.Item.forEach(function (o) {
    if (JENIS_TENGGAT.indexOf(o.jenis) < 0 || selesai_('Item', o)) return;
    const n = sisaHari_(o.tanggal); if (n === null) return;
    out.push({ judul: o.judul, label: labelTenggat_('Item', o, pr), tgl: o.tanggal, sisa: n, ingat: daftarIngat_('Item', o) });
  });
  s.Tugas.forEach(function (o) {
    if (selesai_('Tugas', o)) return;
    const n = sisaHari_(o.deadline); if (n === null) return;
    out.push({ judul: o.judul, label: labelTenggat_('Tugas', o, pr), tgl: o.deadline, sisa: n, ingat: daftarIngat_('Tugas', o) });
  });
  return out.sort(function (a, b) { return a.sisa - b.sisa; });
}
/** Versi sederhana "otak pemilih" aplikasi: prioritas proyek + kedekatan deadline + dijadwalkan hari ini. */
function sarankan_(s, pr, n) {
  const hi = hariIni_();
  return s.Tugas.filter(function (t) { return t.status !== 'done' && (!pr[t.proyekId] || pr[t.proyekId].aktif !== 'tidak'); }).map(function (t) {
    const p = pr[t.proyekId] || {}, prio = Number(p.prioritas) || 3;
    let sk = prio === 1 ? 30 : prio === 2 ? 18 : 8;
    const ds = [sisaHari_(t.deadline), sisaHari_(p.deadline)].filter(function (x) { return x !== null; });
    if (ds.length) { const dl = Math.min.apply(null, ds); sk += dl < 0 ? 50 : dl <= 1 ? 42 : dl <= 3 ? 32 : dl <= 7 ? 22 : dl <= 14 ? 12 : dl <= 30 ? 5 : 0; }
    if ((t.jadwal || '').slice(0, 10) === hi) sk += 15;
    return { t: t, p: p, sk: sk };
  }).sort(function (a, b) { return b.sk - a.sk; }).slice(0, n || 3);
}

function bungkusEmail_(judul, isi) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1b19">' +
    '<div style="background:#1d1b19;color:#f6f3ee;border-radius:18px;padding:18px 20px;margin-bottom:14px"><div style="font-size:12px;opacity:.7">Abidly&#39;s Productivity</div><div style="font-size:20px;font-weight:700;margin-top:4px">' + judul + '</div></div>' +
    isi +
    '<div style="text-align:center;margin:22px 0 8px"><a href="' + URL_APLIKASI + '" style="background:#e0603f;color:#fff;text-decoration:none;padding:12px 22px;border-radius:99px;font-weight:700;display:inline-block">Buka aplikasi</a></div>' +
    '<div style="font-size:11.5px;color:#8a857e;text-align:center">Atur email ini di aplikasi: ⚙︎ Pengaturan → 🔔 Pengingat &amp; email.</div></div>';
}
function bagian_(judul, baris) {
  if (!baris.length) return '';
  return '<div style="background:#f6f3ee;border-radius:16px;padding:12px 14px;margin-bottom:12px"><div style="font-weight:700;font-size:14px;margin-bottom:6px">' + judul + '</div>' +
    '<table style="width:100%;border-collapse:collapse;font-size:14px">' + baris.join('') + '</table></div>';
}
function barisTenggat_(x) {
  return '<tr><td style="padding:6px 10px 6px 0;width:76px;font-weight:700;color:' + warnaSisa_(x.sisa) + ';vertical-align:top;white-space:nowrap">' + sisaTeks_(x.sisa) + '</td>' +
    '<td style="padding:6px 0;vertical-align:top">' + esc_(x.judul) + '<br><span style="color:#8a857e;font-size:12px">' + esc_(x.label) + ' · ' + tglIndo_(x.tgl, true) + '</span></td></tr>';
}

/** Dijalankan pemicu setiap pagi (±05.30): rapikan acara tenggat, lalu kirim pengingat + ringkasan pagi. */
function kirimHarian() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    try { sinkronTenggat_(); } catch (e) { Logger.log('Sinkron tenggat gagal: ' + e); }
    return kirimHarian_(false);
  } finally { lock.releaseLock(); }
}
function kirimHarian_(uji) {
  const nf = bacaNotif_(), s = getState_(), pr = peta_(s.Proyek), hi = hariIni_();
  const semua = daftarTenggat_(s, pr);
  const ingatkan = semua.filter(function (x) { return x.sisa >= 0 && x.ingat.indexOf(x.sisa) >= 0; });
  const telat = semua.filter(function (x) { return x.sisa < 0; });
  if (!uji && !nf.pagi && !ingatkan.length) return { terkirim: false, alasan: 'Tidak ada pengingat hari ini' };
  let isi = bagian_('⏰ Pengingat tenggat', ingatkan.map(barisTenggat_));
  if (nf.pagi || uji) {
    let agenda = [];
    try { agenda = acara_(hi, hi).filter(function (e) { return !/^⏳/.test(e.judul); }).sort(function (a, b) { return a.mulai.localeCompare(b.mulai); }); } catch (e) {}
    isi += bagian_('📅 Agenda hari ini', agenda.slice(0, 12).map(function (e) {
      return '<tr><td style="padding:5px 10px 5px 0;width:76px;color:#8a857e;white-space:nowrap;vertical-align:top">' + (e.seharian ? 'seharian' : e.mulai.slice(11, 16).replace(':', '.')) + '</td><td style="padding:5px 0">' + esc_(e.judul) + '</td></tr>';
    }));
    isi += bagian_('🎯 3 hal terpenting', sarankan_(s, pr, 3).map(function (x) {
      return '<tr><td style="padding:6px 10px 6px 0;width:12px;vertical-align:top"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + esc_(x.p.warna || '#8f96dc') + '"></span></td><td style="padding:5px 0">' + esc_(x.t.judul) + '<br><span style="color:#8a857e;font-size:12px">' + esc_(x.p.nama || '') + ' · ' + esc_(x.t.durasi || 25) + ' mnt' + (x.t.deadline ? ' · deadline ' + tglIndo_(x.t.deadline) : '') + '</span></td></tr>';
    }));
    const lain = semua.filter(function (x) { return x.sisa >= 0 && x.sisa <= 7 && ingatkan.indexOf(x) < 0; });
    isi += bagian_('⏳ Tenggat 7 hari ke depan', lain.map(barisTenggat_));
  }
  isi += bagian_('⚠️ Sudah lewat tenggat', telat.slice(0, 10).map(barisTenggat_));
  if (!isi) isi = '<p style="font-size:14px">Tidak ada agenda, tugas, atau tenggat dekat. Waktu yang bagus untuk mencicil tesis 💪</p>';
  const tgl = tglIndo_(hi, true);
  const subjek = (uji ? '[Uji] ' : '') + (ingatkan.length ? '⏰ ' + ingatkan.length + ' tenggat perlu perhatian — ' + tgl : '☀️ Ringkasan pagi — ' + tgl);
  MailApp.sendEmail({ to: emailSaya_(), subject: subjek, htmlBody: bungkusEmail_(ingatkan.length ? 'Pengingat tenggat' : 'Selamat pagi 🌤', isi), name: "Abidly's Productivity" });
  return { terkirim: true, ke: emailSaya_() };
}

/** Dijalankan pemicu setiap Kamis malam (±20.00). */
function kirimMingguan() {
  if (!bacaNotif_().mingguan) return;
  kirimMingguan_();
}
function kirimMingguan_() {
  const s = getState_(), pr = peta_(s.Proyek), hi = hari_(hariIni_()), tz = tz_();
  const hari = function (i) { return Utilities.formatDate(new Date(hi.getTime() - i * 86400000), tz, 'yyyy-MM-dd'); };
  const ini = [], lalu = [];
  for (let i = 6; i >= 0; i--) ini.push(hari(i));
  for (let i = 13; i >= 7; i--) lalu.push(hari(i));
  const perProyek = {}, aktif = {};
  let total = 0, totalLalu = 0;
  s.Log.forEach(function (l) {
    const m = Number(l.menit) || 0;
    if (ini.indexOf(l.tanggal) >= 0) { total += m; perProyek[l.proyekId] = (perProyek[l.proyekId] || 0) + m; if (m > 0) aktif[l.tanggal] = 1; }
    else if (lalu.indexOf(l.tanggal) >= 0) totalLalu += m;
  });
  const jam = function (m) { return m >= 60 ? Math.floor(m / 60) + ' j ' + (m % 60 ? (m % 60) + ' m' : '') : m + ' mnt'; };
  const selesai = s.Tugas.filter(function (t) { return t.status === 'done' && ini.indexOf(t.selesaiPada) >= 0; });
  const semua = daftarTenggat_(s, pr);
  const delta = totalLalu ? Math.round((total - totalLalu) / totalLalu * 100) : null;
  let isi = '<div style="display:flex;gap:8px;margin-bottom:12px">' +
    [[jam(total), 'waktu fokus' + (delta === null ? '' : ' (' + (delta >= 0 ? '+' : '') + delta + '%)')], [Object.keys(aktif).length + '/7', 'hari aktif'], [String(selesai.length), 'tugas selesai']].map(function (k) {
      return '<div style="flex:1;background:#f6f3ee;border-radius:14px;padding:10px;text-align:center"><div style="font-size:18px;font-weight:700">' + k[0] + '</div><div style="font-size:11.5px;color:#8a857e">' + k[1] + '</div></div>';
    }).join('') + '</div>';
  isi += bagian_('⏱ Waktu per proyek', s.Proyek.filter(function (p) { return p.aktif !== 'tidak'; }).sort(function (a, b) { return (perProyek[b.id] || 0) - (perProyek[a.id] || 0); }).map(function (p) {
    const m = perProyek[p.id] || 0;
    return '<tr><td style="padding:5px 10px 5px 0"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + esc_(p.warna) + ';margin-right:6px"></span>' + esc_(p.nama) + '</td><td style="padding:5px 0;text-align:right;font-weight:700;' + (m ? '' : 'color:#c0392b') + '">' + (m ? jam(m) : 'belum disentuh') + '</td></tr>';
  }));
  isi += bagian_('✅ Yang selesai minggu ini', selesai.slice(0, 10).map(function (t) { return '<tr><td style="padding:4px 0">✓ ' + esc_(t.judul) + '</td></tr>'; }));
  isi += bagian_('⏳ Tenggat 7 hari ke depan', semua.filter(function (x) { return x.sisa >= 0 && x.sisa <= 7; }).map(barisTenggat_));
  isi += bagian_('⚠️ Sudah lewat tenggat', semua.filter(function (x) { return x.sisa < 0; }).slice(0, 10).map(barisTenggat_));
  const utama = s.Proyek.filter(function (p) { return p.aktif !== 'tidak' && p.prioritas === '1' && !perProyek[p.id]; });
  if (utama.length) isi += '<p style="font-size:14px;background:#fbe9e3;border-radius:14px;padding:12px 14px">💡 <b>' + utama.map(function (p) { return esc_(p.nama); }).join(', ') + '</b> adalah proyek utama, tapi belum disentuh minggu ini. Coba jadwalkan satu blok kecil besok pagi.</p>';
  const rentang = tglIndo_(ini[0]) + '–' + tglIndo_(ini[6]);
  MailApp.sendEmail({ to: emailSaya_(), subject: '📊 Review mingguan — ' + rentang, htmlBody: bungkusEmail_('Review mingguan · ' + rentang, isi), name: "Abidly's Productivity" });
  return { terkirim: true };
}

/* ---------- Lampiran (Google Drive) ---------- */
function folderLampiran_() {
  const it = DriveApp.getFoldersByName(NAMA_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(NAMA_FOLDER);
}

/** Menyimpan file dari aplikasi ke folder "Fokus – Lampiran" (hanya kamu yang bisa membukanya). */
function unggah_(nama, mime, base64) {
  if (!base64) throw new Error('File kosong');
  const ok = /^(application\/pdf|application\/msword|application\/vnd\.openxmlformats|application\/vnd\.ms-powerpoint|image\/(png|jpeg))/;
  if (!ok.test(String(mime || ''))) throw new Error('Jenis file tidak didukung (PDF, Word, PowerPoint, JPG, PNG)');
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > 10 * 1024 * 1024) throw new Error('File terlalu besar (maks. 10 MB)');
  const nm = String(nama || 'lampiran').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  const file = folderLampiran_().createFile(Utilities.newBlob(bytes, mime, nm));
  return { url: file.getUrl(), id: file.getId(), nama: nm };
}
