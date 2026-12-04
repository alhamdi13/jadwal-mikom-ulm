import { config } from './config.js';

const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

/**
 * Menentukan label waktu (pagi / siang / sore / malam) dari jam mulai "HH.MM"
 */
function getTimeOfDayLabel(jamMulai = '08.00') {
  const hour = parseInt(String(jamMulai).split('.')[0], 10);
  if (isNaN(hour)) return '';
  if (hour < 11) return 'pagi';
  if (hour < 15) return 'siang';
  if (hour < 18) return 'sore';
  return 'malam';
}

function getOnlinePlatformName(link = '') {
  const lower = String(link || '').toLowerCase();
  if (lower.includes('meet.google.com')) return 'Google Meet';
  if (lower.includes('zoom.us') || lower.includes('zoom.com')) return 'Zoom Meeting';
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) return 'Microsoft Teams';
  return 'Zoom / Online';
}

function formatOnlineMeetingBlock(zoomObj) {
  if (!zoomObj || !zoomObj.link) return '';
  const isMeet = String(zoomObj.link || '').toLowerCase().includes('meet.google.com');
  const platformName = getOnlinePlatformName(zoomObj.link);

  let block = `📍 *Metode:* 🌐 *ONLINE (${platformName})*\n`;
  block += `🔗 *Link:* ${zoomObj.link}\n`;
  if (zoomObj.meeting_id && zoomObj.meeting_id !== '-' && !isMeet) {
    block += `🔑 *Meeting ID:* ${zoomObj.meeting_id}\n`;
  }
  if (zoomObj.passcode && zoomObj.passcode !== '-' && !isMeet) {
    block += `🔐 *Passcode:* ${zoomObj.passcode}\n`;
  }
  return block;
}

function formatStatusBadge(status) {
  switch (status) {
    case 'FIX':
      return '✅ *Status:* Terkonfirmasi';
    case 'Berubah':
      return '⚠️ *Status:* Perubahan Jadwal';
    case 'Libur':
      return '❌ *Status:* Ditiadakan / Ditunda';
    default:
      return '⏳ *Status:* Menunggu konfirmasi dosen';
  }
}

/**
 * Membuat tautan https://wa.me/628xxx?text=... siap klik bagi pengurus
 * untuk mengonfirmasi jadwal kuliah esok hari ke dosen secara personal & sopan.
 */
export function buildLecturerWhatsAppLink(courseItem, scheduleData, formattedTomorrowDate) {
  if (!courseItem.no_hp_dosen) return null;

  const waktuLabel = getTimeOfDayLabel(courseItem.jam_mulai);
  const hariBesok = scheduleData.hari || courseItem.hari || 'besok';
  const hariWaktu = waktuLabel ? `${hariBesok} ${waktuLabel}` : hariBesok;

  const isOnline = courseItem.tipe.toLowerCase() === 'online';
  const metodeDesc = isOnline
    ? 'secara Online (Daring)'
    : `secara Offline (Tatap Muka di Ruang ${courseItem.ruangan || scheduleData.default_ruangan || 'G1.103'})`;

  const dosenNama = courseItem.dosen_pengajar || 'Bapak/Ibu';
  const prodi = scheduleData.program_studi || 'Magister Ilmu Komunikasi (MIKOM)';
  const senderName = config.adminName || 'Samsul Aziz';
  const senderRole = config.adminRole || 'Ketua Kelas MIKOM 2026';

  const text =
    `Assalamu'alaikum Warahmatullahi Wabarakatuh,\n` +
    `Selamat sore Bapak/Ibu ${dosenNama} 🙏\n\n` +
    `Saya *${senderName}* (${senderRole}), mohon izin mengonfirmasi jadwal perkuliahan ${prodi} FISIP ULM untuk besok hari *${hariWaktu}* (${formattedTomorrowDate}):\n` +
    `📚 Mata Kuliah: *${courseItem.mata_kuliah}*\n` +
    `⏰ Waktu: *${courseItem.jam_mulai} - ${courseItem.jam_selesai} WITA*\n` +
    `📍 Metode: ${metodeDesc}\n\n` +
    `Apakah perkuliahan besok dapat dilaksanakan sesuai jadwal tersebut, atau ada penyesuaian dari Bapak/Ibu?\n` +
    `Terima kasih banyak Bapak/Ibu. 🙏`;

  return `https://wa.me/${courseItem.no_hp_dosen}?text=${encodeURIComponent(text)}`;
}

/**
 * 1. Format pesan H-1 Sore (16:00-17:00 WITA) KHUSUS KE HP PENGURUS
 * Berisi daftar mata kuliah besok + link wa.me siap klik untuk tiap dosen pengampu.
 */
