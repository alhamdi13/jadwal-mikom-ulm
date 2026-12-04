import cron from 'node-cron';
import { config } from './config.js';
import { getFormattedDate, getScheduleForDate, normalizePhone } from './dataService.js';
import { formatAdminHMinus1Message, formatGroupScheduleMessage } from './messageFormatter.js';

let morningCronTask = null;
let hMinus1CronTask = null;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Inisialisasi cron scheduler (hanya untuk Daemon mode `npm start`)
 * - H-1 Sore (16:30 WITA) -> Kirim link wa.me siap klik ke HP Pengurus
 * - Hari H Pagi (06:15 WITA) -> Kirim jadwal FIX ke WAG Mahasiswa
 */
export function initScheduler(sock) {
  const { scheduler } = config;
  const tz = config.timezone || 'Asia/Makassar';

  if (morningCronTask) morningCronTask.stop();
  if (hMinus1CronTask) hMinus1CronTask.stop();

  if (scheduler.enableMorningBroadcast) {
    const morningCron = scheduler.morningBroadcastCron || '15 6 * * *';
    console.log(`[Scheduler] Cron Broadcast Pagi WAG aktif: "${morningCron}" (${tz})`);
    morningCronTask = cron.schedule(
      morningCron,
      async () => {
        try {
          await executeMorningBroadcast(sock);
        } catch (err) {
          console.error('[Scheduler] Error broadcast pagi:', err);
        }
      },
      { scheduled: true, timezone: tz }
    );
  }

  if (scheduler.enableAdminHMinus1Reminder) {
    const hMinus1Cron = scheduler.hMinus1Cron || '30 16 * * *';
    console.log(`[Scheduler] Cron Pengingat Pengurus H-1 Sore aktif: "${hMinus1Cron}" (${tz})`);
    hMinus1CronTask = cron.schedule(
      hMinus1Cron,
      async () => {
        try {
          await executeHMinus1Broadcast(sock);
        } catch (err) {
          console.error('[Scheduler] Error pengingat H-1 pengurus:', err);
        }
      },
      { scheduled: true, timezone: tz }
    );
  }
}

/**
 * 1. H-1 Sore (16:00 - 17:00 WITA): Kirim Pengingat ke HP Pengurus berisi link wa.me siap klik
 * - Tidak mengirim ke WAG Mahasiswa (menunggu konfirmasi dosen terlebih dahulu).
 * - Tidak mengirim bot langsung ke dosen (pengurus klik link wa.me dari WA pribadinya).
 * - Aman dijalankan setiap hari: jika besok tidak ada jadwal, otomatis dilewati.
 */
export async function executeHMinus1Broadcast(sock, targetAdminOverride = null, dateOffsetOrDate = 1) {
  const formattedTomorrowDate = getFormattedDate(dateOffsetOrDate);
  console.log(`[H-1 Pengurus] Memeriksa jadwal besok: ${formattedTomorrowDate}`);

  const tomorrowSchedule = await getScheduleForDate(dateOffsetOrDate);
  if (!tomorrowSchedule.schedules || tomorrowSchedule.schedules.length === 0) {
    console.log(`[H-1 Pengurus] Besok (${formattedTomorrowDate}) tidak ada jadwal kuliah. Pengingat dilewati.`);
    return;
  }

  const adminMsg = formatAdminHMinus1Message(tomorrowSchedule, formattedTomorrowDate);
  const recipients = targetAdminOverride
    ? [targetAdminOverride]
    : (config.adminPhoneNumbers || []).map(normalizePhone).filter(Boolean);

  if (recipients.length === 0) {
    console.warn('[H-1 Pengurus] Daftar adminPhoneNumbers di config.json kosong. Tidak ada penerima.');
    return;
  }

  for (let i = 0; i < recipients.length; i++) {
    const rawTarget = recipients[i];
    const jid = rawTarget.includes('@') ? rawTarget : `${normalizePhone(rawTarget)}@s.whatsapp.net`;

    try {
      await sock.sendMessage(jid, { text: adminMsg });
      console.log(`[H-1 Pengurus] Berhasil kirim link konfirmasi dosen ke Pengurus (${jid}).`);
    } catch (err) {
      console.error(`[H-1 Pengurus] Gagal kirim ke Pengurus (${jid}):`, err.message);
    }

    if (i < recipients.length - 1) {
      await sleep(3000);
    }
  }
}

