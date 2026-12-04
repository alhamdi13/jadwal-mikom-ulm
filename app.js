/**
 * SiJadwal - Web Dashboard Application Logic
 * Magister Ilmu Komunikasi FISIP Universitas Lambung Mangkurat Angkatan 2026
 */

document.addEventListener('DOMContentLoaded', () => {
  initSettings();
  initClock();
  initTheme();
  initTodaySpotlight();
  initBotControl();
  renderScheduleCards('today');
  renderCalendar();
  renderLecturerDirectory();
  renderBroadcastTab();
  checkUrlTaskSync();
  renderTasks();
  syncTasksFromCloud();
  initEventListeners();
});

// Utility: Format Date YYYY-MM-DD
function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 1. Clock in WITA (UTC+8)
function initClock() {
  const clockEl = document.getElementById('witaClock');
  if (!clockEl) return;

  function update() {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Makassar',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    clockEl.textContent = `${timeStr} WITA`;
  }
  update();
  setInterval(update, 1000);
}

// 2. Theme Toggle
function initTheme() {
  const toggleBtn = document.getElementById('themeToggle');
  const savedTheme = localStorage.getItem('sijadwal_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  if (toggleBtn) {
    toggleBtn.innerHTML = savedTheme === 'dark' ? '🌙' : '☀️';
    toggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('sijadwal_theme', next);
      toggleBtn.innerHTML = next === 'dark' ? '🌙' : '☀️';
    });
  }
}

// 3. Settings & Custom Room/Zoom Persistence
function initSettings() {
  const savedRoom = localStorage.getItem('sijadwal_custom_ruangan');
  if (savedRoom) {
    ACADEMIC_DATA.default_ruangan = savedRoom;
  }

  const savedZoom = localStorage.getItem('sijadwal_custom_zoom');
  if (savedZoom) {
    try {
      ACADEMIC_DATA.default_zoom = { ...ACADEMIC_DATA.base_default_zoom, ...JSON.parse(savedZoom) };
    } catch (e) {
      console.error('Gagal parsing savedZoom:', e);
    }
  }

  updateGlobalRoomLabels();
}

function updateGlobalRoomLabels() {
  const heroLoc = document.getElementById('heroLocationTag');
  if (heroLoc) {
    heroLoc.textContent = `📍 Ruang ${ACADEMIC_DATA.default_ruangan} & Zoom Meeting`;
  }

  const calLegend = document.getElementById('calendarLegendOffline');
  if (calLegend) {
    calLegend.textContent = `🟢 Tatap Muka (Ruang ${ACADEMIC_DATA.default_ruangan})`;
  }

  const infoRoom = document.getElementById('infoCurrentRoom');
  if (infoRoom) {
    infoRoom.textContent = `Ruang ${ACADEMIC_DATA.default_ruangan} (Lantai 1)`;
  }
}

window.openSettingsModal = function() {
  const overlay = document.getElementById('settingsModalOverlay');
  if (!overlay) return;

  const currentZoom = ACADEMIC_DATA.default_zoom || {};
  document.getElementById('inputCustomRuangan').value = ACADEMIC_DATA.default_ruangan || 'G1.103';
  document.getElementById('inputZoomTopik').value = currentZoom.topik || '';
  document.getElementById('inputZoomLink').value = currentZoom.link || '';
  document.getElementById('inputZoomId').value = currentZoom.meeting_id || '';
  document.getElementById('inputZoomPass').value = currentZoom.passcode || '';
  document.getElementById('inputZoomInstruksi').value = currentZoom.instruksi_link || '';

  overlay.classList.add('active');
};

window.closeSettingsModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('settingsModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

async function commitMeetingSettingsToGitHub(cfg, customRoom, updatedZoom) {
  try {
    const getRes = await fetch(`https://api.github.com/repos/${cfg.repo}/contents/data/jadwal_kuliah.json`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${cfg.token}`
      }
    });

    let sha = '';
    let currentDb = {};
    if (getRes.ok) {
      const getData = await getRes.json();
      sha = getData.sha;
      try {
        const decodedContent = decodeURIComponent(escape(atob(getData.content.replace(/\s/g, ''))));
        currentDb = JSON.parse(decodedContent);
      } catch (e) {}
    }

    currentDb.default_ruangan = customRoom;
    currentDb.default_zoom = updatedZoom;

    const jsonString = JSON.stringify(currentDb, null, 2);
    const base64Content = btoa(unescape(encodeURIComponent(jsonString)));

    const putRes = await fetch(`https://api.github.com/repos/${cfg.repo}/contents/data/jadwal_kuliah.json`, {
      method: 'PUT',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: `chore: update link meeting & ruang kuliah (${customRoom} / ${updatedZoom.topik || 'Online'}) via Web Dashboard`,
        content: base64Content,
        sha: sha || undefined
      })
    });

    if (putRes.ok) {
      showToast('☁️ Berhasil disimpan & disinkronkan ke GitHub Cloud! Bot reminder otomatis tersinkron.');
    } else {
      console.warn('Gagal commit settings ke GitHub API:', await putRes.text());
    }
  } catch (err) {
    console.error('Error committing meeting settings to GitHub:', err);
  }
}

