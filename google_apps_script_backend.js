/**
 * ============================================================================
 * Google Apps Script - Unified Backend Database SiJadwal MIKOM FISIP ULM
 * ============================================================================
 * Satu Google Sheet ("Database Tugas SiJadwal MIKOM 2026") untuk:
 *   - Web Dashboard (GitHub Pages: index.html / app.js)
 *   - Bot WhatsApp Otomatis (GitHub Actions: H-1 Pengurus + WAG Pagi)
 *
 * 5 Tab dalam 1 Spreadsheet:
 *   1. "DaftarTugas"       -> Papan Tugas & Link Google Drive (Web Dashboard)
 *   2. "PenyesuaianJadwal" -> Penyesuaian Jadwal dari Web Dashboard
 *   3. "PengaturanKelas"   -> Ruang Kelas & Link Zoom/Meet (Web & Bot)
 *   4. "Jadwal"            -> Jadwal Per-Pertemuan (1 baris = 1 sesi, untuk Web & Bot)
 *   5. "Dosen"             -> Master Nama & No HP WA Dosen (untuk link wa.me otomatis)
 *
 * CARA UPDATE DI APPS SCRIPT LAMA ANDA (URL WEB APP TETAP SAMA, TIDAK BERUBAH):
 * 1. Buka Apps Script di Google Sheet "Database Tugas SiJadwal MIKOM 2026".
 * 2. Ganti seluruh isi kode dengan kode ini, lalu klik Simpan.
 * 3. Pilih fungsi "setupAllSheets" di toolbar atas > klik Jalankan (Run).
 *    (Data lama di DaftarTugas, PenyesuaianJadwal, & PengaturanKelas tetap AMAN!)
 * 4. Kembali ke Google Sheet > Refresh halaman > klik menu "📚 SiJadwal" >
 *    "2. Import Jadwal Awal dari GitHub" untuk mengisi otomatis tab Jadwal & Dosen.
 * 5. Kembali ke Apps Script > klik "Terapkan" (Deploy) > "Kelola deployment"
 *    (Manage deployments) > klik ikon pensil (Edit) > pilih "Versi baru"
 *    (New version) > klik "Terapkan" (Deploy).
 * ============================================================================
 */

const SHEET_TUGAS = 'DaftarTugas';
const SHEET_PENYESUAIAN = 'PenyesuaianJadwal';
const SHEET_PENGATURAN = 'PengaturanKelas';
const SHEET_JADWAL = 'Jadwal';
const SHEET_DOSEN = 'Dosen';
const GITHUB_RAW_JSON_URL =
  'https://raw.githubusercontent.com/alhamdi13/jadwal-mikom-ulm/main/data/jadwal_kuliah.json';

/**
 * Menu khusus di toolbar Google Sheets
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📚 SiJadwal')
    .addItem('1. Setup / Rapikan Semua Tab', 'setupAllSheets')
    .addItem('2. Import Jadwal Awal dari GitHub', 'importDariGitHub')
    .addToUi();
}

/**
 * Menyiapkan & merapikan semua tab secara aman (tidak menghapus data lama)
 */
function setupAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Sheet DaftarTugas (Web Dashboard)
  const taskSheet = ss.getSheetByName(SHEET_TUGAS) || ss.insertSheet(SHEET_TUGAS);
  const taskHeaders = ['id', 'matkul', 'title', 'deadline', 'pekan', 'driveUrl', 'notes', 'completed', 'createdAt'];
  taskSheet.getRange(1, 1, 1, taskHeaders.length).setValues([taskHeaders]);
  taskSheet.getRange(1, 1, 1, taskHeaders.length).setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
  taskSheet.setFrozenRows(1);

  // 2. Sheet PenyesuaianJadwal (Web Dashboard)
  const schedSheet = ss.getSheetByName(SHEET_PENYESUAIAN) || ss.insertSheet(SHEET_PENYESUAIAN);
  const schedHeaders = ['matkulId', 'mataKuliah', 'hari', 'jamMulai', 'jamSelesai', 'metode', 'ruangan', 'zoomLink', 'dosenPengajar', 'topik', 'catatanDosen', 'updatedAt'];
  schedSheet.getRange(1, 1, 1, schedHeaders.length).setValues([schedHeaders]);
  schedSheet.getRange(1, 1, 1, schedHeaders.length).setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
  schedSheet.setFrozenRows(1);
  // Format kolom jam sebagai teks (@) agar "08.30" tidak berubah menjadi angka 8.3
  schedSheet.getRange('D2:E200').setNumberFormat('@');

  // 3. Sheet PengaturanKelas (Web Dashboard & Bot WA)
  const configSheet = ss.getSheetByName(SHEET_PENGATURAN) || ss.insertSheet(SHEET_PENGATURAN);
  const configHeaders = ['kunci', 'nilai', 'keterangan', 'updatedAt'];
  configSheet.getRange(1, 1, 1, configHeaders.length).setValues([configHeaders]);
  configSheet.getRange(1, 1, 1, configHeaders.length).setFontWeight('bold').setBackground('#4338ca').setFontColor('#ffffff');
  configSheet.setFrozenRows(1);
  configSheet.getRange('B2:B30').setNumberFormat('@');
  if (configSheet.getLastRow() <= 1) {
    const now = new Date().toISOString();
    const defaultCfg = [
      ['default_ruangan', 'G1.103', 'Nomor ruang kuliah tatap muka', now],
      ['zoom_link', 'https://meet.google.com/zgx-yozw-boh', 'Tautan link Zoom / Google Meet', now],
      ['zoom_meeting_id', 'zgx-yozw-boh', 'Meeting ID Zoom/Meet', now],
      ['zoom_passcode', '-', 'Passcode Zoom (isi - jika Google Meet)', now]
    ];
    configSheet.getRange(2, 1, defaultCfg.length, 4).setValues(defaultCfg);
  }

  // 4. Sheet Jadwal (1 Baris = 1 Pertemuan, mudah diedit dari HP untuk Web & Bot WA)
  const jadwalSheet = ss.getSheetByName(SHEET_JADWAL) || ss.insertSheet(SHEET_JADWAL);
  const jadwalHeaders = [
    'Tanggal',
    'Jam Mulai',
    'Jam Selesai',
    'Mata Kuliah',
    'Dosen',
    'Metode',
    'Lokasi / Link',
    'Status',
    'Catatan',
    'Pertemuan',
    'Topik'
  ];
  jadwalSheet.getRange(1, 1, 1, jadwalHeaders.length).setValues([jadwalHeaders]);
  jadwalSheet.getRange(1, 1, 1, jadwalHeaders.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  jadwalSheet.setFrozenRows(1);
  jadwalSheet.getRange('A2:A500').setNumberFormat('yyyy-mm-dd');
  jadwalSheet.getRange('B2:C500').setNumberFormat('@');

  const metodeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Offline', 'Online'], true)
    .setAllowInvalid(false)
    .build();
  jadwalSheet.getRange('F2:F500').setDataValidation(metodeRule);

  const statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Menunggu', 'FIX', 'Berubah', 'Libur'], true)
    .setAllowInvalid(false)
    .build();
  jadwalSheet.getRange('H2:H500').setDataValidation(statusRule);

  const statusRange = jadwalSheet.getRange('H2:H500');
  jadwalSheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('FIX')
      .setBackground('#dcfce7')
      .setFontColor('#166534')
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Berubah')
      .setBackground('#fef9c3')
      .setFontColor('#854d0e')
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Libur')
      .setBackground('#fee2e2')
      .setFontColor('#991b1b')
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Menunggu')
      .setBackground('#f1f5f9')
      .setFontColor('#475569')
      .setRanges([statusRange])
      .build()
  ]);

  // 5. Sheet Dosen (Master Kontak WA Dosen)
  const dosenSheet = ss.getSheetByName(SHEET_DOSEN) || ss.insertSheet(SHEET_DOSEN);
  const dosenHeaders = ['Nama Dosen', 'No HP WA'];
  dosenSheet.getRange(1, 1, 1, dosenHeaders.length).setValues([dosenHeaders]);
  dosenSheet.getRange(1, 1, 1, dosenHeaders.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  dosenSheet.setFrozenRows(1);
  dosenSheet.getRange('B2:B200').setNumberFormat('@');
}

/**
 * Mengisi otomatis tab Jadwal & Dosen dari data/jadwal_kuliah.json di GitHub
 */