export function formatAdminHMinus1Message(scheduleData, formattedTomorrowDate) {
  const { program_studi, schedules, sheetUrl } = scheduleData;

  const activeCourses = (schedules || []).filter(item => item.status !== 'Libur');
  const holidayCourses = (schedules || []).filter(item => item.status === 'Libur');

  const senderName = config.adminName || 'Samsul Aziz';
  const senderRole = config.adminRole || 'Ketua Kelas MIKOM 2026';

  let msg = `📋 *PENGINGAT KONFIRMASI DOSEN (H-1)*\n`;
  msg += `👤 *Pengurus:* ${senderName} (${senderRole})\n`;
  msg += `🏛️ *${program_studi}*\n`;
  msg += `🗓️ *Jadwal Besok:* ${formattedTomorrowDate}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

  if (activeCourses.length === 0) {
    msg += `ℹ️ Seluruh sesi besok sudah ditandai *Libur / Ditunda* di Google Sheet.\n`;
  } else {
    msg += `Silakan klik tautan di bawah untuk menghubungi dosen besok dari WA pribadi:\n\n`;

    activeCourses.forEach((item, index) => {
      const num = NUMBER_EMOJIS[index] || `${index + 1}.`;
      const isOnline = item.tipe.toLowerCase() === 'online';
      const metodeTag = isOnline ? 'Online' : `Offline (${item.ruangan || 'G1.103'})`;
      const waLink = buildLecturerWhatsAppLink(item, scheduleData, formattedTomorrowDate);

      msg += `${num} *${item.mata_kuliah}*\n`;
      msg += `⏰ ${item.jam_mulai} - ${item.jam_selesai} WITA · ${metodeTag}\n`;
      msg += `👨‍🏫 ${item.dosen_pengajar || 'Belum ditentukan'}\n`;
      msg += `${formatStatusBadge(item.status)}\n`;
      if (waLink) {
        msg += `👉 *Klik WA Dosen:*\n${waLink}\n`;
      } else {
        msg += `⚠️ _Nomor WA dosen belum terdaftar di tab Dosen._\n`;
      }
      msg += `\n`;
    });
  }

  if (holidayCourses.length > 0) {
    msg += `❌ *Sudah ditandai Libur/Ditunda:*\n`;
    holidayCourses.forEach(item => {
      msg += `• ${item.mata_kuliah}${item.catatan ? ` (${item.catatan})` : ''}\n`;
    });
    msg += `\n`;
  }

  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `📝 *Setelah dosen membalas:*\n`;
  msg += `Update kolom *Status* (FIX / Berubah / Libur) atau ubah jam/hari di Google Sheet agar siaran WAG besok pagi otomatis ter-update.\n`;
  if (sheetUrl) {
    msg += `📊 *Buka Google Sheet:*\n${sheetUrl}`;
  }

  return msg;
}

/**
 * 2. Format pesan Hari H Pagi (06:00-06:30 WITA) & Update Mendadak untuk WAG Mahasiswa
 * Menampilkan status FIX / Berubah / Menunggu konfirmasi dosen / Libur dengan jelas.
 */
export function formatGroupScheduleMessage(scheduleData, formattedDate, isUpdate = false) {
  const { kampus, fakultas, program_studi, semester, angkatan, hari, schedules } = scheduleData;

  const headerTitle = isUpdate
    ? `⚠️ *UPDATE PERUBAHAN JADWAL HARI INI* ⚠️`
    : `📢 *JADWAL KULIAH HARI INI* 📢`;

  let msg = `${headerTitle}\n`;
  msg += `🏛️ *${program_studi}*\n`;
  msg += `🏫 ${fakultas} - ${kampus}\n`;
  msg += `🎓 ${semester} (Angkatan ${angkatan})\n`;
  msg += `🗓️ *Hari/Tgl:* ${formattedDate}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

  if (!schedules || schedules.length === 0) {
    msg += `🎉 *Tidak ada agenda perkuliahan hari ${hari} ini.* 🎉\n`;
    msg += `Gunakan waktu untuk belajar mandiri / pengerjaan tugas. ✨`;
    return msg;
  }

  schedules.forEach((item, index) => {
    const num = NUMBER_EMOJIS[index] || `[${index + 1}]`;
    const isLibur = item.status === 'Libur';
    const isOnline = item.tipe.toLowerCase() === 'online';

    msg += `${num} *${item.mata_kuliah}*\n`;
    msg += `${formatStatusBadge(item.status)}\n`;

    if (isLibur) {
      msg += `⏰ *Jadwal Semula:* ${item.jam_mulai} - ${item.jam_selesai} WITA\n`;
      if (item.dosen_pengajar) {
        msg += `👨‍🏫 *Dosen:* ${item.dosen_pengajar}\n`;
      }
      if (item.catatan) {
        msg += `📝 *Keterangan:* ${item.catatan}\n`;
      }
      msg += `\n`;
      return;
    }

    if (item.pertemuan_ke) {
      msg += `📌 *Sesi:* Pertemuan ke-${item.pertemuan_ke}\n`;
    }
    if (item.topik) {
      msg += `🎯 *Topik:* ${item.topik}\n`;
    }
    msg += `⏰ *Waktu:* ${item.jam_mulai} - ${item.jam_selesai} WITA\n`;
    if (item.dosen_pengajar) {
      msg += `👨‍🏫 *Dosen:* ${item.dosen_pengajar}\n`;
    }

    if (isOnline) {
      msg += formatOnlineMeetingBlock(item.zoom);
    } else {
      msg += `📍 *Metode:* 🟢 *OFFLINE (Tatap Muka)*\n`;
      msg += `🏢 *Ruangan:* Ruang *${item.ruangan || 'G1.103'}*\n`;
    }

    if (item.catatan) {
      msg += `📝 *Catatan:* ${item.catatan}\n`;
    }

    msg += `\n`;
  });

  const hasPending = schedules.some(s => s.status === 'Menunggu');
  const senderName = config.adminName || 'Samsul Aziz';
  const senderRole = config.adminRole || 'Ketua Kelas MIKOM 2026';
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  if (hasPending) {
    msg += `ℹ️ _Untuk kelas berstatus menunggu konfirmasi dosen, informasi penyesuaian (jika ada) akan segera diumumkan di grup._\n`;
  }
  msg += `_Semoga perkuliahan hari ini berjalan lancar & sukses!_ ✨\n\n`;
  msg += `— *${senderName}* (${senderRole})`;

  return msg;
}