/**
 * 2. Hari H Pagi (06:00 - 06:30 WITA): Kirim Jadwal FIX ke WAG Mahasiswa
 * - Membaca ulang data real-time dari Google Sheet.
 * - Matkul yang belum dibalas dosen tetap dikirim dengan label "Menunggu konfirmasi dosen".
 * - Aman dijalankan setiap hari: jika hari ini tidak ada jadwal, otomatis dilewati.
 */
export async function executeMorningBroadcast(sock, targetGroupOverride = null, dateOffsetOrDate = 0) {
  const formattedDate = getFormattedDate(dateOffsetOrDate);
  console.log(`[Broadcast Pagi WAG] Memeriksa jadwal hari ini: ${formattedDate}`);

  const todaySchedule = await getScheduleForDate(dateOffsetOrDate);
  if (!todaySchedule.schedules || todaySchedule.schedules.length === 0) {
    console.log(`[Broadcast Pagi WAG] Hari ini (${formattedDate}) tidak ada jadwal kuliah. Broadcast dilewati.`);
    return;
  }

  if (config.scheduler.enableGroupBroadcast) {
    const groupMsg = formatGroupScheduleMessage(todaySchedule, formattedDate, false);
    await sendToTargetGroups(sock, groupMsg, targetGroupOverride, 'Broadcast Pagi WAG');
  }
}

/**
 * 3. Mode Update Mendadak Hari H (Trigger Manual): Kirim Pembaruan Jadwal ke WAG Mahasiswa
 * Dipakai jika dosen mengubah jam/metode/meliburkan kelas setelah broadcast pagi terkirim.
 */
export async function executeUpdateBroadcast(sock, targetGroupOverride = null, dateOffsetOrDate = 0) {
  const formattedDate = getFormattedDate(dateOffsetOrDate);
  console.log(`[Update Jadwal WAG] Mengambil jadwal terbaru hari ini: ${formattedDate}`);

  const todaySchedule = await getScheduleForDate(dateOffsetOrDate);
  if (!todaySchedule.schedules || todaySchedule.schedules.length === 0) {
    console.log(`[Update Jadwal WAG] Tidak ada jadwal untuk tanggal ${formattedDate}.`);
    return;
  }

  const updateMsg = formatGroupScheduleMessage(todaySchedule, formattedDate, true);
  await sendToTargetGroups(sock, updateMsg, targetGroupOverride, 'Update Jadwal WAG');
}

/**
 * Helper pengiriman pesan ke WAG target
 */
async function sendToTargetGroups(sock, message, targetGroupOverride, logLabel) {
  let targetGroups = config.targetGroups || [];
  if (targetGroupOverride) {
    targetGroups = [{ id: targetGroupOverride, name: 'Target Manual' }];
  }

  for (let i = 0; i < targetGroups.length; i++) {
    const group = targetGroups[i];
    if (!group.id || group.id.includes('000000000000')) {
      console.warn(`[${logLabel}] Melewati grup "${group.name}" karena ID belum diset.`);
      continue;
    }

    try {
      await sock.sendMessage(group.id, { text: message });
      console.log(`[${logLabel}] Berhasil kirim ke grup: ${group.name} (${group.id})`);
    } catch (err) {
      console.error(`[${logLabel}] Gagal kirim ke grup ${group.name}:`, err.message);
    }

    if (i < targetGroups.length - 1) {
      await sleep(3000);
    }
  }
}