function importDariGitHub() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(SHEET_JADWAL) || !ss.getSheetByName(SHEET_DOSEN)) {
    setupAllSheets();
  }

  const response = UrlFetchApp.fetch(GITHUB_RAW_JSON_URL, { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) {
    throw new Error('Gagal mengambil data dari GitHub: HTTP ' + response.getResponseCode());
  }

  const raw = JSON.parse(response.getContentText());
  const dosenMap = {};
  const jadwalRows = [];

  (raw.jadwal_matkul || []).forEach(function (mk) {
    const jamMulai = formatTimeStr(mk.jam_mulai);
    const jamSelesai = formatTimeStr(mk.jam_selesai);

    (mk.tim_pengajar || []).forEach(function (d) {
      if (d.nama && !dosenMap[d.nama]) {
        dosenMap[d.nama] = normalizePhone(d.no_hp);
      }
    });

    (mk.pertemuan || []).forEach(function (p) {
      if (!p.tanggal) return;
      const catatan = p.tugas && p.tugas !== '-' ? 'Tugas: ' + p.tugas : '';
      jadwalRows.push([
        String(p.tanggal).trim(),
        jamMulai,
        jamSelesai,
        mk.mata_kuliah || '',
        p.dosen_pengajar || mk.dosen_pengajar_aktif || '',
        p.metode || 'Offline',
        '',
        'Menunggu',
        catatan,
        p.sesi || '',
        p.topik || ''
      ]);
    });
  });

  jadwalRows.sort(function (a, b) {
    if (a[0] !== b[0]) return a[0].localeCompare(b[0]);
    return a[1].localeCompare(b[1]);
  });

  const jadwalSheet = ss.getSheetByName(SHEET_JADWAL);
  jadwalSheet.getRange('A2:A500').setNumberFormat('yyyy-mm-dd');
  jadwalSheet.getRange('B2:C500').setNumberFormat('@');
  if (jadwalSheet.getLastRow() > 1) {
    jadwalSheet.getRange(2, 1, jadwalSheet.getLastRow() - 1, 11).clearContent();
  }
  if (jadwalRows.length > 0) {
    jadwalSheet.getRange(2, 1, jadwalRows.length, 11).setValues(jadwalRows);
  }

  const dosenRows = Object.keys(dosenMap).map(function (nama) {
    return [nama, dosenMap[nama]];
  });
  const dosenSheet = ss.getSheetByName(SHEET_DOSEN);
  dosenSheet.getRange('B2:B200').setNumberFormat('@');
  if (dosenSheet.getLastRow() > 1) {
    dosenSheet.getRange(2, 1, dosenSheet.getLastRow() - 1, 2).clearContent();
  }
  if (dosenRows.length > 0) {
    dosenSheet.getRange(2, 1, dosenRows.length, 2).setValues(dosenRows);
  }

  SpreadsheetApp.getUi().alert(
    'Berhasil mengimpor ' + jadwalRows.length + ' pertemuan dan ' + dosenRows.length + ' kontak dosen!'
  );
}

