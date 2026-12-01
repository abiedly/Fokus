/**
 * Fokus v2 — backend Google Apps Script (Sheets + Google Calendar)
 * Tempel kode ini di spreadsheet "Fokus": Ekstensi → Apps Script.
 * Lalu jalankan setupAwal() sekali (lihat PANDUAN.md).
 *
 * Kolom setiap tab (Claude juga menulis ke sini lewat konektor Google Sheets):
 *  Proyek : id | nama | warna | prioritas (1/2/3) | deadline (yyyy-mm-dd) | aktif (ya/tidak) | catatan
 *  Tugas  : id | proyekId | judul | durasi (menit) | energi (ringan/berat) | alat (laptop/khot/kamera/hp/bebas)
 *           | deadline | status (todo/done) | dibuat | selesaiPada | menitFokus | catatan | jadwal (yyyy-mm-ddTHH:MM) | eventId
 *  Log    : id | tugasId | proyekId | tanggal | menit | waktu
 *  Item   : id | ruang (khot/tesis/abdi/edit) | jenis | judul | status | progres (0-100) | tanggal | link | file (nama|url) | kategori | catatan | urutan
 *           jenis per ruang — khot: gaya, lomba · tesis: bab, tahap, catatan · abdi: video, amanah · edit: skill, alat, materi, gear
 *           (Isi awal tiap ruang dibuat otomatis oleh aplikasi saat pertama dibuka.)
 */

const SHEETS = {
  Proyek: ['id', 'nama', 'warna', 'prioritas', 'deadline', 'aktif', 'catatan'],
  Tugas: ['id', 'proyekId', 'judul', 'durasi', 'energi', 'alat', 'deadline', 'status', 'dibuat', 'selesaiPada', 'menitFokus', 'catatan', 'jadwal', 'eventId'],
  Log: ['id', 'tugasId', 'proyekId', 'tanggal', 'menit', 'waktu'],
  Item: ['id', 'ruang', 'jenis', 'judul', 'status', 'progres', 'tanggal', 'link', 'file', 'kategori', 'catatan', 'urutan']
};
const NAMA_KALENDER = 'Fokus';
const NAMA_FOLDER = 'Fokus – Lampiran';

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
  if (!PropertiesService.getScriptProperties().getProperty('API_KEY')) buatKunci();
  else Logger.log('Kode rahasia sudah ada. Jalankan buatKunci() kalau ingin membuat yang baru.');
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
      // eventId hanya diatur oleh server (jadwalkan_), jadi pertahankan nilai lama
      if (op.s === 'Tugas' && i >= 0) {
        const old = sh.getRange(i + 2, h.indexOf('eventId') + 1).getDisplayValue();
        r.eventId = old;
      }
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

function cariTugas_(id) {
  const sh = sheet_('Tugas'), h = SHEETS.Tugas, last = sh.getLastRow();
  if (last < 2) throw new Error('Tugas tidak ditemukan');
  const rows = sh.getRange(2, 1, last - 1, h.length).getDisplayValues();
  for (let i = 0; i < rows.length; i++) {
    if (rows[i][0] === String(id)) {
      const o = {}; h.forEach(function (k, j) { o[k] = rows[i][j]; });
      return { sh: sh, row: i + 2, t: o };
    }
  }
  throw new Error('Tugas tidak ditemukan');
}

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
