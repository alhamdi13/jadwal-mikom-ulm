if (process.env.ALLOW_INSECURE_TLS === 'true') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
}

import {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
  Browsers
} from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'path';
import fs from 'fs';
import { config, rootDir } from './src/config.js';
import {
  executeMorningBroadcast,
  executeHMinus1Broadcast,
  executeUpdateBroadcast
} from './src/scheduler.js';

const sessionDir = path.resolve(rootDir, process.env.BOT_SESSION_DIR || './session_auth');

if (!fs.existsSync(sessionDir)) {
  fs.mkdirSync(sessionDir, { recursive: true });
}

// 1. Restore session WhatsApp dari GitHub Secrets (SESSION_DATA_BASE64)
if (process.env.SESSION_DATA_BASE64) {
  const credsPath = path.join(sessionDir, 'creds.json');
  try {
    const decodedCreds = Buffer.from(process.env.SESSION_DATA_BASE64.trim(), 'base64').toString('utf-8');
    fs.writeFileSync(credsPath, decodedCreds, 'utf-8');
    console.log('🔑 [Auth] Berhasil memuat sesi WhatsApp dari SESSION_DATA_BASE64.');
  } catch (err) {
    console.error('❌ [Auth] Gagal mendekode SESSION_DATA_BASE64:', err.message);
  }
}

// Mode CLI: morning | h_minus_1 | update
const broadcastMode = (process.argv[2] || 'morning').toLowerCase();

/**
 * Anti-Stale Guard untuk GitHub Actions:
 * Mencegah pesan terkirim di luar jam wajar jika runner GitHub mengalami antrean ekstrem.
 */
function checkExecutionTimeWindow() {
  const isManualRun = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' || !process.env.GITHUB_ACTIONS;
  if (isManualRun || broadcastMode === 'update') return true;

  const currentHourWITA = parseInt(
    new Date().toLocaleTimeString('en-US', {
      timeZone: config.timezone || 'Asia/Makassar',
      hour12: false,
      hour: '2-digit'
    }),
    10
  );

  if (broadcastMode === 'h_minus_1' && (currentHourWITA < 15 || currentHourWITA >= 20)) {
    console.warn(
      `⚠️ [Anti-Stale Guard] Mode H-1 Sore dilewati karena jam sekarang (${currentHourWITA}:00 WITA) di luar rentang 15:00-20:00 WITA.`
    );
    return false;
  }

  if (broadcastMode === 'morning' && (currentHourWITA < 5 || currentHourWITA >= 10)) {
    console.warn(
      `⚠️ [Anti-Stale Guard] Mode Pagi dilewati karena jam sekarang (${currentHourWITA}:00 WITA) di luar rentang 05:00-10:00 WITA.`
    );
    return false;
  }

  return true;
}

async function runScheduledBroadcast() {
  console.log('====================================================');
  console.log(`⏰ MENJALANKAN SIJADWAL RUNNER [MODE: ${broadcastMode.toUpperCase()}]`);
  if (broadcastMode === 'h_minus_1') {
    console.log(`📍 Target : HP Pengurus (${(config.adminPhoneNumbers || []).join(', ') || 'Belum diatur'})`);
  } else {
    console.log(`📍 Target : WAG ${config.targetGroups?.[0]?.name || 'Belum diatur'} (${config.targetGroups?.[0]?.id || '-'})`);
  }
  console.log('====================================================');

  if (!checkExecutionTimeWindow()) {
    console.log('🛑 Dihentikan aman oleh Anti-Stale Guard.');
    return;
  }

  const credsPath = path.join(sessionDir, 'creds.json');
  if (!fs.existsSync(credsPath)) {
    throw new Error('File creds.json tidak ditemukan. Pastikan GitHub Secret "SESSION_DATA_BASE64" sudah diisi.');
  }

  const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

  let version = [2, 3000, 1015901307];
  try {
    const vInfo = await fetchLatestBaileysVersion();
    if (vInfo?.version) version = vInfo.version;
  } catch (e) {}

  const sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    auth: state,
    browser: Browsers.macOS('Desktop'),
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000,
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);

  return new Promise((resolve, reject) => {
    let isCompleted = false;

    const timeout = setTimeout(() => {
      if (!isCompleted) {
        isCompleted = true;
        try { sock.end(undefined); } catch (e) {}
        reject(new Error('Koneksi timeout (2 menit) saat menghubungi server WhatsApp.'));
      }
    }, 120000);

    sock.ev.on('connection.update', async update => {
      const { connection, lastDisconnect } = update;

      if (connection === 'open') {
        clearTimeout(timeout);
        console.log('✅ WhatsApp terhubung! Memulai proses pengiriman...');

        try {
          await new Promise(r => setTimeout(r, 3000));

          if (broadcastMode === 'h_minus_1') {
            await executeHMinus1Broadcast(sock);
          } else if (broadcastMode === 'update') {
            await executeUpdateBroadcast(sock);
          } else {
            await executeMorningBroadcast(sock);
          }

          console.log(`\n🎉 Tugas [${broadcastMode.toUpperCase()}] selesai!`);
          await new Promise(r => setTimeout(r, 4000));

          isCompleted = true;
          try { sock.end(undefined); } catch (e) {}
          resolve();
        } catch (err) {
          isCompleted = true;
          try { sock.end(undefined); } catch (e) {}
          reject(err);
        }
      } else if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        console.log(`[WhatsApp] Koneksi ditutup (${statusCode || 'Unknown'})`);

        if (statusCode === DisconnectReason.loggedOut) {
          isCompleted = true;
          clearTimeout(timeout);
          reject(new Error('Sesi WhatsApp telah logout. Silakan perbarui GitHub Secret SESSION_DATA_BASE64.'));
        }
      }
    });
  });
}

runScheduledBroadcast()
  .then(() => {
    console.log('🏁 Broadcast Runner selesai dengan sukses.');
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Gagal menjalankan broadcast:', err.message);
    process.exit(1);
  });