window.saveCustomSettings = async function() {
  const customRoom = document.getElementById('inputCustomRuangan').value.trim() || 'G1.103';
  const topik = document.getElementById('inputZoomTopik').value.trim();
  const link = document.getElementById('inputZoomLink').value.trim();
  const meeting_id = document.getElementById('inputZoomId').value.trim();
  const passcode = document.getElementById('inputZoomPass').value.trim();
  const instruksi_link = document.getElementById('inputZoomInstruksi').value.trim();

  if (!link) {
    alert('Tautan / URL Rapat Online (Google Meet / Zoom) tidak boleh kosong!');
    return;
  }

  // Simpan ruangan
  ACADEMIC_DATA.default_ruangan = customRoom;
  localStorage.setItem('sijadwal_custom_ruangan', customRoom);

  // Simpan zoom / google meet
  const updatedZoom = {
    topik: topik || "Google Meet Kuliah MIKOM FISIP ULM",
    link,
    meeting_id: meeting_id || "-",
    passcode: passcode || "-",
    instruksi_link: instruksi_link || link
  };

  ACADEMIC_DATA.default_zoom = updatedZoom;
  localStorage.setItem('sijadwal_custom_zoom', JSON.stringify(updatedZoom));

  // 1. Simpan & Sinkronkan Ruang & Zoom ke Cloud Google Sheet (jika ada)
  pushSettingsToCloud({
    default_ruangan: customRoom,
    zoom_link: link,
    zoom_meeting_id: meeting_id || "-",
    zoom_passcode: passcode || "-"
  });

  // 2. Simpan & Sinkronkan langsung ke GitHub Repository (jika Token GitHub terhubung)
  const ghCfg = getGitHubConfig();
  if (ghCfg.token && ghCfg.repo) {
    showToast('⏳ Menyinkronkan perubahan ke GitHub Cloud Bot...');
    await commitMeetingSettingsToGitHub(ghCfg, customRoom, updatedZoom);
  } else {
    showToast('✅ Pengaturan disimpan di website! Hubungkan Token GitHub di menu "Saklar & Kontrol Bot" agar otomatis tersinkron ke Bot WA.');
  }

  updateGlobalRoomLabels();
  initTodaySpotlight();
  renderScheduleCards('today');
  renderCalendar();
  renderBroadcastTab();
  
  const overlay = document.getElementById('settingsModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

window.resetSettingsToDefault = function() {
  if (confirm('Kembalikan pengaturan Ruang & Zoom ke default resmi Kampus FISIP ULM?')) {
    localStorage.removeItem('sijadwal_custom_ruangan');
    localStorage.removeItem('sijadwal_custom_zoom');

    ACADEMIC_DATA.default_ruangan = ACADEMIC_DATA.base_default_ruangan || 'G1.103';
    ACADEMIC_DATA.default_zoom = { ...ACADEMIC_DATA.base_default_zoom };

    updateGlobalRoomLabels();
    initTodaySpotlight();
    renderScheduleCards('today');
    renderCalendar();
    renderBroadcastTab();

    const overlay = document.getElementById('settingsModalOverlay');
    if (overlay) overlay.classList.remove('active');

    showToast('🔄 Pengaturan telah direset ke default resmi ULM.');
  }
};

// 4. Status Perkuliahan Hari Ini (Today Spotlight)
function initTodaySpotlight() {
  const spotlightEl = document.getElementById('todaySpotlight');
  if (!spotlightEl) return;

  const today = new Date();
  const todayISO = formatDateISO(today);

  // Cek apakah hari ini ada jadwal perkuliahan aktif (bukan Libur)
  const todayClasses = ACADEMIC_DATA.jadwal.filter(item => {
    const meetingToday = (item.pertemuan || []).find(p => p.tanggal === todayISO);
    if (meetingToday) return meetingToday.status !== 'Libur';
    return (item.tanggal_offline || []).includes(todayISO) || (item.tanggal_online || []).includes(todayISO);
  });

  if (todayClasses.length > 0) {
    const firstMeeting = (todayClasses[0].pertemuan || []).find(p => p.tanggal === todayISO);
    const isOnline = firstMeeting
      ? String(firstMeeting.metode || '').toLowerCase() === 'online'
      : (todayClasses[0].tanggal_online || []).includes(todayISO);
    const isMeet = (ACADEMIC_DATA.default_zoom?.link || '').includes('meet.google.com');
    const platformName = isMeet ? 'Google Meet' : 'Zoom Meeting';

    spotlightEl.className = `status-spotlight ${isOnline ? 'online' : 'offline'}`;
    spotlightEl.innerHTML = `
      <div class="status-label">Status Perkuliahan Hari Ini</div>
      <div class="status-title">
        ${isOnline ? '🌐 KULIAH DARING (ONLINE)' : '🟢 TATAP MUKA (OFFLINE)'}
      </div>
      <div class="status-detail">
        ${isOnline 
          ? `Tersedia via ${platformName} (${todayClasses.length} Mata Kuliah Hari Ini)` 
          : `Gedung FISIP ULM — Ruang ${ACADEMIC_DATA.default_ruangan} (${todayClasses.length} Mata Kuliah Hari Ini)`}
      </div>
      <div>
        ${isOnline 
          ? `<a href="${ACADEMIC_DATA.default_zoom.link}" target="_blank" class="quick-action-btn btn-blue" onclick="copyZoomInfo()">🚀 Buka ${platformName}</a>`
          : `<button class="quick-action-btn btn-green" onclick="showToast('📍 Lokasi: Ruang ${ACADEMIC_DATA.default_ruangan} Lantai 1 Gedung Pascasarjana FISIP ULM')">📍 Lokasi Ruang ${ACADEMIC_DATA.default_ruangan}</button>`}
      </div>
    `;
  } else {
    spotlightEl.className = 'status-spotlight';
    spotlightEl.innerHTML = `
      <div class="status-label">Status Hari Ini</div>
      <div class="status-title">🎉 Tidak Ada Jadwal Kuliah Hari Ini</div>
      <div class="status-detail">Perkuliahan MIKOM Angkatan 2026 aktif setiap hari Jum'at & Sabtu.</div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="quick-action-btn" onclick="switchTab('jumat')">📅 Jadwal Jum'at</button>
        <button class="quick-action-btn" onclick="switchTab('sabtu')">📅 Jadwal Sabtu</button>
      </div>
    `;
  }
}

let currentActiveTab = 'today';

// 5. Render Schedule Cards Grid
function renderScheduleCards(tab = 'today', searchQuery = '') {
  const container = document.getElementById('scheduleGrid');
  if (!container) return;

  currentActiveTab = tab;
  const today = new Date();
  const todayISO = formatDateISO(today);
  let list = [];

  if (tab === 'today') {
    list = ACADEMIC_DATA.jadwal.filter(item => 
      (item.tanggal_offline || []).includes(todayISO) || (item.tanggal_online || []).includes(todayISO)
    );
    // Jika hari ini tidak ada jadwal kuliah, tampilkan semua mata kuliah sebagai referensi
    if (list.length === 0) {
      list = ACADEMIC_DATA.jadwal;
    }
  } else if (tab === 'jumat') {
    list = ACADEMIC_DATA.jadwal.filter(item => item.hari.includes('Jum'));
  } else if (tab === 'sabtu') {
    list = ACADEMIC_DATA.jadwal.filter(item => item.hari.includes('Sab'));
  } else {
    list = ACADEMIC_DATA.jadwal;
  }

  // Sort list chronologically by start time (jam_mulai)
  list.sort((a, b) => {
    const timeA = parseTimeToMinutes(a.jam_mulai);
    const timeB = parseTimeToMinutes(b.jam_mulai);
    return timeA - timeB;
  });

  // Filter Search
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(item => 
      item.mata_kuliah.toLowerCase().includes(q) ||
      (item.tim_pengajar || []).some(d => d.nama.toLowerCase().includes(q))
    );
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--text-secondary); background: var(--bg-surface); border-radius: var(--radius-md); border: 1px dashed var(--border-subtle);">
        🔍 Tidak ditemukan mata kuliah yang sesuai dengan kata kunci "${searchQuery}".
      </div>
    `;
    return;
  }

  container.innerHTML = list.map((item) => {
    // Deteksi Pertemuan Aktif Hari Ini atau Pertemuan Terdekat
    const activeMeeting = (item.pertemuan || []).find(p => p.tanggal === todayISO);
    const nextMeeting = !activeMeeting ? (item.pertemuan || []).find(p => p.tanggal >= todayISO) : null;
    const currentMeeting = activeMeeting || nextMeeting;

    const isMeetLink = (ACADEMIC_DATA.default_zoom?.link || '').includes('meet.google.com');
    const onlineLabel = isMeetLink ? 'Google Meet' : 'Zoom';
    const roomLabel = (currentMeeting && currentMeeting.lokasi_link && !/^https?:\/\//i.test(currentMeeting.lokasi_link))
      ? currentMeeting.lokasi_link
      : ACADEMIC_DATA.default_ruangan;

    const isOnlineToday = activeMeeting
      ? String(activeMeeting.metode || '').toLowerCase() === 'online'
      : (item.tanggal_online || []).includes(todayISO);
    const isOfflineToday = activeMeeting
      ? String(activeMeeting.metode || '').toLowerCase() !== 'online'
      : (item.tanggal_offline || []).includes(todayISO);

    let modeBadge = `<span class="badge-mode offline">🟢 Berselang Online/Offline</span>`;
    if (activeMeeting && activeMeeting.status === 'Libur') {
      modeBadge = `<span class="badge-mode" style="background: rgba(239,68,68,0.16); color: #ef4444; border: 1px solid rgba(239,68,68,0.35);">❌ Ditiadakan / Ditunda</span>`;
    } else if (isOnlineToday) {
      modeBadge = `<span class="badge-mode online">🌐 Hari Ini: ONLINE (${onlineLabel})</span>`;
    } else if (isOfflineToday) {
      modeBadge = `<span class="badge-mode offline">🟢 Hari Ini: OFFLINE (${roomLabel})</span>`;
    }

    const formatMeetingStatusPill = (status) => {
      if (!status) return '';
      if (status === 'FIX') return `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;background:rgba(16,185,129,0.16);color:#10b981;">✅ Terkonfirmasi</span>`;
      if (status === 'Berubah') return `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;background:rgba(245,158,11,0.18);color:#f59e0b;">⚠️ Perubahan Jadwal</span>`;
      if (status === 'Libur') return `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;background:rgba(239,68,68,0.16);color:#ef4444;">❌ Ditiadakan / Ditunda</span>`;
      return `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;background:rgba(148,163,184,0.18);color:#94a3b8;">⏳ Menunggu konfirmasi dosen</span>`;
    };

    let meetingBadgeHtml = '';
    let topicPreviewHtml = '';

    if (activeMeeting) {
      meetingBadgeHtml = `
        <div class="card-meeting-badge active">
          <span>🎯</span>
          <div>
            <strong>Hari Ini:${activeMeeting.sesi ? ` Pertemuan ke-${activeMeeting.sesi}` : ' Sesi Kuliah'}</strong> (${activeMeeting.metode || 'Offline'})<br>
            <span style="font-size: 0.74rem;">👨‍🏫 Dosen Pengampu: <strong>${activeMeeting.dosen_pengajar || '-'}</strong></span><br>
            ${formatMeetingStatusPill(activeMeeting.status)}
            ${activeMeeting.catatan ? `<div style="font-size:0.74rem;margin-top:4px;color:var(--text-secondary);">📝 ${activeMeeting.catatan}</div>` : ''}
          </div>
        </div>
      `;
      if (activeMeeting.topik) {
        topicPreviewHtml = `
          <div class="card-topic-preview">
            📖 <strong>Topik Hari Ini:</strong> <em>${activeMeeting.topik}</em>
          </div>
        `;
      }
    } else if (nextMeeting) {
      meetingBadgeHtml = `
        <div class="card-meeting-badge upcoming">
          <span>📌</span>
          <div>
            <strong>Pertemuan Terdekat:${nextMeeting.sesi ? ` Sesi ${nextMeeting.sesi}` : ''} (${nextMeeting.tanggal})</strong><br>
            <span style="font-size: 0.74rem;">👨‍🏫 Dosen Bertugas: <strong>${nextMeeting.dosen_pengajar || '-'}</strong></span><br>
            ${formatMeetingStatusPill(nextMeeting.status)}
            ${nextMeeting.catatan ? `<div style="font-size:0.74rem;margin-top:4px;color:var(--text-secondary);">📝 ${nextMeeting.catatan}</div>` : ''}
          </div>
        </div>
      `;
      if (nextMeeting.topik) {
        topicPreviewHtml = `
          <div class="card-topic-preview">
            📖 <strong>Topik${nextMeeting.sesi ? ` Sesi ${nextMeeting.sesi}` : ''}:</strong> <em>${nextMeeting.topik}</em>
          </div>
        `;
      }
    }

    const displayJamMulai = (currentMeeting && currentMeeting.jam_mulai) || item.jam_mulai;
    const displayJamSelesai = (currentMeeting && currentMeeting.jam_selesai) || item.jam_selesai;

    return `
      <div class="schedule-card">
        <div>
          <div class="card-header">
            <span class="card-time-badge">⏰ ${item.hari}, ${displayJamMulai} - ${displayJamSelesai} WITA</span>
            ${modeBadge}
          </div>

          <h3 class="card-title">${item.mata_kuliah}</h3>
          <p class="card-desc">${item.deskripsi || 'Mata kuliah inti Program Studi Magister Ilmu Komunikasi FISIP ULM.'}</p>

          ${meetingBadgeHtml}
          ${topicPreviewHtml}

          <div class="card-lecturers">
            <div class="lecturer-label">Tim Dosen Pengajar:</div>
            ${(item.tim_pengajar || []).map(d => {
              const isAssignedCurrent = currentMeeting && currentMeeting.dosen_pengajar && (d.nama.includes(currentMeeting.dosen_pengajar) || currentMeeting.dosen_pengajar.includes(d.nama));
              return `
                <div class="lecturer-item ${isAssignedCurrent ? 'assigned-current' : ''}">
                  <span class="lecturer-name">
                    ${d.nama} ${isAssignedCurrent ? ' <span style="color: #10b981; font-weight: 700;">(Bertugas Sesi Ini)</span>' : ''}
                  </span>
                  ${d.no_hp ? `
                    <a href="https://wa.me/${d.no_hp}?text=${encodeURIComponent(`Assalamu'alaikum Wr. Wb. Selamat Pagi Bapak/Ibu ${d.nama}.\n\nSaya mahasiswa Magister Ilmu Komunikasi FISIP ULM Angkatan 2026 ingin mengonfirmasi perkuliahan mata kuliah *${item.mata_kuliah}*. Terima kasih.`)}" target="_blank" class="wa-lecturer-link">
                      💬 Hubungi
                    </a>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card-footer">
          <div class="location-info">
            🏢 Ruang ${ACADEMIC_DATA.default_ruangan} / 🌐 Zoom
          </div>
          <div class="action-buttons">
            <button class="btn-icon btn-syllabus" onclick="openSyllabusModal('${item.id}')" title="Lihat 16 Rincian Pertemuan & Dosen Bertugas">
              📖 16 Pertemuan (RPS)
            </button>
            <a href="${ACADEMIC_DATA.default_zoom.link}" target="_blank" class="btn-icon" onclick="copyZoomInfo()">
              🚀 Zoom
            </a>
            <button class="btn-icon" onclick="copyCourseBroadcast('${item.id}')" title="Salin format WA mata kuliah">
              📋 Salin WA
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// 6. Render Kalender Semester Ganjil 2026
function renderCalendar() {
  const container = document.getElementById('calendarMonthsGrid');
  if (!container) return;

  const months = [
    { name: 'September 2026', key: '2026-09' },
    { name: 'Oktober 2026', key: '2026-10' },
    { name: 'November 2026', key: '2026-11' },
    { name: 'Desember 2026', key: '2026-12' }
  ];

  const allDatesMap = new Map();
  ACADEMIC_DATA.jadwal.forEach(matkul => {
    (matkul.tanggal_offline || []).forEach(date => {
      allDatesMap.set(date, { type: 'offline', day: matkul.hari });
    });
    (matkul.tanggal_online || []).forEach(date => {
      allDatesMap.set(date, { type: 'online', day: matkul.hari });
    });
  });

  const sortedDates = Array.from(allDatesMap.keys()).sort();

  container.innerHTML = months.map(m => {
    const monthDates = sortedDates.filter(d => d.startsWith(m.key));

    return `
      <div class="month-card">
        <h4 class="month-title">📅 ${m.name}</h4>
        <div class="dates-list">
          ${monthDates.map(d => {
            const info = allDatesMap.get(d);
            const dateNum = parseInt(d.split('-')[2], 10);
            const isOnline = info.type === 'online';

            return `
              <div class="date-row ${isOnline ? 'is-online' : 'is-offline'}" onclick="showDateModal('${d}')">
                <span><strong>${info.day}, ${dateNum} ${m.name.split(' ')[0]}</strong></span>
                <span class="badge-mode ${isOnline ? 'online' : 'offline'}">
                  ${isOnline ? '🌐 ONLINE (Zoom)' : `🟢 OFFLINE (${ACADEMIC_DATA.default_ruangan})`}
                </span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
}

// 7. Render Directory Dosen
function renderLecturerDirectory() {
  const container = document.getElementById('lecturerGrid');
  if (!container) return;

  container.innerHTML = (ACADEMIC_DATA.daftar_dosen || []).map(d => {
    const initials = d.nama.split(' ').filter(w => !w.includes('.') && w.length > 1).map(w => w[0]).slice(0, 2).join('') || 'DS';
    
    return `
      <div class="lecturer-card">
        <div>
          <div class="lecturer-avatar">${initials}</div>
          <h4 class="lecturer-card-title">${d.nama}</h4>
          <div class="lecturer-matkul-tag">
            📚 ${d.matkul ? d.matkul.join(', ') : 'Dosen Pengampu'}
          </div>
        </div>

        <div>
          ${d.no_hp ? `
            <a href="https://wa.me/${d.no_hp}?text=${encodeURIComponent(`Assalamu'alaikum Warahmatullahi Wabarakatuh,\nSelamat Pagi Bapak/Ibu ${d.nama}.\n\nSaya mahasiswa Magister Ilmu Komunikasi FISIP ULM Angkatan 2026 ingin mengonfirmasi jadwal perkuliahan. Terima kasih.`)}" target="_blank" class="lecturer-contact-btn">
              💬 Chat WhatsApp (+${d.no_hp})
            </a>
          ` : `
            <div style="font-size: 0.8rem; color: var(--text-muted); text-align: center; padding: 10px;">
              ⏳ Nomor kontak dalam konfirmasi
            </div>
          `}
        </div>
      </div>
    `;
  }).join('');
}

// 8. Section 4: Aksi Pengumuman WAG & Reminder Dosen
function getTodayOrUpcomingClasses() {
  const today = new Date();
  const todayISO = formatDateISO(today);

  let activeClasses = ACADEMIC_DATA.jadwal.filter(m => 
    (m.tanggal_offline || []).includes(todayISO) || (m.tanggal_online || []).includes(todayISO)
  );

  let isTodayActive = true;
  let targetDate = today;
  let targetISO = todayISO;

  if (activeClasses.length === 0) {
    isTodayActive = false;
    // Ambil jadwal Jum'at terdekat sebagai default preview
    activeClasses = ACADEMIC_DATA.jadwal.filter(m => m.hari.includes('Jum'));
  }

  const isOnline = activeClasses.some(m => (m.tanggal_online || []).includes(targetISO));

  return {
    classes: activeClasses,
    isToday: isTodayActive,
    isOnline: isOnline,
    targetDate: targetDate
  };
}

// Helper: Storage key for PJ Customizer
function getPjCustomizerKey() {
  const todayISO = formatDateISO(new Date());
  return `sijadwal_pj_customizer_${todayISO}`;
}

function getPjCustomizerData() {
  const saved = localStorage.getItem(getPjCustomizerKey());
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error('Gagal parsing customizer data:', e);
    }
  }
  return {
    selectedLecturers: {},
    customNote: ''
  };
}

function savePjCustomizerData(data) {
  localStorage.setItem(getPjCustomizerKey(), JSON.stringify(data));
}

window.togglePjCustomizer = function() {
  const container = document.getElementById('pjCustomizerContainer');
  const toggleBtn = document.getElementById('pjCustomizerToggleIcon');
  if (!container) return;

  const isOpen = container.classList.toggle('open');
  if (toggleBtn) {
    toggleBtn.textContent = isOpen ? '▲ Sembunyikan' : '⚙️ Sesuaikan';
  }
};

window.toggleCourseLecturer = function(matkulName, lecturerName) {
  const data = getPjCustomizerData();
  const currentClass = ACADEMIC_DATA.jadwal.find(m => m.mata_kuliah === matkulName);
  const allLecturers = currentClass ? (currentClass.tim_pengajar || []).map(d => d.nama) : [];

  if (!data.selectedLecturers[matkulName]) {
    data.selectedLecturers[matkulName] = allLecturers.filter(n => n !== lecturerName);
  } else {
    const list = data.selectedLecturers[matkulName];
    if (list.includes(lecturerName)) {
      data.selectedLecturers[matkulName] = list.filter(n => n !== lecturerName);
    } else {
      data.selectedLecturers[matkulName] = [...list, lecturerName];
    }
  }

  savePjCustomizerData(data);
  renderPjCustomizer();
  updateBroadcastPreviewOnly();
};

window.onPjCustomNoteChange = function() {
  const noteInput = document.getElementById('pjCustomNoteInput');
  if (!noteInput) return;

  const data = getPjCustomizerData();
  data.customNote = noteInput.value;
  savePjCustomizerData(data);
  updateBroadcastPreviewOnly();
};

window.resetPjCustomizer = function() {
  localStorage.removeItem(getPjCustomizerKey());
  const noteInput = document.getElementById('pjCustomNoteInput');
  if (noteInput) noteInput.value = '';
  renderPjCustomizer();
  updateBroadcastPreviewOnly();
  showToast('🔄 Pilihan dosen & catatan telah direset ke default silabus.');
};

function renderPjCustomizer() {
  const container = document.getElementById('pjLecturerSelectors');
  const noteInput = document.getElementById('pjCustomNoteInput');
  if (!container) return;

  const scheduleInfo = getTodayOrUpcomingClasses();
  const customizerData = getPjCustomizerData();

  if (noteInput && document.activeElement !== noteInput) {
    noteInput.value = customizerData.customNote || '';
  }

  if (scheduleInfo.classes.length === 0) {
    container.innerHTML = `<div style="font-size: 0.78rem; color: var(--text-muted);">Tidak ada mata kuliah aktif untuk disesuaikan.</div>`;
    return;
  }

  container.innerHTML = scheduleInfo.classes.map((m, idx) => {
    const allLecturers = (m.tim_pengajar || []).map(d => d.nama);
    const selectedList = customizerData.selectedLecturers[m.mata_kuliah] || allLecturers;

    return `
      <div class="pj-course-selector-group">
        <div class="pj-course-title">
          <span>${idx + 1}️⃣</span>
          <span>${m.mata_kuliah}</span>
          <span style="font-size: 0.72rem; color: var(--text-muted); font-weight: 500;">(${m.jam_mulai} WITA)</span>
        </div>
        <div class="pj-lecturer-chips">
          ${allLecturers.map(name => {
            const isSelected = selectedList.includes(name);
            return `
              <div class="pj-lecturer-chip ${isSelected ? 'active' : ''}" onclick="toggleCourseLecturer('${m.mata_kuliah}', '${name}')" title="Klik untuk memilih dosen yang mengajar hari ini">
                <span>${isSelected ? '✓' : '＋'}</span>
                <span>${name}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
}

function updateBroadcastPreviewOnly() {
  const previewBox = document.getElementById('broadcastPreviewBox');
  if (previewBox) {
    previewBox.textContent = generateBroadcastMessageText();
  }
}

function generateBroadcastMessageText() {
  const data = getTodayOrUpcomingClasses();
  const dateFormatted = data.targetDate.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const zoom = ACADEMIC_DATA.default_zoom;
  const ruangan = ACADEMIC_DATA.default_ruangan;
  const customizerData = getPjCustomizerData();

  let headerNote = data.isToday 
    ? `📢 *PENGUMUMAN PERKULIAHAN HARI INI*` 
    : `📢 *JADWAL PERKULIAHAN (PRATINJAU JUM'AT)*`;

  let modeText = data.isOnline 
    ? `🌐 *Metode: KULIAH DARING (ONLINE ZOOM)*\n🔗 Link Zoom: ${zoom.link}\n🔑 Meeting ID: ${zoom.meeting_id}\n🔐 Passcode: ${zoom.passcode}`
    : `🟢 *Metode: TATAP MUKA (OFFLINE KAMPUS)*\n🏢 Ruangan: Ruang ${ruangan} (Lantai 1)\n🏛️ Lokasi: Gedung Pascasarjana FISIP ULM`;

  let matkulListText = data.classes.map((m, idx) => {
    const allLecturers = (m.tim_pengajar || []).map(d => d.nama);
    const selectedList = customizerData.selectedLecturers[m.mata_kuliah] || allLecturers;
    const activeLecturers = selectedList.length > 0 ? selectedList : allLecturers;
    const lecturerNames = activeLecturers.join(', ');

    const dateISO = formatDateISO(data.targetDate);
    const meeting = (m.pertemuan || []).find(p => p.tanggal === dateISO);

    let info = `${idx + 1}️⃣ *${m.mata_kuliah}* (${m.sks} SKS)\n`;
    if (meeting) {
      info += `   📌 Sesi: Pertemuan ke-${meeting.sesi}\n`;
      info += `   🎯 Topik: ${meeting.topik}\n`;
    }
    info += `   ⏰ Waktu: ${m.jam_mulai} - ${m.jam_selesai} WITA\n`;
    info += `   👥 Dosen Pengampu: ${lecturerNames}`;
    return info;
  }).join('\n\n');

  let customNoteText = '';
  if (customizerData.customNote && customizerData.customNote.trim()) {
    customNoteText = `\n\n📌 *Catatan Khusus dari Dosen / PJ Kelas:*\n_${customizerData.customNote.trim()}_`;
  }

  return `${headerNote}
🎓 *Magister Ilmu Komunikasi FISIP ULM*
👥 Angkatan 2026
🗓️ ${dateFormatted}
━━━━━━━━━━━━━━━━━━━━

${matkulListText}
${customNoteText}
━━━━━━━━━━━━━━━━━━━━
${modeText}

Selamat mengikuti perkuliahan rekan-rekan mahasiswa! Semoga sukses dan lancar selalu. ✨🎓`;
}

// Helper: Storage key for lecturer confirmation status
function getLecturerStatusKey() {
  const todayISO = formatDateISO(new Date());
  return `sijadwal_lecturer_status_${todayISO}`;
}

function getLecturerStatusMap() {
  const saved = localStorage.getItem(getLecturerStatusKey());
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error('Gagal parsing status dosen:', e);
    }
  }
  return {};
}

window.setLecturerStatus = function(lecturerName, status) {
  const map = getLecturerStatusMap();
  map[lecturerName] = status;
  localStorage.setItem(getLecturerStatusKey(), JSON.stringify(map));
  renderBroadcastTab();

  if (status === 'changed') {
    showToast(`🟡 Status ${lecturerName}: Ada Perubahan. Klik "⚡ Buat Revisi WAG" untuk membuat pengumuman.`);
  } else if (status === 'postponed') {
    showToast(`🔴 Status ${lecturerName}: Perkuliahan Ditunda.`);
  } else {
    showToast(`🟢 Status ${lecturerName}: Terkonfirmasi Bisa Hadir.`);
  }
};

function renderBroadcastTab() {
  const previewBox = document.getElementById('broadcastPreviewBox');
  const badgeEl = document.getElementById('broadcastStatusBadge');
  const lecturersList = document.getElementById('todayLecturersList');

  const data = getTodayOrUpcomingClasses();
  const text = generateBroadcastMessageText();

  renderPjCustomizer();

  if (previewBox) {
    previewBox.textContent = text;
  }

  if (badgeEl) {
    if (data.isToday) {
      badgeEl.className = data.isOnline ? 'badge-mode online' : 'badge-mode offline';
      badgeEl.textContent = data.isOnline ? '🌐 Hari Ini: ONLINE (Zoom)' : `🟢 Hari Ini: OFFLINE (${ACADEMIC_DATA.default_ruangan})`;
    } else {
      badgeEl.className = 'badge-mode offline';
      badgeEl.textContent = 'ℹ️ Pratinjau Jadwal Kuliah';
    }
  }

  if (lecturersList) {
    const lecturersMap = new Map();
    data.classes.forEach(m => {
      (m.tim_pengajar || []).forEach(d => {
        if (!lecturersMap.has(d.nama)) {
          lecturersMap.set(d.nama, { ...d, matkul: m.mata_kuliah, jam: m.jam_mulai, hari: m.hari });
        }
      });
    });

    const lecturers = Array.from(lecturersMap.values());
    const statusMap = getLecturerStatusMap();

    if (lecturers.length === 0) {
      lecturersList.innerHTML = `
        <div style="text-align: center; color: var(--text-secondary); padding: 20px;">
          Tidak ada daftar dosen untuk sesi ini.
        </div>
      `;
      return;
    }

    lecturersList.innerHTML = lecturers.map(d => {
      const modeDesc = data.isOnline ? 'Online via Zoom Meeting' : `Tatap Muka di Ruang ${ACADEMIC_DATA.default_ruangan}`;
      const reminderText = `Assalamu'alaikum Warahmatullahi Wabarakatuh,\nSelamat Pagi Bapak/Ibu ${d.nama}.\n\nMohon izin mengonfirmasi dan mengingatkan perkuliahan Magister Ilmu Komunikasi FISIP ULM untuk mata kuliah *${d.matkul}* pada hari ini (${d.hari}, ${d.jam} WITA) yang dijadwalkan secara ${modeDesc}.\n\nApakah perkuliahan dapat dimulai sesuai jadwal? Terima kasih banyak Bapak/Ibu. 🙏`;
      
      const currentStatus = statusMap[d.nama] || 'ok';

      return `
        <div class="lecturer-reminder-item">
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 10px; flex-wrap: wrap;">
            <div class="lecturer-reminder-info">
              <div class="lecturer-reminder-name">${d.nama}</div>
              <div class="lecturer-reminder-sub">📚 ${d.matkul} (${d.jam} WITA)</div>
            </div>
            ${d.no_hp ? `
              <a href="https://wa.me/${d.no_hp}?text=${encodeURIComponent(reminderText)}" target="_blank" class="lecturer-reminder-btn">
                <span>💬</span> Ingatkan Dosen
              </a>
            ` : `
              <span style="font-size: 0.75rem; color: var(--text-muted);">Kontak belum ada</span>
            `}
          </div>

          <div class="lecturer-reminder-bottom">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span style="font-size: 0.72rem; color: var(--text-secondary); font-weight: 600;">Konfirmasi:</span>
              <div class="status-pill-group">
                <button class="status-pill-btn ${currentStatus === 'ok' ? 'active status-ok' : ''}" onclick="setLecturerStatus('${d.nama}', 'ok')" title="Dosen bisa hadir">
                  🟢 Hadir
                </button>
                <button class="status-pill-btn ${currentStatus === 'changed' ? 'active status-changed' : ''}" onclick="setLecturerStatus('${d.nama}', 'changed')" title="Ada perubahan dosen / jam">
                  🟡 Berubah
                </button>
                <button class="status-pill-btn ${currentStatus === 'postponed' ? 'active status-postponed' : ''}" onclick="setLecturerStatus('${d.nama}', 'postponed')" title="Kuliah ditunda">
                  🔴 Ditunda
                </button>
              </div>
            </div>

            ${currentStatus !== 'ok' ? `
              <button class="btn-quick-rev" onclick="openRevisionModal({ matkul: '${d.matkul}', type: '${currentStatus === 'postponed' ? 'reschedule' : 'dosen'}', detail: '${currentStatus === 'postponed' ? 'Jadwal perkuliahan ditunda sementara' : `Digantikan oleh Dosen Pengganti (Semula: ${d.nama})`}' })">
                ⚡ Buat Revisi WAG
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  }
}

window.copyFullBroadcastWAG = function() {
  const text = generateBroadcastMessageText();
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('✅ Format Pesan Broadcast WAG berhasil disalin ke Clipboard!');
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
};

window.shareBroadcastToWA = function() {
  const text = generateBroadcastMessageText();
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
};

// Revision Generator Functions
window.openRevisionModal = function(prefill = null) {
  const overlay = document.getElementById('revisionModalOverlay');
  if (!overlay) return;

  const matkulSelect = document.getElementById('inputRevMatkul');
  const typeSelect = document.getElementById('inputRevType');
  const detailInput = document.getElementById('inputRevDetail');
  const notesInput = document.getElementById('inputRevNotes');

  const allCourses = ACADEMIC_DATA.jadwal || [];
  matkulSelect.innerHTML = allCourses.map(m => `
    <option value="${m.mata_kuliah}">${m.mata_kuliah} (${m.hari})</option>
  `).join('');

  if (prefill) {
    if (prefill.matkul) {
      const matchOpt = Array.from(matkulSelect.options).find(opt => 
        opt.value.toLowerCase().includes(prefill.matkul.toLowerCase()) ||
        prefill.matkul.toLowerCase().includes(opt.value.toLowerCase())
      );
      if (matchOpt) matkulSelect.value = matchOpt.value;
    }
    if (prefill.type) typeSelect.value = prefill.type;
    if (prefill.detail) detailInput.value = prefill.detail;
    if (prefill.notes) notesInput.value = prefill.notes;
  } else {
    detailInput.value = '';
    notesInput.value = '';
  }

  updateRevisionPreview();
  overlay.classList.add('active');
};

window.closeRevisionModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('revisionModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

window.updateRevisionPreview = function() {
  const previewBox = document.getElementById('revisionPreviewBox');
  const typeSelect = document.getElementById('inputRevType');
  const matkulSelect = document.getElementById('inputRevMatkul');
  const detailInput = document.getElementById('inputRevDetail');
  const notesInput = document.getElementById('inputRevNotes');
  const labelDetail = document.getElementById('labelRevDetail');

  if (!previewBox || !typeSelect || !matkulSelect) return;

  const type = typeSelect.value;
  const matkulName = matkulSelect.value;
  const detail = detailInput.value.trim();
  const notes = notesInput.value.trim();

  // Update dynamic label and placeholder
  if (labelDetail) {
    if (type === 'dosen') {
      labelDetail.textContent = 'Dosen Pengganti Hari Ini';
      detailInput.placeholder = 'Contoh: Digantikan oleh Dr. Siswanto, S.Sos., M.Si';
    } else if (type === 'waktu') {
      labelDetail.textContent = 'Waktu / Jam Kuliah Baru (WITA)';
      detailInput.placeholder = 'Contoh: Digeser menjadi pukul 14.00 - 16.30 WITA';
    } else if (type === 'mode') {
      labelDetail.textContent = 'Ruang Baru / Tautan Zoom Baru';
      detailInput.placeholder = 'Contoh: Dialihkan ke Tatap Muka Ruang G1.103';
    } else if (type === 'reschedule') {
      labelDetail.textContent = 'Status / Jadwal Pengganti';
      detailInput.placeholder = 'Contoh: Ditiadakan hari ini, dijadwalkan ulang Sabtu depan';
    }
  }

  const today = new Date();
  const dateFormatted = today.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const courseObj = (ACADEMIC_DATA.jadwal || []).find(m => m.mata_kuliah === matkulName) || {};
  const timeInfo = courseObj.jam_mulai ? `${courseObj.jam_mulai} - ${courseObj.jam_selesai} WITA` : 'Sesuai Jadwal';
  const origLecturers = courseObj.tim_pengajar ? courseObj.tim_pengajar.map(d => d.nama).join(', ') : '-';
  const zoom = ACADEMIC_DATA.default_zoom || {};

  let changeTitle = '';
  let changeDetail = '';

  if (type === 'dosen') {
    changeTitle = '👨‍🏫 *PERGANTIAN DOSEN PENGAMPU HARI INI*';
    changeDetail = `Dosen Pengampu dialihkan kepada:\n👉 *${detail || 'Dosen Pengganti (Konfirmasi Dosen)'}*`;
  } else if (type === 'waktu') {
    changeTitle = '⏰ *PENYESUAIAN / PERGESERAN JAM KULIAH*';
    changeDetail = `Waktu Perkuliahan Berubah Menjadi:\n👉 *${detail || 'Jam Perkuliahan Baru (WITA)'}*`;
  } else if (type === 'mode') {
    changeTitle = '🌐 *PERUBAHAN RUANG / LINK ZOOM KULIAH*';
    changeDetail = `Metode / Ruangan dialihkan ke:\n👉 *${detail || `Zoom Meeting / Ruang ${ACADEMIC_DATA.default_ruangan}`}*`;
  } else if (type === 'reschedule') {
    changeTitle = '🗓️ *PEMBERITAHUAN PENUNDAAN PERKULIAHAN*';
    changeDetail = `Status Perkuliahan:\n👉 *${detail || 'DITUNDA / DIJADWALKAN ULANG (RESCHEDULE)'}*`;
  }

  let text = `⚠️ ${changeTitle} ⚠️
🎓 *Magister Ilmu Komunikasi FISIP ULM*
👥 Angkatan 2026
🗓️ Hari/Tgl: ${dateFormatted}
━━━━━━━━━━━━━━━━━━━━

📚 *Mata Kuliah:* ${matkulName}
⏰ *Jadwal Asli:* ${timeInfo}
👥 *Tim Dosen:* ${origLecturers}

📢 *Keterangan Perubahan:*
${changeDetail}
${notes ? `\n📝 *Pesan / Arahan Dosen:*\n"${notes}"\n` : ''}
━━━━━━━━━━━━━━━━━━━━
🔗 *Link Zoom Meeting:* ${zoom.link}
🔑 Meeting ID: ${zoom.meeting_id} | Pass: ${zoom.passcode}

Mohon perhatian seluruh rekan-rekan mahasiswa. Terima kasih. 🙏`;

  previewBox.textContent = text;
};

window.copyRevisionText = function() {
  const previewBox = document.getElementById('revisionPreviewBox');
  if (!previewBox) return;
  const text = previewBox.textContent;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('✅ Format Pesan Revisi WAG berhasil disalin!');
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
};

window.shareRevisionToWA = function() {
  const previewBox = document.getElementById('revisionPreviewBox');
  if (!previewBox) return;
  const text = previewBox.textContent;
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
};

// 9. Section 5: Assignment Tracker (Info & Tugas) with Weekly Cycle, Cloud Sync & Google Drive
const DEFAULT_INITIAL_TASKS = [
  {
    id: 'task-media-1',
    matkul: 'Media dan Teknologi Komunikasi',
    pekan: 'current',
    title: 'Buat dalam bentuk makalah / Artikel Jurnal dan PPT untuk presentasi. Gunakan referensi terbaru, khususnya jurnal-jurnal 15 tahun terakhir (minimal Sinta 4 ke atas / Scopus). Dan jurnalnya harus benar-benar ada. Apabila jurnalnya tidak ada, akan mengurangi poin.',
    deadline: 'Kumpul filenya tanggal 9, Jam 12.00 WITA. Dibuat di Gdrive oleh Ketua Kelas.',
    notes: 'Pilih salah satu:\n1. Mahasiswa memilih satu media/organisasi yang mengalami transformasi akibat teknologi digital, misalnya Kompas, Tempo, TVRI, Netflix, TikTok, atau media lokal. Analisis perubahan produksi, distribusi, audiens, dan model bisnis. Buat dalam bentuk makalah dan PPT untuk presentasi.\n2. Memilih satu kasus viral/hoaks kemudian menganalisis pola penyebaran, aktor, framing, teknologi, dan strategi penanganannya.\n3. Mengkaji penggunaan generative AI seperti ChatGPT, Gemini, dll dan implikasinya bagi profesi komunikasi.',
    driveUrl: '',
    completed: false,
    createdAt: '2026-10-06T10:00:00.000Z'
  },
  {
    id: 'task-filsafat-1',
    matkul: 'Filsafat Ilmu Komunikasi',
    pekan: 'current',
    title: 'Mengerjakan teori komunikasi dari buku yang dishare oleh pak Fahri ,',
    deadline: 'Kamis, 8 Oktober 2026',
    notes: 'Satu kelompok akan mengerjakan teori komunikasi dari buku yang dishare oleh pak Fahri , cukup satu teori saja ,\n\nagar bisa di presentasikan Minggu depan ,ada makalah dibuatkan,ppt di presentasikan, print out ke nazar dan softcopynya juga di kumpulkan\n\nDikumpulkan kamis 8 Oktober',
    driveUrl: '',
    completed: false,
    createdAt: '2026-10-06T10:00:00.000Z'
  }
];

const CLOUD_SYNC_STORAGE_KEY = 'sijadwal_tasks';
const CLOUD_SYNC_TIMESTAMP_KEY = 'sijadwal_tasks_last_sync';
const CLOUD_SYNC_BIN_ID = 'mikom2026_papan_tugas';

let currentTaskFilter = 'this-week';

function getCurrentAcademicWeekInfo() {
  const semesterStart = new Date('2026-08-31T00:00:00');
  const now = new Date();
  
  const diffTime = now.getTime() - semesterStart.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  let weekNum = Math.floor(diffDays / 7) + 1;

  if (weekNum < 1) weekNum = 1;
  if (weekNum > 16) weekNum = 16;

  const weekStart = new Date(semesterStart.getTime() + (weekNum - 1) * 7 * 24 * 60 * 60 * 1000);
  const weekEnd = new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
  const startStr = `${weekStart.getDate()} ${months[weekStart.getMonth()]}`;
  const endStr = `${weekEnd.getDate()} ${months[weekEnd.getMonth()]} ${weekEnd.getFullYear()}`;

  return {
    weekNum,
    label: `Pekan ${weekNum} (${startStr} - ${endStr})`,
    shortLabel: `Pekan ${weekNum}`,
    isUts: weekNum === 8,
    isUas: weekNum === 16
  };
}

function isTaskInCurrentWeek(t) {
  const currentWeek = getCurrentAcademicWeekInfo().weekNum;
  
  if (t.pekan === 'current') return true;
  if (t.pekan && t.pekan !== 'general') {
    return parseInt(t.pekan, 10) === currentWeek;
  }
  
  // Default: if unfinished or created within the 7-day weekly window
  if (!t.completed) return true;
  
  if (t.createdAt) {
    const createdTime = new Date(t.createdAt).getTime();
    const nowTime = new Date().getTime();
    const daysDiff = (nowTime - createdTime) / (1000 * 60 * 60 * 24);
    return daysDiff <= 7;
  }
  return true;
}

function getTasks() {
  const masterTasks = (ACADEMIC_DATA && ACADEMIC_DATA.daftar_tugas && ACADEMIC_DATA.daftar_tugas.length > 0)
    ? ACADEMIC_DATA.daftar_tugas
    : DEFAULT_INITIAL_TASKS;

  const saved = localStorage.getItem(CLOUD_SYNC_STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch (e) {
      console.error('Gagal parsing sijadwal_tasks:', e);
    }
  }
  return masterTasks;
}

function saveTasks(tasks, pushToCloud = true) {
  localStorage.setItem(CLOUD_SYNC_STORAGE_KEY, JSON.stringify(tasks));
  localStorage.setItem(CLOUD_SYNC_TIMESTAMP_KEY, new Date().toISOString());
  if (pushToCloud) {
    pushTasksToCloud(tasks);
  }
}

const GSHEET_DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbx2oJwXKXdw-svMyEdYLMbY0XolmERpMXJe8sirZODiiUK57L5O8iv7XlS9sy-jteDg/exec';
const GSHEET_API_STORAGE_KEY = 'sijadwal_gsheet_api_url';

function getGSheetApiUrl() {
  return localStorage.getItem(GSHEET_API_STORAGE_KEY) || GSHEET_DEFAULT_API_URL;
}

function saveGSheetApiUrl(url) {
  if (url) {
    localStorage.setItem(GSHEET_API_STORAGE_KEY, url.trim());
  } else {
    localStorage.removeItem(GSHEET_API_STORAGE_KEY);
  }
}

// Background Cloud Sync Engine
let isCloudSyncing = false;

function setCloudStatus(statusText, isSyncing = false) {
  const pill = document.getElementById('cloudStatusPill');
  const txt = document.getElementById('cloudStatusText');
  if (!pill || !txt) return;

  txt.textContent = statusText;
  pill.classList.toggle('syncing', isSyncing);
}

async function syncTasksFromCloud(manualTrigger = false) {
  if (isCloudSyncing) return;
  isCloudSyncing = true;
  setCloudStatus('Menyinkronkan...', true);

  const gsheetUrl = getGSheetApiUrl();

  try {
    if (gsheetUrl) {
      // 1. Fetch directly from Google Apps Script Web App (Google Sheet)
      const res = await fetch(gsheetUrl, {
        method: 'GET',
        cache: 'no-store'
      });

      if (res && res.ok) {
        const data = await res.json();
        
        // A. Handle Tasks
        const tasksList = Array.isArray(data) ? data : (data.tasks || []);
        if (tasksList.length > 0) {
          saveTasks(tasksList, false);
          renderTasks();
        }

        // B. Handle Zoom & Room Settings from Sheet
        if (data.settings && Object.keys(data.settings).length > 0) {
          if (data.settings.default_ruangan) {
            ACADEMIC_DATA.default_ruangan = data.settings.default_ruangan;
            localStorage.setItem('sijadwal_custom_ruangan', data.settings.default_ruangan);
          }
          if (data.settings.zoom_link) {
            const z = {
              topik: "Zoom Meeting Ilmu Komunikasi FISIP ULM's",
              link: data.settings.zoom_link,
              meeting_id: data.settings.zoom_meeting_id || "-",
              passcode: data.settings.zoom_passcode || "-"
            };
            ACADEMIC_DATA.default_zoom = z;
            localStorage.setItem('sijadwal_custom_zoom', JSON.stringify(z));
          }
          updateGlobalRoomLabels();
        }

        // Helper normalisasi jam ("8.3" -> "08.30", "14" -> "14.00") & nama hari dari ISO date
        const normalizeWebTime = (val) => {
          if (val === null || val === undefined || val === '') return '';
          const raw = String(val).trim().replace(':', '.');
          if (/^\d{1,2}$/.test(raw)) return `${raw.padStart(2, '0')}.00`;
          const parts = raw.split('.');
          if (parts.length === 2) {
            const h = parts[0].padStart(2, '0');
            const m = parts[1].length === 1 ? `${parts[1]}0` : parts[1].padStart(2, '0');
            return `${h}.${m}`;
          }
          return raw;
        };
        const getDayNameFromISO = (isoStr) => {
          const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];
          const parts = String(isoStr || '').split('-').map(Number);
          if (parts.length !== 3) return '';
          return days[new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0)).getUTCDay()];
        };

        // C. Prioritas Utama: Sinkronisasi Real-time dari Tab "Jadwal" (1 Baris = 1 Pertemuan)
        if (Array.isArray(data.jadwal_pertemuan) && data.jadwal_pertemuan.length > 0) {
          const groupedByCourse = new Map();
          data.jadwal_pertemuan.forEach(row => {
            const key = String(row.mata_kuliah || '').trim();
            if (!key || !row.tanggal) return;
            if (!groupedByCourse.has(key)) groupedByCourse.set(key, []);
            groupedByCourse.get(key).push(row);
          });

          const todayISO = formatDateISO(new Date());

          groupedByCourse.forEach((rows, matkulName) => {
            rows.sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));
            let targetCourse = ACADEMIC_DATA.jadwal.find(
              m => m.mata_kuliah.toLowerCase() === matkulName.toLowerCase()
            );

            if (!targetCourse) {
              const firstRow = rows[0];
              targetCourse = {
                id: 'MK-SHEET-' + (ACADEMIC_DATA.jadwal.length + 1),
                hari: getDayNameFromISO(firstRow.tanggal) || "Jum'at",
                jam_mulai: normalizeWebTime(firstRow.jam_mulai) || '08.00',
                jam_selesai: normalizeWebTime(firstRow.jam_selesai) || '10.30',
                mata_kuliah: matkulName,
                tim_pengajar: firstRow.dosen ? [{ nama: firstRow.dosen, no_hp: firstRow.no_hp || '' }] : [],
                tanggal_offline: [],
                tanggal_online: [],
                pertemuan: []
              };
              ACADEMIC_DATA.jadwal.push(targetCourse);
            }

            targetCourse.tanggal_offline = [];
            targetCourse.tanggal_online = [];
            targetCourse.pertemuan = rows.map((r, idx) => {
              const metode = String(r.metode || 'Offline').trim();
              if (metode.toLowerCase() === 'online') {
                targetCourse.tanggal_online.push(r.tanggal);
              } else {
                targetCourse.tanggal_offline.push(r.tanggal);
              }
              return {
                sesi: r.pertemuan_ke || (idx + 1),
                tanggal: r.tanggal,
                metode: metode,
                jam_mulai: normalizeWebTime(r.jam_mulai),
                jam_selesai: normalizeWebTime(r.jam_selesai),
                dosen_pengajar: r.dosen || '',
                lokasi_link: r.lokasi_link || '',
                status: r.status || 'Menunggu',
                catatan: r.catatan || '',
                topik: r.topik || ''
              };
            });

            // Perbarui jam & hari kartu sesuai pertemuan hari ini atau pertemuan terdekat berikutnya
            const activeOrNext =
              targetCourse.pertemuan.find(p => p.tanggal === todayISO) ||
              targetCourse.pertemuan.find(p => p.tanggal >= todayISO) ||
              targetCourse.pertemuan[targetCourse.pertemuan.length - 1];

            if (activeOrNext) {
              const derivedDay = getDayNameFromISO(activeOrNext.tanggal);
              if (derivedDay) targetCourse.hari = derivedDay;
              if (activeOrNext.jam_mulai) targetCourse.jam_mulai = activeOrNext.jam_mulai;
              if (activeOrNext.jam_selesai) targetCourse.jam_selesai = activeOrNext.jam_selesai;
              if (activeOrNext.dosen_pengajar) targetCourse.dosen_pengajar_aktif = activeOrNext.dosen_pengajar;
            }
          });

          initTodaySpotlight();
          const activeDayBtn = document.querySelector('.mobile-day-btn.active');
          const dayKey = activeDayBtn ? activeDayBtn.getAttribute('data-day') : 'today';
          renderScheduleCards(dayKey);
          renderCalendar();
          renderBroadcastTab();
          renderLecturerDirectory();
        } else if (data.schedule && Array.isArray(data.schedule) && data.schedule.length > 0) {
          // Fallback: Tab "PenyesuaianJadwal" lama jika tab "Jadwal" belum diisi
          data.schedule.forEach(adj => {
            const targetCourse = ACADEMIC_DATA.jadwal.find(m => m.id === adj.matkulId || m.mata_kuliah === adj.mataKuliah);
            if (targetCourse) {
              if (adj.hari) targetCourse.hari = adj.hari;
              if (adj.jamMulai) targetCourse.jam_mulai = normalizeWebTime(adj.jamMulai);
              if (adj.jamSelesai) targetCourse.jam_selesai = normalizeWebTime(adj.jamSelesai);
              if (adj.dosenPengajar) targetCourse.dosen_pengajar_aktif = adj.dosenPengajar;
            }
          });
          initTodaySpotlight();
          const activeDayBtn = document.querySelector('.mobile-day-btn.active');
          const dayKey = activeDayBtn ? activeDayBtn.getAttribute('data-day') : 'today';
          renderScheduleCards(dayKey);
          renderCalendar();
          renderBroadcastTab();
        }

        setCloudStatus('📊 Tersinkron Google Sheet');
        if (manualTrigger) {
          showToast('✅ Seluruh data tugas, jadwal, & link Zoom berhasil disinkronkan dari Google Sheet!');
        }
        return;
      }
    } else {
      // 2. Fallback to Cloud KV / local sync
      const res = await fetch(`https://kvdb.io/KVKW9d9pA4n7Fk5Ua5x2fB/${CLOUD_SYNC_BIN_ID}`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        cache: 'no-store'
      }).catch(() => null);

      if (res && res.ok) {
        const cloudData = await res.json();
        if (Array.isArray(cloudData) && cloudData.length > 0) {
          saveTasks(cloudData, false);
          renderTasks();
          setCloudStatus('Tersinkron Online');
          if (manualTrigger) {
            showToast('✅ Data tugas berhasil disinkronkan dari server Cloud!');
          }
          return;
        }
      }
    }
  } catch (err) {
    console.log('Sync cloud notice:', err);
  } finally {
    isCloudSyncing = false;
    const isGsheet = !!getGSheetApiUrl();
    setCloudStatus(isGsheet ? '📊 Tersinkron Google Sheet' : 'Tersinkron Online');
  }
}

