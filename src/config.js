import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const configPath = path.join(rootDir, 'config.json');

let config = {
  botName: 'SiJadwal - MIKOM FISIP ULM',
  prefix: '!',
  timezone: 'Asia/Makassar',
  scheduler: {
    enableMorningBroadcast: true,
    morningBroadcastCron: '15 6 * * *',
    enableAdminHMinus1Reminder: true,
    hMinus1Cron: '30 16 * * *',
    enableGroupBroadcast: true,
    enableLecturerDirectMessage: false
  },
  targetGroups: [],
  dataSource: {
    type: 'google_sheet',
    googleSheetApiUrl: '',
    googleSheetCsvUrl: '',
    sheetEditUrl: '',
    jsonFilePath: './data/jadwal_kuliah.json'
  },
  adminName: 'Samsul Aziz',
  adminRole: 'Ketua Kelas MIKOM 2026',
  adminPhoneNumbers: []
};

if (fs.existsSync(configPath)) {
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    config = {
      ...config,
      ...parsed,
      scheduler: { ...config.scheduler, ...(parsed.scheduler || {}) },
      dataSource: { ...config.dataSource, ...(parsed.dataSource || {}) }
    };
  } catch (err) {
    console.error('[Config] Gagal memuat config.json, menggunakan konfigurasi default:', err);
  }
}

// Override opsional dari Environment Variable / GitHub Secrets
if (process.env.GOOGLE_SHEET_API_URL) {
  config.dataSource.googleSheetApiUrl = process.env.GOOGLE_SHEET_API_URL.trim();
}
if (process.env.GOOGLE_SHEET_CSV_URL) {
  config.dataSource.googleSheetCsvUrl = process.env.GOOGLE_SHEET_CSV_URL.trim();
}
if (process.env.SHEET_EDIT_URL) {
  config.dataSource.sheetEditUrl = process.env.SHEET_EDIT_URL.trim();
}
if (process.env.ADMIN_NAME) {
  config.adminName = process.env.ADMIN_NAME.trim();
}
if (process.env.ADMIN_PHONE_NUMBERS) {
  config.adminPhoneNumbers = process.env.ADMIN_PHONE_NUMBERS.split(',')
    .map(p => p.trim())
    .filter(Boolean);
}
if (process.env.TARGET_GROUP_ID) {
  config.targetGroups = [
    {
      name: process.env.TARGET_GROUP_NAME || 'WAG Mahasiswa',
      id: process.env.TARGET_GROUP_ID.trim()
    }
  ];
}

export { config, rootDir };
export default config;
