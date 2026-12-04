/**
 * SiJadwal v3 — Clean Web Dashboard & Panel Ketua Kelas
 * Magister Ilmu Komunikasi FISIP ULM Angkatan 2026
 * Tersinkron Real-time dengan Google Sheet "Database Tugas SiJadwal MIKOM 2026"
 */

const GSHEET_API_URL =
  'https://script.google.com/macros/s/AKfycbx2oJwXKXdw-svMyEdYLMbY0XolmERpMXJe8sirZODiiUK57L5O8iv7XlS9sy-jteDg/exec';
const GSHEET_EDIT_URL =
  'https://docs.google.com/spreadsheets/d/1QIHb-jsKgl6OygT-R9U9zadjPN9DLyurThiJZmsgc7c/edit';

const KETUA_KELAS = {
  nama: 'Samsul Aziz',
  peran: 'Ketua Kelas MIKOM 2026',
  no_hp: '6282157226624'
};

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const STATE = {
  activeTab: 'jadwal',
  selectedDay: 'jumat', // 'jumat' | 'sabtu'
  taskFilter: 'active', // 'active' | 'completed' | 'all'
  ketuaMode: 'today',   // 'tomorrow' | 'today'
  tasks: [],
  sheetMeetings: [],    // data.jadwal_pertemuan dari tab "Jadwal" (jika sudah diisi)
  sheetLecturers: [],   // data.daftar_dosen dari tab "Dosen"
  sheetUrl: GSHEET_EDIT_URL,
  isSyncing: false
};

// ============================================================================
// INIT
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initClock();
  initDefaultSelections();
  loadLocalSettings();
  loadLocalTasks();
  renderAll();
  syncFromGoogleSheet(false);
});

function initDefaultSelections() {
  const nowWita = getNowWitaParts();
  // Jika hari Sabtu -> buka tab Sabtu; selain itu -> buka Jum'at sebagai kuliah terdekat
  STATE.selectedDay = nowWita.dayOfWeek === 6 ? 'sabtu' : 'jumat';

  // Panel Ketua otomatis pilih "Besok (H-1)" saat Kamis/Jum'at sore (>= 14:00 WITA)
  const isHMinus1Afternoon =
    (nowWita.dayOfWeek === 4 || nowWita.dayOfWeek === 5) && nowWita.hour >= 14;
  STATE.ketuaMode = isHMinus1Afternoon ? 'tomorrow' : 'today';
}

// ============================================================================
// UTILITIES (WITA TIMEZONE, FORMAT, ESCAPE)
// ============================================================================
function getNowWitaParts() {
  const now = new Date();
  const dateISO = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
  const hour = parseInt(
    now.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Makassar',
      hour12: false,
      hour: '2-digit'
    }),
    10
  );
  const [y, m, d] = dateISO.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return { dateISO, hour, dayOfWeek };
}

function addDaysISO(isoDate, offsetDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

function getDayNameFromISO(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3) return '';
  return DAYS_ID[new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0)).getUTCDay()];
}

function formatFullDateID(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3) return isoDate || '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return `${DAYS_ID[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MONTHS_ID[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

function formatShortDateID(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3) return isoDate || '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  return `${dt.getUTCDate()} ${MONTHS_ID[dt.getUTCMonth()].slice(0, 3)}`;
}

function normalizeTime(val) {
  if (val === null || val === undefined || val === '') return '08.00';
  const raw = String(val).trim().replace(':', '.');
  if (/^\d{1,2}$/.test(raw)) return `${raw.padStart(2, '0')}.00`;
  const parts = raw.split('.');
  if (parts.length === 2) {
    const h = parts[0].padStart(2, '0');
    const m = parts[1].length === 1 ? `${parts[1]}0` : parts[1].padStart(2, '0');
    return `${h}.${m}`;
  }
  return raw;
}

function normalizePhone(val) {
  let p = String(val || '').replace(/[^0-9]/g, '');
  if (p.startsWith('08')) p = '62' + p.substring(1);
  return p;
}

function normalizeStatus(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'fix' || s === 'terkonfirmasi' || s === 'ok') return 'FIX';
  if (s === 'berubah' || s === 'ubah' || s === 'reschedule') return 'Berubah';
  if (s === 'libur' || s === 'ditunda' || s === 'batal') return 'Libur';
  return 'Menunggu';
}

function cleanName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(prof|dr|drs|dra|h|hj|ir|m\.?si|m\.?i\.?kom|m\.?ikom|s\.?sos|s\.?ip|s\.?i\.?kom|m\.?i\.?p|ibu|bapak|pak|bu)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSameLecturer(a, b) {
  const la = String(a || '').toLowerCase().trim();
  const lb = String(b || '').toLowerCase().trim();
  if (!la || !lb) return false;
  if (la.includes(lb) || lb.includes(la)) return true;
  const ca = cleanName(la);
  const cb = cleanName(lb);
  return Boolean(ca && cb && (ca.includes(cb) || cb.includes(ca)));
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getPlatformName(link) {
  const lower = String(link || '').toLowerCase();
  if (lower.includes('meet.google.com')) return 'Google Meet';
  if (lower.includes('zoom.us') || lower.includes('zoom.com')) return 'Zoom Meeting';
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) return 'Microsoft Teams';
  return 'Zoom Meeting';
}

function normalizeMeetingUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function extractMeetingIdFromUrl(url) {
  const str = String(url || '').trim();
  const meetMatch = str.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  if (meetMatch) return meetMatch[1].toLowerCase();

  const zoomMatch = str.match(/zoom\.(?:us|com)\/(?:j|my|wc\/join)\/(\d{9,12})/i);
  if (zoomMatch) {
    const digits = zoomMatch[1];
    if (digits.length === 11) return `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
    if (digits.length === 10) return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
    return digits;
  }
  return '';
}

function looksLikeMeetCode(val) {
  return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(String(val || '').trim());
}

function getTimeOfDayLabel(jamMulai) {
  const h = parseInt(String(jamMulai || '08').split('.')[0], 10);
  if (isNaN(h)) return '';
  if (h < 11) return 'pagi';
  if (h < 15) return 'siang';
  if (h < 18) return 'sore';
  return 'malam';
}

const UI_ICONS = {
  moon: `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  sun: `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
  external: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  book: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
  pin: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
  edit: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
  trash: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
  check: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  message: `<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`
};

function renderStatusBadgeHtml(status) {
  if (status === 'FIX') {
    return `<span class="badge badge-fix"><span class="status-dot"></span>Terkonfirmasi</span>`;
  }
  if (status === 'Berubah') {
    return `<span class="badge badge-berubah"><span class="status-dot"></span>Perubahan Jadwal</span>`;
  }
  if (status === 'Libur') {
    return `<span class="badge badge-libur"><span class="status-dot"></span>Ditiadakan / Ditunda</span>`;
  }
  return `<span class="badge badge-menunggu"><span class="status-dot"></span>Menunggu konfirmasi dosen</span>`;
}

function statusTextForWA(status) {
  if (status === 'FIX') return '✅ Terkonfirmasi';
  if (status === 'Berubah') return '⚠️ Perubahan Jadwal';
  if (status === 'Libur') return '❌ Ditiadakan / Ditunda';
  return '⏳ Menunggu konfirmasi dosen';
}

// ============================================================================
// THEME & CLOCK
// ============================================================================
function applyThemeMeta(theme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#121110' : '#F9F8F5');
}

function initTheme() {
  const saved = localStorage.getItem('sijadwal_theme_v4') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  applyThemeMeta(saved);
  const btn = document.getElementById('themeToggle');
  if (btn) {
    btn.innerHTML = saved === 'dark' ? UI_ICONS.sun : UI_ICONS.moon;
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('sijadwal_theme_v4', next);
      applyThemeMeta(next);
      btn.innerHTML = next === 'dark' ? UI_ICONS.sun : UI_ICONS.moon;
    });
  }
}

function initClock() {
  const el = document.getElementById('witaClock');
  if (!el) return;
  const tick = () => {
    const t = new Date().toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit'
    });
    el.textContent = `${t} WITA`;
  };
  tick();
  setInterval(tick, 15000);
}

// ============================================================================
// DATA LAYER (UNIFIED GOOGLE SHEET + FALLBACK SCHEDULE_DATA.JS)
// ============================================================================
function loadLocalSettings() {
  const savedRoom = localStorage.getItem('sijadwal_custom_ruangan');
  if (savedRoom) ACADEMIC_DATA.default_ruangan = savedRoom;
  try {
    const savedZoom = JSON.parse(localStorage.getItem('sijadwal_custom_zoom') || 'null');
    if (savedZoom && savedZoom.link) {
      ACADEMIC_DATA.default_zoom = { ...ACADEMIC_DATA.default_zoom, ...savedZoom };
    }
  } catch (e) {}
}

function loadLocalTasks() {
  try {
    const saved = JSON.parse(localStorage.getItem('sijadwal_tasks_v3') || 'null');
    if (Array.isArray(saved)) {
      STATE.tasks = saved;
      return;
    }
  } catch (e) {}
  STATE.tasks = (ACADEMIC_DATA.daftar_tugas || []).map(t => ({ ...t }));
}

function saveLocalTasks() {
  try {
    localStorage.setItem('sijadwal_tasks_v3', JSON.stringify(STATE.tasks));
  } catch (e) {}
}

function setSyncStatus(text, isSyncing = false) {
  const pill = document.getElementById('cloudStatusPill');
  const txt = document.getElementById('cloudStatusText');
  if (txt) txt.textContent = text;
  if (pill) pill.classList.toggle('syncing', isSyncing);
}

async function syncFromGoogleSheet(manual = false) {
  if (STATE.isSyncing) return;
  STATE.isSyncing = true;
  setSyncStatus('Sinkronisasi...', true);

  try {
    const res = await fetch(GSHEET_API_URL, { method: 'GET', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    // 1. Tugas
    if (Array.isArray(data.tasks) && data.tasks.length > 0) {
      STATE.tasks = data.tasks;
      saveLocalTasks();
    }

    // 2. Pengaturan Ruang & Link Online (prioritas tab PengaturanKelas)
    const syncedRoom = data.settings?.default_ruangan || data.default_ruangan;
    const syncedLink = data.settings?.zoom_link || data.default_zoom?.link;
    const syncedMeetingId = data.settings?.zoom_meeting_id || data.default_zoom?.meeting_id || '-';
    const syncedPasscode = data.settings?.zoom_passcode || data.default_zoom?.passcode || '-';

    if (syncedRoom) {
      ACADEMIC_DATA.default_ruangan = String(syncedRoom).trim();
      localStorage.setItem('sijadwal_custom_ruangan', ACADEMIC_DATA.default_ruangan);
    }
    if (syncedLink) {
      const normalizedLink = normalizeMeetingUrl(syncedLink);
      ACADEMIC_DATA.default_zoom = {
        topik: `${getPlatformName(normalizedLink)} MIKOM FISIP ULM`,
        link: normalizedLink,
        meeting_id: String(syncedMeetingId).trim() || '-',
        passcode: String(syncedPasscode).trim() || '-'
      };
      localStorage.setItem('sijadwal_custom_zoom', JSON.stringify(ACADEMIC_DATA.default_zoom));
    }

    if (data.sheetUrl) STATE.sheetUrl = data.sheetUrl;

    // 3. Master Dosen dari tab "Dosen"
    if (Array.isArray(data.daftar_dosen) && data.daftar_dosen.length > 0) {
      STATE.sheetLecturers = data.daftar_dosen;
    }

    // 4. Jadwal Pertemuan dari tab "Jadwal" (prioritas utama)
    if (Array.isArray(data.jadwal_pertemuan) && data.jadwal_pertemuan.length > 0) {
      STATE.sheetMeetings = data.jadwal_pertemuan.map(r => ({
        tanggal: String(r.tanggal || '').trim(),
        jam_mulai: normalizeTime(r.jam_mulai),
        jam_selesai: normalizeTime(r.jam_selesai),
        mata_kuliah: String(r.mata_kuliah || '').trim(),
        dosen: String(r.dosen || '').trim(),
        no_hp: normalizePhone(r.no_hp),
        metode: String(r.metode || 'Offline').trim(),
        lokasi_link: String(r.lokasi_link || '').trim(),
        status: normalizeStatus(r.status),
        catatan: String(r.catatan || '').trim(),
        pertemuan_ke: r.pertemuan_ke || null,
        topik: String(r.topik || '').trim()
      }));
      mergeSheetMeetingsIntoAcademicData(STATE.sheetMeetings);
    } else if (Array.isArray(data.schedule) && data.schedule.length > 0) {
      // Fallback ke tab PenyesuaianJadwal lama jika tab Jadwal belum diisi
      data.schedule.forEach(adj => {
        const mk = ACADEMIC_DATA.jadwal.find(
          m => m.id === adj.matkulId || m.mata_kuliah === adj.mataKuliah
        );
        if (mk) {
          if (adj.hari) mk.hari = adj.hari;
          if (adj.jamMulai) mk.jam_mulai = normalizeTime(adj.jamMulai);
          if (adj.jamSelesai) mk.jam_selesai = normalizeTime(adj.jamSelesai);
          if (adj.dosenPengajar) mk.dosen_pengajar_aktif = adj.dosenPengajar;
        }
      });
    }

    setSyncStatus('Tersinkron Sheet', false);
    renderAll();
    if (manual) showToast('Data jadwal, tugas, dan tautan berhasil disinkronkan.');
  } catch (err) {
    console.warn('Sync Google Sheet notice:', err);
    setSyncStatus('Mode Offline', false);
    if (manual) showToast('Gagal memuat dari Google Sheet — menampilkan data tersimpan.');
  } finally {
    STATE.isSyncing = false;
  }
}

function mergeSheetMeetingsIntoAcademicData(meetings) {
  const grouped = new Map();
  meetings.forEach(row => {
    if (!row.mata_kuliah || !row.tanggal) return;
    if (!grouped.has(row.mata_kuliah)) grouped.set(row.mata_kuliah, []);
    grouped.get(row.mata_kuliah).push(row);
  });

  const { dateISO } = getNowWitaParts();

  grouped.forEach((rows, matkulName) => {
    rows.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    let course = ACADEMIC_DATA.jadwal.find(
      m => m.mata_kuliah.toLowerCase() === matkulName.toLowerCase()
    );
    if (!course) {
      const first = rows[0];
      course = {
        id: 'MK-SHEET-' + (ACADEMIC_DATA.jadwal.length + 1),
        hari: getDayNameFromISO(first.tanggal) || "Jum'at",
        jam_mulai: first.jam_mulai,
        jam_selesai: first.jam_selesai,
        mata_kuliah: matkulName,
        tim_pengajar: first.dosen ? [{ nama: first.dosen, no_hp: first.no_hp }] : [],
        tanggal_offline: [],
        tanggal_online: [],
        pertemuan: []
      };
      ACADEMIC_DATA.jadwal.push(course);
    }

    course.tanggal_offline = [];
    course.tanggal_online = [];
    course.pertemuan = rows.map((r, idx) => {
      if (r.metode.toLowerCase() === 'online') course.tanggal_online.push(r.tanggal);
      else course.tanggal_offline.push(r.tanggal);
      return {
        sesi: r.pertemuan_ke || idx + 1,
        tanggal: r.tanggal,
        metode: r.metode,
        jam_mulai: r.jam_mulai,
        jam_selesai: r.jam_selesai,
        dosen_pengajar: r.dosen,
        no_hp: r.no_hp,
        lokasi_link: r.lokasi_link,
        status: r.status,
        catatan: r.catatan,
        topik: r.topik
      };
    });

    const ref =
      course.pertemuan.find(p => p.tanggal === dateISO) ||
      course.pertemuan.find(p => p.tanggal >= dateISO) ||
      course.pertemuan[course.pertemuan.length - 1];
    if (ref) {
      const dName = getDayNameFromISO(ref.tanggal);
      if (dName) course.hari = dName;
      if (ref.jam_mulai) course.jam_mulai = ref.jam_mulai;
      if (ref.jam_selesai) course.jam_selesai = ref.jam_selesai;
      if (ref.dosen_pengajar) course.dosen_pengajar_aktif = ref.dosen_pengajar;
    }
  });
}

/**
 * Mengambil seluruh pertemuan rata (flat) dari Sheet atau fallback schedule_data.js
 */
function getAllFlatMeetings() {
  if (STATE.sheetMeetings.length > 0) return STATE.sheetMeetings;

  const list = [];
  (ACADEMIC_DATA.jadwal || []).forEach(mk => {
    const jamMulai = normalizeTime(mk.jam_mulai);
    const jamSelesai = normalizeTime(mk.jam_selesai);
    (mk.pertemuan || []).forEach(p => {
      if (!p.tanggal) return;
      const dosenNama = p.dosen_pengajar || mk.dosen_pengajar_aktif || mk.tim_pengajar?.[0]?.nama || '';
      list.push({
        tanggal: p.tanggal,
        jam_mulai: normalizeTime(p.jam_mulai || jamMulai),
        jam_selesai: normalizeTime(p.jam_selesai || jamSelesai),
        mata_kuliah: mk.mata_kuliah,
        dosen: dosenNama,
        no_hp: resolveLecturerPhone(dosenNama, p.no_hp, mk.tim_pengajar),
        metode: p.metode || 'Offline',
        lokasi_link: p.lokasi_link || '',
        status: normalizeStatus(p.status || 'Menunggu'),
        catatan: p.catatan || (p.tugas && p.tugas !== '-' ? `Tugas: ${p.tugas}` : ''),
        pertemuan_ke: p.sesi || null,
        topik: p.topik || ''
      });
    });
  });
  return list;
}

function resolveLecturerPhone(dosenNama, directPhone, timPengajar = []) {
  const direct = normalizePhone(directPhone);
  if (direct) return direct;
  if (!dosenNama) return '';

  const pools = [
    ...STATE.sheetLecturers,
    ...(timPengajar || []),
    ...(ACADEMIC_DATA.daftar_dosen || [])
  ];
  const found = pools.find(d => isSameLecturer(dosenNama, d.nama));
  return normalizePhone(found?.no_hp || '');
}

function getMeetingsForDate(dateISO) {
  return getAllFlatMeetings()
    .filter(m => m.tanggal === dateISO)
    .sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
}

function getNextScheduledDate(fromISO) {
  const dates = Array.from(
    new Set(
      getAllFlatMeetings()
        .map(m => m.tanggal)
        .filter(t => t >= fromISO)
    )
  ).sort();
  return dates[0] || null;
}

// ============================================================================
// NAVIGATION
// ============================================================================
window.switchMainTab = function (tabKey) {
  STATE.activeTab = tabKey;

  document.querySelectorAll('.main-tab-btn, .mobile-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabKey);
  });

  const panels = {
    jadwal: 'tabJadwal',
    tugas: 'tabTugas',
    dosen: 'tabDosen',
    ketua: 'tabKetua'
  };

  Object.entries(panels).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) el.style.display = key === tabKey ? 'block' : 'none';
  });

  if (tabKey === 'ketua') renderKetuaPanel();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.selectScheduleDay = function (dayKey) {
  STATE.selectedDay = dayKey;
  renderScheduleSection();
};

// ============================================================================
// MASTER RENDER
// ============================================================================
function renderAll() {
  updateLocationLabels();
  renderHeroSpotlight();
  renderScheduleSection();
  renderWeekPatternStrip();
  renderTasksSection();
  renderLecturersSection();
  renderKetuaPanel();
  populateCourseSelects();
}

function updateLocationLabels() {
  const room = ACADEMIC_DATA.default_ruangan || 'G1.103';
  const zoom = ACADEMIC_DATA.default_zoom || {};
  const zoomLink = zoom.link || 'https://meet.google.com/zgx-yozw-boh';
  const platform = getPlatformName(zoomLink);

  const heroTag = document.getElementById('heroLocationTag');
  if (heroTag) heroTag.textContent = `Ruang ${room} · ${platform}`;
  const stripTag = document.getElementById('weekStripRoomInfo');
  if (stripTag) stripTag.textContent = `Ruang ${room}`;
  const infoRoom = document.getElementById('infoCurrentRoom');
  if (infoRoom) infoRoom.textContent = `Ruang ${room} (Lantai 1)`;

  // Sinkron juga ke Tab Dosen & Info
  const infoPlatform = document.getElementById('infoOnlinePlatform');
  if (infoPlatform) infoPlatform.textContent = `${platform} (Kuliah Daring)`;
  const infoLink = document.getElementById('infoOnlineLink');
  if (infoLink) infoLink.textContent = zoomLink;
  const infoOpenBtn = document.getElementById('infoOnlineOpenBtn');
  if (infoOpenBtn) {
    infoOpenBtn.href = zoomLink;
    infoOpenBtn.innerHTML = `${UI_ICONS.external}<span>Buka ${esc(platform)}</span>`;
  }
  const infoMeta = document.getElementById('infoOnlineMeta');
  if (infoMeta) {
    const parts = [];
    if (platform !== 'Google Meet' && zoom.meeting_id && zoom.meeting_id !== '-') {
      parts.push(`ID: ${zoom.meeting_id}`);
    }
    if (platform !== 'Google Meet' && zoom.passcode && zoom.passcode !== '-') {
      parts.push(`Passcode: ${zoom.passcode}`);
    }
    if (parts.length > 0) {
      infoMeta.textContent = parts.join(' · ');
      infoMeta.style.display = 'block';
    } else {
      infoMeta.style.display = 'none';
    }
  }
}

// ============================================================================
// 1. HERO SPOTLIGHT
// ============================================================================
function renderHeroSpotlight() {
  const el = document.getElementById('todaySpotlight');
  if (!el) return;

  const { dateISO } = getNowWitaParts();
  const todayMeetings = getMeetingsForDate(dateISO).filter(m => m.status !== 'Libur');
  const nextDate = todayMeetings.length > 0 ? dateISO : getNextScheduledDate(dateISO);
  const targetMeetings = todayMeetings.length > 0
    ? todayMeetings
    : (nextDate ? getMeetingsForDate(nextDate).filter(m => m.status !== 'Libur') : []);

  const isToday = todayMeetings.length > 0;
  const defaultZoom = ACADEMIC_DATA.default_zoom || {};
  const defaultZoomLink = defaultZoom.link || 'https://meet.google.com/zgx-yozw-boh';
  const room = ACADEMIC_DATA.default_ruangan || 'G1.103';

  if (targetMeetings.length > 0) {
    const first = targetMeetings[0];
    const isOnline = first.metode.toLowerCase() === 'online';
    const customLoc = String(first.lokasi_link || '').trim();
    const customIsUrl = /^https?:\/\//i.test(customLoc);
    const activeLink = customIsUrl ? customLoc : defaultZoomLink;
    const activeRoom = !customIsUrl && customLoc ? customLoc : room;
    const platform = getPlatformName(activeLink);

    const zoomCreds = [];
    if (isOnline && !customIsUrl && platform !== 'Google Meet') {
      if (defaultZoom.meeting_id && defaultZoom.meeting_id !== '-') zoomCreds.push(`ID ${defaultZoom.meeting_id}`);
      if (defaultZoom.passcode && defaultZoom.passcode !== '-') zoomCreds.push(`Pass ${defaultZoom.passcode}`);
    }

    el.className = `status-spotlight ${isOnline ? 'online' : 'offline'}`;
    el.innerHTML = `
      <div class="status-label">${isToday ? 'Perkuliahan Hari Ini' : `Jadwal Terdekat · ${esc(formatFullDateID(nextDate))}`}</div>
      <div class="status-title">${isOnline ? `Kuliah Daring · ${esc(platform)}` : `Tatap Muka · Ruang ${esc(activeRoom)}`}</div>
      <div class="status-detail">${targetMeetings.length} sesi mulai pukul ${esc(first.jam_mulai)} WITA${zoomCreds.length ? ` · ${esc(zoomCreds.join(' · '))}` : ''}</div>
      ${isOnline
        ? `<a href="${esc(activeLink)}" target="_blank" class="btn btn-sm btn-primary">${UI_ICONS.external}<span>Buka ${esc(platform)}</span></a>`
        : `<span class="status-location-note">${UI_ICONS.pin}<span>Gedung Pascasarjana FISIP ULM</span></span>`}
    `;
  } else {
    el.className = 'status-spotlight';
    el.innerHTML = `
      <div class="status-label">Status Perkuliahan</div>
      <div class="status-title">Belum Ada Jadwal Terdekat</div>
      <div class="status-detail">Perkuliahan rutin berlangsung setiap Jum'at dan Sabtu.</div>
    `;
  }

  // Banner Tugas Aktif di Hero
  const pendingCount = STATE.tasks.filter(t => !t.completed).length;
  const banner = document.getElementById('heroTaskBanner');
  if (banner) {
    if (pendingCount > 0) {
      banner.style.display = 'flex';
      banner.innerHTML = `
        <span>Terdapat <strong>${pendingCount} tugas aktif</strong> yang perlu diselesaikan.</span>
        <button type="button" class="btn btn-sm btn-warning" onclick="switchMainTab('tugas')">Lihat Papan Tugas &rarr;</button>
      `;
    } else {
      banner.style.display = 'none';
    }
  }

  // Update Badge Tugas
  ['desktopTaskBadge', 'mobileTaskBadge'].forEach(id => {
    const badge = document.getElementById(id);
    if (!badge) return;
    badge.textContent = String(pendingCount);
    badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
  });
}

// ============================================================================
// 2. TAB JADWAL (JUM'AT / SABTU + KULIAH PENGGANTI + STRIP POLA PEKAN)
// ============================================================================
function renderScheduleSection() {
  const { dateISO } = getNowWitaParts();
  const query = (document.getElementById('searchSchedule')?.value || '').trim().toLowerCase();

  // Hitung matkul per hari (Jum'at vs Sabtu)
  const jumatCourses = ACADEMIC_DATA.jadwal.filter(m => m.hari.toLowerCase().includes('jum'));
  const sabtuCourses = ACADEMIC_DATA.jadwal.filter(m => m.hari.toLowerCase().includes('sab'));

  const cJum = document.getElementById('countJumat');
  const cSab = document.getElementById('countSabtu');
  if (cJum) cJum.textContent = String(jumatCourses.length);
  if (cSab) cSab.textContent = String(sabtuCourses.length);

  document.querySelectorAll('.schedule-toolbar .day-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.day === STATE.selectedDay);
  });

  // Deteksi kuliah pengganti di luar Jum'at & Sabtu yang akan datang (dari Google Sheet)
  const extraBanner = document.getElementById('extraClassesBanner');
  if (extraBanner) {
    const extraMeetings = getAllFlatMeetings().filter(m => {
      if (m.tanggal < dateISO || m.status === 'Libur') return false;
      const d = getDayNameFromISO(m.tanggal);
      return d !== "Jum'at" && d !== 'Sabtu';
    });
    if (extraMeetings.length > 0) {
      extraBanner.style.display = 'block';
      extraBanner.innerHTML = `
        <strong style="display:block; margin-bottom:4px;">Kuliah Pengganti / Hari Lain Terjadwal</strong>
        ${extraMeetings
          .slice(0, 3)
          .map(
            m =>
              `<div style="font-size:0.81rem; margin-top:3px;">&bull; <strong>${esc(m.mata_kuliah)}</strong> — ${esc(formatFullDateID(m.tanggal))} (${esc(m.jam_mulai)}–${esc(m.jam_selesai)} WITA · ${esc(m.metode)})</div>`
          )
          .join('')}
      `;
    } else {
      extraBanner.style.display = 'none';
    }
  }

  let list = STATE.selectedDay === 'jumat' ? [...jumatCourses] : [...sabtuCourses];
  if (query) {
    list = ACADEMIC_DATA.jadwal.filter(
      item =>
        item.mata_kuliah.toLowerCase().includes(query) ||
        (item.tim_pengajar || []).some(d => d.nama.toLowerCase().includes(query)) ||
        String(item.dosen_pengajar_aktif || '').toLowerCase().includes(query)
    );
  }

  list.sort((a, b) => normalizeTime(a.jam_mulai).localeCompare(normalizeTime(b.jam_mulai)));

  const grid = document.getElementById('scheduleGrid');
  if (!grid) return;

  if (list.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">Tidak ditemukan mata kuliah yang sesuai.</div>`;
    return;
  }

  const defaultZoomLink = ACADEMIC_DATA.default_zoom?.link || 'https://meet.google.com/zgx-yozw-boh';
  const defaultRoom = ACADEMIC_DATA.default_ruangan || 'G1.103';

  grid.innerHTML = list
    .map(item => {
      const activeMeeting =
        (item.pertemuan || []).find(p => p.tanggal === dateISO) ||
        (item.pertemuan || []).find(p => p.tanggal >= dateISO) ||
        (item.pertemuan || [])[(item.pertemuan || []).length - 1];

      const isToday = activeMeeting && activeMeeting.tanggal === dateISO;
      const status = activeMeeting ? normalizeStatus(activeMeeting.status) : 'Menunggu';
      const isOnline = activeMeeting
        ? String(activeMeeting.metode || '').toLowerCase() === 'online'
        : false;

      const customLoc = String(activeMeeting?.lokasi_link || '').trim();
      const customIsUrl = /^https?:\/\//i.test(customLoc);
      const meetingLink = customIsUrl ? customLoc : defaultZoomLink;
      const roomName = !customIsUrl && customLoc ? customLoc : defaultRoom;
      const platform = getPlatformName(meetingLink);
      const zoomCreds = [];
      if (isOnline && !customIsUrl && platform !== 'Google Meet') {
        const dz = ACADEMIC_DATA.default_zoom || {};
        if (dz.meeting_id && dz.meeting_id !== '-') zoomCreds.push(`ID: ${dz.meeting_id}`);
        if (dz.passcode && dz.passcode !== '-') zoomCreds.push(`Passcode: ${dz.passcode}`);
      }

      const jamMulai = normalizeTime(activeMeeting?.jam_mulai || item.jam_mulai);
      const jamSelesai = normalizeTime(activeMeeting?.jam_selesai || item.jam_selesai);
      const dosen =
        activeMeeting?.dosen_pengajar ||
        item.dosen_pengajar_aktif ||
        item.tim_pengajar?.[0]?.nama ||
        '-';

      return `
        <article class="schedule-card ${status === 'Libur' ? 'is-libur' : ''}">
          <div class="agenda-time-col">
            <div class="time-badge">${esc(jamMulai)} – ${esc(jamSelesai)}<span class="time-tz">WITA</span></div>
            ${isOnline
              ? `<span class="badge badge-online"><span class="status-dot"></span>Online · ${esc(platform)}</span>`
              : `<span class="badge badge-offline"><span class="status-dot"></span>Offline · ${esc(roomName)}</span>`}
          </div>

          <div class="agenda-body-col">
            <div class="agenda-header-meta">
              ${renderStatusBadgeHtml(status)}
              ${activeMeeting ? `<span class="meta-label" style="min-width:0;">${isToday ? 'Hari Ini' : esc(formatFullDateID(activeMeeting.tanggal))}${activeMeeting.sesi ? ` · Pertemuan ${esc(activeMeeting.sesi)}` : ''}</span>` : ''}
            </div>

            <h3 class="card-title">${esc(item.mata_kuliah)}</h3>

            <div class="card-meta">
              <div class="card-meta-row">
                <span class="meta-label">Dosen</span>
                <strong>${esc(dosen)}</strong>
              </div>
              ${activeMeeting?.topik ? `
              <div class="card-meta-row">
                <span class="meta-label">Topik</span>
                <span>${esc(activeMeeting.topik)}</span>
              </div>` : ''}
              ${zoomCreds.length ? `
              <div class="card-meta-row">
                <span class="meta-label">Akses</span>
                <span class="mono-inline">${esc(zoomCreds.join(' · '))}</span>
              </div>` : ''}
            </div>

            ${activeMeeting?.catatan ? `<div class="card-note-box"><strong>Catatan:</strong> ${esc(activeMeeting.catatan)}</div>` : ''}
          </div>

          <div class="card-footer">
            ${status !== 'Libur' && isOnline
              ? `<a href="${esc(meetingLink)}" target="_blank" class="btn btn-sm btn-primary">${UI_ICONS.external}<span>Buka ${esc(platform)}</span></a>`
              : `<button type="button" class="btn btn-sm btn-ghost" onclick="showToast('Ruang ${esc(roomName)} — Gedung Pascasarjana FISIP ULM')">${UI_ICONS.pin}<span>Ruang ${esc(roomName)}</span></button>`}
            <button type="button" class="btn btn-sm btn-ghost" onclick="openSyllabusModal('${esc(item.id)}')">${UI_ICONS.book}<span>16 Pertemuan</span></button>
          </div>
        </article>
      `;
    })
    .join('');
}