async function pushTasksToCloud(tasks) {
  const gsheetUrl = getGSheetApiUrl();

  try {
    setCloudStatus('Menyimpan ke Cloud...', true);

    if (gsheetUrl) {
      // Send POST to Google Apps Script Web App
      await fetch(gsheetUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(tasks)
      });
      setCloudStatus('📊 Tersinkron Google Sheet');
    } else {
      // Fallback
      await fetch(`https://kvdb.io/KVKW9d9pA4n7Fk5Ua5x2fB/${CLOUD_SYNC_BIN_ID}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tasks)
      }).catch(() => null);
      setCloudStatus('Tersinkron Online');
    }
  } catch (e) {
    console.log('Background cloud push notice:', e);
  } finally {
    const isGsheet = !!getGSheetApiUrl();
    setCloudStatus(isGsheet ? '📊 Tersinkron Google Sheet' : 'Tersinkron Online');
  }
}

async function pushSettingsToCloud(settings) {
  const gsheetUrl = getGSheetApiUrl();
  if (!gsheetUrl) return;

  try {
    setCloudStatus('Menyimpan Pengaturan...', true);
    await fetch(gsheetUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        type: 'settings',
        settings: settings
      })
    });
    setCloudStatus('📊 Tersinkron Google Sheet');
  } catch (e) {
    console.log('Background settings cloud push notice:', e);
  } finally {
    const isGsheet = !!getGSheetApiUrl();
    setCloudStatus(isGsheet ? '📊 Tersinkron Google Sheet' : 'Tersinkron Online');
  }
}

async function pushScheduleToCloud(scheduleList) {
  const gsheetUrl = getGSheetApiUrl();
  if (!gsheetUrl) return;

  try {
    setCloudStatus('Menyimpan Jadwal...', true);
    await fetch(gsheetUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        type: 'schedule',
        schedule: scheduleList
      })
    });
    setCloudStatus('📊 Tersinkron Google Sheet');
  } catch (e) {
    console.log('Background schedule cloud push notice:', e);
  } finally {
    const isGsheet = !!getGSheetApiUrl();
    setCloudStatus(isGsheet ? '📊 Tersinkron Google Sheet' : 'Tersinkron Online');
  }
}

// Google Sheet Configuration Modal Handlers
window.openGSheetConfigModal = function() {
  const modal = document.getElementById('gsheetConfigModal');
  const input = document.getElementById('inputGSheetApiUrl');
  if (input) {
    input.value = getGSheetApiUrl();
  }
  if (modal) modal.classList.add('active');
};

window.closeGSheetConfigModal = function() {
  const modal = document.getElementById('gsheetConfigModal');
  if (modal) modal.classList.remove('active');
};

window.saveGSheetConfig = function() {
  const input = document.getElementById('inputGSheetApiUrl');
  const url = input ? input.value.trim() : '';
  saveGSheetApiUrl(url);
  closeGSheetConfigModal();

  if (url) {
    showToast('💾 URL Google Sheet berhasil disimpan! Menyinkronkan sekarang...');
    syncTasksFromCloud(true);
  } else {
    showToast('ℹ️ Integrasi Google Sheet dinonaktifkan.');
    setCloudStatus('Tersinkron Online');
  }
};

window.testGSheetConnection = async function() {
  const input = document.getElementById('inputGSheetApiUrl');
  const url = input ? input.value.trim() : '';
  if (!url) {
    alert('Harap masukkan URL Aplikasi Web Google Apps Script terlebih dahulu!');
    return;
  }

  showToast('⏳ Menguji koneksi ke Google Sheet...');
  try {
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      const tasksCount = Array.isArray(data) ? data.length : (data.tasks || []).length;
      const jadwalCount = Array.isArray(data.jadwal_pertemuan) ? data.jadwal_pertemuan.length : 0;
      alert(`🎉 Sukses terhubung ke Google Sheet!\n\n📋 Daftar Tugas: ${tasksCount} baris\n📅 Jadwal Pertemuan: ${jadwalCount} sesi`);
    } else {
      alert(`⚠️ Server Google merespons dengan status: HTTP ${res.status}. Pastikan deployment diset sebagai 'Anyone' (Siapa saja).`);
    }
  } catch (err) {
    alert(`❌ Gagal terhubung ke Google Sheet: ${err.message}\n\nPastikan:\n1. URL berakhiran /exec\n2. Akses deployment dipilih 'Anyone' / Siapa Saja.`);
  }
};

window.copyAppsScriptCode = function() {
  const code = `function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName("DaftarTugas") || ss.insertSheet("DaftarTugas");
  const headers = ["id", "matkul", "title", "deadline", "pekan", "driveUrl", "notes", "completed", "createdAt"];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#1e293b").setFontColor("#ffffff");
  sheet.setFrozenRows(1);
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName("DaftarTugas");
    if (!sheet) { setupSheet(); sheet = ss.getSheetByName("DaftarTugas"); }
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return ContentService.createTextOutput(JSON.stringify([])).setMimeType(ContentService.MimeType.JSON);
    const tasks = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[0] && !row[2]) continue;
      tasks.push({
        id: String(row[0] || "task-" + i),
        matkul: String(row[1] || "Tugas Umum"),
        title: String(row[2] || ""),
        deadline: String(row[3] || ""),
        pekan: row[4] ? String(row[4]) : "current",
        driveUrl: String(row[5] || ""),
        notes: String(row[6] || ""),
        completed: row[7] === true || String(row[7]).toLowerCase() === "true",
        createdAt: row[8] ? String(row[8]) : new Date().toISOString()
      });
    }
    return ContentService.createTextOutput(JSON.stringify(tasks)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ error: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName("DaftarTugas");
    if (!sheet) { setupSheet(); sheet = ss.getSheetByName("DaftarTugas"); }
    const postData = JSON.parse(e.postData.contents);
    const tasksToSave = Array.isArray(postData) ? postData : (postData.tasks || []);
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, 9).clearContent();
    if (tasksToSave.length > 0) {
      const rows = tasksToSave.map((t, idx) => [
        t.id || "task-" + (idx + 1),
        t.matkul || "",
        t.title || "",
        t.deadline || "",
        t.pekan || "current",
        t.driveUrl || "",
        t.notes || "",
        t.completed ? true : false,
        t.createdAt || new Date().toISOString()
      ]);
      sheet.getRange(2, 1, rows.length, 9).setValues(rows);
    }
    return ContentService.createTextOutput(JSON.stringify({ status: "success", count: tasksToSave.length })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}`;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).then(() => {
      showToast('📋 Kode Google Apps Script disalin ke Clipboard!');
    }).catch(() => fallbackCopyText(code));
  } else {
    fallbackCopyText(code);
  }
};

// Check URL query / hash for sync link: ?sync_tasks=... or #tasks=...
function checkUrlTaskSync() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    let rawData = urlParams.get('sync_tasks') || urlParams.get('tasks');
    
    if (!rawData && window.location.hash.startsWith('#tasks=')) {
      rawData = window.location.hash.substring(7);
    }

    if (rawData) {
      const decoded = decodeURIComponent(escape(atob(rawData)));
      const parsedTasks = JSON.parse(decoded);
      if (Array.isArray(parsedTasks) && parsedTasks.length > 0) {
        saveTasks(parsedTasks, true);
        renderTasks();
        showToast('🎉 Data papan tugas berhasil disinkronkan dari tautan bersama!');
        const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
        window.history.replaceState({ path: newUrl }, '', newUrl);
      }
    }
  } catch (e) {
    console.warn('Gagal membaca sync dari URL:', e);
  }
}

// Generate shareable link to share current tasks
window.shareTaskBoardLink = function() {
  const tasks = getTasks();
  try {
    const jsonStr = JSON.stringify(tasks);
    const encoded = btoa(unescape(encodeURIComponent(jsonStr)));
    const baseUrl = window.location.origin + window.location.pathname;
    const shareUrl = `${baseUrl}?sync_tasks=${encoded}`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl).then(() => {
        showToast('🔗 Link update papan tugas disalin! Bagikan ke WAG agar otomatis tersinkron di semua HP mahasiswa.');
      }).catch(() => fallbackCopyText(shareUrl));
    } else {
      fallbackCopyText(shareUrl);
    }
  } catch (e) {
    showToast('ℹ️ Gagal membuat link sinkron: ' + e.message);
  }
};

window.copyDriveLink = function(url, event) {
  if (event) event.stopPropagation();
  if (!url) return;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => {
      showToast('📋 Link Google Drive berhasil disalin ke Clipboard!');
    }).catch(() => fallbackCopyText(url));
  } else {
    fallbackCopyText(url);
  }
};

window.shareTasksToWAG = function() {
  const tasks = getTasks();
  const weekInfo = getCurrentAcademicWeekInfo();
  const activeTasks = tasks.filter(t => !t.completed);
  
  if (tasks.length === 0) {
    showToast('ℹ️ Belum ada catatan tugas untuk dibagikan.');
    return;
  }

  let text = `📝 *CATATAN TUGAS & DEADLINE PERKULIAHAN*\n🎓 *Magister Ilmu Komunikasi FISIP ULM (${weekInfo.label})*\n━━━━━━━━━━━━━━━━━━━━\n\n`;

  if (activeTasks.length > 0) {
    text += `⏳ *TUGAS AKTIF / DEADLINE PEKAN INI:* \n\n`;
    activeTasks.forEach((t, i) => {
      text += `${i + 1}️⃣ *[${t.matkul}]*\n📌 *Judul:* ${t.title}\n⏰ *Deadline:* ${t.deadline || '-'}\n`;
      if (t.driveUrl) {
        text += `📂 *Link Google Drive:* ${t.driveUrl}\n`;
      }
      text += `📝 *Catatan / Instruksi:* ${t.notes || '-'}\n\n`;
    });
  } else {
    text += `🎉 *Semua tugas perkuliahan untuk ${weekInfo.shortLabel} telah selesai!* ✨\n\n`;
  }

  const completedTasks = tasks.filter(t => t.completed);
  if (completedTasks.length > 0) {
    text += `━━━━━━━━━━━━━━━━━━━━\n✅ *Tugas Selesai:*\n`;
    completedTasks.forEach((t, i) => {
      text += `~${i + 1}. [${t.matkul}] ${t.title}~\n`;
    });
    text += `\n`;
  }

  let syncUrl = window.location.origin + window.location.pathname;
  try {
    const jsonStr = JSON.stringify(tasks);
    const encoded = btoa(unescape(encodeURIComponent(jsonStr)));
    syncUrl = `${syncUrl}?sync_tasks=${encoded}`;
  } catch (e) {}

  text += `━━━━━━━━━━━━━━━━━━━━\n🌐 *Buka Papan Tugas & Sinkronkan Otomatis:*\n${syncUrl}\n\nSemangat dan sukses selalu rekan-rekan MIKOM 2026! ✨📚`;

  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
};

// Render Mobile & Desktop Weekly Tasks Widget on Home
function renderWeeklyTasksWidget() {
  const widget = document.getElementById('weeklyTasksWidget');
  if (!widget) return;

  const tasks = getTasks();
  const weekInfo = getCurrentAcademicWeekInfo();
  const weeklyTasks = tasks.filter(t => isTaskInCurrentWeek(t));
  const activeWeeklyTasks = weeklyTasks.filter(t => !t.completed);

  // Update cycle pill in Papan Tugas
  const cycleText = document.getElementById('taskCurrentCycleText');
  if (cycleText) {
    cycleText.textContent = weekInfo.label;
  }

  // Update mobile bottom bar badge
  updateMobileTaskBadge(activeWeeklyTasks.length);

  if (activeWeeklyTasks.length === 0) {
    widget.innerHTML = `
      <div class="weekly-widget-header">
        <div class="weekly-widget-title">
          <span>📌</span>
          <span>Tugas & Deadline ${weekInfo.shortLabel}</span>
          <span class="weekly-count-badge all-done">✅ Semua Selesai</span>
        </div>
        <button class="btn-view-all-tasks" onclick="switchMobileNav('info-tugas')">
          Papan Tugas ➔
        </button>
      </div>
      <div class="weekly-empty-state">
        ✨ <strong>Hebat! Tidak ada tanggungan tugas aktif untuk ${weekInfo.label}.</strong>
        <p style="font-size: 0.76rem; margin-top: 4px; color: var(--text-muted);">
          Semua tugas pekan ini telah diselesaikan. Klik "Papan Tugas" untuk melihat riwayat atau mencatat tugas baru.
        </p>
      </div>
    `;
    return;
  }

  widget.innerHTML = `
    <div class="weekly-widget-header">
      <div class="weekly-widget-title">
        <span>📌</span>
        <span>Tugas & Deadline ${weekInfo.shortLabel}</span>
        <span class="weekly-count-badge">🔥 ${activeWeeklyTasks.length} Tugas Aktif</span>
      </div>
      <button class="btn-view-all-tasks" onclick="switchMobileNav('info-tugas')" title="Buka Papan Tugas Lengkap">
        Lihat Semua (${tasks.length}) ➔
      </button>
    </div>

    <div class="weekly-tasks-list">
      ${activeWeeklyTasks.map(t => {
        const driveUrl = (t.driveUrl || '').trim();
        return `
          <div class="weekly-task-mini-card" id="weekly-${t.id}">
            <div class="weekly-task-top">
              <span class="weekly-task-matkul">📚 ${t.matkul}</span>
              ${t.deadline ? `<span class="weekly-task-deadline-tag">⏰ ${t.deadline}</span>` : ''}
            </div>

            <div class="weekly-task-title">${t.title}</div>

            <div class="weekly-task-bottom">
              <div>
                ${driveUrl ? `
                  <a href="${driveUrl}" target="_blank" rel="noopener noreferrer" class="weekly-task-btn-drive" title="Buka Google Drive">
                    📂 Google Drive ↗
                  </a>
                ` : `
                  <button class="btn-icon" style="font-size: 0.72rem; padding: 3px 6px;" onclick="openTaskModal('${t.id}')">
                    + Link Drive
                  </button>
                `}
              </div>

              <div style="display: flex; gap: 6px;">
                <button class="weekly-task-btn-toggle" onclick="toggleTaskStatus('${t.id}')" title="Tandai tugas ini selesai">
                  ✔️ Selesai
                </button>
                <button class="btn-icon" style="font-size: 0.72rem; padding: 3px 6px;" onclick="openTaskModal('${t.id}')" title="Edit Tugas">
                  ✏️
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function updateMobileTaskBadge(count = null) {
  const badge = document.getElementById('mobileTaskBadge');
  if (!badge) return;

  if (count === null) {
    const tasks = getTasks();
    const activeWeekly = tasks.filter(t => isTaskInCurrentWeek(t) && !t.completed);
    count = activeWeekly.length;
  }

  if (count > 0) {
    badge.textContent = count > 9 ? '9+' : count;
    badge.classList.remove('hidden');
    badge.style.display = 'inline-flex';
  } else {
    badge.classList.add('hidden');
    badge.style.display = 'none';
  }
}

window.setTaskFilter = function(filter) {
  currentTaskFilter = filter;
  document.querySelectorAll('.task-filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-task-filter') === filter);
  });
  renderTasks();
};

function renderTasks() {
  const container = document.getElementById('tasksContainer');
  if (!container) return;

  const tasks = getTasks();
  const weekInfo = getCurrentAcademicWeekInfo();

  // Apply Filter
  let filteredTasks = tasks;
  if (currentTaskFilter === 'this-week') {
    filteredTasks = tasks.filter(t => isTaskInCurrentWeek(t));
  } else if (currentTaskFilter === 'completed') {
    filteredTasks = tasks.filter(t => t.completed);
  }

  // Update Widget & Badges
  renderWeeklyTasksWidget();
  updateMobileTaskBadge();

  if (filteredTasks.length === 0) {
    let emptyMsg = 'Belum ada catatan tugas aktif untuk pekan ini.';
    if (currentTaskFilter === 'completed') {
      emptyMsg = 'Belum ada catatan tugas yang ditandai selesai.';
    } else if (currentTaskFilter === 'this-week') {
      emptyMsg = `🎉 Semua tugas untuk ${weekInfo.label} telah selesai!`;
    }

    container.innerHTML = `
      <div class="empty-tasks-state">
        <span style="font-size: 2.2rem; display: block; margin-bottom: 8px;">🎉</span>
        <strong style="font-size: 1rem; color: var(--text-primary);">${emptyMsg}</strong>
        <p style="font-size: 0.84rem; margin-top: 4px;">Klik tombol "➕ Tambah Tugas" di atas untuk mencatat tugas baru & link Google Drive.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filteredTasks.map(t => {
    const driveUrl = (t.driveUrl || '').trim();

    return `
      <div class="task-card ${t.completed ? 'completed' : ''}" id="${t.id}">
        <div class="task-card-header">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span class="task-matkul-tag">📚 ${t.matkul}</span>
            ${t.pekan && t.pekan !== 'general' ? `
              <span style="font-size: 0.7rem; font-weight: 700; color: #f59e0b; background: rgba(245, 158, 11, 0.12); padding: 2px 7px; border-radius: var(--radius-sm);">
                🗓️ ${t.pekan === 'current' ? weekInfo.shortLabel : `Pekan ${t.pekan}`}
              </span>
            ` : ''}
          </div>
          <span class="task-badge ${t.completed ? 'done' : 'pending'}">
            ${t.completed ? '✅ Selesai' : '⏳ Belum Selesai'}
          </span>
        </div>

        <h4 class="task-title">${t.title}</h4>
        ${t.deadline ? `<div class="task-deadline">⏰ Deadline: ${t.deadline}</div>` : ''}

        ${driveUrl ? `
          <div class="task-gdrive-banner">
            <div class="gdrive-left">
              <span class="gdrive-icon">📁</span>
              <div class="gdrive-texts">
                <span class="gdrive-label">Folder / File Google Drive</span>
                <span class="gdrive-hint" title="${driveUrl}">${driveUrl}</span>
              </div>
            </div>
            <div class="gdrive-buttons">
              <a href="${driveUrl}" target="_blank" rel="noopener noreferrer" class="btn-gdrive-open" title="Buka Folder Google Drive Tugas">
                <span>Buka Drive</span> ↗
              </a>
              <button class="btn-gdrive-copy" onclick="copyDriveLink('${driveUrl}', event)" title="Salin Link Google Drive">
                📋 Salin
              </button>
            </div>
          </div>
        ` : `
          <button class="btn-add-drive-link" onclick="openTaskModal('${t.id}')" title="Tambahkan link folder Google Drive untuk tugas ini">
            📁 + Tambah Link Google Drive
          </button>
        `}

        ${t.notes ? `<div class="task-notes">${t.notes}</div>` : ''}

        <div class="task-actions">
          <button class="task-btn toggle-btn" onclick="toggleTaskStatus('${t.id}')">
            ${t.completed ? '↩️ Tandai Belum Selesai' : '✔️ Tandai Selesai'}
          </button>
          <button class="task-btn edit-btn" onclick="openTaskModal('${t.id}')" title="Edit isi tugas, deadline, dan link Google Drive">
            ✏️ Edit
          </button>
          <button class="task-btn delete-btn" onclick="deleteTask('${t.id}')" title="Hapus catatan tugas">
            🗑️ Hapus
          </button>
        </div>
      </div>
    `;
  }).join('');
}

window.openTaskModal = function(taskId = null) {
  const overlay = document.getElementById('taskModalOverlay');
  if (!overlay) return;

  const idInput = document.getElementById('inputTaskId');
  const matkulInput = document.getElementById('inputTaskMatkul');
  const titleInput = document.getElementById('inputTaskTitle');
  const deadlineInput = document.getElementById('inputTaskDeadline');
  const pekanInput = document.getElementById('inputTaskPekan');
  const driveUrlInput = document.getElementById('inputTaskDriveUrl');
  const notesInput = document.getElementById('inputTaskNotes');
  const headerTitle = document.getElementById('taskModalHeaderTitle');
  const headerSub = document.getElementById('taskModalHeaderSub');
  const headerIcon = document.getElementById('taskModalIcon');
  const btnSave = document.getElementById('btnSaveTask');

  if (taskId) {
    // EDIT MODE
    const tasks = getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    if (idInput) idInput.value = task.id;
    if (matkulInput) matkulInput.value = task.matkul;
    if (titleInput) titleInput.value = task.title || '';
    if (deadlineInput) deadlineInput.value = task.deadline || '';
    if (pekanInput) pekanInput.value = task.pekan || 'current';
    if (driveUrlInput) driveUrlInput.value = task.driveUrl || '';
    if (notesInput) notesInput.value = task.notes || '';

    if (headerTitle) headerTitle.textContent = '✏️ Edit Catatan Tugas Kuliah';
    if (headerSub) headerSub.textContent = 'Perbarui data rincian tugas, deadline, dan link Google Drive.';
    if (headerIcon) headerIcon.textContent = '✏️';
    if (btnSave) btnSave.innerHTML = '💾 Simpan Perubahan Tugas';
  } else {
    // ADD NEW MODE
    if (idInput) idInput.value = '';
    if (titleInput) titleInput.value = '';
    if (deadlineInput) deadlineInput.value = '';
    if (pekanInput) pekanInput.value = 'current';
    if (driveUrlInput) driveUrlInput.value = '';
    if (notesInput) notesInput.value = '';

    if (headerTitle) headerTitle.textContent = '➕ Tambah Catatan Tugas Kuliah';
    if (headerSub) headerSub.textContent = 'Tugas ini akan otomatis tersinkronisasi dan dapat dilihat oleh seluruh mahasiswa.';
    if (headerIcon) headerIcon.textContent = '📝';
    if (btnSave) btnSave.innerHTML = '➕ Simpan Catatan Tugas';
  }

  overlay.classList.add('active');
};

window.closeTaskModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('taskModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

window.saveTask = function() {
  const id = (document.getElementById('inputTaskId')?.value || '').trim();
  const matkul = document.getElementById('inputTaskMatkul').value;
  const title = (document.getElementById('inputTaskTitle')?.value || '').trim();
  const deadline = (document.getElementById('inputTaskDeadline')?.value || '').trim();
  const pekan = document.getElementById('inputTaskPekan')?.value || 'current';
  let driveUrl = (document.getElementById('inputTaskDriveUrl')?.value || '').trim();
  const notes = (document.getElementById('inputTaskNotes')?.value || '').trim();

  if (!title) {
    alert('Judul Tugas / Instruksi Utama tidak boleh kosong!');
    return;
  }

  // Format Drive URL if provided without protocol
  if (driveUrl && !driveUrl.startsWith('http://') && !driveUrl.startsWith('https://')) {
    driveUrl = 'https://' + driveUrl;
  }

  const tasks = getTasks();

  if (id) {
    // Update existing task
    const index = tasks.findIndex(t => t.id === id);
    if (index !== -1) {
      tasks[index] = {
        ...tasks[index],
        matkul,
        title,
        deadline,
        pekan,
        driveUrl,
        notes,
        updatedAt: new Date().toISOString()
      };
      saveTasks(tasks);
      renderTasks();
      showToast('✅ Catatan tugas berhasil diperbarui & disinkronkan!');
    }
  } else {
    // Add new task
    const newTask = {
      id: 'task-' + Date.now(),
      matkul,
      title,
      deadline,
      pekan,
      driveUrl,
      notes,
      completed: false,
      createdAt: new Date().toISOString()
    };
    tasks.unshift(newTask);
    saveTasks(tasks);
    renderTasks();
    showToast('✅ Catatan tugas baru berhasil ditambahkan & disinkronkan!');
  }

  const overlay = document.getElementById('taskModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

// Backwards compatibility alias
window.saveNewTask = window.saveTask;

window.toggleTaskStatus = function(taskId) {
  const tasks = getTasks();
  const index = tasks.findIndex(t => t.id === taskId);
  if (index !== -1) {
    tasks[index].completed = !tasks[index].completed;
    saveTasks(tasks);
    renderTasks();
    showToast(tasks[index].completed ? '✅ Tugas ditandai selesai!' : '↩️ Status tugas diubah menjadi aktif.');
  }
};

window.deleteTask = function(taskId) {
  if (confirm('Apakah Anda yakin ingin menghapus catatan tugas ini?')) {
    let tasks = getTasks();
    tasks = tasks.filter(t => t.id !== taskId);
    saveTasks(tasks);
    renderTasks();
    showToast('🗑️ Catatan tugas berhasil dihapus.');
  }
};

// 10. Event Listeners & Tab Navigation
window.switchMobileNav = function(navTarget) {
  if (!navTarget) return;

  // 1. Update Mobile Bottom Nav Item Active State
  document.querySelectorAll('.mobile-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-nav') === navTarget);
  });

  // 2. Update Desktop Tabs Active State
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const tabKey = btn.getAttribute('data-tab');
    if (navTarget === 'schedule') {
      const activeDayBtn = document.querySelector('.mobile-day-btn.active');
      const dayKey = activeDayBtn ? activeDayBtn.getAttribute('data-day') : 'today';
      btn.classList.toggle('active', tabKey === dayKey);
    } else {
      btn.classList.toggle('active', tabKey === navTarget);
    }
  });

  // 3. Sections & Widgets References
  const todaySpotlight = document.getElementById('todaySpotlight');
  const weeklyTasksWidget = document.getElementById('weeklyTasksWidget');
  const scheduleSec = document.getElementById('scheduleSection');
  const calendarSec = document.getElementById('calendarSection');
  const lecturerSec = document.getElementById('lecturerSection');
  const broadcastSec = document.getElementById('broadcastSection');
  const infoTugasSec = document.getElementById('infoTugasSection');
  const mobileDaySwitcher = document.getElementById('mobileDaySwitcher');
  const searchBox = document.querySelector('.search-box');

  if (navTarget === 'schedule') {
    if (todaySpotlight) todaySpotlight.style.display = '';
    if (weeklyTasksWidget) weeklyTasksWidget.style.display = '';
    if (mobileDaySwitcher) mobileDaySwitcher.style.display = '';
    if (searchBox) searchBox.style.display = '';

    if (scheduleSec) scheduleSec.style.display = 'block';
    if (calendarSec) calendarSec.style.display = 'none';
    if (lecturerSec) lecturerSec.style.display = 'none';
    if (broadcastSec) broadcastSec.style.display = 'none';
    if (infoTugasSec) infoTugasSec.style.display = 'none';

    const activeDayBtn = document.querySelector('.mobile-day-btn.active');
    const dayKey = activeDayBtn ? activeDayBtn.getAttribute('data-day') : 'today';
    renderScheduleCards(dayKey);
  } else if (navTarget === 'info-tugas') {
    if (todaySpotlight) todaySpotlight.style.display = 'none';
    if (weeklyTasksWidget) weeklyTasksWidget.style.display = 'none';
    if (mobileDaySwitcher) mobileDaySwitcher.style.display = 'none';
    if (searchBox) searchBox.style.display = 'none';

    if (scheduleSec) scheduleSec.style.display = 'none';
    if (calendarSec) calendarSec.style.display = 'none';
    if (lecturerSec) lecturerSec.style.display = 'none';
    if (broadcastSec) broadcastSec.style.display = 'none';
    if (infoTugasSec) infoTugasSec.style.display = 'block';

    renderTasks();
  } else if (navTarget === 'calendar') {
    if (todaySpotlight) todaySpotlight.style.display = 'none';
    if (weeklyTasksWidget) weeklyTasksWidget.style.display = 'none';
    if (mobileDaySwitcher) mobileDaySwitcher.style.display = 'none';
    if (searchBox) searchBox.style.display = 'none';

    if (scheduleSec) scheduleSec.style.display = 'none';
    if (calendarSec) calendarSec.style.display = 'block';
    if (lecturerSec) lecturerSec.style.display = 'none';
    if (broadcastSec) broadcastSec.style.display = 'none';
    if (infoTugasSec) infoTugasSec.style.display = 'none';

    renderCalendar();
  } else if (navTarget === 'lecturers') {
    if (todaySpotlight) todaySpotlight.style.display = 'none';
    if (weeklyTasksWidget) weeklyTasksWidget.style.display = 'none';
    if (mobileDaySwitcher) mobileDaySwitcher.style.display = 'none';
    if (searchBox) searchBox.style.display = 'none';

    if (scheduleSec) scheduleSec.style.display = 'none';
    if (calendarSec) calendarSec.style.display = 'none';
    if (lecturerSec) lecturerSec.style.display = 'block';
    if (broadcastSec) broadcastSec.style.display = 'none';
    if (infoTugasSec) infoTugasSec.style.display = 'none';

    renderLecturerDirectory();
  } else if (navTarget === 'broadcast') {
    if (todaySpotlight) todaySpotlight.style.display = 'none';
    if (weeklyTasksWidget) weeklyTasksWidget.style.display = 'none';
    if (mobileDaySwitcher) mobileDaySwitcher.style.display = 'none';
    if (searchBox) searchBox.style.display = 'none';

    if (scheduleSec) scheduleSec.style.display = 'none';
    if (calendarSec) calendarSec.style.display = 'none';
    if (lecturerSec) lecturerSec.style.display = 'none';
    if (broadcastSec) broadcastSec.style.display = 'block';
    if (infoTugasSec) infoTugasSec.style.display = 'none';

    renderBroadcastTab();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.switchMobileScheduleDay = function(dayKey) {
  if (!dayKey) return;

  document.querySelectorAll('.mobile-day-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-day') === dayKey);
  });

  document.querySelectorAll('.mobile-nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-nav') === 'schedule');
  });

  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-tab') === dayKey);
  });

  const todaySpotlight = document.getElementById('todaySpotlight');
  const weeklyTasksWidget = document.getElementById('weeklyTasksWidget');
  const scheduleSec = document.getElementById('scheduleSection');
  const calendarSec = document.getElementById('calendarSection');
  const lecturerSec = document.getElementById('lecturerSection');
  const broadcastSec = document.getElementById('broadcastSection');
  const infoTugasSec = document.getElementById('infoTugasSection');
  const mobileDaySwitcher = document.getElementById('mobileDaySwitcher');
  const searchBox = document.querySelector('.search-box');

  if (todaySpotlight) todaySpotlight.style.display = '';
  if (weeklyTasksWidget) weeklyTasksWidget.style.display = '';
  if (mobileDaySwitcher) mobileDaySwitcher.style.display = '';
  if (searchBox) searchBox.style.display = '';

  if (scheduleSec) scheduleSec.style.display = 'block';
  if (calendarSec) calendarSec.style.display = 'none';
  if (lecturerSec) lecturerSec.style.display = 'none';
  if (broadcastSec) broadcastSec.style.display = 'none';
  if (infoTugasSec) infoTugasSec.style.display = 'none';

  renderScheduleCards(dayKey);
};