// ============================================================================
// 1. Endpoint GET: Melayani Web Dashboard & Bot WhatsApp secara Real-time
// ============================================================================
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone() || 'Asia/Makassar';
    const type = e && e.parameter && e.parameter.type ? e.parameter.type : 'all';

    // A. Ambil Data Tugas (Web Dashboard)
    const tasks = [];
    const taskSheet = ss.getSheetByName(SHEET_TUGAS);
    if (taskSheet && taskSheet.getLastRow() > 1) {
      const data = taskSheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (!row[0] && !row[2]) continue;
        tasks.push({
          id: String(row[0] || 'task-' + i),
          matkul: String(row[1] || 'Tugas Umum'),
          title: String(row[2] || ''),
          deadline: String(row[3] || ''),
          pekan: row[4] ? String(row[4]) : 'current',
          driveUrl: String(row[5] || ''),
          notes: String(row[6] || ''),
          completed: row[7] === true || String(row[7]).toLowerCase() === 'true',
          createdAt: row[8] ? String(row[8]) : new Date().toISOString()
        });
      }
    }

    // B. Ambil Penyesuaian Jadwal (Web Dashboard) dengan normalisasi jam
    const scheduleAdjustments = [];
    const schedSheet = ss.getSheetByName(SHEET_PENYESUAIAN);
    if (schedSheet && schedSheet.getLastRow() > 1) {
      const data = schedSheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (!row[0] && !row[1]) continue;
        scheduleAdjustments.push({
          matkulId: String(row[0] || ''),
          mataKuliah: String(row[1] || ''),
          hari: String(row[2] || ''),
          jamMulai: formatTimeStr(row[3]),
          jamSelesai: formatTimeStr(row[4]),
          metode: String(row[5] || 'Offline'),
          ruangan: String(row[6] || 'G1.103'),
          zoomLink: String(row[7] || ''),
          dosenPengajar: String(row[8] || ''),
          topik: String(row[9] || ''),
          catatanDosen: String(row[10] || ''),
          updatedAt: String(row[11] || '')
        });
      }
    }

    // C. Ambil Pengaturan Kelas (Web Dashboard & Bot WA)
    const settings = {};
    const configSheet = ss.getSheetByName(SHEET_PENGATURAN);
    if (configSheet && configSheet.getLastRow() > 1) {
      const data = configSheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (row[0]) {
          settings[String(row[0]).trim()] = String(row[1] || '').trim();
        }
      }
    }

    // D. Ambil Master Dosen (Web & Bot WA)
    const daftarDosen = [];
    const dosenPhoneByName = {};
    const dosenSheet = ss.getSheetByName(SHEET_DOSEN);
    if (dosenSheet && dosenSheet.getLastRow() > 1) {
      const dosenValues = dosenSheet.getRange(2, 1, dosenSheet.getLastRow() - 1, 2).getValues();
      dosenValues.forEach(function (row) {
        const nama = String(row[0] || '').trim();
        const noHp = normalizePhone(row[1]);
        if (!nama) return;
        daftarDosen.push({ nama: nama, no_hp: noHp });
        dosenPhoneByName[nama.toLowerCase()] = noHp;
      });
    }

    // E. Ambil Jadwal Pertemuan (1 Baris = 1 Sesi, untuk Web Dashboard & Bot WA)
    const jadwalPertemuan = [];
    const jadwalSheet = ss.getSheetByName(SHEET_JADWAL);
    if (jadwalSheet && jadwalSheet.getLastRow() > 1) {
      const rows = jadwalSheet.getRange(2, 1, jadwalSheet.getLastRow() - 1, 11).getValues();
      rows.forEach(function (row) {
        const tanggal = formatCellDate(row[0], tz);
        const mataKuliah = String(row[3] || '').trim();
        if (!tanggal || !mataKuliah) return;

        const dosen = String(row[4] || '').trim();
        jadwalPertemuan.push({
          tanggal: tanggal,
          jam_mulai: formatTimeStr(row[1]),
          jam_selesai: formatTimeStr(row[2]),
          mata_kuliah: mataKuliah,
          dosen: dosen,
          no_hp: findPhoneForLecturer(dosen, daftarDosen, dosenPhoneByName),
          metode: String(row[5] || 'Offline').trim(),
          lokasi_link: String(row[6] || '').trim(),
          status: String(row[7] || 'Menunggu').trim(),
          catatan: String(row[8] || '').trim(),
          pertemuan_ke: row[9] ? String(row[9]).trim() : null,
          topik: String(row[10] || '').trim()
        });
      });
    }

    if (type === 'tasks') {
      return jsonResponse(tasks);
    }
    if (type === 'schedule') {
      return jsonResponse(scheduleAdjustments);
    }

    const botPayload = {
      source: 'google_sheet',
      sheetUrl: ss.getUrl(),
      kampus: settings.kampus || 'Universitas Lambung Mangkurat (ULM)',
      fakultas: settings.fakultas || 'Fakultas Ilmu Sosial dan Ilmu Politik (FISIP)',
      program_studi: settings.program_studi || 'Magister Ilmu Komunikasi (MIKOM)',
      semester: settings.semester || 'Semester Ganjil (Semester I) T.A 2026/2027',
      angkatan: settings.angkatan || '2026',
      default_ruangan: settings.default_ruangan || 'G1.103',
      default_zoom: {
        topik: (settings.zoom_link || '').toLowerCase().indexOf('meet.google.com') !== -1
          ? 'Google Meet MIKOM FISIP ULM'
          : 'Zoom Meeting MIKOM FISIP ULM',
        link: settings.zoom_link || 'https://meet.google.com/zgx-yozw-boh',
        meeting_id: settings.zoom_meeting_id || '-',
        passcode: settings.zoom_passcode || '-'
      },
      daftar_dosen: daftarDosen,
      jadwal_pertemuan: jadwalPertemuan
    };

    if (type === 'bot') {
      return jsonResponse(botPayload);
    }

    // Default ("all"): Kompatibel 100% dengan Web Dashboard sekaligus Bot WA!
    return jsonResponse(
      Object.assign(
        {
          status: 'success',
          tasks: tasks,
          schedule: scheduleAdjustments,
          settings: settings,
          timestamp: new Date().toISOString()
        },
        botPayload
      )
    );
  } catch (err) {
    return jsonResponse({ error: err.toString() });
  }
}