/**
 * Strip Pola Pekan Ringkas (pengganti kalender 4 bulan yang panjang)
 */
function renderWeekPatternStrip() {
  const grid = document.getElementById('weekStripGrid');
  if (!grid) return;

  const { dateISO } = getNowWitaParts();
  const meetings = getAllFlatMeetings();

  // Kelompokkan per tanggal unik lalu ambil pekan (Jum'at-Sabtu terdekat)
  const byWeek = new Map();
  meetings.forEach(m => {
    if (!m.tanggal) return;
    const sesiKey = m.pertemuan_ke ? `Pekan ${m.pertemuan_ke}` : m.tanggal.slice(0, 7);
    if (!byWeek.has(sesiKey)) {
      byWeek.set(sesiKey, { label: sesiKey, dates: new Set(), metode: m.metode });
    }
    byWeek.get(sesiKey).dates.add(m.tanggal);
  });

  const weeks = Array.from(byWeek.values())
    .map(w => {
      const sorted = Array.from(w.dates).sort();
      return {
        label: w.label,
        start: sorted[0],
        end: sorted[sorted.length - 1],
        metode: w.metode
      };
    })
    .sort((a, b) => a.start.localeCompare(b.start));

  // Ambil 4 pekan terdekat mulai dari pekan berjalan
  const startIdx = Math.max(
    0,
    weeks.findIndex(w => w.end >= dateISO)
  );
  const visible = weeks.slice(startIdx, startIdx + 4);

  if (visible.length === 0) {
    grid.innerHTML = `<div class="week-chip">Jadwal semester telah selesai.</div>`;
    return;
  }

  grid.innerHTML = visible
    .map((w, idx) => {
      const isOnline = String(w.metode || '').toLowerCase() === 'online';
      const dateRange =
        w.start === w.end
          ? formatShortDateID(w.start)
          : `${formatShortDateID(w.start)} – ${formatShortDateID(w.end)}`;
      return `
        <div class="week-chip ${idx === 0 ? 'current' : ''}">
          <div class="week-chip-top">
            <span>${esc(w.label)}${idx === 0 ? ' · Terdekat' : ''}</span>
            <span class="badge ${isOnline ? 'badge-online' : 'badge-offline'}" style="padding:1px 7px;">
              <span class="status-dot"></span>${isOnline ? 'Online' : 'Offline'}
            </span>
          </div>
          <div class="week-chip-date">${esc(dateRange)}</div>
        </div>
      `;
    })
    .join('');
}