function initEventListeners() {
  const searchInput = document.getElementById('searchSchedule');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      renderScheduleCards('all', e.target.value);
    });
  }

  // Desktop Tab Buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const target = e.currentTarget.getAttribute('data-tab');
      if (['calendar', 'lecturers', 'broadcast', 'info-tugas'].includes(target)) {
        window.switchMobileNav(target);
      } else {
        window.switchMobileScheduleDay(target);
      }
    });
  });

  // Floating Mobile Bottom Navigation (Event Delegation)
  const mobileNav = document.getElementById('mobileBottomNav');
  if (mobileNav) {
    mobileNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.mobile-nav-item');
      if (btn) {
        e.preventDefault();
        const navTarget = btn.getAttribute('data-nav');
        if (navTarget) window.switchMobileNav(navTarget);
      }
    });
  }

  // Mobile Day Switcher (Event Delegation)
  const mobileDaySwitcher = document.getElementById('mobileDaySwitcher');
  if (mobileDaySwitcher) {
    mobileDaySwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.mobile-day-btn');
      if (btn) {
        e.preventDefault();
        const dayTarget = btn.getAttribute('data-day');
        if (dayTarget) window.switchMobileScheduleDay(dayTarget);
      }
    });
  }
}

// 11. Helper Actions & Silabus 16 Pertemuan (RPS)
let activeSyllabusCourseId = null;

