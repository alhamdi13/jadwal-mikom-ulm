/**
 * Skrip Uji Coba Mandiri (Dry-Run Test) SiJadwal MIKOM FISIP ULM v2
 * Menguji seluruh alur Kombinasi Aman tanpa mengirim pesan WhatsApp sungguhan:
 * 1. H-1 Sore (Kamis sore -> kuliah Jum'at siang) ke HP Pengurus dengan link wa.me siap klik
 * 2. H-1 Sore (Jum'at sore -> kuliah Sabtu pagi) ke HP Pengurus dengan link wa.me siap klik
 * 3. Hari H Pagi ke WAG Mahasiswa (dengan variasi status FIX / Berubah / Menunggu / Libur)
 * 4. Mode Update Mendadak Hari H ke WAG Mahasiswa
 * 5. Hari Tanpa Kuliah (memastikan bot diam / tidak mengirim pesan)
 */

import { getFormattedDate, getScheduleForDate } from './src/dataService.js';
import {
  formatAdminHMinus1Message,
  formatGroupScheduleMessage
} from './src/messageFormatter.js';
import {
  executeHMinus1Broadcast,
  executeMorningBroadcast,
  executeUpdateBroadcast
} from './src/scheduler.js';

async function runTests() {
  console.log('================================================================');
  console.log('🧪 DRY-RUN TEST SIJADWAL MIKOM FISIP ULM (KOMBINASI AMAN)');
  console.log('================================================================\n');

  // Test 1: Kamis sore -> Pengingat HP Pengurus untuk kuliah Jum'at (2026-12-04)
  console.log("🔹 [Test 1] Pesan H-1 Sore ke HP Pengurus (Kamis Sore -> Kuliah Jum'at 4 Des 2026):");
  const jumatData = await getScheduleForDate('2026-12-04');
  const msgAdminJumat = formatAdminHMinus1Message(jumatData, getFormattedDate('2026-12-04'));
  console.log(msgAdminJumat);
  if (!msgAdminJumat.includes('https://wa.me/')) {
    throw new Error('❌ Test 1 Gagal: Tautan wa.me dosen tidak ditemukan pada pesan pengurus!');
  }
  console.log('\n----------------------------------------------------------------\n');

  // Test 2: Jum'at sore -> Pengingat HP Pengurus untuk kuliah Sabtu (2026-12-05)
  console.log("🔹 [Test 2] Pesan H-1 Sore ke HP Pengurus (Jum'at Sore -> Kuliah Sabtu 5 Des 2026):");
  const sabtuData = await getScheduleForDate('2026-12-05');
  const msgAdminSabtu = formatAdminHMinus1Message(sabtuData, getFormattedDate('2026-12-05'));
  console.log(msgAdminSabtu);
  if (!msgAdminSabtu.includes('https://wa.me/')) {
    throw new Error('❌ Test 2 Gagal: Tautan wa.me dosen tidak ditemukan untuk jadwal Sabtu!');
  }
  console.log('\n----------------------------------------------------------------\n');

  // Test 3: Hari H Pagi ke WAG Mahasiswa dengan simulasi 4 status berbeda
  console.log('🔹 [Test 3] Pesan Hari H Pagi ke WAG (Simulasi Status FIX, Berubah, Menunggu, Libur):');
  const simulatedSabtu = {
    ...sabtuData,
    schedules: [
      ...sabtuData.schedules.map((item, idx) => {
        if (idx === 0) return { ...item, status: 'FIX' };
        if (idx === 1) return { ...item, status: 'Berubah', jam_mulai: '11.30', jam_selesai: '14.00', catatan: 'Mundur 30 menit sesuai arahan dosen' };
        return { ...item, status: 'Menunggu' };
      }),
      {
        ...sabtuData.schedules[0],
        mata_kuliah: 'Contoh Matkul Ditiadakan',
        jam_mulai: '16.00',
        jam_selesai: '18.00',
        status: 'Libur',
        catatan: 'Diganti tugas mandiri via Google Drive'
      }
    ]
  };
  const msgWagPagi = formatGroupScheduleMessage(simulatedSabtu, getFormattedDate('2026-12-05'), false);
  console.log(msgWagPagi);
  if (
    !msgWagPagi.includes('Menunggu konfirmasi dosen') ||
    !msgWagPagi.includes('Terkonfirmasi') ||
    !msgWagPagi.includes('Perubahan Jadwal') ||
    !msgWagPagi.includes('Ditiadakan / Ditunda')
  ) {
    throw new Error('❌ Test 3 Gagal: Badge status tidak tampil sesuai ketentuan!');
  }
  console.log('\n----------------------------------------------------------------\n');

  // Test 4: Mock Execution (H-1, Morning, Update, dan Hari Kosong)
  console.log('🔹 [Test 4] Simulasi Mock Execution Scheduler:');
  const sentMsgs = [];
  const mockSock = {
    sendMessage: async (jid, content) => {
      sentMsgs.push({ jid, text: content.text });
      return { key: { id: 'MOCK_' + sentMsgs.length } };
    }
  };

  await executeHMinus1Broadcast(mockSock, '6282157226624', '2026-12-04');
  await executeMorningBroadcast(mockSock, '120363427843779304@g.us', '2026-12-04');
  await executeUpdateBroadcast(mockSock, '120363427843779304@g.us', '2026-12-04');

  const countBeforeHoliday = sentMsgs.length;
  // Hari Minggu (2026-12-06) tanpa kuliah -> harus diam (0 pesan terkirim)
  await executeMorningBroadcast(mockSock, '120363427843779304@g.us', '2026-12-06');
  await executeHMinus1Broadcast(mockSock, '6282157226624', '2026-12-06');

  if (sentMsgs.length !== countBeforeHoliday) {
    throw new Error('❌ Test 4 Gagal: Hari tanpa jadwal seharusnya tidak mengirim pesan!');
  }

  console.log(`   ✅ Total pesan simulasi terkirim: ${sentMsgs.length} pesan (Hari libur otomatis dilewati).`);
  console.log('\n================================================================');
  console.log('🎉 SEMUA PENGUJIAN DRY-RUN BERHASIL! 🚀');
  console.log('================================================================');
}

runTests().catch(err => {
  console.error('\n❌ Pengujian gagal:', err);
  process.exit(1);
});