// ============================================================================
// 3. TAB TUGAS
// ============================================================================
window.setTaskFilter = function (filter) {
  STATE.taskFilter = filter;
  document.querySelectorAll('.filter-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tfilter === filter);
  });
  renderTasksSection();
};

function renderTasksSection() {
  const listEl = document.getElementById('tasksList');
  if (!listEl) return;

  let filtered = [...STATE.tasks];
  if (STATE.taskFilter === 'active') filtered = filtered.filter(t => !t.completed);
  else if (STATE.taskFilter === 'completed') filtered = filtered.filter(t => t.completed);

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Belum ada tugas pada kategori ini.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(t => `
      <div class="task-card ${t.completed ? 'completed' : ''}">
        <div class="task-card-top">
          <div>
            <div class="task-course-kicker">${esc(t.matkul || 'Tugas Umum')}</div>
            <div class="task-title">${esc(t.title)}</div>
          </div>
          <span class="badge ${t.completed ? 'badge-fix' : 'badge-berubah'}">
            <span class="status-dot"></span>
            ${t.completed ? 'Selesai' : esc(t.deadline || 'Tanpa tenggat')}
          </span>
        </div>

        ${t.notes ? `<div class="task-notes">${esc(t.notes)}</div>` : ''}

        <div class="task-footer">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${t.driveUrl ? `<a href="${esc(t.driveUrl)}" target="_blank" class="btn btn-sm btn-primary">${UI_ICONS.external}<span>Buka Google Drive</span></a>` : ''}
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-ghost" onclick="toggleTaskDone('${esc(t.id)}')">
              ${t.completed ? 'Buka Kembali' : `${UI_ICONS.check}<span>Tandai Selesai</span>`}
            </button>
            <button type="button" class="btn btn-sm btn-ghost" onclick="openTaskModal('${esc(t.id)}')" title="Ubah tugas" aria-label="Ubah tugas">${UI_ICONS.edit}</button>
            <button type="button" class="btn btn-sm btn-danger" onclick="deleteTask('${esc(t.id)}')" title="Hapus tugas" aria-label="Hapus tugas">${UI_ICONS.trash}</button>
          </div>
        </div>
      </div>
    `)
    .join('');
}