window.openSyllabusModal = function(courseId) {
  activeSyllabusCourseId = courseId;
  const overlay = document.getElementById('syllabusModalOverlay');
  if (!overlay) return;

  const matkul = ACADEMIC_DATA.jadwal.find(m => m.id === courseId);
  if (!matkul) return;

  // Title & Subtitle
  const titleEl = document.getElementById('syllabusModalTitle');
  const subEl = document.getElementById('syllabusModalSubtitle');
  if (titleEl) titleEl.textContent = `📖 Silabus & Pertemuan: ${matkul.mata_kuliah}`;
  if (subEl) subEl.textContent = `${matkul.sks} SKS • ${matkul.hari}, ${matkul.jam_mulai} - ${matkul.jam_selesai} WITA • Ruang ${ACADEMIC_DATA.default_ruangan} & Zoom Meeting`;

  // Summary box
  const summaryEl = document.getElementById('syllabusCourseSummary');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div>
        <div class="syllabus-course-title">${matkul.mata_kuliah} (${matkul.sks} SKS)</div>
        <p style="font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 8px;">${matkul.deskripsi || 'Mata kuliah inti Program Studi Magister Ilmu Komunikasi FISIP ULM.'}</p>
        <div class="syllabus-meta-tags">
          <span class="syllabus-meta-tag">⏰ ${matkul.hari}, ${matkul.jam_mulai} - ${matkul.jam_selesai} WITA</span>
          <span class="syllabus-meta-tag">👥 ${matkul.tim_pengajar.length} Dosen Tim Pengajar</span>
          <span class="syllabus-meta-tag">🏛️ Ruang ${ACADEMIC_DATA.default_ruangan}</span>
          <span class="syllabus-meta-tag">🌐 Zoom Ready</span>
        </div>
      </div>
    `;
  }

  // Populate Filter Dosen dropdown
  const selectFilter = document.getElementById('selectSyllabusDosenFilter');
  if (selectFilter) {
    let options = `<option value="all">👥 Semua Dosen Tim Pengajar (${matkul.tim_pengajar.length} Dosen)</option>`;
    (matkul.tim_pengajar || []).forEach(d => {
      options += `<option value="${d.nama}">👨‍🏫 ${d.nama} (${d.peran || 'Dosen'})</option>`;
    });
    selectFilter.innerHTML = options;
    selectFilter.value = 'all';
  }

  renderSyllabusList(courseId, 'all');
  overlay.classList.add('active');
};

window.closeSyllabusModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('syllabusModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

window.filterSyllabusList = function() {
  const filterVal = document.getElementById('selectSyllabusDosenFilter').value;
  if (activeSyllabusCourseId) {
    renderSyllabusList(activeSyllabusCourseId, filterVal);
  }
};

window.renderSyllabusList = function(courseId, filterLecturer = 'all') {
  const container = document.getElementById('syllabusTimelineList');
  if (!container) return;

  const matkul = ACADEMIC_DATA.jadwal.find(m => m.id === courseId);
  if (!matkul || !matkul.pertemuan) return;

  const todayISO = formatDateISO(new Date());

  let list = matkul.pertemuan;
  if (filterLecturer && filterLecturer !== 'all') {
    list = list.filter(p => p.dosen_pengajar && (p.dosen_pengajar.includes(filterLecturer) || filterLecturer.includes(p.dosen_pengajar)));
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 30px; color: var(--text-secondary); background: var(--bg-surface); border-radius: var(--radius-md); border: 1px dashed var(--border-subtle);">
        🔍 Tidak ada jadwal pertemuan khusus untuk dosen ini.
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(item => {
    const isToday = item.tanggal === todayISO;
    const isOnline = item.metode.toLowerCase() === 'online';
    const isUtsUas = item.topik.toLowerCase().includes('uts') || item.topik.toLowerCase().includes('uas') || item.topik.toLowerCase().includes('ujian');
    
    // Format date Indonesian
    const dateObj = new Date(item.tanggal);
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const formattedDate = `${matkul.hari}, ${dateObj.getDate()} ${months[dateObj.getMonth()]} ${dateObj.getFullYear()}`;

    // Find lecturer contact if available
    const lecturerObj = (matkul.tim_pengajar || []).find(d => item.dosen_pengajar && (d.nama.includes(item.dosen_pengajar) || item.dosen_pengajar.includes(d.nama)));
    const waPhone = lecturerObj ? lecturerObj.no_hp : null;

    return `
      <div class="syllabus-card ${isToday ? 'is-current' : ''} ${isUtsUas ? 'is-uts-uas' : ''}">
        <div class="syllabus-sesi-badge">
          <span>P-${item.sesi}</span>
          <small>${item.metode}</small>
        </div>

        <div class="syllabus-body">
          <div class="syllabus-card-header">
            <span class="syllabus-date-str">🗓️ ${formattedDate}</span>
            <div style="display: flex; gap: 6px; align-items: center;">
              ${isToday ? '<span class="current-indicator-tag">🔥 Hari Ini</span>' : ''}
              <span class="badge-mode ${isOnline ? 'online' : 'offline'}" style="font-size: 0.72rem;">
                ${isOnline ? '🌐 Daring (Zoom)' : `🟢 Tatap Muka (${ACADEMIC_DATA.default_ruangan})`}
              </span>
            </div>
          </div>

          <div class="syllabus-topic">
            ${item.topik}
          </div>

          <div class="syllabus-lecturer-row">
            <div class="syllabus-lecturer-name">
              <span>👨‍🏫</span>
              <span><strong>${item.dosen_pengajar || 'Tim Pengajar'}</strong></span>
            </div>
            ${waPhone ? `
              <a href="https://wa.me/${waPhone}?text=${encodeURIComponent(`Assalamu'alaikum Warahmatullahi Wabarakatuh Bapak/Ibu ${item.dosen_pengajar}.\n\nSaya mahasiswa MIKOM ULM Angkatan 2026 ingin mengonfirmasi perkuliahan *${matkul.mata_kuliah}* (Pertemuan ke-${item.sesi} pada ${formattedDate}). Terima kasih banyak.`)}" target="_blank" class="wa-lecturer-link" style="font-size: 0.74rem;">
                💬 Chat Dosen
              </a>
            ` : ''}
          </div>

          ${item.tugas && item.tugas !== '-' ? `
            <div class="syllabus-task-note">
              <span>📝 Tugas / Evaluasi:</span> <span>${item.tugas}</span>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
};

window.copyCourseSyllabusSummary = function() {
  if (!activeSyllabusCourseId) return;
  const matkul = ACADEMIC_DATA.jadwal.find(m => m.id === activeSyllabusCourseId);
  if (!matkul || !matkul.pertemuan) return;

  let text = `📖 *RINCIAN 16 PERTEMUAN & DOSEN PENGAMPU*\n`;
  text += `📚 *${matkul.mata_kuliah}* (${matkul.sks} SKS)\n`;
  text += `🏛️ Magister Ilmu Komunikasi FISIP ULM (Angkatan 2026)\n`;
  text += `⏰ Waktu: ${matkul.hari}, ${matkul.jam_mulai} - ${matkul.jam_selesai} WITA\n`;
  text += `🏢 Ruangan: Ruang ${ACADEMIC_DATA.default_ruangan} / 🌐 Zoom Meeting\n`;
  text += `━━━━━━━━━━━━━━━━━━━━\n\n`;

  matkul.pertemuan.forEach(p => {
    const isOnline = p.metode.toLowerCase() === 'online';
    text += `*P-${p.sesi}* (${p.tanggal}) [${isOnline ? 'ONLINE' : 'OFFLINE'}]\n`;
    text += `🎯 *Topik:* ${p.topik}\n`;
    text += `👨‍🏫 *Dosen Pengampu:* ${p.dosen_pengajar}\n`;
    if (p.tugas && p.tugas !== '-') text += `📝 *Tugas:* ${p.tugas}\n`;
    text += `\n`;
  });

  text += `━━━━━━━━━━━━━━━━━━━━\n_Sistem Informasi Akademik MIKOM FISIP ULM_`;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      showToast(`✅ Rangkuman 16 Pertemuan ${matkul.mata_kuliah} berhasil disalin!`);
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
};

window.switchTab = function(tabName) {
  const btn = document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
  if (btn) btn.click();
};

window.copyZoomInfo = function() {
  const text = `Zoom: ${ACADEMIC_DATA.default_zoom.link}\nID: ${ACADEMIC_DATA.default_zoom.meeting_id}\nPasscode: ${ACADEMIC_DATA.default_zoom.passcode}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('✅ Tautan, ID, dan Passcode Zoom berhasil disalin!');
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
};

window.copyCourseBroadcast = function(courseId) {
  const matkul = ACADEMIC_DATA.jadwal.find(m => m.id === courseId);
  if (!matkul) return;

  const todayISO = formatDateISO(new Date());
  const activeMeeting = (matkul.pertemuan || []).find(p => p.tanggal === todayISO);
  const nextMeeting = !activeMeeting ? (matkul.pertemuan || []).find(p => p.tanggal >= todayISO) : null;
  const currentP = activeMeeting || nextMeeting;

  let text = `📚 *${matkul.mata_kuliah}* (${matkul.sks} SKS)\n`;
  if (currentP) {
    text += `📌 *Sesi:* Pertemuan ke-${currentP.sesi} (${currentP.metode})\n`;
    text += `🎯 *Topik Bahasan:* ${currentP.topik}\n`;
    text += `👨‍🏫 *Dosen Pengampu Sesi Ini:* ${currentP.dosen_pengajar}\n`;
  }
  text += `⏰ ${matkul.hari}, ${matkul.jam_mulai} - ${matkul.jam_selesai} WITA\n`;
  text += `👥 Tim Pengajar: ${matkul.tim_pengajar.map(d => d.nama).join(', ')}\n`;
  text += `🔗 Link Zoom: ${ACADEMIC_DATA.default_zoom.link}\n`;
  text += `🏢 Lokasi Ruangan: Ruang ${ACADEMIC_DATA.default_ruangan}\n`;

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      showToast(`✅ Jadwal & Sesi ${matkul.mata_kuliah} berhasil disalin!`);
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
};

window.showDateModal = function(dateStr) {
  const matkulList = ACADEMIC_DATA.jadwal.filter(m => 
    (m.tanggal_offline || []).includes(dateStr) || (m.tanggal_online || []).includes(dateStr)
  );

  const isOnline = matkulList.some(m => (m.tanggal_online || []).includes(dateStr));
  const dateObj = new Date(dateStr);
  const formatted = dateObj.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  let msg = `📅 ${formatted}\nStatus: ${isOnline ? '🌐 ONLINE (Zoom)' : `🟢 OFFLINE (Ruang ${ACADEMIC_DATA.default_ruangan})`}\n\n`;
  
  if (matkulList.length === 0) {
    msg += `Tidak ada agenda perkuliahan pada tanggal ini.`;
  } else {
    msg += `Daftar Mata Kuliah:\n━━━━━━━━━━━━━━━━━━━━\n`;
    matkulList.forEach((m, i) => {
      const meeting = (m.pertemuan || []).find(p => p.tanggal === dateStr);
      const sesiText = meeting ? `[Pertemuan ke-${meeting.sesi}]` : '';
      const dosenText = meeting ? `\n   👨‍🏫 Dosen Bertugas: ${meeting.dosen_pengajar}` : '';
      const topikText = meeting ? `\n   🎯 Topik: ${meeting.topik}` : '';
      msg += `${i + 1}. ${m.mata_kuliah} ${sesiText} (${m.jam_mulai} - ${m.jam_selesai} WITA)${dosenText}${topikText}\n\n`;
    });
  }

  alert(msg);
};

function fallbackCopyText(text) {
  const tempInput = document.createElement('textarea');
  tempInput.value = text;
  document.body.appendChild(tempInput);
  tempInput.select();
  document.execCommand('copy');
  document.body.removeChild(tempInput);
  showToast(`✅ Berhasil disalin ke Clipboard!`);
}

window.showToast = function(message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
};

/* ==========================================================================
   12. Bot WhatsApp Cloud Control & GitHub API Module
   ========================================================================== */

const BOT_WORKFLOWS_DEF = [
  {
    file: 'h_minus_1_broadcast.yml',
    title: '🔔 Bot Konfirmasi Dosen H-1 Sore',
    schedule: '⏰ Setiap Kamis & Jum\'at Sore (16:53 WITA)',
    desc: 'Mengirimkan pesan konfirmasi kepastian jadwal ke dosen pengampu (Japri) untuk memastikan kesiapan sebelum informasi final dibagikan ke WAG mahasiswa.'
  },
  {
    file: 'morning_broadcast.yml',
    title: '🌅 Bot Jadwal Pagi Hari H',
    schedule: '⏰ Setiap Jum\'at & Sabtu Pagi (04:53 WITA)',
    desc: 'Mengirimkan rekapitulasi jadwal kuliah hari ini beserta ruangan tatap muka / link Zoom ke WAG mahasiswa.'
  },
  {
    file: 'course_reminder_broadcast.yml',
    title: '⏱️ Bot Pengingat Kilat H-30 Menit',
    schedule: '⏰ 30 Menit Sebelum Setiap Sesi Kuliah',
    desc: 'Mengirimkan notifikasi kilat fokus per-mata kuliah langsung dengan link Zoom & nomor ruang kelas.'
  }
];

let cachedWorkflowStates = {};
let currentCloudEditorDateISO = '';

function getGitHubConfig() {
  return {
    repo: localStorage.getItem('sijadwal_gh_repo') || 'alhamdi13/jadwal-mikom-ulm',
    token: localStorage.getItem('sijadwal_gh_token') || ''
  };
}

function saveGitHubConfig(repo, token) {
  localStorage.setItem('sijadwal_gh_repo', repo.trim());
  localStorage.setItem('sijadwal_gh_token', token.trim());
}

function initBotControl() {
  const cfg = getGitHubConfig();
  const repoInput = document.getElementById('inputGhRepo');
  const tokenInput = document.getElementById('inputGhToken');
  
  if (repoInput) repoInput.value = cfg.repo || 'alhamdi13/jadwal-mikom-ulm';
  if (tokenInput && cfg.token) tokenInput.value = cfg.token;

  updateTopBarBotBadge();
}

function updateTopBarBotBadge() {
  const cfg = getGitHubConfig();
  const btn = document.getElementById('btnTopBotControl');
  if (!btn) return;

  if (!cfg.token || !cfg.repo) {
    btn.innerHTML = `⚠️ Kontrol Bot (Atur Token)`;
    btn.style.color = '#f59e0b';
    btn.style.borderColor = 'rgba(245, 158, 11, 0.35)';
    btn.style.background = 'rgba(245, 158, 11, 0.12)';
  } else {
    btn.innerHTML = `<span class="pulse-dot-mini"></span> 🤖 Saklar & Kontrol Bot`;
    btn.style.color = '#10b981';
    btn.style.borderColor = 'rgba(16, 185, 129, 0.35)';
    btn.style.background = 'rgba(16, 185, 129, 0.15)';
  }
}

window.openBotControlModal = function(initialTab = 'switches') {
  const overlay = document.getElementById('botControlModalOverlay');
  if (!overlay) return;

  overlay.classList.add('active');
  switchBotModalTab(initialTab);
  
  const cfg = getGitHubConfig();
  if (cfg.token && cfg.repo) {
    refreshBotWorkflowsStatus();
  } else {
    renderBotWorkflowsList();
    const banner = document.getElementById('botConnectionText');
    const dot = document.getElementById('botConnectionDot');
    if (banner) banner.textContent = '⚠️ GitHub Token belum diatur. Masuk ke tab "Pengaturan Akses GitHub" untuk menghubungkan.';
    if (dot) dot.className = 'pulse-dot warning';
  }
};

window.closeBotControlModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('botControlModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

window.switchBotModalTab = function(tabName) {
  document.querySelectorAll('.bot-modal-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-bttab') === tabName);
  });

  const tabSwitches = document.getElementById('botTabSwitches');
  const tabEditor = document.getElementById('botTabEditor');
  const tabToken = document.getElementById('botTabToken');
  const footerActions = document.getElementById('botModalFooterActions');

  if (tabSwitches) tabSwitches.style.display = (tabName === 'switches') ? 'block' : 'none';
  if (tabEditor) tabEditor.style.display = (tabName === 'editor') ? 'block' : 'none';
  if (tabToken) tabToken.style.display = (tabName === 'token') ? 'block' : 'none';

  if (footerActions) {
    if (tabName === 'switches') {
      footerActions.innerHTML = `
        <button class="quick-action-btn btn-blue" onclick="refreshBotWorkflowsStatus()">
          🔄 Perbarui Status Saklar
        </button>
      `;
    } else if (tabName === 'editor') {
      footerActions.innerHTML = `
        <button class="quick-action-btn btn-green" onclick="saveAndSyncScheduleToCloud()">
          💾 Simpan & Sinkronkan ke Cloud Bot
        </button>
      `;
      initKanbanBoard();
    } else {
      footerActions.innerHTML = `
        <button class="quick-action-btn btn-blue" onclick="testAndSaveGitHubConfig()">
          🔌 Uji Koneksi & Simpan
        </button>
      `;
    }
  }
};

window.toggleTokenVisibility = function() {
  const tokenInput = document.getElementById('inputGhToken');
  if (tokenInput) {
    tokenInput.type = tokenInput.type === 'password' ? 'text' : 'password';
  }
};

window.testAndSaveGitHubConfig = async function() {
  const repo = (document.getElementById('inputGhRepo').value || '').trim();
  const token = (document.getElementById('inputGhToken').value || '').trim();

  if (!repo || !token) {
    alert('Harap isi Nama Repository (contoh: user/repo) dan Personal Access Token!');
    return;
  }

  showToast('⏳ Menguji koneksi ke GitHub Actions API...');

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`
      }
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || `HTTP ${res.status}: Gagal otentikasi GitHub.`);
    }

    const data = await res.json();
    saveGitHubConfig(repo, token);
    updateTopBarBotBadge();

    showToast(`✅ Berhasil terhubung ke ${repo}! Ditemukan ${data.total_count || data.workflows?.length || 0} workflows.`);
    
    // Switch to switches tab and refresh
    setTimeout(() => {
      switchBotModalTab('switches');
      refreshBotWorkflowsStatus();
    }, 600);
  } catch (err) {
    alert(`❌ Gagal terhubung ke GitHub: ${err.message}\n\nPastikan nama repo benar dan token memiliki scope 'workflow' & 'repo'.`);
  }
};