// ============================================================================
// 2. Endpoint POST: Menyimpan Tugas, Penyesuaian Jadwal, & Pengaturan (Web)
// ============================================================================
function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const postData = JSON.parse(e.postData.contents);
    const targetType = postData.type || 'tasks';

    // A. Simpan / Perbarui Tugas
    if (targetType === 'tasks' || Array.isArray(postData) || (postData.tasks && Array.isArray(postData.tasks))) {
      const taskSheet = ss.getSheetByName(SHEET_TUGAS) || ss.insertSheet(SHEET_TUGAS);
      const tasksToSave = Array.isArray(postData) ? postData : postData.tasks || [];

      const lastRow = taskSheet.getLastRow();
      if (lastRow > 1) {
        taskSheet.getRange(2, 1, lastRow - 1, 9).clearContent();
      }

      if (tasksToSave.length > 0) {
        const rows = tasksToSave.map(function (t, idx) {
          return [
            t.id || 'task-' + (idx + 1),
            t.matkul || '',
            t.title || '',
            t.deadline || '',
            t.pekan || 'current',
            t.driveUrl || '',
            t.notes || '',
            t.completed ? true : false,
            t.createdAt || new Date().toISOString()
          ];
        });
        taskSheet.getRange(2, 1, rows.length, 9).setValues(rows);
      }
      return jsonResponse({ status: 'success', message: 'Tugas disimpan ke Google Sheet' });
    }

    // B. Simpan Penyesuaian Jadwal Konfirmasi Dosen
    if (targetType === 'schedule' || postData.schedule) {
      const schedSheet = ss.getSheetByName(SHEET_PENYESUAIAN) || ss.insertSheet(SHEET_PENYESUAIAN);
      schedSheet.getRange('D2:E200').setNumberFormat('@');
      const schedList = Array.isArray(postData.schedule) ? postData.schedule : postData.items || [];

      const lastRow = schedSheet.getLastRow();
      if (lastRow > 1) {
        schedSheet.getRange(2, 1, lastRow - 1, 12).clearContent();
      }

      if (schedList.length > 0) {
        const rows = schedList.map(function (s) {
          return [
            s.matkulId || s.id || '',
            s.mataKuliah || s.nama || '',
            s.hari || '',
            formatTimeStr(s.jamMulai || s.jam_mulai || ''),
            formatTimeStr(s.jamSelesai || s.jam_selesai || ''),
            s.metode || 'Offline',
            s.ruangan || 'G1.103',
            s.zoomLink || '',
            s.dosenPengajar || '',
            s.topik || '',
            s.catatanDosen || '',
            new Date().toISOString()
          ];
        });
        schedSheet.getRange(2, 1, rows.length, 12).setValues(rows);
      }
      return jsonResponse({ status: 'success', message: 'Penyesuaian jadwal disimpan ke Google Sheet' });
    }

    // C. Simpan Pengaturan Ruang & Zoom / Google Meet
    if (targetType === 'settings' || postData.settings) {
      const configSheet = ss.getSheetByName(SHEET_PENGATURAN) || ss.insertSheet(SHEET_PENGATURAN);
      if (configSheet.getLastRow() < 1) {
        const configHeaders = ['kunci', 'nilai', 'keterangan', 'updatedAt'];
        configSheet.getRange(1, 1, 1, configHeaders.length).setValues([configHeaders]);
        configSheet.getRange(1, 1, 1, configHeaders.length).setFontWeight('bold').setBackground('#4338ca').setFontColor('#ffffff');
        configSheet.setFrozenRows(1);
      }
      // Format kolom nilai sebagai teks (@) agar Meeting ID & Passcode (misal "012345") tidak berubah menjadi angka
      configSheet.getRange('B2:B30').setNumberFormat('@');

      const cfg = postData.settings || {};
      const now = new Date().toISOString();
      const rows = [
        ['default_ruangan', String(cfg.default_ruangan || 'G1.103').trim(), 'Nomor ruang kuliah tatap muka', now],
        ['zoom_link', String(cfg.zoom_link || '').trim(), 'Tautan link Zoom / Google Meet', now],
        ['zoom_meeting_id', String(cfg.zoom_meeting_id || '-').trim(), 'Meeting ID Zoom / Kode Google Meet', now],
        ['zoom_passcode', String(cfg.zoom_passcode || '-').trim(), 'Passcode Zoom (isi - jika Google Meet)', now]
      ];
      configSheet.getRange(2, 1, rows.length, 4).setValues(rows);
      return jsonResponse({ status: 'success', message: 'Pengaturan Ruang & Link Online disimpan ke Google Sheet' });
    }

    // D. Update atau Tambah 1 Sesi Pertemuan langsung dari Web Panel Ketua (Tab "Jadwal")
    if (targetType === 'jadwal_update' && postData.item) {
      let jadwalSheet = ss.getSheetByName(SHEET_JADWAL);
      if (!jadwalSheet) {
        setupAllSheets();
        jadwalSheet = ss.getSheetByName(SHEET_JADWAL);
      }

      const tz = ss.getSpreadsheetTimeZone() || 'Asia/Makassar';
      const item = postData.item;
      const origTanggal = String(postData.originalTanggal || item.tanggal || '').trim();
      const origMatkul = String(postData.originalMatkul || item.mata_kuliah || '').trim().toLowerCase();

      const newRow = [
        String(item.tanggal || '').trim(),
        formatTimeStr(item.jam_mulai),
        formatTimeStr(item.jam_selesai),
        String(item.mata_kuliah || '').trim(),
        String(item.dosen || '').trim(),
        String(item.metode || 'Offline').trim(),
        String(item.lokasi_link || '').trim(),
        String(item.status || 'Menunggu').trim(),
        String(item.catatan || '').trim(),
        item.pertemuan_ke ? String(item.pertemuan_ke).trim() : '',
        String(item.topik || '').trim()
      ];

      jadwalSheet.getRange('A2:A500').setNumberFormat('yyyy-mm-dd');
      jadwalSheet.getRange('B2:C500').setNumberFormat('@');

      let matchedRowIdx = -1;
      const lastRow = jadwalSheet.getLastRow();
      if (lastRow > 1) {
        const existing = jadwalSheet.getRange(2, 1, lastRow - 1, 11).getValues();
        for (let i = 0; i < existing.length; i++) {
          const rowDate = formatCellDate(existing[i][0], tz);
          const rowMatkul = String(existing[i][3] || '').trim().toLowerCase();
          if (rowDate === origTanggal && rowMatkul === origMatkul) {
            matchedRowIdx = i + 2; // 1-indexed + header
            break;
          }
        }
      }

      if (matchedRowIdx > 1) {
        jadwalSheet.getRange(matchedRowIdx, 1, 1, 11).setValues([newRow]);
      } else {
        jadwalSheet.appendRow(newRow);
      }

      return jsonResponse({
        status: 'success',
        message: 'Jadwal pertemuan berhasil diperbarui langsung dari Web!'
      });
    }

    return jsonResponse({ status: 'success' });
  } catch (err) {
    return jsonResponse({ status: 'error', message: err.toString() });
  }
}