window.openTaskModal = function (taskId = null) {
  const existing = taskId ? STATE.tasks.find(t => t.id === taskId) : null;
  document.getElementById('taskModalTitle').textContent = existing ? 'Ubah Catatan Tugas' : 'Tambah Catatan Tugas';
  document.getElementById('inputTaskId').value = existing ? existing.id : '';
  document.getElementById('inputTaskMatkul').value = existing ? existing.matkul : (ACADEMIC_DATA.jadwal[0]?.mata_kuliah || 'Tugas Umum');
  document.getElementById('inputTaskTitle').value = existing ? existing.title : '';
  document.getElementById('inputTaskDeadline').value = existing ? existing.deadline : '';
  document.getElementById('inputTaskDriveUrl').value = existing ? existing.driveUrl : '';
  document.getElementById('inputTaskNotes').value = existing ? existing.notes : '';
  document.getElementById('taskModalOverlay').classList.add('active');
};

window.saveTaskFromModal = async function () {
  const id = document.getElementById('inputTaskId').value.trim();
  const title = document.getElementById('inputTaskTitle').value.trim();
  if (!title) {
    showToast('Judul tugas wajib diisi.');
    return;
  }

  const payload = {
    id: id || 'task-' + Date.now(),
    matkul: document.getElementById('inputTaskMatkul').value,
    title,
    deadline: document.getElementById('inputTaskDeadline').value.trim(),
    pekan: 'current',
    driveUrl: document.getElementById('inputTaskDriveUrl').value.trim(),
    notes: document.getElementById('inputTaskNotes').value.trim(),
    completed: id ? Boolean(STATE.tasks.find(t => t.id === id)?.completed) : false,
    createdAt: new Date().toISOString()
  };

  if (id) {
    const idx = STATE.tasks.findIndex(t => t.id === id);
    if (idx >= 0) STATE.tasks[idx] = payload;
  } else {
    STATE.tasks.unshift(payload);
  }

  saveLocalTasks();
  closeModal('taskModalOverlay');
  renderHeroSpotlight();
  renderTasksSection();
  await pushToGoogleSheet({ type: 'tasks', tasks: STATE.tasks }, 'Tugas tersimpan ke Google Sheet.');
};

window.toggleTaskDone = async function (taskId) {
  const task = STATE.tasks.find(t => t.id === taskId);
  if (!task) return;
  task.completed = !task.completed;
  saveLocalTasks();
  renderHeroSpotlight();
  renderTasksSection();
  await pushToGoogleSheet({ type: 'tasks', tasks: STATE.tasks }, 'Status tugas diperbarui.');
};

window.deleteTask = async function (taskId) {
  if (!confirm('Hapus catatan tugas ini?')) return;
  STATE.tasks = STATE.tasks.filter(t => t.id !== taskId);
  saveLocalTasks();
  renderHeroSpotlight();
  renderTasksSection();
  await pushToGoogleSheet({ type: 'tasks', tasks: STATE.tasks }, 'Tugas dihapus dari Google Sheet.');
};

window.shareTasksToWAG = function () {
  const active = STATE.tasks.filter(t => !t.completed);
  if (active.length === 0) {
    showToast('Tidak ada tugas aktif untuk dibagikan.');
    return;
  }
  let text = `📝 *REKAP TUGAS AKTIF MIKOM 2026*\n━━━━━━━━━━━━━━━━━━━━\n\n`;
  active.forEach((t, i) => {
    text += `${i + 1}. *${t.matkul}*\n📌 ${t.title}\n`;
    if (t.deadline) text += `⏰ Deadline: ${t.deadline}\n`;
    if (t.driveUrl) text += `📁 Drive: ${t.driveUrl}\n`;
    text += `\n`;
  });
  text += `— *${KETUA_KELAS.nama}* (${KETUA_KELAS.peran})`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
};

// ============================================================================
// 4. TAB DOSEN & INFO
// ============================================================================
function renderLecturersSection() {
  const grid = document.getElementById('lecturerGrid');
  if (!grid) return;

  const list = (ACADEMIC_DATA.daftar_dosen || []).filter(
    d => !d.nama.toLowerCase().includes('samsul') && !d.nama.toLowerCase().includes('masrina')
  );

  grid.innerHTML = list
    .map(d => {
      const phone = resolveLecturerPhone(d.nama, d.no_hp);
      const greeting = `Assalamu'alaikum Warahmatullahi Wabarakatuh, Bapak/Ibu ${d.nama}. Saya mahasiswa MIKOM FISIP ULM Angkatan 2026 izin menghubungi terkait perkuliahan. Terima kasih. 🙏`;
      return `
        <div class="lecturer-card">
          <div>
            <h4>${esc(d.nama)}</h4>
            <p>${esc((d.matkul || []).join(' · '))}</p>
          </div>
          ${phone
            ? `<a href="https://wa.me/${phone}?text=${encodeURIComponent(greeting)}" target="_blank" class="btn btn-sm btn-ghost">${UI_ICONS.message}<span>WhatsApp</span></a>`
            : `<span class="badge badge-menunggu"><span class="status-dot"></span>Belum tersedia</span>`}
        </div>
      `;
    })
    .join('');
}

// ============================================================================
// 5. TAB PANEL KETUA KELAS (SAMSUL AZIZ)
// ============================================================================
window.setKetuaTargetMode = function (mode) {
  STATE.ketuaMode = mode;
  document.querySelectorAll('[data-kmode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.kmode === mode);
  });
  renderKetuaPanel();
};

function getKetuaTargetSchedule() {
  const { dateISO } = getNowWitaParts();
  let targetDate = STATE.ketuaMode === 'tomorrow' ? addDaysISO(dateISO, 1) : dateISO;
  let meetings = getMeetingsForDate(targetDate);

  // Jika mode "Hari Ini / Terdekat" dan hari ini kosong, otomatis ambil tanggal kuliah terdekat berikutnya
  if (STATE.ketuaMode === 'today' && meetings.length === 0) {
    const nearest = getNextScheduledDate(dateISO);
    if (nearest) {
      targetDate = nearest;
      meetings = getMeetingsForDate(nearest);
    }
  }
  return { targetDate, meetings };
}