window.refreshBotWorkflowsStatus = async function() {
  const cfg = getGitHubConfig();
  const banner = document.getElementById('botConnectionText');
  const dot = document.getElementById('botConnectionDot');

  if (!cfg.token || !cfg.repo) {
    if (banner) banner.textContent = '⚠️ GitHub Token belum diatur. Masuk ke tab "Pengaturan Akses GitHub" untuk menghubungkan.';
    if (dot) dot.className = 'pulse-dot warning';
    renderBotWorkflowsList();
    return;
  }

  if (banner) banner.textContent = `Menghubungi GitHub Actions (${cfg.repo})...`;
  if (dot) dot.className = 'pulse-dot warning';

  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.repo}/actions/workflows`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${cfg.token}`
      }
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    const workflows = data.workflows || [];

    // Map by file path (e.g. .github/workflows/h_minus_1_broadcast.yml)
    cachedWorkflowStates = {};
    workflows.forEach(wf => {
      const fileName = wf.path.split('/').pop();
      cachedWorkflowStates[fileName] = {
        id: wf.id,
        name: wf.name,
        state: wf.state, // 'active' or 'disabled_manually'
        path: wf.path
      };
    });

    if (banner) banner.textContent = `🟢 Terhubung Sukses ke GitHub Actions (${cfg.repo})`;
    if (dot) dot.className = 'pulse-dot';

    renderBotWorkflowsList();
    showToast('✅ Status saklar bot berhasil diperbarui dari cloud!');
  } catch (err) {
    if (banner) banner.textContent = `❌ Gagal mengambil status: ${err.message}`;
    if (dot) dot.className = 'pulse-dot danger';
    renderBotWorkflowsList();
  }
};

function renderBotWorkflowsList() {
  const container = document.getElementById('botWorkflowsList');
  if (!container) return;

  const cfg = getGitHubConfig();
  const isConfigured = !!(cfg.token && cfg.repo);

  container.innerHTML = BOT_WORKFLOWS_DEF.map(item => {
    const wfState = cachedWorkflowStates[item.file];
    const isActive = wfState ? wfState.state === 'active' : true;
    const wfId = wfState ? wfState.id : item.file;

    return `
      <div class="workflow-card ${isActive ? 'is-active' : 'is-disabled'}">
        <div class="workflow-info">
          <div class="workflow-title-row">
            <span class="workflow-title">${item.title}</span>
            <span class="workflow-status-tag ${isActive ? 'active' : 'disabled'}">
              ${isActive ? '🟢 AKTIF' : '🔴 NONAKTIF (DIMATIKAN)'}
            </span>
          </div>
          <div class="workflow-desc">${item.desc}</div>
          <div class="workflow-cron-pill">${item.schedule}</div>
        </div>

        <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 8px;">
          <label class="toggle-switch" title="${isActive ? 'Klik untuk mematikan bot ini' : 'Klik untuk menyalakan bot ini'}">
            <input type="checkbox" ${isActive ? 'checked' : ''} ${!isConfigured ? 'disabled' : ''} onchange="toggleWorkflowSwitch('${wfId}', '${item.file}', this.checked)">
            <span class="toggle-slider"></span>
          </label>

          ${isConfigured ? `
            <button class="btn-icon" style="font-size: 0.72rem; padding: 4px 8px;" onclick="triggerWorkflowManual('${wfId}', '${item.title}')" title="Kirim siaran manual sekarang melalui GitHub Actions">
              ⚡ Test Kirim
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
}

window.toggleWorkflowSwitch = async function(workflowIdOrFile, fileName, shouldEnable) {
  const cfg = getGitHubConfig();
  if (!cfg.token || !cfg.repo) {
    alert('Harap hubungkan Token GitHub terlebih dahulu di tab Pengaturan Token!');
    refreshBotWorkflowsStatus();
    return;
  }

  const endpoint = shouldEnable ? 'enable' : 'disable';
  showToast(`⏳ Mengirim instruksi ${shouldEnable ? 'MENYALAKAN' : 'MEMATIKAN'} bot ke GitHub...`);

  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.repo}/actions/workflows/${workflowIdOrFile}/${endpoint}`, {
      method: 'PUT',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${cfg.token}`
      }
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || `HTTP ${res.status}`);
    }

    if (cachedWorkflowStates[fileName]) {
      cachedWorkflowStates[fileName].state = shouldEnable ? 'active' : 'disabled_manually';
    }

    renderBotWorkflowsList();
    showToast(`✅ Berhasil! Bot ${fileName} sekarang ${shouldEnable ? 'AKTIF 🟢' : 'NONAKTIF 🔴'}.`);
  } catch (err) {
    alert(`❌ Gagal mengubah status bot di GitHub: ${err.message}`);
    refreshBotWorkflowsStatus();
  }
};

