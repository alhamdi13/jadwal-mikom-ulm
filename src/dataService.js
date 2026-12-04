import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { config, rootDir } from './config.js';

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DEFAULT_META = {
  kampus: 'Universitas Lambung Mangkurat (ULM)',
  fakultas: 'Fakultas Ilmu Sosial dan Ilmu Politik (FISIP)',
  program_studi: 'Magister Ilmu Komunikasi (MIKOM)',
  semester: 'Semester Ganjil (Semester I) T.A 2026/2027',
  angkatan: '2026',
  default_ruangan: 'G1.103',
  default_zoom: {
    topik: 'Perkuliahan Daring MIKOM FISIP ULM',
    link: 'https://meet.google.com/zgx-yozw-boh',
    meeting_id: 'zgx-yozw-boh',
    passcode: '-'
  }
};

/**
 * Normalisasi nomor HP ke format 628xxx
 */
export function normalizePhone(rawPhone) {
  let phone = String(rawPhone || '').replace(/[^0-9]/g, '');
  if (phone.startsWith('08')) {
    phone = '62' + phone.substring(1);
  }
  return phone;
}

/**
 * Normalisasi jam ke format HH.MM (mis. "14" -> "14.00", "16.3" -> "16.30", "08:30" -> "08.30")
 */
export function normalizeTime(rawTime) {
  if (rawTime === null || rawTime === undefined || rawTime === '') return '00.00';
  const cleaned = String(rawTime).trim().replace(':', '.');
  if (/^\d{1,2}$/.test(cleaned)) {
    return `${cleaned.padStart(2, '0')}.00`;
  }
  const parts = cleaned.split('.');
  if (parts.length === 2) {
    const h = parts[0].padStart(2, '0');
    const m = parts[1].length === 1 ? `${parts[1]}0` : parts[1].padStart(2, '0');
    return `${h}.${m}`;
  }
  return cleaned;
}

/**
 * Normalisasi status pertemuan: FIX | Berubah | Libur | Menunggu
 */
export function normalizeStatus(rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'fix' || s === 'terkonfirmasi' || s === 'ok' || s === 'tetap') return 'FIX';
  if (s === 'berubah' || s === 'ubah' || s === 'reschedule' || s === 'digeser') return 'Berubah';
  if (s === 'libur' || s === 'ditunda' || s === 'batal' || s === 'tiada' || s === 'ditiadakan') return 'Libur';
  return 'Menunggu';
}

/**
 * Mendapatkan string YYYY-MM-DD sesuai timezone konfigurasi (Asia/Makassar / WITA)
 */
export function getDateString(input = 0) {
  const tz = config.timezone || 'Asia/Makassar';

  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }

  let baseDate;
  if (input instanceof Date) {
    baseDate = new Date(input.getTime());
  } else if (typeof input === 'string' && input.includes('-')) {
    baseDate = new Date(input);
  } else {
    // Ambil tanggal hari ini di WITA lalu geser sesuai offset hari
    const todayWitaStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
    const [y, m, d] = todayWitaStr.split('-').map(Number);
    baseDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    if (typeof input === 'number' && input !== 0) {
      baseDate.setUTCDate(baseDate.getUTCDate() + input);
    }
    return baseDate.toISOString().slice(0, 10);
  }

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(baseDate);
}

/**
 * Mendapatkan objek Date UTC noon dari input tanggal/offset (aman dari pergeseran hari)
 */