/**
 * Format pesan jadwal untuk hari umum (misal user ketik `!jadwal jumat` atau `!jadwal sabtu`)
 */
export function formatGeneralDaySchedule(generalData, dayName) {
  const { program_studi, fakultas, default_ruangan, default_zoom, schedules } = generalData;
  const prefix = config.prefix || '!';

  let msg = `📅 *INFORMASI MATAKULIAH HARI ${dayName.toUpperCase()}* 📅\n`;
  msg += `🏛️ *${program_studi}* (${fakultas})\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

  if (!schedules || schedules.length === 0) {
    return `❌ Tidak ditemukan mata kuliah untuk hari *${dayName}*.`;
  }

  schedules.forEach((item, index) => {
    const num = NUMBER_EMOJIS[index] || `[${index + 1}]`;
    msg += `${num} *${item.mata_kuliah}*\n`;
    msg += `⏰ *Waktu:* ${item.jam_mulai} - ${item.jam_selesai} WITA\n`;
    if (item.tim_pengajar && item.tim_pengajar.length > 0) {
      msg += `👨‍🏫 *Dosen:* ${item.tim_pengajar.map(d => d.nama).join(', ')}\n`;
    }
    msg += `📍 *Ruang Offline:* ${default_ruangan}\n`;
    msg += `🌐 *Link Online:* ${default_zoom?.link || '-'}\n\n`;
  });

  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `Gunakan \`${prefix}jadwal\` atau \`${prefix}jadwal besok\` untuk cek status terbaru.`;

  return msg;
}

/**
 * Format pesan bantuan / menu bot
 */
export function formatHelpMessage(prefix = '!') {
  return `🤖 *MENU BOT JADWAL KULIAH MIKOM ULM* 🤖
━━━━━━━━━━━━━━━━━━━━
Perintah yang tersedia:

📌 *Cek Jadwal Kuliah:*
• \`${prefix}jadwal\` 👉 Jadwal kuliah hari ini (real-time dari Google Sheet).
• \`${prefix}jadwal besok\` 👉 Jadwal kuliah esok hari.
• \`${prefix}jadwal jumat\` / \`${prefix}jadwal sabtu\` 👉 Daftar matkul hari Jum'at / Sabtu.

🔍 *Pencarian & Informasi:*
• \`${prefix}zoom\` 👉 Menampilkan link perkuliahan daring & ruangan.
• \`${prefix}cari [matkul/dosen]\` 👉 Cari jadwal berdasarkan mata kuliah atau dosen.
• \`${prefix}ping\` 👉 Cek status aktif bot.
━━━━━━━━━━━━━━━━━━━━`;
}

/**
 * Format info link online & ruangan
 */
export function formatZoomSearchResult(results, defaultZoom, defaultRuangan) {
  const link = defaultZoom?.link || '';
  const isMeet = String(link).toLowerCase().includes('meet.google.com');
  const platformName = getOnlinePlatformName(link);

  let msg = `🔗 *INFORMASI LINK PERKULIAHAN DARING & RUANGAN* 🔗\n`;
  msg += `🏛️ *Magister Ilmu Komunikasi FISIP ULM*\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
  msg += `🌐 *Link ${platformName} (Kuliah Daring):*\n`;
  msg += `🔗 ${defaultZoom?.link || '-'}\n`;
  if (defaultZoom?.meeting_id && defaultZoom.meeting_id !== '-' && !isMeet) {
    msg += `🔑 Meeting ID: ${defaultZoom.meeting_id}\n`;
  }
  if (defaultZoom?.passcode && defaultZoom.passcode !== '-' && !isMeet) {
    msg += `🔐 Passcode: ${defaultZoom.passcode}\n`;
  }
  msg += `\n🏢 *Ruangan Kelas (Tatap Muka):*\n`;
  msg += `🚪 Ruang: *${defaultRuangan || 'G1.103'}*\n\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💡 _Ketik \`${config.prefix || '!'}jadwal\` untuk cek status Online/Offline hari ini._`;

  return msg;
}