window.quickToggleAllBot = async function(enableAll) {
  const cfg = getGitHubConfig();
  if (!cfg.token || !cfg.repo) {
    alert('Harap hubungkan Token GitHub terlebih dahulu di tab Pengaturan Token!');
    return;
  }

  const actionName = enableAll ? 'MENYALAKAN SEMUA' : 'MEMATIKAN SEMUA';
  if (!confirm(`Apakah Anda yakin ingin ${actionName} siaran bot WhatsApp otomatis di GitHub?`)) {
    return;
  }

  showToast(`⏳ Sedang ${enableAll ? 'mengaktifkan' : 'menonaktifkan'} seluruh bot cloud...`);

  const endpoint = enableAll ? 'enable' : 'disable';

  for (const item of BOT_WORKFLOWS_DEF) {
    const wfState = cachedWorkflowStates[item.file];
    const targetId = wfState ? wfState.id : item.file;

    try {
      await fetch(`https://api.github.com/repos/${cfg.repo}/actions/workflows/${targetId}/${endpoint}`, {
        method: 'PUT',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${cfg.token}`
        }
      });
      if (cachedWorkflowStates[item.file]) {
        cachedWorkflowStates[item.file].state = enableAll ? 'active' : 'disabled_manually';
      }
    } catch (e) {
      console.error('Error toggling workflow:', item.file, e);
    }
  }

  renderBotWorkflowsList();
  showToast(`🎉 Seluruh bot berhasil ${enableAll ? 'DINYALAKAN 🟢' : 'DIMATIKAN 🔴'}!`);
};

window.triggerWorkflowManual = async function(workflowIdOrFile, title) {
  const cfg = getGitHubConfig();
  if (!cfg.token || !cfg.repo) return;

  if (!confirm(`Jalankan pengujian siaran [${title}] sekarang melalui server GitHub Actions?`)) return;

  showToast(`⏳ Mengirim pemicu eksekusi siaran ke GitHub...`);

  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.repo}/actions/workflows/${workflowIdOrFile}/dispatches`, {
      method: 'POST',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${cfg.token}`
      },
      body: JSON.stringify({ ref: 'main' })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    showToast(`🚀 Siaran [${title}] berhasil dipicu di GitHub Actions!`);
  } catch (err) {
    alert(`❌ Gagal memicu siaran di GitHub: ${err.message}`);
  }
};

/* ==========================================================================
   Interactive Drag & Drop Kanban Schedule Board Engine
   ========================================================================== */

const STANDARD_TIME_PRESETS = {
  "Jum'at": [
    { title: "Sesi 1 (Siang)", start: "14.00", end: "16.30", label: "14.00 - 16.30 WITA" },
    { title: "Sesi 2 (Sore)", start: "16.30", end: "18.00", label: "16.30 - 18.00 WITA" },
    { title: "Sesi 3 (Malam)", start: "18.45", end: "21.15", label: "18.45 - 21.15 WITA" }
  ],
  "Sabtu": [
    { title: "Sesi 1 (Pagi)", start: "08.30", end: "11.00", label: "08.30 - 11.00 WITA" },
    { title: "Sesi 2 (Siang)", start: "11.00", end: "13.30", label: "11.00 - 13.30 WITA" },
    { title: "Sesi 3 (Sore)", start: "14.00", end: "16.30", label: "14.00 - 16.30 WITA" }
  ]
};

const SEMESTER_WEEKS = [
  { week: 1, fri: '2026-09-11', sat: '2026-09-12', label: 'Pekan 1 (11 - 12 Sep 2026)' },
  { week: 2, fri: '2026-09-18', sat: '2026-09-19', label: 'Pekan 2 (18 - 19 Sep 2026)' },
  { week: 3, fri: '2026-09-25', sat: '2026-09-26', label: 'Pekan 3 (25 - 26 Sep 2026)' },
  { week: 4, fri: '2026-10-02', sat: '2026-10-03', label: 'Pekan 4 (02 - 03 Okt 2026)' },
  { week: 5, fri: '2026-10-09', sat: '2026-10-10', label: 'Pekan 5 (09 - 10 Okt 2026)' },
  { week: 6, fri: '2026-10-16', sat: '2026-10-17', label: 'Pekan 6 (16 - 17 Okt 2026)' },
  { week: 7, fri: '2026-10-23', sat: '2026-10-24', label: 'Pekan 7 (23 - 24 Okt 2026)' },
  { week: 8, fri: '2026-10-30', sat: '2026-10-31', label: 'Pekan 8 (30 - 31 Okt 2026) - UTS' },
  { week: 9, fri: '2026-11-06', sat: '2026-11-07', label: 'Pekan 9 (06 - 07 Nov 2026)' },
  { week: 10, fri: '2026-11-13', sat: '2026-11-14', label: 'Pekan 10 (13 - 14 Nov 2026)' },
  { week: 11, fri: '2026-11-20', sat: '2026-11-21', label: 'Pekan 11 (20 - 21 Nov 2026)' },
  { week: 12, fri: '2026-11-27', sat: '2026-11-28', label: 'Pekan 12 (27 - 28 Nov 2026)' },
  { week: 13, fri: '2026-12-04', sat: '2026-12-05', label: 'Pekan 13 (04 - 05 Des 2026)' },
  { week: 14, fri: '2026-12-11', sat: '2026-12-12', label: 'Pekan 14 (11 - 12 Des 2026)' },
  { week: 15, fri: '2026-12-18', sat: '2026-12-19', label: 'Pekan 15 (18 - 19 Des 2026)' },
  { week: 16, fri: '2026-12-25', sat: '2026-12-26', label: 'Pekan 16 (25 - 26 Des 2026) - UAS' }
];

let kanbanCurrentWeek = 2; // Default to Week 2
let kanbanState = {
  fridayDate: '2026-09-18',
  saturdayDate: '2026-09-19',
  fridayCards: [],
  saturdayCards: []
};

let activeTimeEditCardId = null;

// Initialize Kanban Board
window.initKanbanBoard = function() {
  const selWeek = document.getElementById('selKanbanWeek');
  if (selWeek) {
    selWeek.innerHTML = SEMESTER_WEEKS.map(w => `
      <option value="${w.week}" ${w.week === kanbanCurrentWeek ? 'selected' : ''}>
        ${w.label}
      </option>
    `).join('');
  }

  // Determine current or upcoming week based on current date
  const todayISO = formatDateISO(new Date());
  const foundWeek = SEMESTER_WEEKS.find(w => w.fri >= todayISO || w.sat >= todayISO);
  if (foundWeek) {
    kanbanCurrentWeek = foundWeek.week;
    if (selWeek) selWeek.value = kanbanCurrentWeek;
  }

  loadKanbanWeek(kanbanCurrentWeek);
};

window.onKanbanWeekChange = function(weekNum) {
  kanbanCurrentWeek = parseInt(weekNum, 10);
  loadKanbanWeek(kanbanCurrentWeek);
};

window.loadKanbanWeek = function(weekNum) {
  const weekObj = SEMESTER_WEEKS.find(w => w.week === weekNum) || SEMESTER_WEEKS[1];
  kanbanState.fridayDate = weekObj.fri;
  kanbanState.saturdayDate = weekObj.sat;

  // Update date pill labels
  const pillFri = document.getElementById('pillFriDate');
  const pillSat = document.getElementById('pillSatDate');
  const headerDateFri = document.getElementById('headerDateFriday');
  const headerDateSat = document.getElementById('headerDateSaturday');

  const friDateObj = new Date(weekObj.fri);
  const satDateObj = new Date(weekObj.sat);

  const formattedFri = friDateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const formattedSat = satDateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

  if (pillFri) pillFri.textContent = `Jum'at, ${formattedFri}`;
  if (pillSat) pillSat.textContent = `Sabtu, ${formattedSat}`;
  if (headerDateFri) headerDateFri.textContent = friDateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  if (headerDateSat) headerDateSat.textContent = satDateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  // Build card lists from ACADEMIC_DATA
  kanbanState.fridayCards = [];
  kanbanState.saturdayCards = [];

  ACADEMIC_DATA.jadwal.forEach((matkul, idx) => {
    const isFriOffline = (matkul.tanggal_offline || []).includes(weekObj.fri);
    const isFriOnline = (matkul.tanggal_online || []).includes(weekObj.fri);
    const isSatOffline = (matkul.tanggal_offline || []).includes(weekObj.sat);
    const isSatOnline = (matkul.tanggal_online || []).includes(weekObj.sat);

    const isScheduledFriday = isFriOffline || isFriOnline;
    const isScheduledSaturday = isSatOffline || isSatOnline;

    const meetingFri = (matkul.pertemuan || []).find(p => p.tanggal === weekObj.fri);
    const meetingSat = (matkul.pertemuan || []).find(p => p.tanggal === weekObj.sat);
    const meetingWeek = (matkul.pertemuan || []).find(p => p.sesi === weekNum);

    const activeMeeting = meetingFri || meetingSat || meetingWeek || {
      sesi: weekNum,
      topik: 'Topik Materi Sesi Perkuliahan',
      dosen_pengajar: matkul.tim_pengajar?.[0]?.nama || '',
      metode: (matkul.hari === "Jum'at") ? 'Online' : 'Offline'
    };

    const cardObj = {
      id: matkul.id,
      mata_kuliah: matkul.mata_kuliah,
      sks: matkul.sks,
      tim_pengajar: matkul.tim_pengajar || [],
      jam_mulai: matkul.jam_mulai,
      jam_selesai: matkul.jam_selesai,
      dosen_pengajar: activeMeeting.dosen_pengajar || matkul.tim_pengajar?.[0]?.nama || '',
      metode: isFriOnline || isSatOnline ? 'Online' : (isFriOffline || isSatOffline ? 'Offline' : (activeMeeting.metode || 'Offline')),
      isActive: isScheduledFriday || isScheduledSaturday || (!isScheduledFriday && !isScheduledSaturday && matkul.hari.includes('Jum') && weekObj.fri ? true : true),
      topik: activeMeeting.topik || '',
      sesi: activeMeeting.sesi || weekNum
    };

    if (isScheduledFriday) {
      cardObj.hari = "Jum'at";
      kanbanState.fridayCards.push(cardObj);
    } else if (isScheduledSaturday) {
      cardObj.hari = "Sabtu";
      kanbanState.saturdayCards.push(cardObj);
    } else {
      // Fallback to original schedule day
      if (matkul.hari.includes("Jum")) {
        cardObj.hari = "Jum'at";
        kanbanState.fridayCards.push(cardObj);
      } else {
        cardObj.hari = "Sabtu";
        kanbanState.saturdayCards.push(cardObj);
      }
    }
  });

  flipAnimateKanban(renderKanbanBoard);
};

window.toggleBotModalFullscreen = function() {
  const modal = document.querySelector('.bot-control-modal');
  const btn = document.getElementById('btnToggleBotModalFullscreen');
  if (!modal) return;

  const isFull = modal.classList.toggle('is-fullscreen');
  if (btn) {
    btn.innerHTML = isFull ? '🗗 Normal' : '⛶ Layar Penuh';
    btn.title = isFull ? 'Kembalikan Ukuran Normal' : 'Buka Tampilan Layar Penuh';
  }
};

window.setKanbanViewFilter = function(filterMode) {
  const grid = document.getElementById('kanbanBoardGrid');
  if (!grid) return;

  grid.classList.remove('filter-friday', 'filter-saturday');
  if (filterMode === 'friday') {
    grid.classList.add('filter-friday');
  } else if (filterMode === 'saturday') {
    grid.classList.add('filter-saturday');
  }

  // Update button active classes
  const btnBoth = document.getElementById('btnFilterBoth');
  const btnFri = document.getElementById('btnFilterFri');
  const btnSat = document.getElementById('btnFilterSat');

  if (btnBoth) btnBoth.classList.toggle('active', filterMode === 'both');
  if (btnFri) btnFri.classList.toggle('active', filterMode === 'friday');
  if (btnSat) btnSat.classList.toggle('active', filterMode === 'saturday');
};

// Dynamic Drag & Drop State
let currentDraggingCourse = null;
let touchDragState = null;

// FLIP (First, Last, Invert, Play) Smooth Layout Animation Engine
function flipAnimateKanban(actionCallback) {
  const cards = document.querySelectorAll('.kanban-card');
  const firstPositions = new Map();

  cards.forEach(card => {
    firstPositions.set(card.id, card.getBoundingClientRect());
  });

  // Execute DOM mutation or state render
  if (typeof actionCallback === 'function') {
    actionCallback();
  }

  // Next animation frame: compute position delta and animate
  requestAnimationFrame(() => {
    const newCards = document.querySelectorAll('.kanban-card');
    newCards.forEach(card => {
      const first = firstPositions.get(card.id);
      if (first) {
        const last = card.getBoundingClientRect();
        const deltaX = first.left - last.left;
        const deltaY = first.top - last.top;

        if (deltaX !== 0 || deltaY !== 0) {
          // Invert
          card.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
          card.style.transition = 'none';

          // Play
          requestAnimationFrame(() => {
            card.style.transition = 'transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1), box-shadow 0.2s ease, opacity 0.25s ease';
            card.style.transform = '';
          });
        }
      } else {
        // Newly inserted or transferred card entrance
        card.classList.add('kanban-card-enter');
        setTimeout(() => card.classList.remove('kanban-card-enter'), 380);
      }
    });
  });
}

// Re-align standard progressive time presets when order changes
function realignDayTimePresets(day) {
  const isFriday = day === "Jum'at" || day === "friday" || (typeof day === 'string' && day.toLowerCase().includes('jum'));
  const actualDay = isFriday ? "Jum'at" : "Sabtu";
  const list = isFriday ? kanbanState.fridayCards : kanbanState.saturdayCards;
  const presets = STANDARD_TIME_PRESETS[actualDay] || [];
  list.forEach((c, i) => {
    c.hari = actualDay;
    c.sesi = i + 1;
    if (presets[i]) {
      c.jam_mulai = presets[i].start;
      c.jam_selesai = presets[i].end;
    }
  });
}

// Helper to determine insertion point between cards based on mouse/touch Y position
function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('.kanban-card:not(.is-dragging)')];

  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset: offset, element: child };
    } else {
      return closest;
    }
  }, { offset: Number.NEGATIVE_INFINITY }).element;
}

// Dynamic Glowing Drop Slot Indicator Helper
function showDropIndicator(container, afterElement) {
  removeDropIndicators();
  const indicator = document.createElement('div');
  indicator.className = 'kanban-drop-indicator';
  indicator.id = 'activeDropIndicator';

  if (!afterElement) {
    container.appendChild(indicator);
  } else {
    container.insertBefore(indicator, afterElement);
  }
}

function removeDropIndicators() {
  document.querySelectorAll('.kanban-drop-indicator').forEach(el => el.remove());
}

window.renderKanbanBoard = function() {
  const containerFri = document.getElementById('kanbanCardsFriday');
  const containerSat = document.getElementById('kanbanCardsSaturday');
  const countFri = document.getElementById('countBadgeFriday');
  const countSat = document.getElementById('countBadgeSaturday');
  const filterCountFri = document.getElementById('filterCountFri');
  const filterCountSat = document.getElementById('filterCountSat');

  checkKanbanConflicts();

  if (containerFri) {
    containerFri.innerHTML = kanbanState.fridayCards.map(item => renderKanbanCardHtml(item, "Jum'at")).join('');
  }
  if (containerSat) {
    containerSat.innerHTML = kanbanState.saturdayCards.map(item => renderKanbanCardHtml(item, "Sabtu")).join('');
  }

  const friLen = kanbanState.fridayCards.length;
  const satLen = kanbanState.saturdayCards.length;

  if (countFri) countFri.textContent = `${friLen} Matkul`;
  if (countSat) countSat.textContent = `${satLen} Matkul`;
  if (filterCountFri) filterCountFri.textContent = friLen;
  if (filterCountSat) filterCountSat.textContent = satLen;

  // Initialize mobile touch handlers on newly rendered cards
  initKanbanTouchSupport();
};

function renderKanbanCardHtml(item, day) {
  const isFriday = day === "Jum'at" || (item.hari && item.hari.includes('Jum'));
  const otherDay = isFriday ? "Sabtu" : "Jum'at";
  const isOnline = item.metode === 'Online';
  const conflictClass = item.hasConflict ? 'has-conflict' : '';

  return `
    <div class="kanban-card ${conflictClass}" id="kanbanCard_${item.id}" data-course-id="${item.id}" data-day="${isFriday ? 'friday' : 'saturday'}" draggable="true" ondragstart="handleDragStart(event, '${item.id}')" ondragend="handleDragEnd(event)">
      
      <!-- Top Row: Handle, Time, and Active Toggle -->
      <div class="kanban-card-top">
        <div class="drag-handle-badge" title="Tahan & Seret kartu ini untuk memindahkan jadwal">
          <span class="drag-icon">⠿</span>
          <span>Sesi ${item.sesi || 1} (${item.sks || 3} SKS)</span>
        </div>

        <button class="kanban-time-btn" onclick="openTimeSlotModal('${item.id}')" title="Klik untuk mengubah jam perkuliahan">
          ⏰ ${item.jam_mulai} - ${item.jam_selesai} ✏️
        </button>
      </div>

      <!-- Course Name -->
      <div class="kanban-course-name">${item.mata_kuliah}</div>

      <!-- Middle Controls: Lecturer Select & Online/Offline Mode -->
      <div class="kanban-card-middle-grid">
        <select class="kanban-lecturer-select" onchange="onKanbanLecturerChange('${item.id}', this.value)" title="Pilih dosen pengajar sesi ini">
          ${(item.tim_pengajar || []).map(d => `
            <option value="${d.nama}" ${d.nama === item.dosen_pengajar ? 'selected' : ''}>
              ${d.nama}
            </option>
          `).join('')}
        </select>

        <button class="kanban-mode-btn ${isOnline ? 'online' : 'offline'}" onclick="toggleKanbanCourseMode('${item.id}')" title="Klik untuk beralih antara Online & Offline">
          ${isOnline ? '🌐 Daring' : '🟢 Tatap Muka'}
        </button>
      </div>

      <!-- Bottom Row: 1-Click Day Swap, Status Checkbox, and Order Shift -->
      <div class="kanban-actions-footer">
        <button class="kanban-quick-swap-btn" onclick="moveCardToDay('${item.id}')" title="Pindahkan mata kuliah ini ke hari ${otherDay}">
          ⇄ Geser ke ${otherDay}
        </button>

        <label class="kanban-active-toggle" title="Tandai apakah mata kuliah ini masuk atau diliburkan">
          <input type="checkbox" ${item.isActive ? 'checked' : ''} onchange="toggleKanbanCourseActive('${item.id}', this.checked)">
          <span>${item.isActive ? '🟢 Masuk' : '❌ Libur'}</span>
        </label>

        <div class="kanban-order-btns">
          <button class="kanban-order-btn" onclick="shiftCardOrder('${item.id}', -1)" title="Geser lebih awal (ke atas)">▲</button>
          <button class="kanban-order-btn" onclick="shiftCardOrder('${item.id}', 1)" title="Geser lebih lambat (ke bawah)">▼</button>
        </div>
      </div>

    </div>
  `;
}

// Drag and Drop Event Handlers (HTML5 Desktop)
window.handleDragStart = function(e, courseId) {
  const isFromFri = kanbanState.fridayCards.some(c => c.id === courseId);
  currentDraggingCourse = { courseId, sourceDay: isFromFri ? "Jum'at" : "Sabtu" };
  if (e.dataTransfer) {
    e.dataTransfer.setData('text/plain', JSON.stringify({ courseId }));
    e.dataTransfer.effectAllowed = 'move';
  }
  const cardEl = document.getElementById(`kanbanCard_${courseId}`);
  if (cardEl) {
    setTimeout(() => cardEl.classList.add('is-dragging'), 10);
  }
};

window.handleDragOver = function(e) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

  const col = e.currentTarget;
  if (col && !col.classList.contains('drag-over')) {
    col.classList.add('drag-over');
  }

  // Find container inside column
  const container = col ? col.querySelector('.kanban-cards-container') : null;
  if (container) {
    const afterElement = getDragAfterElement(container, e.clientY);
    showDropIndicator(container, afterElement);
  }
};

window.handleDragLeave = function(e) {
  const col = e.currentTarget;
  // If moving out of the column element
  if (col && !col.contains(e.relatedTarget)) {
    col.classList.remove('drag-over');
    removeDropIndicators();
  }
};

window.handleDrop = function(e, targetDayKey) {
  e.preventDefault();
  removeDropIndicators();
  document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));

  let courseId = null;

  try {
    const rawData = e.dataTransfer ? e.dataTransfer.getData('text/plain') : null;
    if (rawData) {
      const parsed = JSON.parse(rawData);
      courseId = parsed.courseId;
    }
  } catch (err) {}

  if (!courseId && currentDraggingCourse) {
    courseId = currentDraggingCourse.courseId;
  }

  if (!courseId) return;

  const col = e.currentTarget;
  const container = col ? col.querySelector('.kanban-cards-container') : null;
  const afterElement = container ? getDragAfterElement(container, e.clientY) : null;
  
  const isTargetFriday = (targetDayKey === 'friday') || (col && col.classList.contains('col-friday')) || (typeof targetDayKey === 'string' && targetDayKey.toLowerCase().includes('jum'));
  const targetDay = isTargetFriday ? "Jum'at" : "Sabtu";

  executeDropReorder(courseId, targetDay, afterElement);
};

window.handleDragEnd = function(e) {
  removeDropIndicators();
  currentDraggingCourse = null;
  document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));
  document.querySelectorAll('.kanban-card').forEach(c => c.classList.remove('is-dragging'));
};

// Core Drag & Drop Reordering Execution Engine with FLIP Animation
function executeDropReorder(courseId, targetDay, afterElement) {
  const isTargetFriday = targetDay === "Jum'at" || (typeof targetDay === 'string' && targetDay.toLowerCase().includes('jum'));
  const targetList = isTargetFriday ? kanbanState.fridayCards : kanbanState.saturdayCards;
  const actualTargetDay = isTargetFriday ? "Jum'at" : "Sabtu";

  // Check which list currently contains the card
  let isFromFriday = kanbanState.fridayCards.some(c => c.id === courseId);
  let sourceList = isFromFriday ? kanbanState.fridayCards : kanbanState.saturdayCards;
  let cardIdx = sourceList.findIndex(c => c.id === courseId);
  if (cardIdx === -1) return;

  // 1. Remove card from source list first
  const cardObj = sourceList.splice(cardIdx, 1)[0];

  // 2. Find insertion index in targetList based on afterElement
  let targetIdx = targetList.length;
  if (afterElement && afterElement.dataset && afterElement.dataset.courseId) {
    const foundIdx = targetList.findIndex(c => c.id === afterElement.dataset.courseId);
    if (foundIdx !== -1) targetIdx = foundIdx;
  }

  // 3. Insert card into targetList
  cardObj.hari = actualTargetDay;
  targetList.splice(targetIdx, 0, cardObj);

  // 4. Realign time slots for both days
  realignDayTimePresets("Jum'at");
  realignDayTimePresets("Sabtu");

  // 5. Trigger smooth FLIP animation and toast
  flipAnimateKanban(renderKanbanBoard);
  showToast(`⚡ Jadwal [${cardObj.mata_kuliah}] berhasil disesuaikan.`);
}

// 1-Click Smooth Card Transfer between Friday ⇄ Saturday
window.moveCardToDay = function(courseId) {
  let isFromFriday = kanbanState.fridayCards.some(c => c.id === courseId);
  let sourceList = isFromFriday ? kanbanState.fridayCards : kanbanState.saturdayCards;
  let targetList = isFromFriday ? kanbanState.saturdayCards : kanbanState.fridayCards;
  let newDay = isFromFriday ? "Sabtu" : "Jum'at";

  const idx = sourceList.findIndex(c => c.id === courseId);
  if (idx === -1) return;

  const cardObj = sourceList.splice(idx, 1)[0];
  cardObj.hari = newDay;
  targetList.push(cardObj);

  realignDayTimePresets("Jum'at");
  realignDayTimePresets("Sabtu");

  flipAnimateKanban(renderKanbanBoard);
  showToast(`🔀 [${cardObj.mata_kuliah}] dipindahkan ke hari ${newDay.toUpperCase()}`);
};