// ============================================================================
// Helper Utilities
// ============================================================================
function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function formatCellDate(val, tz) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz, 'yyyy-MM-dd');
  }
  return str;
}

function formatTimeStr(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Makassar', 'HH.mm');
  }
  const raw = String(val).trim().replace(':', '.');
  if (/^\d{1,2}$/.test(raw)) {
    return raw.padStart(2, '0') + '.00';
  }
  const parts = raw.split('.');
  if (parts.length === 2) {
    const h = parts[0].padStart(2, '0');
    const m = parts[1].length === 1 ? parts[1] + '0' : parts[1].padStart(2, '0');
    return h + '.' + m;
  }
  return raw;
}

function normalizePhone(val) {
  let phone = String(val || '').replace(/[^0-9]/g, '');
  if (phone.startsWith('08')) {
    phone = '62' + phone.substring(1);
  }
  return phone;
}

function cleanLecturerName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(prof|dr|drs|dra|h|hj|ir|m\.?si|m\.?i\.?kom|m\.?ikom|s\.?sos|s\.?ip|s\.?i\.?kom|m\.?i\.?p|ibu|bapak|pak|bu)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findPhoneForLecturer(name, daftarDosen, phoneByName) {
  if (!name) return '';
  const lower = name.toLowerCase();
  if (phoneByName[lower]) return phoneByName[lower];
  const cleanTarget = cleanLecturerName(name);
  for (let i = 0; i < daftarDosen.length; i++) {
    const dName = daftarDosen[i].nama.toLowerCase();
    if (lower.includes(dName) || dName.includes(lower)) {
      return daftarDosen[i].no_hp;
    }
    const cleanCandidate = cleanLecturerName(dName);
    if (
      cleanTarget &&
      cleanCandidate &&
      (cleanTarget.includes(cleanCandidate) || cleanCandidate.includes(cleanTarget))
    ) {
      return daftarDosen[i].no_hp;
    }
  }
  return '';
}