function buildLecturerWaUrl(meeting, targetDate) {
  const phone = resolveLecturerPhone(meeting.dosen, meeting.no_hp);
  if (!phone) return null;

  const dayName = getDayNameFromISO(targetDate);
  const waktuLabel = getTimeOfDayLabel(meeting.jam_mulai);
  const hariWaktu = waktuLabel ? `${dayName} ${waktuLabel}` : dayName;
  const isOnline = meeting.metode.toLowerCase() === 'online';
  const room =
    meeting.lokasi_link && !/^https?:\/\//i.test(meeting.lokasi_link)
      ? meeting.lokasi_link
      : ACADEMIC_DATA.default_ruangan || 'G1.103';
  const metodeDesc = isOnline
    ? 'secara Online (Daring)'
    : `secara Offline (Tatap Muka di Ruang ${room})`;

  const text =
    `Assalamu'alaikum Warahmatullahi Wabarakatuh,\n` +
    `Selamat sore Bapak/Ibu ${meeting.dosen || 'Dosen Pengampu'} 🙏\n\n` +
    `Saya *${KETUA_KELAS.nama}* (${KETUA_KELAS.peran}), mohon izin mengonfirmasi jadwal perkuliahan Magister Ilmu Komunikasi (MIKOM) FISIP ULM untuk ${STATE.ketuaMode === 'tomorrow' ? 'besok ' : ''}hari *${hariWaktu}* (${formatFullDateID(targetDate)}):\n` +
    `📚 Mata Kuliah: *${meeting.mata_kuliah}*\n` +
    `⏰ Waktu: *${meeting.jam_mulai} - ${meeting.jam_selesai} WITA*\n` +
    `📍 Metode: ${metodeDesc}\n\n` +
    `Apakah perkuliahan dapat dilaksanakan sesuai jadwal tersebut, atau ada penyesuaian dari Bapak/Ibu?\n` +
    `Terima kasih banyak Bapak/Ibu. 🙏`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function generateWagText(targetDate, meetings) {
  const defaultZoom = ACADEMIC_DATA.default_zoom || {};
  const defaultRoom = ACADEMIC_DATA.default_ruangan || 'G1.103';
  const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];

  let msg = `📢 *JADWAL KULIAH MIKOM FISIP ULM* 📢\n`;
  msg += `🎓 Angkatan 2026 · Semester Ganjil 2026/2027\n`;
  msg += `🗓️ *Hari/Tgl:* ${formatFullDateID(targetDate)}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

  if (!meetings || meetings.length === 0) {
    msg += `🎉 Tidak ada jadwal perkuliahan pada tanggal tersebut.`;
    return msg;
  }

  meetings.forEach((m, idx) => {
    const num = emojis[idx] || `${idx + 1}.`;
    const isLibur = m.status === 'Libur';
    const isOnline = m.metode.toLowerCase() === 'online';
    const customIsUrl = /^https?:\/\//i.test(m.lokasi_link || '');
    const link = customIsUrl ? m.lokasi_link : defaultZoom.link || '-';
    const room = !customIsUrl && m.lokasi_link ? m.lokasi_link : defaultRoom;
    const platform = getPlatformName(link);

    msg += `${num} *${m.mata_kuliah}*\n`;
    msg += `*Status:* ${statusTextForWA(m.status)}\n`;

    if (isLibur) {
      msg += `⏰ Jadwal Semula: ${m.jam_mulai} - ${m.jam_selesai} WITA\n`;
      if (m.dosen) msg += `👨‍🏫 Dosen: ${m.dosen}\n`;
      if (m.catatan) msg += `📝 Keterangan: ${m.catatan}\n`;
      msg += `\n`;
      return;
    }

    if (m.pertemuan_ke) msg += `📌 Pertemuan ke-${m.pertemuan_ke}\n`;
    msg += `⏰ Waktu: ${m.jam_mulai} - ${m.jam_selesai} WITA\n`;
    if (m.dosen) msg += `👨‍🏫 Dosen: ${m.dosen}\n`;
    if (m.topik) msg += `🎯 Topik: ${m.topik}\n`;

    if (isOnline) {
      msg += `📍 Metode: 🌐 *ONLINE (${platform})*\n`;
      msg += `🔗 Link: ${link}\n`;
      if (!customIsUrl && platform !== 'Google Meet' && defaultZoom.meeting_id && defaultZoom.meeting_id !== '-') {
        msg += `🔑 Meeting ID: ${defaultZoom.meeting_id}\n`;
      }
      if (!customIsUrl && platform !== 'Google Meet' && defaultZoom.passcode && defaultZoom.passcode !== '-') {
        msg += `🔐 Passcode: ${defaultZoom.passcode}\n`;
      }
    } else {
      msg += `📍 Metode: 🟢 *OFFLINE (Tatap Muka)*\n`;
      msg += `🏢 Ruangan: Ruang *${room}*\n`;
    }

    if (m.catatan) msg += `📝 Catatan: ${m.catatan}\n`;
    msg += `\n`;
  });

  if (meetings.some(m => m.status === 'Menunggu')) {
    msg += `ℹ️ _Untuk kelas berstatus menunggu konfirmasi dosen, penyesuaian (jika ada) akan segera diumumkan._\n`;
  }
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `_Semoga perkuliahan berjalan lancar & sukses!_ ✨\n\n`;
  msg += `— *${KETUA_KELAS.nama}* (${KETUA_KELAS.peran})`;

  return msg;
}

function renderKetuaPanel() {
  document.querySelectorAll('[data-kmode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.kmode === STATE.ketuaMode);
  });

  const { targetDate, meetings } = getKetuaTargetSchedule();

  const dateBanner = document.getElementById('ketuaDateBanner');
  if (dateBanner) {
    dateBanner.textContent = `Jadwal ${formatFullDateID(targetDate)} · ${meetings.length} sesi`;
  }

  const listEl = document.getElementById('ketuaLecturersList');
  if (listEl) {
    if (meetings.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Tidak ada jadwal kuliah pada ${esc(formatFullDateID(targetDate))}.</div>`;
    } else {
      listEl.innerHTML = meetings
        .map(m => {
          const waUrl = buildLecturerWaUrl(m, targetDate);
          const safeDate = esc(m.tanggal).replace(/'/g, "\\'");
          const safeMatkul = esc(m.mata_kuliah).replace(/'/g, "\\'");
          return `
            <div class="ketua-lecturer-row">
              <div class="ketua-lecturer-info">
                <strong>${esc(m.dosen || 'Dosen belum ditentukan')}</strong>
                <span>${esc(m.mata_kuliah)} · ${esc(m.jam_mulai)}–${esc(m.jam_selesai)} WITA · ${esc(m.metode)}</span>
                ${m.catatan ? `<span>Catatan: ${esc(m.catatan)}</span>` : ''}
                <div style="margin-top:6px;">${renderStatusBadgeHtml(m.status)}</div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                ${m.status !== 'Libur' && waUrl
                  ? `<a href="${waUrl}" target="_blank" class="btn btn-sm btn-green">${UI_ICONS.message}<span>WA Dosen</span></a>`
                  : ''}
                ${m.status !== 'FIX' && m.status !== 'Libur'
                  ? `<button type="button" class="btn btn-sm btn-primary" onclick="quickMarkMeetingFix('${safeDate}', '${safeMatkul}')" title="Tandai jadwal ini sudah dikonfirmasi dosen (FIX)">${UI_ICONS.check}<span>Tandai FIX</span></button>`
                  : ''}
                <button type="button" class="btn btn-sm btn-ghost" onclick="openEditScheduleModal('${safeDate}', '${safeMatkul}')">${UI_ICONS.edit}<span>Ubah</span></button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  const wagBox = document.getElementById('wagPreviewBox');
  if (wagBox) {
    wagBox.textContent = generateWagText(targetDate, meetings);
  }

  // Isi form pengaturan cepat (jangan timpa jika ketua sedang mengetik di salah satu input)
  const roomInput = document.getElementById('inputQuickRoom');
  const linkInput = document.getElementById('inputQuickLink');
  const idInput = document.getElementById('inputQuickMeetingId');
  const passInput = document.getElementById('inputQuickPasscode');
  const activeEl = document.activeElement;
  const isEditingQuickForm = [roomInput, linkInput, idInput, passInput].includes(activeEl);

  if (!isEditingQuickForm) {
    if (roomInput) roomInput.value = ACADEMIC_DATA.default_ruangan || 'G1.103';
    if (linkInput) linkInput.value = ACADEMIC_DATA.default_zoom?.link || '';
    if (idInput) idInput.value = ACADEMIC_DATA.default_zoom?.meeting_id || '';
    if (passInput) passInput.value = ACADEMIC_DATA.default_zoom?.passcode || '-';
    updateQuickPlatformUI(ACADEMIC_DATA.default_zoom?.link || '');
  }
}

function updateQuickPlatformUI(linkVal, forcedMode = null) {
  const isMeet =
    forcedMode === 'meet'
      ? true
      : forcedMode === 'zoom'
        ? false
        : getPlatformName(linkVal) === 'Google Meet';

  const badge = document.getElementById('quickPlatformBadge');
  if (badge) {
    badge.innerHTML = `<span class="status-dot"></span>${isMeet ? 'Google Meet' : 'Zoom Meeting'}`;
  }

  document.querySelectorAll('[data-qplatform]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.qplatform === (isMeet ? 'meet' : 'zoom'));
  });

  const linkInput = document.getElementById('inputQuickLink');
  const idInput = document.getElementById('inputQuickMeetingId');
  const passInput = document.getElementById('inputQuickPasscode');
  const idLabel = document.getElementById('labelQuickMeetingId');
  const passLabel = document.getElementById('labelQuickPasscode');
  const hint = document.getElementById('quickPlatformHint');

  if (isMeet) {
    if (linkInput) linkInput.placeholder = 'https://meet.google.com/xxx-xxxx-xxx';
    if (idInput) idInput.placeholder = 'xxx-xxxx-xxx (otomatis dari tautan)';
    if (passInput) passInput.placeholder = '-';
    if (idLabel) idLabel.textContent = 'Kode Google Meet (Opsional)';
    if (passLabel) passLabel.textContent = 'Passcode (Tidak perlu untuk Google Meet)';
    if (hint) {
      hint.innerHTML =
        'Mode <strong>Google Meet</strong>: cukup tempel tautan <code>https://meet.google.com/...</code> lalu klik <strong>Simpan &amp; Sinkronkan</strong>. Passcode otomatis diabaikan di pesan WA.';
    }
  } else {
    if (linkInput) linkInput.placeholder = 'https://zoom.us/j/89212345678?pwd=...';
    if (idInput) idInput.placeholder = 'Contoh: 892 1234 5678';
    if (passInput) passInput.placeholder = 'Contoh: 123456';
    if (idLabel) idLabel.textContent = 'Zoom Meeting ID';
    if (passLabel) passLabel.textContent = 'Zoom Passcode';
    if (hint) {
      hint.innerHTML =
        'Mode <strong>Zoom Meeting</strong>: tempel tautan Zoom (Meeting ID otomatis diekstrak bila ada di URL) dan isi Passcode jika diperlukan, lalu klik <strong>Simpan &amp; Sinkronkan</strong>.';
    }
  }
}

window.selectQuickPlatform = function (mode) {
  const linkInput = document.getElementById('inputQuickLink');
  const idInput = document.getElementById('inputQuickMeetingId');
  const passInput = document.getElementById('inputQuickPasscode');

  if (mode === 'zoom') {
    if (linkInput && linkInput.value.toLowerCase().includes('meet.google.com')) {
      linkInput.value = '';
    }
    if (idInput && looksLikeMeetCode(idInput.value)) {
      idInput.value = '';
    }
    if (passInput && passInput.value.trim() === '-') {
      passInput.value = '';
    }
    updateQuickPlatformUI('', 'zoom');
    linkInput?.focus();
  } else {
    if (linkInput && !linkInput.value.toLowerCase().includes('meet.google.com') && linkInput.value.trim() !== '') {
      linkInput.value = '';
    }
    if (idInput && !looksLikeMeetCode(idInput.value)) {
      idInput.value = '';
    }
    if (passInput) passInput.value = '-';
    updateQuickPlatformUI('https://meet.google.com/', 'meet');
    linkInput?.focus();
  }
};

window.onQuickLinkInput = function () {
  const linkInput = document.getElementById('inputQuickLink');
  const idInput = document.getElementById('inputQuickMeetingId');
  const passInput = document.getElementById('inputQuickPasscode');
  const raw = String(linkInput?.value || '').trim();

  updateQuickPlatformUI(raw);

  const extractedId = extractMeetingIdFromUrl(raw);
  const isMeet = raw.toLowerCase().includes('meet.google.com');
  const isZoom = raw.toLowerCase().includes('zoom.us') || raw.toLowerCase().includes('zoom.com');

  if (isMeet) {
    if (idInput && extractedId) idInput.value = extractedId;
    if (passInput) passInput.value = '-';
  } else if (isZoom) {
    if (idInput) {
      if (extractedId) {
        idInput.value = extractedId;
      } else if (looksLikeMeetCode(idInput.value)) {
        idInput.value = '';
      }
    }
    if (passInput && passInput.value.trim() === '-') {
      passInput.value = '';
    }
  }
};

window.testQuickLink = function () {
  const raw = document.getElementById('inputQuickLink')?.value || '';
  const url = normalizeMeetingUrl(raw);
  if (!url) {
    showToast('Masukkan tautan Google Meet atau Zoom terlebih dahulu.');
    return;
  }
  window.open(url, '_blank', 'noopener');
};

window.copyWagAnnouncement = function () {
  const text = document.getElementById('wagPreviewBox')?.textContent || '';
  copyText(text, 'Pengumuman WAG disalin ke clipboard.');
};

window.sendWagAnnouncement = function () {
  const text = document.getElementById('wagPreviewBox')?.textContent || '';
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
};

window.saveQuickSettings = async function () {
  const roomEl = document.getElementById('inputQuickRoom');
  const linkEl = document.getElementById('inputQuickLink');
  const idEl = document.getElementById('inputQuickMeetingId');
  const passEl = document.getElementById('inputQuickPasscode');
  const saveBtn = document.getElementById('btnSaveQuickSettings');
  const syncInfo = document.getElementById('quickSyncInfo');

  const default_ruangan = (roomEl?.value || '').trim() || 'G1.103';
  const zoom_link = normalizeMeetingUrl(linkEl?.value || '');
  if (!zoom_link) {
    showToast('Tautan Google Meet / Zoom tidak boleh kosong.');
    linkEl?.focus();
    return;
  }

  const platform = getPlatformName(zoom_link);
  const isMeet = platform === 'Google Meet';
  const extractedId = extractMeetingIdFromUrl(zoom_link);

  let zoom_meeting_id = (idEl?.value || '').trim();
  if (isMeet) {
    zoom_meeting_id = extractedId || zoom_meeting_id || '-';
  } else {
    // Jika baru pindah dari Google Meet ke Zoom tapi lupa hapus kode Meet lama (xxx-xxxx-xxx)
    if (!zoom_meeting_id || looksLikeMeetCode(zoom_meeting_id)) {
      zoom_meeting_id = extractedId || '-';
    }
  }
  const zoom_passcode = isMeet ? '-' : ((passEl?.value || '').trim() || '-');

  if (linkEl) linkEl.value = zoom_link;
  if (idEl) idEl.value = zoom_meeting_id;
  if (passEl) passEl.value = zoom_passcode;

  ACADEMIC_DATA.default_ruangan = default_ruangan;
  ACADEMIC_DATA.default_zoom = {
    topik: `${platform} MIKOM FISIP ULM`,
    link: zoom_link,
    meeting_id: zoom_meeting_id,
    passcode: zoom_passcode
  };
  localStorage.setItem('sijadwal_custom_ruangan', default_ruangan);
  localStorage.setItem('sijadwal_custom_zoom', JSON.stringify(ACADEMIC_DATA.default_zoom));

  updateQuickPlatformUI(zoom_link);
  renderAll();

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
  }
  if (syncInfo) syncInfo.textContent = 'Mengirim ke Google Sheet...';

  const sentOk = await pushToGoogleSheet(
    {
      type: 'settings',
      settings: { default_ruangan, zoom_link, zoom_meeting_id, zoom_passcode }
    },
    null
  );

  // Verifikasi baca balik dari Google Sheet agar benar-benar dipastikan tersinkron ke Cloud & Bot WA
  let verified = false;
  if (sentOk) {
    try {
      await new Promise(resolve => setTimeout(resolve, 1200));
      const res = await fetch(`${GSHEET_API_URL}?_t=${Date.now()}`, { method: 'GET', cache: 'no-store' });
      if (res.ok) {
        const remote = await res.json();
        const remoteLink = normalizeMeetingUrl(remote?.settings?.zoom_link || remote?.default_zoom?.link || '');
        const remoteRoom = String(remote?.settings?.default_ruangan || remote?.default_ruangan || '').trim();
        verified = remoteLink === zoom_link && remoteRoom === default_ruangan;
      }
    } catch (e) {
      console.warn('Verifikasi sinkronisasi settings gagal:', e);
    }
  }

  if (saveBtn) {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Simpan & Sinkronkan';
  }

  if (verified) {
    setSyncStatus('Tersinkron Sheet', false);
    if (syncInfo) syncInfo.textContent = `Tersinkron ke Google Sheet & Bot WA (${platform})`;
    showToast(`${platform} & Ruang ${default_ruangan} tersinkron ke Google Sheet & Bot WA.`);
  } else if (sentOk) {
    if (syncInfo) syncInfo.textContent = 'Terkirim ke cloud — klik status sinkronisasi di atas untuk cek ulang.';
    showToast(`Perubahan dikirim ke Google Sheet (${platform}).`);
  } else {
    if (syncInfo) syncInfo.textContent = 'Tersimpan lokal (offline), belum tersinkron ke Google Sheet.';
  }
};

// ============================================================================
// EDIT JADWAL & 1-KLIK FIX LANGSUNG DI WEB PANEL KETUA
// ============================================================================
function ensureSheetMeetingsSeeded() {
  if (STATE.sheetMeetings.length === 0) {
    STATE.sheetMeetings = getAllFlatMeetings().map(m => ({ ...m }));
  }
}

window.quickMarkMeetingFix = async function (tanggal, matkul) {
  ensureSheetMeetingsSeeded();
  const target = STATE.sheetMeetings.find(
    m => m.tanggal === tanggal && m.mata_kuliah === matkul
  );
  if (!target) return;

  target.status = 'FIX';
  mergeSheetMeetingsIntoAcademicData(STATE.sheetMeetings);
  renderAll();
  await pushToGoogleSheet(
    {
      type: 'jadwal_update',
      originalTanggal: tanggal,
      originalMatkul: matkul,
      item: target
    },
    `${matkul} ditandai FIX & tersimpan ke Google Sheet.`
  );
};

window.openEditScheduleModal = function (tanggal = null, matkul = null) {
  ensureSheetMeetingsSeeded();
  const existing =
    tanggal && matkul
      ? STATE.sheetMeetings.find(m => m.tanggal === tanggal && m.mata_kuliah === matkul)
      : null;

  const { dateISO } = getNowWitaParts();
  document.getElementById('editScheduleModalTitle').textContent = existing
    ? 'Ubah Jadwal Pertemuan'
    : 'Tambah Sesi / Kuliah Pengganti';

  document.getElementById('editSchedOrigTanggal').value = existing ? existing.tanggal : '';
  document.getElementById('editSchedOrigMatkul').value = existing ? existing.mata_kuliah : '';
  document.getElementById('editSchedPertemuanKe').value = existing?.pertemuan_ke || '';
  document.getElementById('editSchedTopik').value = existing?.topik || '';

  document.getElementById('editSchedMatkul').value = existing
    ? existing.mata_kuliah
    : (ACADEMIC_DATA.jadwal[0]?.mata_kuliah || '');
  document.getElementById('editSchedTanggal').value = existing ? existing.tanggal : dateISO;
  document.getElementById('editSchedStatus').value = existing ? existing.status : 'Berubah';
  document.getElementById('editSchedJamMulai').value = existing ? existing.jam_mulai : '14.00';
  document.getElementById('editSchedJamSelesai').value = existing ? existing.jam_selesai : '16.30';
  document.getElementById('editSchedMetode').value = existing ? existing.metode : 'Offline';
  document.getElementById('editSchedLokasi').value = existing ? existing.lokasi_link : '';
  document.getElementById('editSchedCatatan').value = existing ? existing.catatan : '';

  renderEditScheduleDosenPicker(existing ? existing.dosen : '');
  document.getElementById('editScheduleModalOverlay').classList.add('active');
};

window.renderEditScheduleDosenPicker = function (selectedName = null) {
  const matkulName = document.getElementById('editSchedMatkul')?.value || '';
  const course = (ACADEMIC_DATA.jadwal || []).find(m => m.mata_kuliah === matkulName);
  const teamNames = (course?.tim_pengajar || []).map(d => d.nama).filter(Boolean);

  const allDosenNames = Array.from(
    new Set([
      ...(STATE.sheetLecturers || []).map(d => d.nama),
      ...(ACADEMIC_DATA.daftar_dosen || []).map(d => d.nama)
    ])
  ).filter(n => n && !n.toLowerCase().includes('samsul') && !n.toLowerCase().includes('masrina'));

  const otherNames = allDosenNames.filter(n => !teamNames.some(t => isSameLecturer(t, n)));

  const currentVal =
    selectedName !== null
      ? selectedName
      : getSelectedEditDosenValue() || teamNames[0] || '';

  // 1. Render 1-tap chips untuk Tim Pengajar mata kuliah ini
  const chipsEl = document.getElementById('editSchedTeamChips');
  if (chipsEl) {
    chipsEl.innerHTML = teamNames
      .map(name => {
        const isSelected = isSameLecturer(name, currentVal);
        const safeName = esc(name).replace(/'/g, "\\'");
        return `<button type="button" class="btn btn-sm ${isSelected ? 'btn-green' : 'btn-ghost'}" onclick="pickEditTeamDosen('${safeName}')">${isSelected ? '✓ ' : ''}${esc(name)}</button>`;
      })
      .join('');
  }

  // 2. Render dropdown dengan kelompok Tim Pengajar + Dosen Lainnya + Ketik Manual
  const selEl = document.getElementById('editSchedDosenSelect');
  const customEl = document.getElementById('editSchedDosenCustom');
  if (!selEl) return;

  let html = '';
  if (teamNames.length > 0) {
    html += `<optgroup label="Tim Pengajar Mata Kuliah Ini">`;
    html += teamNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    html += `</optgroup>`;
  }
  if (otherNames.length > 0) {
    html += `<optgroup label="Dosen MIKOM Lainnya">`;
    html += otherNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    html += `</optgroup>`;
  }
  html += `<option value="__custom__">Ketik Nama Dosen Lain / Tamu...</option>`;
  selEl.innerHTML = html;

  const matchedOption = [...teamNames, ...otherNames].find(n => isSameLecturer(n, currentVal));
  if (matchedOption) {
    selEl.value = matchedOption;
    if (customEl) {
      customEl.style.display = 'none';
      customEl.value = '';
    }
  } else if (currentVal) {
    selEl.value = '__custom__';
    if (customEl) {
      customEl.style.display = 'block';
      customEl.value = currentVal;
    }
  } else if (teamNames.length > 0) {
    selEl.value = teamNames[0];
    if (customEl) customEl.style.display = 'none';
  }
};

window.pickEditTeamDosen = function (name) {
  renderEditScheduleDosenPicker(name);
};

window.onEditSchedDosenSelectChange = function () {
  const selEl = document.getElementById('editSchedDosenSelect');
  const customEl = document.getElementById('editSchedDosenCustom');
  if (!selEl || !customEl) return;
  if (selEl.value === '__custom__') {
    customEl.style.display = 'block';
    customEl.focus();
  } else {
    customEl.style.display = 'none';
    renderEditScheduleDosenPicker(selEl.value);
  }
};

function getSelectedEditDosenValue() {
  const selEl = document.getElementById('editSchedDosenSelect');
  const customEl = document.getElementById('editSchedDosenCustom');
  if (!selEl) return '';
  if (selEl.value === '__custom__') {
    return (customEl?.value || '').trim();
  }
  return selEl.value.trim();
}

window.saveEditedSchedule = async function () {
  const origTanggal = document.getElementById('editSchedOrigTanggal').value.trim();
  const origMatkul = document.getElementById('editSchedOrigMatkul').value.trim();

  const tanggal = document.getElementById('editSchedTanggal').value.trim();
  const mata_kuliah = document.getElementById('editSchedMatkul').value.trim();
  if (!tanggal || !mata_kuliah) {
    showToast('Tanggal dan Mata Kuliah wajib diisi.');
    return;
  }

  const dosen = getSelectedEditDosenValue();
  const updatedItem = {
    tanggal,
    jam_mulai: normalizeTime(document.getElementById('editSchedJamMulai').value),
    jam_selesai: normalizeTime(document.getElementById('editSchedJamSelesai').value),
    mata_kuliah,
    dosen,
    no_hp: resolveLecturerPhone(dosen, ''),
    metode: document.getElementById('editSchedMetode').value,
    lokasi_link: document.getElementById('editSchedLokasi').value.trim(),
    status: normalizeStatus(document.getElementById('editSchedStatus').value),
    catatan: document.getElementById('editSchedCatatan').value.trim(),
    pertemuan_ke: document.getElementById('editSchedPertemuanKe').value.trim() || null,
    topik: document.getElementById('editSchedTopik').value.trim()
  };

  ensureSheetMeetingsSeeded();
  const existingIdx =
    origTanggal && origMatkul
      ? STATE.sheetMeetings.findIndex(
          m => m.tanggal === origTanggal && m.mata_kuliah === origMatkul
        )
      : -1;

  if (existingIdx >= 0) {
    STATE.sheetMeetings[existingIdx] = updatedItem;
  } else {
    STATE.sheetMeetings.push(updatedItem);
  }

  mergeSheetMeetingsIntoAcademicData(STATE.sheetMeetings);
  closeModal('editScheduleModalOverlay');
  renderAll();

  await pushToGoogleSheet(
    {
      type: 'jadwal_update',
      originalTanggal: origTanggal || tanggal,
      originalMatkul: origMatkul || mata_kuliah,
      item: updatedItem
    },
    'Perubahan jadwal tersimpan ke Google Sheet & sinkron ke Bot WA.'
  );
};

// ============================================================================
// MODALS (SILABUS 16 PERTEMUAN & PERUBAHAN MENDADAK)
// ============================================================================
window.openSyllabusModal = function (courseId) {
  const course = ACADEMIC_DATA.jadwal.find(m => m.id === courseId);
  if (!course) return;

  document.getElementById('syllabusModalTitle').textContent = course.mata_kuliah;
  document.getElementById('syllabusModalSub').textContent = `${course.hari}, ${normalizeTime(course.jam_mulai)} – ${normalizeTime(course.jam_selesai)} WITA`;

  const listEl = document.getElementById('syllabusList');
  const rows = course.pertemuan || [];
  listEl.innerHTML = rows.length
    ? rows
        .map(p => `
          <div class="syllabus-row">
            <div>
              <strong>Pertemuan ${esc(p.sesi || '-')} · ${esc(formatFullDateID(p.tanggal))}</strong>
              <p>${esc(p.dosen_pengajar || '-')}${p.topik ? ` · ${esc(p.topik)}` : ''}</p>
              ${p.catatan ? `<p>Catatan: ${esc(p.catatan)}</p>` : ''}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <span class="badge ${String(p.metode || '').toLowerCase() === 'online' ? 'badge-online' : 'badge-offline'}"><span class="status-dot"></span>${esc(p.metode || 'Offline')}</span>
              ${p.status ? renderStatusBadgeHtml(normalizeStatus(p.status)) : ''}
            </div>
          </div>
        `)
        .join('')
    : `<div class="empty-state">Belum ada daftar pertemuan.</div>`;

  document.getElementById('syllabusModalOverlay').classList.add('active');
};

window.openRevisionModal = function () {
  document.getElementById('inputRevDetail').value = '';
  document.getElementById('inputRevNote').value = '';
  updateRevisionPreview();
  document.getElementById('revisionModalOverlay').classList.add('active');
};

window.updateRevisionPreview = function () {
  const matkul = document.getElementById('inputRevMatkul')?.value || '';
  const type = document.getElementById('inputRevType')?.value || 'waktu';
  const detail = document.getElementById('inputRevDetail')?.value.trim() || '[Isi detail perubahan]';
  const note = document.getElementById('inputRevNote')?.value.trim() || '';

  const labels = {
    waktu: '⏰ Pergeseran Jam / Hari',
    mode: '🌐 Perubahan Online / Offline / Ruang',
    dosen: '👨‍🏫 Pergantian Dosen Pengampu',
    libur: '❌ Perkuliahan Ditunda / Tugas Mandiri'
  };

  let msg = `⚠️ *UPDATE PERUBAHAN JADWAL KULIAH* ⚠️\n`;
  msg += `🏛️ Magister Ilmu Komunikasi FISIP ULM (Angkatan 2026)\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
  msg += `📚 *Mata Kuliah:* ${matkul}\n`;
  msg += `📌 *Jenis:* ${labels[type]}\n`;
  msg += `📣 *Keterangan:* ${detail}\n`;
  if (note) msg += `📝 *Catatan:* ${note}\n`;
  msg += `\n━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `Mohon perhatian rekan-rekan mahasiswa. Terima kasih. 🙏\n\n`;
  msg += `— *${KETUA_KELAS.nama}* (${KETUA_KELAS.peran})`;

  const box = document.getElementById('revisionPreviewBox');
  if (box) box.textContent = msg;
};

window.copyRevisionMessage = function () {
  const text = document.getElementById('revisionPreviewBox')?.textContent || '';
  copyText(text, 'Pesan perubahan mendadak disalin ke clipboard.');
};

window.sendRevisionToWA = function () {
  const text = document.getElementById('revisionPreviewBox')?.textContent || '';
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
};

window.closeModal = function (id) {
  document.getElementById(id)?.classList.remove('active');
};

function populateCourseSelects() {
  const names = (ACADEMIC_DATA.jadwal || []).map(m => m.mata_kuliah);
  const taskSel = document.getElementById('inputTaskMatkul');
  if (taskSel) {
    taskSel.innerHTML =
      names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('') +
      `<option value="Tugas Umum / Prodi">Tugas Umum / Prodi</option>`;
  }
  const revSel = document.getElementById('inputRevMatkul');
  if (revSel) {
    revSel.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  }
  const editSchedSel = document.getElementById('editSchedMatkul');
  if (editSchedSel) {
    editSchedSel.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  }
}

// ============================================================================
// GOOGLE SHEET POST & HELPERS
// ============================================================================
async function pushToGoogleSheet(bodyObj, successMsg) {
  setSyncStatus('Menyimpan...', true);
  try {
    await fetch(GSHEET_API_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(bodyObj)
    });
    setSyncStatus('Tersinkron Sheet', false);
    if (successMsg) showToast(successMsg);
    return true;
  } catch (err) {
    setSyncStatus('Tersimpan Lokal', false);
    showToast('Tersimpan lokal, gagal mengirim ke Google Sheet.');
    return false;
  }
}

function copyText(text, toastMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(toastMsg)).catch(() => fallbackCopy(text, toastMsg));
  } else {
    fallbackCopy(text, toastMsg);
  }
}

function fallbackCopy(text, toastMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  showToast(toastMsg);
}

window.showToast = function (msg) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
};