// 1-Click Smooth Order Shift (▲ Up / ▼ Down)
window.shiftCardOrder = function(courseId, direction) {
  let isFriday = kanbanState.fridayCards.some(c => c.id === courseId);
  let list = isFriday ? kanbanState.fridayCards : kanbanState.saturdayCards;
  let day = isFriday ? "Jum'at" : "Sabtu";

  const idx = list.findIndex(c => c.id === courseId);
  if (idx === -1) return;

  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= list.length) return;

  // Swap items in array
  const temp = list[idx];
  list[idx] = list[targetIdx];
  list[targetIdx] = temp;

  realignDayTimePresets(day);

  flipAnimateKanban(renderKanbanBoard);
  showToast(`⚡ Urutan jadwal hari ${day} berhasil disesuaikan.`);
};

// Touch Drag & Drop Support for Mobile / Tablets
function initKanbanTouchSupport() {
  const cards = document.querySelectorAll('.kanban-card');

  cards.forEach(card => {
    const handle = card.querySelector('.drag-handle-badge') || card;
    let startX = 0;
    let startY = 0;
    let isTouchDragging = false;
    let floatingAvatar = null;

    handle.addEventListener('touchstart', (e) => {
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      isTouchDragging = false;
    }, { passive: true });

    handle.addEventListener('touchmove', (e) => {
      const touch = e.touches[0];
      const deltaX = Math.abs(touch.clientX - startX);
      const deltaY = Math.abs(touch.clientY - startY);

      if (!isTouchDragging && (deltaX > 10 || deltaY > 10)) {
        isTouchDragging = true;
        card.classList.add('is-dragging');

        // Create floating avatar
        floatingAvatar = card.cloneNode(true);
        floatingAvatar.className = 'touch-dragging-avatar';
        floatingAvatar.id = 'touchDragAvatar';
        document.body.appendChild(floatingAvatar);
      }

      if (isTouchDragging && floatingAvatar) {
        if (e.cancelable) e.preventDefault();

        floatingAvatar.style.left = `${touch.clientX}px`;
        floatingAvatar.style.top = `${touch.clientY}px`;

        // Check which column element is under touch point
        const elUnderTouch = document.elementFromPoint(touch.clientX, touch.clientY);
        const col = elUnderTouch ? elUnderTouch.closest('.kanban-column') : null;

        document.querySelectorAll('.kanban-column').forEach(c => {
          if (c === col) {
            c.classList.add('drag-over');
            const container = c.querySelector('.kanban-cards-container');
            if (container) {
              const afterElement = getDragAfterElement(container, touch.clientY);
              showDropIndicator(container, afterElement);
            }
          } else {
            c.classList.remove('drag-over');
          }
        });
      }
    }, { passive: false });

    const handleTouchEnd = (e) => {
      if (isTouchDragging) {
        const touch = e.changedTouches ? e.changedTouches[0] : null;
        card.classList.remove('is-dragging');

        if (floatingAvatar) {
          floatingAvatar.remove();
          floatingAvatar = null;
        }

        if (touch) {
          const elUnderTouch = document.elementFromPoint(touch.clientX, touch.clientY);
          const col = elUnderTouch ? elUnderTouch.closest('.kanban-column') : null;

          if (col) {
            const targetDay = col.classList.contains('col-friday') ? "Jum'at" : "Sabtu";
            const container = col.querySelector('.kanban-cards-container');
            const afterElement = container ? getDragAfterElement(container, touch.clientY) : null;
            const courseId = card.dataset.courseId;

            executeDropReorder(courseId, targetDay, afterElement);
          }
        }

        removeDropIndicators();
        document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drag-over'));
      }
      isTouchDragging = false;
    };

    handle.addEventListener('touchend', handleTouchEnd);
    handle.addEventListener('touchcancel', handleTouchEnd);
  });
}

// Card Field Modifications
window.onKanbanLecturerChange = function(courseId, lecturerName) {
  const card = findKanbanCard(courseId);
  if (card) {
    card.dosen_pengajar = lecturerName;
    showToast(`👨‍🏫 Dosen pengajar diubah menjadi: ${lecturerName}`);
  }
};

window.toggleKanbanCourseMode = function(courseId) {
  const card = findKanbanCard(courseId);
  if (card) {
    card.metode = card.metode === 'Online' ? 'Offline' : 'Online';
    flipAnimateKanban(renderKanbanBoard);
    showToast(`🌐 Metode ${card.mata_kuliah}: ${card.metode === 'Online' ? 'Daring (Zoom)' : `Tatap Muka (${ACADEMIC_DATA.default_ruangan})`}`);
  }
};

window.toggleKanbanCourseActive = function(courseId, isChecked) {
  const card = findKanbanCard(courseId);
  if (card) {
    card.isActive = isChecked;
    flipAnimateKanban(renderKanbanBoard);
    showToast(isChecked ? `🟢 [${card.mata_kuliah}] Terjadwal Masuk` : `❌ [${card.mata_kuliah}] Ditandai Diliburkan`);
  }
};

window.resetKanbanToDefaultSyllabus = function() {
  if (confirm('Kembalikan susunan jadwal pekan ini sesuai RPS default semester?')) {
    if (ACADEMIC_DATA.base_jadwal) {
      ACADEMIC_DATA.jadwal = JSON.parse(JSON.stringify(ACADEMIC_DATA.base_jadwal));
      localStorage.removeItem('sijadwal_custom_jadwal');
    }
    loadKanbanWeek(kanbanCurrentWeek);
    renderScheduleCards(currentActiveTab || 'today');
    showToast('🔄 Jadwal telah direset sesuai Silabus Default.');
  }
};

function findKanbanCard(courseId) {
  return kanbanState.fridayCards.find(c => c.id === courseId) || kanbanState.saturdayCards.find(c => c.id === courseId);
}

// Conflict Detection
function checkKanbanConflicts() {
  const checkDay = (cards, dayName) => {
    const activeCards = cards.filter(c => c.isActive);
    activeCards.forEach(c => c.hasConflict = false);
    const conflicts = [];

    for (let i = 0; i < activeCards.length; i++) {
      for (let j = i + 1; j < activeCards.length; j++) {
        const a = activeCards[i];
        const b = activeCards[j];

        const startA = parseTimeToMinutes(a.jam_mulai);
        const endA = parseTimeToMinutes(a.jam_selesai);
        const startB = parseTimeToMinutes(b.jam_mulai);
        const endB = parseTimeToMinutes(b.jam_selesai);

        if (startA < endB && startB < endA) {
          a.hasConflict = true;
          b.hasConflict = true;
          conflicts.push(`[${a.mata_kuliah}] dan [${b.mata_kuliah}] memiliki jam yang bertumpukan di hari ${dayName}.`);
        }
      }
    }
    return conflicts;
  };

  const friConflicts = checkDay(kanbanState.fridayCards, "Jum'at");
  const satConflicts = checkDay(kanbanState.saturdayCards, "Sabtu");
  const allConflicts = [...friConflicts, ...satConflicts];

  const banner = document.getElementById('kanbanConflictBanner');
  const textEl = document.getElementById('kanbanConflictText');

  if (allConflicts.length > 0) {
    if (banner) banner.style.display = 'flex';
    if (textEl) textEl.innerHTML = allConflicts.join('<br>');
  } else {
    if (banner) banner.style.display = 'none';
  }
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const parts = timeStr.replace(':', '.').split('.');
  const h = parseInt(parts[0] || '0', 10);
  const m = parseInt(parts[1] || '0', 10);
  return h * 60 + m;
}

// Time Slot Adjustment Modal
window.openTimeSlotModal = function(courseId) {
  activeTimeEditCardId = courseId;
  const card = findKanbanCard(courseId);
  if (!card) return;

  const overlay = document.getElementById('timeSlotModalOverlay');
  const titleEl = document.getElementById('timeSlotModalCourseTitle');
  const presetsContainer = document.getElementById('timePresetsContainer');
  const startInput = document.getElementById('inputCustomStart');
  const endInput = document.getElementById('inputCustomEnd');

  if (titleEl) titleEl.textContent = `${card.mata_kuliah} (Hari ${card.hari})`;
  if (startInput) startInput.value = card.jam_mulai || '';
  if (endInput) endInput.value = card.jam_selesai || '';

  if (presetsContainer) {
    const presets = STANDARD_TIME_PRESETS[card.hari] || STANDARD_TIME_PRESETS["Jum'at"];
    presetsContainer.innerHTML = presets.map((p, idx) => `
      <div class="time-preset-card" onclick="applyPresetTime('${p.start}', '${p.end}')">
        <div class="time-preset-title">${p.title}</div>
        <div class="time-preset-val">${p.label}</div>
      </div>
    `).join('');
  }

  if (overlay) overlay.classList.add('active');
};

window.closeTimeSlotModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('timeSlotModalOverlay');
  if (overlay) overlay.classList.remove('active');
  activeTimeEditCardId = null;
};

window.applyPresetTime = function(start, end) {
  if (!activeTimeEditCardId) return;
  const card = findKanbanCard(activeTimeEditCardId);
  if (card) {
    card.jam_mulai = start;
    card.jam_selesai = end;
    flipAnimateKanban(renderKanbanBoard);
    showToast(`⏰ Jam [${card.mata_kuliah}] diubah menjadi ${start} - ${end} WITA`);
  }
  closeTimeSlotModal();
};

window.applyCustomTimeSlot = function() {
  if (!activeTimeEditCardId) return;
  const startInput = document.getElementById('inputCustomStart');
  const endInput = document.getElementById('inputCustomEnd');

  const start = startInput ? startInput.value.trim() : '';
  const end = endInput ? endInput.value.trim() : '';

  if (!start || !end) {
    alert('Harap masukkan jam mulai dan jam selesai!');
    return;
  }

  const card = findKanbanCard(activeTimeEditCardId);
  if (card) {
    card.jam_mulai = start;
    card.jam_selesai = end;
    flipAnimateKanban(renderKanbanBoard);
    showToast(`⏰ Jam [${card.mata_kuliah}] diubah menjadi ${start} - ${end} WITA`);
  }
  closeTimeSlotModal();
};

// Cloud Sync & Diff Preview
window.saveAndSyncScheduleToCloud = function() {
  const cfg = getGitHubConfig();
  const gsheetUrl = getGSheetApiUrl();

  if (!gsheetUrl && (!cfg.token || !cfg.repo)) {
    alert('Harap hubungkan Google Sheet atau Token GitHub terlebih dahulu!');
    switchBotModalTab('token');
    return;
  }

  const diffItems = prepareKanbanDiff();
  const diffListContainer = document.getElementById('syncDiffList');
  const overlay = document.getElementById('syncConfirmModalOverlay');

  if (diffListContainer) {
    if (diffItems.length === 0) {
      diffListContainer.innerHTML = `
        <div style="text-align: center; color: var(--text-secondary); padding: 20px;">
          ℹ️ Tidak ada perubahan susunan jadwal untuk pekan ini. Seluruh jadwal sudah sesuai.
        </div>
      `;
    } else {
      diffListContainer.innerHTML = diffItems.map(d => `
        <div class="sync-diff-item ${d.typeClass}">
          <span style="font-size: 1.1rem;">${d.icon}</span>
          <div>
            <strong>${d.courseName}</strong><br>
            <span style="font-size: 0.78rem; color: var(--text-secondary);">${d.changeDesc}</span>
          </div>
        </div>
      `).join('');
    }
  }

  if (overlay) overlay.classList.add('active');
};

window.closeSyncConfirmModal = function(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
  const overlay = document.getElementById('syncConfirmModalOverlay');
  if (overlay) overlay.classList.remove('active');
};

function prepareKanbanDiff() {
  const diffs = [];
  const allCards = [...kanbanState.fridayCards, ...kanbanState.saturdayCards];

  allCards.forEach(card => {
    const origMatkul = ACADEMIC_DATA.jadwal.find(m => m.id === card.id);
    if (!origMatkul) return;

    const changes = [];
    let icon = '✏️';
    let typeClass = 'is-changed';

    if (card.hari !== origMatkul.hari) {
      changes.push(`Hari bergeser: <s>${origMatkul.hari}</s> ➔ <strong>${card.hari}</strong>`);
      icon = '🔀';
      typeClass = 'is-moved';
    }

    if (card.jam_mulai !== origMatkul.jam_mulai || card.jam_selesai !== origMatkul.jam_selesai) {
      changes.push(`Jam kuliah: <s>${origMatkul.jam_mulai} - ${origMatkul.jam_selesai}</s> ➔ <strong>${card.jam_mulai} - ${card.jam_selesai} WITA</strong>`);
    }

    if (!card.isActive) {
      changes.push(`Status: <strong>DILIBURKAN / TIDAK MASUK</strong>`);
      icon = '🏖️';
      typeClass = 'is-cancelled';
    } else {
      changes.push(`Metode: <strong>${card.metode === 'Online' ? 'Daring (Zoom)' : `Tatap Muka (Ruang ${ACADEMIC_DATA.default_ruangan})`}</strong>`);
    }

    changes.push(`Dosen Pengampu: <strong>${card.dosen_pengajar}</strong>`);

    diffs.push({
      courseName: card.mata_kuliah,
      changeDesc: changes.join(' • '),
      icon: icon,
      typeClass: typeClass
    });
  });

  return diffs;
}

window.executeCloudCommit = async function() {
  const cfg = getGitHubConfig();
  const gsheetUrl = getGSheetApiUrl();
  if (!gsheetUrl && (!cfg.token || !cfg.repo)) return;

  const btnCommit = document.getElementById('btnConfirmCommit');
  if (btnCommit) {
    btnCommit.disabled = true;
    btnCommit.innerHTML = '⏳ Menyinkronkan ke Cloud...';
  }

  showToast('⏳ Mengirim pembaruan jadwal ke Cloud...');

  // Update ACADEMIC_DATA.jadwal dates, days, hours, and meetings
  const allCards = [...kanbanState.fridayCards, ...kanbanState.saturdayCards];
  const friDate = kanbanState.fridayDate;
  const satDate = kanbanState.saturdayDate;

  allCards.forEach(card => {
    const matkul = ACADEMIC_DATA.jadwal.find(m => m.id === card.id);
    if (!matkul) return;

    // Update dynamic day and time directly on course object
    matkul.hari = card.hari;
    matkul.jam_mulai = card.jam_mulai;
    matkul.jam_selesai = card.jam_selesai;
    matkul.day_index = card.hari === "Jum'at" ? 5 : 6;
    matkul.dosen_pengajar_aktif = card.dosen_pengajar;

    // 1. Remove this weekend dates
    matkul.tanggal_offline = (matkul.tanggal_offline || []).filter(d => d !== friDate && d !== satDate);
    matkul.tanggal_online = (matkul.tanggal_online || []).filter(d => d !== friDate && d !== satDate);

    // 2. Add to appropriate date and mode if active
    if (card.isActive) {
      const targetDate = card.hari === "Jum'at" ? friDate : satDate;
      if (card.metode === 'Online') {
        matkul.tanggal_online.push(targetDate);
        matkul.tanggal_online.sort();
      } else {
        matkul.tanggal_offline.push(targetDate);
        matkul.tanggal_offline.sort();
      }

      // 3. Update or insert meeting object in pertemuan array
      if (!matkul.pertemuan) matkul.pertemuan = [];
      let meeting = matkul.pertemuan.find(p => p.tanggal === targetDate || p.sesi === card.sesi);
      if (meeting) {
        meeting.tanggal = targetDate;
        meeting.dosen_pengajar = card.dosen_pengajar;
        meeting.metode = card.metode;
        if (card.topik) meeting.topik = card.topik;
      } else {
        matkul.pertemuan.push({
          sesi: card.sesi || kanbanCurrentWeek,
          tanggal: targetDate,
          metode: card.metode,
          dosen_pengajar: card.dosen_pengajar,
          topik: card.topik || 'Materi Perkuliahan Sesi Ini'
        });
      }
    }
  });

  // Save to localStorage for instant local persistence
  localStorage.setItem('sijadwal_custom_jadwal', JSON.stringify(ACADEMIC_DATA.jadwal));

  // 1. Push to Google Sheet Backend (PenyesuaianJadwal)
  const schedulePayload = allCards.map(card => ({
    matkulId: card.id,
    mataKuliah: card.mata_kuliah,
    hari: card.hari,
    jamMulai: card.jam_mulai,
    jamSelesai: card.jam_selesai,
    metode: card.metode,
    ruangan: ACADEMIC_DATA.default_ruangan,
    zoomLink: ACADEMIC_DATA.default_zoom?.link || '',
    dosenPengajar: card.dosen_pengajar,
    topik: card.topik || '',
    catatanDosen: !card.isActive ? 'DILIBURKAN' : ''
  }));

  try {
    if (gsheetUrl) {
      await pushScheduleToCloud(schedulePayload);
    }

    // 2. Commit update to GitHub (if token is configured)
    if (cfg.token && cfg.repo) {
      const updatedDbJson = {
        kampus: ACADEMIC_DATA.kampus,
        fakultas: ACADEMIC_DATA.fakultas,
        program_studi: ACADEMIC_DATA.program_studi,
        semester: ACADEMIC_DATA.semester,
        angkatan: ACADEMIC_DATA.angkatan,
        default_zoom: ACADEMIC_DATA.default_zoom,
        default_ruangan: ACADEMIC_DATA.default_ruangan,
        jadwal_matkul: ACADEMIC_DATA.jadwal.map(m => ({
          id: m.id,
          hari: m.hari,
          jam_mulai: m.jam_mulai,
          jam_selesai: m.jam_selesai,
          mata_kuliah: m.mata_kuliah,
          dosen_pengajar_aktif: m.dosen_pengajar_aktif || (m.pertemuan?.find(p => p.tanggal === friDate || p.tanggal === satDate)?.dosen_pengajar) || (m.tim_pengajar?.[0]?.nama),
          tim_pengajar: m.tim_pengajar,
          tanggal_offline: m.tanggal_offline,
          tanggal_online: m.tanggal_online,
          pertemuan: m.pertemuan
        }))
      };

      const getRes = await fetch(`https://api.github.com/repos/${cfg.repo}/contents/data/jadwal_kuliah.json`, {
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${cfg.token}`
        }
      });

      let sha = '';
      if (getRes.ok) {
        const getData = await getRes.json();
        sha = getData.sha;
      }

      const jsonString = JSON.stringify(updatedDbJson, null, 2);
      const base64Content = btoa(unescape(encodeURIComponent(jsonString)));

      await fetch(`https://api.github.com/repos/${cfg.repo}/contents/data/jadwal_kuliah.json`, {
        method: 'PUT',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${cfg.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: `chore: update jadwal interaktif Pekan ${kanbanCurrentWeek} (${friDate} & ${satDate}) via Web Dashboard`,
          content: base64Content,
          sha: sha || undefined,
          branch: 'main'
        })
      });
    }

    // Refresh UI
    initTodaySpotlight();
    renderScheduleCards(currentActiveTab || 'today');
    renderCalendar();
    renderBroadcastTab();

    closeSyncConfirmModal();
    closeBotControlModal();
    showToast(`🎉 Sukses! Perubahan jadwal tersimpan di Google Sheet & tersinkron ke semua mahasiswa.`);
  } catch (err) {
    alert(`❌ Gagal menyimpan jadwal ke Cloud: ${err.message}`);
  } finally {
    if (btnCommit) {
      btnCommit.disabled = false;
      btnCommit.innerHTML = '💾 Konfirmasi & Sinkronkan Sekarang';
    }
  }
};