export function getTargetDate(input = 0) {
  const dateStr = getDateString(input);
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

/**
 * Mendapatkan nama hari dalam Bahasa Indonesia
 */
export function getIndonesianDayName(offsetOrDate = 0) {
  const date = getTargetDate(offsetOrDate);
  return DAYS_ID[date.getUTCDay()];
}

/**
 * Format tanggal Indonesia lengkap (contoh: Jum'at, 4 Desember 2026)
 */
export function getFormattedDate(offsetOrDate = 0) {
  const date = getTargetDate(offsetOrDate);
  const dayName = DAYS_ID[date.getUTCDay()];
  return `${dayName}, ${date.getUTCDate()} ${MONTHS_ID[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * Parser CSV sederhana (mendukung tanda kutip ganda & koma di dalam sel)
 */
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (ch === '"' && inQuotes && next === '"') {
      cell += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some(c => c !== '')) rows.push(row);
  }
  return rows;
}

/**
 * Membaca data jadwal lokal (fallback dari data/jadwal_kuliah.json)
 */
function loadLocalJsonFallback() {
  const jsonPath = path.resolve(rootDir, config.dataSource?.jsonFilePath || './data/jadwal_kuliah.json');
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`File jadwal lokal tidak ditemukan di: ${jsonPath}`);
  }
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));

  // Kumpulkan daftar dosen unik dari seluruh tim_pengajar
  const dosenMap = new Map();
  const jadwalPertemuan = [];

  for (const mk of raw.jadwal_matkul || []) {
    const jamMulai = normalizeTime(mk.jam_mulai);
    const jamSelesai = normalizeTime(mk.jam_selesai);

    for (const d of mk.tim_pengajar || []) {
      const phone = normalizePhone(d.no_hp);
      if (d.nama && !dosenMap.has(d.nama)) {
        dosenMap.set(d.nama, { nama: d.nama, no_hp: phone });
      }
    }

    // Prioritaskan array `pertemuan` (1 baris = 1 sesi), jika kosong baru pakai tanggal_offline/online
    if (Array.isArray(mk.pertemuan) && mk.pertemuan.length > 0) {
      for (const p of mk.pertemuan) {
        if (!p.tanggal) continue;
        const dosenNama = p.dosen_pengajar || mk.dosen_pengajar_aktif || mk.tim_pengajar?.[0]?.nama || '';
        const dosenObj =
          (mk.tim_pengajar || []).find(d => isSameLecturerName(dosenNama, d.nama)) ||
          mk.tim_pengajar?.[0];

        jadwalPertemuan.push({
          tanggal: String(p.tanggal).trim(),
          jam_mulai: normalizeTime(p.jam_mulai || jamMulai),
          jam_selesai: normalizeTime(p.jam_selesai || jamSelesai),
          mata_kuliah: mk.mata_kuliah,
          hari: mk.hari,
          dosen: dosenNama,
          no_hp: normalizePhone(dosenObj?.no_hp || ''),
          tim_pengajar: mk.tim_pengajar || [],
          metode: p.metode || 'Offline',
          lokasi_link: p.lokasi_link || '',
          status: normalizeStatus(p.status || 'Menunggu'),
          catatan: p.catatan || (p.tugas && p.tugas !== '-' ? `Tugas: ${p.tugas}` : ''),
          pertemuan_ke: p.sesi || null,
          topik: p.topik || ''
        });
      }
    } else {
      const allDates = [
        ...(mk.tanggal_offline || []).map(t => ({ tanggal: t, metode: 'Offline' })),
        ...(mk.tanggal_online || []).map(t => ({ tanggal: t, metode: 'Online' }))
      ];
      const dosenNama = mk.dosen_pengajar_aktif || mk.tim_pengajar?.[0]?.nama || '';
      const dosenObj = mk.tim_pengajar?.[0];

      for (const entry of allDates) {
        jadwalPertemuan.push({
          tanggal: String(entry.tanggal).trim(),
          jam_mulai: jamMulai,
          jam_selesai: jamSelesai,
          mata_kuliah: mk.mata_kuliah,
          hari: mk.hari,
          dosen: dosenNama,
          no_hp: normalizePhone(dosenObj?.no_hp || ''),
          tim_pengajar: mk.tim_pengajar || [],
          metode: entry.metode,
          lokasi_link: '',
          status: 'Menunggu',
          catatan: '',
          pertemuan_ke: null,
          topik: ''
        });
      }
    }
  }

  return {
    source: 'local_json',
    sheetUrl: config.dataSource?.sheetEditUrl || '',
    kampus: raw.kampus || DEFAULT_META.kampus,
    fakultas: raw.fakultas || DEFAULT_META.fakultas,
    program_studi: raw.program_studi || DEFAULT_META.program_studi,
    semester: raw.semester || DEFAULT_META.semester,
    angkatan: raw.angkatan || DEFAULT_META.angkatan,
    default_ruangan: raw.default_ruangan || DEFAULT_META.default_ruangan,
    default_zoom: raw.default_zoom || DEFAULT_META.default_zoom,
    daftar_dosen: raw.daftar_dosen || Array.from(dosenMap.values()),
    jadwal_matkul: raw.jadwal_matkul || [],
    jadwal_pertemuan: jadwalPertemuan
  };
}

/**
 * Membangun objek default_zoom yang konsisten dari payload API Google Sheet
 */
function buildZoomFromSheetPayload(data, fallbackZoom = DEFAULT_META.default_zoom) {
  const settings = data?.settings || {};
  const rawZoom = data?.default_zoom || {};
  const link = String(settings.zoom_link || rawZoom.link || fallbackZoom?.link || '').trim();
  const isMeet = link.toLowerCase().includes('meet.google.com');
  const meetingId = String(
    settings.zoom_meeting_id || rawZoom.meeting_id || fallbackZoom?.meeting_id || '-'
  ).trim();
  const passcode = String(
    settings.zoom_passcode || rawZoom.passcode || fallbackZoom?.passcode || '-'
  ).trim();

  return {
    topik: isMeet ? 'Google Meet MIKOM FISIP ULM' : 'Zoom Meeting MIKOM FISIP ULM',
    link: link || fallbackZoom?.link || '',
    meeting_id: meetingId || '-',
    passcode: passcode || '-'
  };
}

/**
 * Memuat data jadwal:
 * 1. Google Apps Script JSON API (googleSheetApiUrl) -> Prioritas utama
 * 2. Google Sheet CSV Publik (googleSheetCsvUrl)    -> Alternatif tanpa Apps Script
 * 3. Fallback lokal (data/jadwal_kuliah.json)       -> Jika Sheet belum diisi / offline
 *    (Tetap menerapkan PengaturanKelas seperti Link Meet/Zoom & Ruangan dari Google Sheet!)
 */
export async function loadScheduleData() {
  const apiUrl = config.dataSource?.googleSheetApiUrl;
  const csvUrl = config.dataSource?.googleSheetCsvUrl;
  let sheetOverrides = null;

  // 1. Coba ambil dari Google Apps Script JSON Web App
  if (apiUrl) {
    try {
      console.log('[DataService] Mengambil jadwal real-time dari Google Sheet API...');
      const res = await axios.get(apiUrl, { timeout: 15000, maxRedirects: 5 });
      const data = res.data;

      if (data && typeof data === 'object' && !data.error) {
        const syncedRoom = String(
          data.settings?.default_ruangan || data.default_ruangan || ''
        ).trim();
        const syncedZoom = buildZoomFromSheetPayload(data);

        sheetOverrides = {
          sheetUrl: data.sheetUrl || config.dataSource?.sheetEditUrl || '',
          ...(syncedRoom ? { default_ruangan: syncedRoom } : {}),
          ...(syncedZoom.link ? { default_zoom: syncedZoom } : {}),
          ...(Array.isArray(data.daftar_dosen) && data.daftar_dosen.length > 0
            ? { daftar_dosen: data.daftar_dosen }
            : {})
        };

        if (Array.isArray(data.jadwal_pertemuan) && data.jadwal_pertemuan.length > 0) {
          console.log(`[DataService] Berhasil memuat ${data.jadwal_pertemuan.length} pertemuan dari Google Sheet.`);
          return {
            ...DEFAULT_META,
            ...data,
            ...sheetOverrides,
            source: 'google_sheet_api',
            jadwal_pertemuan: data.jadwal_pertemuan.map(item => ({
              ...item,
              tanggal: String(item.tanggal || '').trim(),
              jam_mulai: normalizeTime(item.jam_mulai),
              jam_selesai: normalizeTime(item.jam_selesai),
              no_hp: normalizePhone(item.no_hp),
              status: normalizeStatus(item.status)
            }))
          };
        }

        console.warn('[DataService] Tab Jadwal di Google Sheet masih kosong; memakai jadwal lokal dengan PengaturanKelas (Link Meet/Zoom & Ruang) terbaru dari Google Sheet.');
      }
    } catch (err) {
      console.warn(`[DataService] Gagal mengakses Google Sheet API (${err.message}), beralih ke fallback lokal.`);
    }
  }

  // 2. Coba ambil dari Google Sheet CSV Publik
  if (csvUrl) {
    try {
      console.log('[DataService] Mengambil jadwal real-time dari Google Sheet CSV...');
      const res = await axios.get(csvUrl, { timeout: 15000, maxRedirects: 5, responseType: 'text' });
      const rows = parseCsvRows(String(res.data || ''));
      if (rows.length > 1) {
        const localFallback = loadLocalJsonFallback();
        const dosenList = sheetOverrides?.daftar_dosen || localFallback.daftar_dosen || [];

        const jadwalPertemuan = rows.slice(1).map(cols => {
          const dosenNama = cols[4] || '';
          const matchedDosen = dosenList.find(d => isSameLecturerName(dosenNama, d.nama));
          return {
            tanggal: cols[0] || '',
            jam_mulai: normalizeTime(cols[1]),
            jam_selesai: normalizeTime(cols[2]),
            mata_kuliah: cols[3] || '',
            dosen: dosenNama,
            no_hp: normalizePhone(matchedDosen?.no_hp || ''),
            metode: cols[5] || 'Offline',
            lokasi_link: cols[6] || '',
            status: normalizeStatus(cols[7]),
            catatan: cols[8] || '',
            pertemuan_ke: cols[9] || null,
            topik: cols[10] || ''
          };
        }).filter(item => item.tanggal && item.mata_kuliah);

        console.log(`[DataService] Berhasil memuat ${jadwalPertemuan.length} pertemuan dari Google Sheet CSV.`);
        return {
          ...localFallback,
          ...(sheetOverrides || {}),
          source: 'google_sheet_csv',
          sheetUrl: sheetOverrides?.sheetUrl || config.dataSource?.sheetEditUrl || '',
          jadwal_pertemuan: jadwalPertemuan
        };
      }
    } catch (err) {
      console.warn(`[DataService] Gagal mengakses Google Sheet CSV (${err.message}), beralih ke fallback lokal.`);
    }
  }

  // 3. Fallback lokal (tetap membawa PengaturanKelas dari Google Sheet bila tersedia)
  console.log('[DataService] Menggunakan data jadwal lokal (data/jadwal_kuliah.json).');
  const localFallback = loadLocalJsonFallback();
  if (sheetOverrides) {
    return {
      ...localFallback,
      ...sheetOverrides,
      source: 'local_json_with_sheet_settings'
    };
  }
  return localFallback;
}

/**
 * Helper mencocokkan nama dosen secara fleksibel (tahan beda spasi/titik/gelar)
 */
function stripTitleAndPunctuation(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(prof|dr|drs|dra|h|hj|ir|m\.?si|m\.?i\.?kom|m\.?ikom|s\.?sos|s\.?ip|s\.?i\.?kom|m\.?i\.?p|ibu|bapak|pak|bu)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSameLecturerName(nameA, nameB) {
  const a = String(nameA || '').toLowerCase().trim();
  const b = String(nameB || '').toLowerCase().trim();
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;

  const cleanA = stripTitleAndPunctuation(a);
  const cleanB = stripTitleAndPunctuation(b);
  if (!cleanA || !cleanB) return false;
  return cleanA.includes(cleanB) || cleanB.includes(cleanA);
}

/**
 * Helper menyelesaikan nomor HP dosen dari master daftar_dosen jika belum terisi
 */
function resolveLecturerPhone(dosenNama, rawPhone, daftarDosen = []) {
  const direct = normalizePhone(rawPhone);
  if (direct) return direct;
  if (!dosenNama) return '';

  const found = daftarDosen.find(d => isSameLecturerName(dosenNama, d.nama));
  return normalizePhone(found?.no_hp || '');
}

/**
 * Mengambil seluruh jadwal pertemuan untuk tanggal tertentu (0 = hari ini, 1 = besok, atau 'YYYY-MM-DD')
 */
export async function getScheduleForDate(dateInput = 0) {
  const dateStr = getDateString(dateInput);
  const dayName = getIndonesianDayName(dateStr);
  const rawData = await loadScheduleData();

  const matched = (rawData.jadwal_pertemuan || []).filter(item => item.tanggal === dateStr);

  const schedules = matched.map(item => {
    const isOnline = String(item.metode || '').toLowerCase() === 'online';
    const customLoc = String(item.lokasi_link || '').trim();
    const customIsUrl = /^https?:\/\//i.test(customLoc);

    let zoomObj = null;
    let ruangan = null;

    if (isOnline) {
      zoomObj = customIsUrl
        ? { topik: 'Link Perkuliahan Daring', link: customLoc, meeting_id: '-', passcode: '-' }
        : rawData.default_zoom;
    } else {
      ruangan = customLoc && !customIsUrl ? customLoc : rawData.default_ruangan;
    }

    return {
      tanggal: item.tanggal,
      mata_kuliah: item.mata_kuliah,
      hari: dayName,
      jam_mulai: normalizeTime(item.jam_mulai),
      jam_selesai: normalizeTime(item.jam_selesai),
      dosen_pengajar: item.dosen || '',
      no_hp_dosen: resolveLecturerPhone(item.dosen, item.no_hp, rawData.daftar_dosen),
      tim_pengajar: item.tim_pengajar || [],
      tipe: isOnline ? 'Online' : 'Offline',
      ruangan,
      zoom: zoomObj,
      status: normalizeStatus(item.status),
      catatan: item.catatan || '',
      pertemuan_ke: item.pertemuan_ke || null,
      topik: item.topik || ''
    };
  });

  // Urutkan kronologis berdasarkan jam mulai
  schedules.sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));

  return {
    source: rawData.source,
    sheetUrl: rawData.sheetUrl || config.dataSource?.sheetEditUrl || '',
    kampus: rawData.kampus,
    fakultas: rawData.fakultas,
    program_studi: rawData.program_studi,
    semester: rawData.semester,
    angkatan: rawData.angkatan,
    default_ruangan: rawData.default_ruangan,
    default_zoom: rawData.default_zoom,
    tanggal_str: dateStr,
    hari: dayName,
    schedules
  };
}

/**
 * Mengambil jadwal umum berdasarkan nama hari (untuk perintah bot !jadwal jumat / !jadwal sabtu)
 */
export async function getScheduleByDayName(dayNameQuery) {
  const rawData = await loadScheduleData();
  const cleanQuery = dayNameQuery.toLowerCase().replace(/['`]/g, '');

  // Kelompokkan mata kuliah unik yang jatuh pada hari tersebut
  const seen = new Map();
  for (const item of rawData.jadwal_pertemuan || []) {
    const itemDayName = getIndonesianDayName(item.tanggal).toLowerCase().replace(/['`]/g, '');
    if (itemDayName === cleanQuery && !seen.has(item.mata_kuliah)) {
      seen.set(item.mata_kuliah, {
        mata_kuliah: item.mata_kuliah,
        hari: getIndonesianDayName(item.tanggal),
        jam_mulai: item.jam_mulai,
        jam_selesai: item.jam_selesai,
        tim_pengajar: item.tim_pengajar?.length
          ? item.tim_pengajar
          : item.dosen
            ? [{ nama: item.dosen, no_hp: item.no_hp }]
            : []
      });
    }
  }

  return {
    kampus: rawData.kampus,
    fakultas: rawData.fakultas,
    program_studi: rawData.program_studi,
    semester: rawData.semester,
    angkatan: rawData.angkatan,
    default_ruangan: rawData.default_ruangan,
    default_zoom: rawData.default_zoom,
    hari: dayNameQuery,
    schedules: Array.from(seen.values()).sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai))
  };
}

/**
 * Cari jadwal berdasarkan kata kunci mata kuliah atau nama dosen
 */
export async function searchSchedules(query) {
  const rawData = await loadScheduleData();
  const q = String(query || '').toLowerCase().trim();

  const seen = new Map();
  for (const item of rawData.jadwal_pertemuan || []) {
    const matchMatkul = item.mata_kuliah.toLowerCase().includes(q);
    const matchDosen = String(item.dosen || '').toLowerCase().includes(q);
    if ((q === '' || matchMatkul || matchDosen) && !seen.has(item.mata_kuliah)) {
      seen.set(item.mata_kuliah, {
        mata_kuliah: item.mata_kuliah,
        hari: getIndonesianDayName(item.tanggal),
        jam_mulai: item.jam_mulai,
        jam_selesai: item.jam_selesai,
        tim_pengajar: item.tim_pengajar?.length
          ? item.tim_pengajar
          : item.dosen
            ? [{ nama: item.dosen, no_hp: item.no_hp }]
            : []
      });
    }
  }

  return {
    kampus: rawData.kampus,
    program_studi: rawData.program_studi,
    default_ruangan: rawData.default_ruangan,
    default_zoom: rawData.default_zoom,
    results: Array.from(seen.values())
  };
}
