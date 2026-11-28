/* ================================================================================ */
/* NAMA FILE: js/presensi.js (LOGIKA FASE 3: GPS GEOFENCE, KAMERA, REKAP & LEMBUR)  */
/* ================================================================================ */

let presensiState = {
  todayDate: '',
  userWorkType: 'REGULER',
  userProjectId: 'PRJ-OFFICE',
  rosterValidFrom: '',
  rosterValidTo: '',
  isRosterExpired: false,
  scheduleSource: 'DEFAULT',
  officeWorkRules: null,
  weeklySchedule: [],
  activeShiftId: 'SH-01',
  activeShift: null,
  assignedProject: null,
  allProjects: [],
  todayMyLog: null,
  attendanceLogs: [],
  overtimeLogs: [],
  filteredLogsCache: [],
  filteredRecapCache: [],
  filteredOvertimeCache: [],
  userCoords: null,
  isWithinRadius: false,
  nearestDistance: null,
  nearestPointLabel: '',
  mapInstance: null,
  userMarker: null,
  cameraStream: null,
  isCapturingNow: false,
  clockInterval: null,
  initializedForUsername: ''
};

function isPureOwnerRole() {
  const u = window.DB && window.DB.currentUser;
  return Boolean(u && String(u.role || '').toUpperCase() === 'OWNER');
}

function canMonitorAllAttendance() {
  const u = window.DB && window.DB.currentUser;
  return Boolean(u && ['OWNER', 'ADMIN', 'HRD', 'FINANCE'].includes(String(u.role || '').toUpperCase()));
}

/**
 * Memastikan library peta Leaflet (CSS & JS) tersedia saat modul dibuka di GitHub SPA
 */
function ensureLeafletAssets() {
  return new Promise((resolve) => {
    if (typeof window.L !== 'undefined') {
      resolve(true);
      return;
    }

    if (!document.getElementById('leaflet-cdn-css')) {
      const link = document.createElement('link');
      link.id = 'leaflet-cdn-css';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    let script = document.getElementById('leaflet-cdn-js');
    if (!script) {
      script = document.createElement('script');
      script.id = 'leaflet-cdn-js';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    } else {
      script.addEventListener('load', () => resolve(true), { once: true });
      setTimeout(() => resolve(typeof window.L !== 'undefined'), 2000);
    }
  });
}

/**
 * Dipanggil oleh router SPA saat user berpindah ke tab/modul lain agar kamera & timer bersih
 */
function cleanupPresensiModule() {
  stopPresensiCameraStream();
  if (presensiState.clockInterval) {
    clearInterval(presensiState.clockInterval);
    presensiState.clockInterval = null;
  }
}

function scrollTableContainer(containerId, direction) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.scrollTo({
    top: direction === 'top' ? 0 : el.scrollHeight,
    behavior: 'smooth'
  });
}

function parsePresTimeToMin(hhmm) {
  const parts = String(hhmm || '00:00').trim().split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

function formatMinToHM(totalMin) {
  const normalized = ((totalMin % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getNowWibMinutes() {
  const nowStr = new Date().toLocaleTimeString('en-GB', {
    hour12: false,
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit'
  });
  return parsePresTimeToMin(nowStr);
}

/**
 * Evaluasi Jendela Waktu Absen Masuk & Absen Pulang:
 * - IN : [start - spareHours, start + spareHours] -> Hanya 1x (ambil yang tercepat)
 * - OUT: [end - (2 * spareHours), end + spareHours] -> Sebelum jam pulang = PULANG LEBIH AWAL;
 *        Bisa absen pulang ulang hingga batas akhir (ambil waktu terbaru/terlama).
 */
function evaluateAttendanceWindowState() {
  const sh = presensiState.activeShift;
  const myLog = presensiState.todayMyLog;
  const hasClockedIn = Boolean(myLog && myLog.clockIn);
  const hasClockedOut = Boolean(myLog && myLog.clockOut);

  if (!sh) {
    return {
      canIn: false,
      canOut: false,
      isEarlyOut: false,
      earlyOutMin: 0,
      inWindowText: '-',
      outWindowText: '-',
      inReason: 'Jadwal tidak ditemukan',
      outReason: 'Jadwal tidak ditemukan'
    };
  }

  const spareH = Math.max(1, Number(sh.spareHours) || 2);
  const inSpareMin = spareH * 60;          // 2 jam sebelum & 2 jam sesudah masuk
  const outEarlyOpenMin = spareH * 2 * 60; // 4 jam (2x spare) sebelum pulang
  const outLateCloseMin = spareH * 60;     // 2 jam (1x spare) sesudah pulang

  const sStart = parsePresTimeToMin(sh.start || '08:00');
  let sEnd = parsePresTimeToMin(sh.end || '17:00');
  const isOvernight = sEnd <= sStart;
  if (isOvernight) sEnd += 1440;

  const inOpenMin = sStart - inSpareMin;
  const inCloseMin = sStart + inSpareMin;
  const outOpenMin = sEnd - outEarlyOpenMin;
  const outCloseMin = sEnd + outLateCloseMin;

  let nowMin = getNowWibMinutes();
  if (isOvernight && nowMin < inOpenMin) {
    nowMin += 1440;
  }

  const inWindowText = `${formatMinToHM(inOpenMin)} - ${formatMinToHM(inCloseMin)}`;
  const outWindowText = `${formatMinToHM(outOpenMin)} - ${formatMinToHM(outCloseMin)}`;

  // Cek status tombol IN
  let canIn = false;
  let inReason = '';
  if (sh.id === 'OFF') {
    inReason = 'Hari ini jadwal libur (OFF)';
  } else if (hasClockedIn) {
    inReason = `Sudah absen masuk (${myLog.clockIn} WIB)`;
  } else if (nowMin < inOpenMin) {
    inReason = `Absen masuk baru dibuka pukul ${formatMinToHM(inOpenMin)} WIB`;
  } else if (nowMin > inCloseMin) {
    inReason = `Batas waktu absen masuk (${formatMinToHM(inCloseMin)} WIB) telah lewat`;
  } else {
    canIn = true;
    inReason = 'Jendela absen masuk terbuka';
  }

  // Cek status tombol OUT
  let canOut = false;
  let outReason = '';
  const isEarlyOut = nowMin < sEnd;
  const earlyOutMin = isEarlyOut ? Math.max(0, sEnd - nowMin) : 0;

  if (sh.id === 'OFF') {
    outReason = 'Hari ini jadwal libur (OFF)';
  } else if (!hasClockedIn) {
    outReason = 'Wajib melakukan Absen Masuk terlebih dahulu';
  } else if (nowMin < outOpenMin) {
    outReason = `Absen pulang baru dibuka pukul ${formatMinToHM(outOpenMin)} WIB`;
  } else if (nowMin > outCloseMin) {
    outReason = hasClockedOut
      ? `Absen pulang final (${myLog.clockOut} WIB) — batas waktu selesai`
      : `Batas waktu absen pulang (${formatMinToHM(outCloseMin)} WIB) telah lewat`;
  } else {
    canOut = true;
    outReason = isEarlyOut
      ? `Pulang lebih awal (${earlyOutMin} mnt sebelum ${formatMinToHM(sEnd)})`
      : (hasClockedOut ? 'Dapat memperbarui jam pulang terakhir' : 'Jendela absen pulang terbuka');
  }

  return {
    canIn,
    canOut,
    hasClockedIn,
    hasClockedOut,
    isEarlyOut,
    earlyOutMin,
    inWindowText,
    outWindowText,
    inReason,
    outReason
  };
}

function updateAttendanceButtonsBySchedule() {
  if (isPureOwnerRole() || presensiState.isCapturingNow) return;

  const st = evaluateAttendanceWindowState();
  const btnIn = document.getElementById('btn-clock-in');
  const btnOut = document.getElementById('btn-clock-out');
  const inWinEl = document.getElementById('pres-in-window-label');
  const outWinEl = document.getElementById('pres-out-window-label');
  const hintEl = document.getElementById('pres-action-hint');

  if (inWinEl) inWinEl.innerText = `${st.inWindowText} WIB`;
  if (outWinEl) outWinEl.innerText = `${st.outWindowText} WIB`;

  if (btnIn) {
    btnIn.disabled = !st.canIn;
    if (st.hasClockedIn) {
      btnIn.innerHTML = `<i class="fa-solid fa-lock"></i> <span>Sudah Absen</span>`;
    } else {
      btnIn.innerHTML = `<i class="fa-solid fa-right-to-bracket"></i> <span>Absen Masuk</span>`;
    }
  }

  if (btnOut) {
    btnOut.disabled = !st.canOut;
    if (st.canOut && st.isEarlyOut) {
      btnOut.className = 'py-3 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer';
      btnOut.innerHTML = `<i class="fa-solid fa-person-walking-arrow-right"></i> <span>${st.hasClockedOut ? 'Update Pulang Awal' : 'Pulang Lebih Awal'}</span>`;
    } else {
      btnOut.className = 'py-3 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed text-slate-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer';
      btnOut.innerHTML = `<i class="fa-solid fa-right-from-bracket"></i> <span>${st.hasClockedOut ? 'Update Pulang' : 'Absen Pulang'}</span>`;
    }
  }

  if (hintEl) {
    if (!st.hasClockedIn) {
      hintEl.innerText = st.inReason;
    } else {
      hintEl.innerText = st.outReason;
    }
  }
}

async function initPresensiModule() {
  if (!window.DB || !window.DB.currentUser) return;

  await ensureLeafletAssets();

  const u = window.DB.currentUser;
  const pureOwner = isPureOwnerRole();
  const canMonitorAll = canMonitorAllAttendance();

  const tabAbsenBtn = document.getElementById('tab-pres-absen');
  const otRequestCard = document.getElementById('pres-ot-request-card');
  const otListCard = document.getElementById('pres-ot-list-card');
  const otTabLabel = document.getElementById('tab-pres-lembur-label');
  const riwayatTabLabel = document.getElementById('tab-pres-riwayat-label');

  if (tabAbsenBtn) tabAbsenBtn.classList.toggle('hidden', pureOwner);
  if (otRequestCard) otRequestCard.classList.toggle('hidden', pureOwner);
  if (otListCard) {
    otListCard.className = pureOwner
      ? 'lg:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4'
      : 'lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4';
  }
  if (otTabLabel) {
    otTabLabel.innerText = canMonitorAll ? 'Lembur & Approval' : 'Lembur (OT)';
  }
  if (riwayatTabLabel) {
    riwayatTabLabel.innerText = canMonitorAll ? 'Rekap Lintas Site' : 'Riwayat Saya';
  }

  if (presensiState.initializedForUsername !== u.username) {
    presensiState.initializedForUsername = u.username;
    switchPresensiSubTab(pureOwner ? 'riwayat' : 'absen');
  }

  document.getElementById('filter-pres-worktype')?.classList.toggle('hidden', !canMonitorAll);
  document.getElementById('filter-pres-project')?.classList.toggle('hidden', !canMonitorAll);
  document.getElementById('filter-recap-worktype')?.classList.toggle('hidden', !canMonitorAll);
  document.getElementById('filter-recap-project')?.classList.toggle('hidden', !canMonitorAll);
  document.getElementById('filter-ot-project')?.classList.toggle('hidden', !canMonitorAll);

  const otDateInp = document.getElementById('ot-date-input');
  if (otDateInp && !otDateInp.value) {
    otDateInp.value = new Date().toISOString().slice(0, 10);
  }

  if (!pureOwner) {
    startLiveWibClock();
  }

  // Mode Sandbox / Preview Offline (tanpa koneksi GAS Backend)
  if (!AppCore.isGAS) {
    const todayYmd = new Date().toISOString().slice(0, 10);
    presensiState.todayDate = todayYmd;
    presensiState.userWorkType = u.workType || 'REGULER';
    presensiState.userProjectId = u.projectId || (presensiState.userWorkType === 'REGULER' ? 'PRJ-OFFICE' : 'PRJ-01');
    presensiState.rosterValidFrom = u.rosterValidFrom || '';
    presensiState.rosterValidTo = u.rosterValidTo || '';
    presensiState.activeShiftId = presensiState.userWorkType === 'REGULER' ? 'OFFICE-REG' : 'SH-01';
    presensiState.activeShift = presensiState.userWorkType === 'REGULER'
      ? { id: 'OFFICE-REG', name: 'Jam Kerja Kantor Reguler', start: '08:00', end: '17:00', spareHours: 2, lateToleranceMin: 15 }
      : { id: 'SH-01', name: 'Shift Pagi', start: '07:00', end: '15:00', spareHours: 2, lateToleranceMin: 0 };

    const matchedPrj = (window.DB.projects || []).find(p => p.id === presensiState.userProjectId);
    presensiState.assignedProject = matchedPrj || {
      id: presensiState.userProjectId,
      name: presensiState.userProjectId === 'PRJ-OFFICE' ? 'Kantor Pusat (PRJ-OFFICE)' : 'Site Klien Batam Center',
      isOffice: presensiState.userProjectId === 'PRJ-OFFICE',
      isUnconfiguredOffice: false,
      geofencePoints: [{ id: 'PT-01', label: 'Titik Utama', lat: 1.1304, lng: 104.0530, radius: 150 }]
    };
    presensiState.allProjects = [presensiState.assignedProject];
    renderPresensiUI();
    if (!pureOwner) refreshUserGpsPosition();
    return;
  }

  AppCore.setSyncIndicator('saving');
  google.script.run
    .withSuccessHandler((res) => {
      AppCore.setSyncIndicator('synced');
      if (res && res.success) {
        presensiState.todayDate = res.todayDate;
        presensiState.userWorkType = res.userWorkType || u.workType || 'REGULER';
        presensiState.userProjectId = res.userProjectId || u.projectId || 'PRJ-OFFICE';
        presensiState.rosterValidFrom = res.rosterValidFrom || '';
        presensiState.rosterValidTo = res.rosterValidTo || '';
        presensiState.isRosterExpired = Boolean(res.isRosterExpired);
        presensiState.scheduleSource = res.scheduleSource || 'DEFAULT';
        presensiState.officeWorkRules = res.officeWorkRules || null;
        presensiState.weeklySchedule = res.weeklySchedule || [];
        presensiState.activeShiftId = res.activeShiftId;
        presensiState.activeShift = res.activeShift;
        presensiState.assignedProject = res.assignedProject;
        presensiState.allProjects = res.allProjects || [];
        presensiState.todayMyLog = res.todayMyLog;
        presensiState.attendanceLogs = res.attendanceLogs || [];
        presensiState.overtimeLogs = res.overtimeLogs || [];
        renderPresensiUI();
        if (!pureOwner) refreshUserGpsPosition();
      } else {
        AppNotify.toast('Gagal Memuat Presensi', res?.message || 'Tidak dapat memuat data presensi.', 'error');
      }
    })
    .withFailureHandler((err) => {
      AppCore.setSyncIndicator('sandbox');
      AppNotify.toast('Error Server', String(err), 'error');
    })
    .loadPresensiDashboard(window.DB.companyId, u.username, u.role);
}

function startLiveWibClock() {
  if (presensiState.clockInterval) clearInterval(presensiState.clockInterval);
  const updateClock = () => {
    const el = document.getElementById('pres-live-clock');
    if (!el) return;
    const now = new Date();
    el.innerText = now.toLocaleTimeString('id-ID', { hour12: false, timeZone: 'Asia/Jakarta' });
    updateAttendanceButtonsBySchedule();
  };
  updateClock();
  presensiState.clockInterval = setInterval(updateClock, 1000);
}

function switchPresensiSubTab(tab) {
  if (isPureOwnerRole() && tab === 'absen') {
    tab = 'riwayat';
  }

  if (tab !== 'absen') {
    stopPresensiCameraStream();
  }

  ['absen', 'riwayat', 'lembur'].forEach(k => {
    const panel = document.getElementById(`subtab-pres-${k}`);
    const btn = document.getElementById(`tab-pres-${k}`);
    const active = k === tab;
    if (panel) panel.classList.toggle('hidden', !active);
    if (btn && !btn.classList.contains('hidden')) {
      btn.className = active
        ? 'px-3.5 py-2 rounded-lg font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs transition cursor-pointer'
        : 'px-3.5 py-2 rounded-lg font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer';
    }
  });

  if (tab === 'absen' && presensiState.mapInstance) {
    setTimeout(() => presensiState.mapInstance.invalidateSize(), 200);
  }
}

function formatSchedulePeriodLabel() {
  const from = presensiState.rosterValidFrom;
  const to = presensiState.rosterValidTo;
  if (from && to) return `${from} s/d ${to}`;
  if (from) return `Mulai ${from}`;
  if (to) return `Hingga ${to}`;
  return presensiState.userWorkType === 'SHIFTER' ? 'Periode Aktif Berjalan' : 'Jadwal Tetap Kantor';
}

function focusMapToGeofencePoint(lat, lng) {
  if (!presensiState.mapInstance) return;
  presensiState.mapInstance.setView([Number(lat), Number(lng)], 17);
}

function populateProjectDropdownOptions(selectId) {
  const selEl = document.getElementById(selectId);
  if (!selEl || !Array.isArray(presensiState.allProjects)) return;
  const prevVal = selEl.value;
  selEl.innerHTML = `<option value="ALL">Semua Lokasi & Project</option>` +
    presensiState.allProjects.map(p => `<option value="${p.id}">${p.id} — ${p.name}</option>`).join('');
  if (prevVal) selEl.value = prevVal;
}

function renderPresensiUI() {
  const pureOwner = isPureOwnerRole();
  const canMonitorAll = canMonitorAllAttendance();
  const isShifter = presensiState.userWorkType === 'SHIFTER';
  const prj = presensiState.assignedProject;
  const isOfficeLocation = Boolean((prj && (prj.id === 'PRJ-OFFICE' || prj.isOffice)) || presensiState.userProjectId === 'PRJ-OFFICE');

  const badgeEl = document.getElementById('pres-mode-badge');
  const sitePillEl = document.getElementById('pres-site-pill');
  const headEl = document.getElementById('pres-main-heading');
  const subEl = document.getElementById('pres-main-subdesc');
  const riwayatHeadEl = document.getElementById('pres-riwayat-heading');
  const otHeadEl = document.getElementById('pres-ot-list-heading');

  if (pureOwner) {
    badgeEl.innerText = 'MONITORING OWNER • REKAP LINTAS SITE';
    if (sitePillEl) sitePillEl.classList.add('hidden');
    headEl.innerText = 'Rekap Kehadiran Lintas Project & Persetujuan Lembur';
    subEl.innerText = 'Pantau kehadiran seluruh pegawai Office (PRJ-OFFICE) maupun Lapangan (Shifter) beserta bukti foto di Drive.';
  } else if (isShifter) {
    badgeEl.className = 'px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-extrabold uppercase';
    badgeEl.innerText = 'SHIFTER • KARYAWAN LAPANGAN';
    if (sitePillEl) {
      sitePillEl.innerText = prj ? `${prj.id} • ${prj.name}` : presensiState.userProjectId;
      sitePillEl.classList.remove('hidden');
    }
    headEl.innerText = 'Terminal Absensi GPS Lapangan & Jadwal Shift';
    subEl.innerText = 'Jadwal harian tersinkron dengan manajemen roster site sebelum melakukan Clock-In / Clock-Out.';
  } else {
    badgeEl.className = 'px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800 text-xs font-extrabold uppercase';
    badgeEl.innerText = canMonitorAll ? 'ADMIN / STAFF OFFICE • PRJ-OFFICE' : 'REGULER • KARYAWAN OFFICE';
    if (sitePillEl) {
      sitePillEl.innerText = isOfficeLocation ? 'PRJ-OFFICE • Kantor Pusat' : (prj ? `${prj.id} • ${prj.name}` : 'PRJ-OFFICE');
      sitePillEl.classList.remove('hidden');
    }
    headEl.innerText = 'Terminal Absensi GPS Kantor (PRJ-OFFICE) & Lembur';
    subEl.innerText = 'Mengikuti aturan jam kerja kantor, toleransi keterlambatan, dan geofence Kantor Pusat (PRJ-OFFICE).';
  }

  if (riwayatHeadEl) {
    riwayatHeadEl.innerText = canMonitorAll ? 'Detail Log Kehadiran Seluruh Pegawai' : 'Detail Riwayat Kehadiran Saya';
  }
  if (otHeadEl) {
    otHeadEl.innerText = canMonitorAll ? 'Daftar Pengajuan & Persetujuan Lembur' : 'Status Pengajuan Lembur Saya';
  }

  document.getElementById('pres-today-badge').innerText = `Tanggal: ${presensiState.todayDate || '-'}`;

  populateProjectDropdownOptions('filter-pres-project');
  populateProjectDropdownOptions('filter-recap-project');
  populateProjectDropdownOptions('filter-ot-project');

  if (!pureOwner) {
    const mapTitleEl = document.getElementById('pres-map-section-title');
    const officeBadgeEl = document.getElementById('pres-office-badge');
    if (mapTitleEl) {
      mapTitleEl.innerText = isOfficeLocation ? 'Peta Lokasi & Geofence Kantor Pusat' : 'Peta Lokasi & Geofence Site';
    }
    if (officeBadgeEl) {
      officeBadgeEl.innerText = prj ? prj.id : 'PRJ-OFFICE';
      officeBadgeEl.classList.remove('hidden');
    }

    document.getElementById('pres-project-label').innerText = prj
      ? `${prj.id} — ${prj.name}`
      : 'Belum ditempatkan pada lokasi tugas';

    const badgesEl = document.getElementById('pres-geofence-points-badges');
    if (badgesEl && prj) {
      if (prj.isUnconfiguredOffice || !Array.isArray(prj.geofencePoints) || prj.geofencePoints.length === 0) {
        badgesEl.innerHTML = `
          <span class="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
            <i class="fa-solid fa-triangle-exclamation mr-1"></i>Koordinat GPS Kantor Pusat (PRJ-OFFICE) belum diatur oleh Admin/HRD.
          </span>
        `;
      } else {
        badgesEl.innerHTML = prj.geofencePoints.map(pt => `
          <button type="button" onclick="focusMapToGeofencePoint(${pt.lat}, ${pt.lng})" class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200 cursor-pointer transition">
            <i class="fa-solid fa-location-dot text-rose-500 mr-1"></i>${pt.label} (R: ${pt.radius}m)
          </button>
        `).join('');
      }
    }

    const sh = presensiState.activeShift;
    const worktypeChip = document.getElementById('pres-worktype-chip');
    if (worktypeChip) {
      worktypeChip.innerText = isShifter ? 'SHIFTER' : 'REGULER';
      worktypeChip.className = isShifter
        ? 'px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-extrabold uppercase'
        : 'px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-extrabold uppercase';
    }

    document.getElementById('pres-shift-type-label').innerText = isShifter
      ? (presensiState.scheduleSource === 'DAILY_SCHEDULE' ? 'Jadwal Harian Site Hari Ini' : 'Shift Aktif Hari Ini (Roster)')
      : 'Aturan Jam Kerja Kantor';

    document.getElementById('pres-shift-title').innerText = sh
      ? (sh.id === 'OFF' ? `${sh.name}` : `${sh.name} (${sh.start} - ${sh.end})`)
      : presensiState.activeShiftId;

    const ruleNoteEl = document.getElementById('pres-shift-rule-note');
    if (ruleNoteEl && sh) {
      if (!isShifter && sh.lateToleranceMin > 0) {
        ruleNoteEl.innerText = `Toleransi keterlambatan kantor: ${sh.lateToleranceMin} menit setelah jam masuk.`;
      } else if (isShifter) {
        ruleNoteEl.innerText = presensiState.scheduleSource === 'DAILY_SCHEDULE'
          ? 'Sumber: Jadwal Harian Tanggal (Shifter_Daily_Schedules)'
          : 'Sumber: Pola Mingguan Default (Weekly Roster)';
      } else {
        ruleNoteEl.innerText = '';
      }
    }

    const periodLabel = formatSchedulePeriodLabel();
    const validityTextEl = document.getElementById('pres-schedule-validity-text');
    const validityStatusEl = document.getElementById('pres-schedule-validity-status');
    if (validityTextEl) {
      validityTextEl.innerHTML = `<i class="fa-regular fa-calendar-check mr-1 text-office-accent"></i>Berlaku: <b class="font-mono">${periodLabel}</b>`;
    }
    if (validityStatusEl) {
      if (presensiState.isRosterExpired) {
        validityStatusEl.className = 'px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-extrabold uppercase';
        validityStatusEl.innerText = 'JADWAL BERAKHIR';
      } else {
        validityStatusEl.className = 'px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-extrabold uppercase';
        validityStatusEl.innerText = 'AKTIF';
      }
    }

    const rosterBox = document.getElementById('pres-shifter-roster-box');
    const rosterGrid = document.getElementById('pres-shifter-roster-grid');
    const shifterPeriodBadge = document.getElementById('pres-shifter-period-badge');
    const rosterSrcBadge = document.getElementById('pres-roster-source-badge');

    if (rosterBox && rosterGrid) {
      if (Array.isArray(presensiState.weeklySchedule) && presensiState.weeklySchedule.length > 0) {
        rosterBox.classList.remove('hidden');
        if (rosterSrcBadge) {
          rosterSrcBadge.innerText = isShifter ? 'SHIFTER' : 'OFFICE';
        }
        if (shifterPeriodBadge) {
          shifterPeriodBadge.innerText = periodLabel;
        }
        rosterGrid.innerHTML = presensiState.weeklySchedule.map(d => `
          <div title="${d.dayName} (${d.dateYmd}): ${d.shiftName} [${d.timeRange}]" class="p-1.5 rounded-lg border ${d.isToday ? 'bg-amber-500 text-slate-950 border-amber-600 font-extrabold shadow-2xs' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'}">
            <span class="block uppercase">${d.dayName.substring(0, 3)}</span>
            <span class="text-[9px] opacity-80 block">${d.shortDate || ''}</span>
            <span class="font-mono font-bold block mt-0.5 truncate">${d.shiftId}</span>
          </div>
        `).join('');
      } else {
        rosterBox.classList.add('hidden');
      }
    }

    const myLog = presensiState.todayMyLog;
    const inValEl = document.getElementById('pres-today-in-val');
    const inSubEl = document.getElementById('pres-today-in-sub');
    const outValEl = document.getElementById('pres-today-out-val');
    const outSubEl = document.getElementById('pres-today-out-sub');

    if (myLog && myLog.clockIn) {
      inValEl.innerText = `${myLog.clockIn} WIB`;
      inValEl.className = 'font-mono text-sm text-emerald-600 dark:text-emerald-400 font-extrabold mt-0.5 block';
      if (inSubEl) inSubEl.innerText = myLog.lateMin > 0 ? `Terlambat ${myLog.lateMin} mnt (Terkunci)` : 'Tepat waktu (Terkunci)';
    } else {
      inValEl.innerText = 'Belum Absen';
      inValEl.className = 'font-mono text-sm text-slate-500 mt-0.5 block';
      if (inSubEl) inSubEl.innerText = '1x absen (ambil tercepat)';
    }

    if (myLog && myLog.clockOut) {
      outValEl.innerText = `${myLog.clockOut} WIB`;
      const isEarlyStatus = String(myLog.status || '').indexOf('PULANG') !== -1 || String(myLog.notes || '').indexOf('Pulang Lebih Awal') !== -1;
      outValEl.className = isEarlyStatus
        ? 'font-mono text-sm text-orange-600 dark:text-orange-400 font-extrabold mt-0.5 block'
        : 'font-mono text-sm text-emerald-600 dark:text-emerald-400 font-extrabold mt-0.5 block';
      if (outSubEl) {
        outSubEl.innerText = isEarlyStatus
          ? 'Pulang lebih awal (bisa update)'
          : (myLog.overtimeMin > 0 ? `Lembur +${myLog.overtimeMin} mnt` : 'Tercatat (bisa update s/d batas)');
      }
    } else {
      outValEl.innerText = 'Belum Absen';
      outValEl.className = 'font-mono text-sm text-slate-500 mt-0.5 block';
      if (outSubEl) outSubEl.innerText = 'Buka 4 jam sblm s/d 2 jam stlh';
    }

    updateAttendanceButtonsBySchedule();
    renderPresensiMap();
  }

  onPresensiDetailFilterChange();
  renderOvertimeTable();
}

function calcHaversineJS(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function refreshUserGpsPosition() {
  return new Promise((resolve) => {
    if (isPureOwnerRole()) {
      resolve(null);
      return;
    }

    const titleEl = document.getElementById('pres-gps-title');
    const detailEl = document.getElementById('pres-gps-detail');
    const badgeEl = document.getElementById('pres-gps-badge');
    const iconEl = document.getElementById('pres-gps-icon');

    if (!navigator.geolocation) {
      if (titleEl) titleEl.innerText = 'Browser tidak mendukung GPS';
      resolve(null);
      return;
    }

    if (titleEl) titleEl.innerText = 'Mengunci Satelit GPS...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        presensiState.userCoords = { lat, lng };
        if (detailEl) detailEl.innerText = `Lat: ${lat.toFixed(6)}, Lng: ${lng.toFixed(6)}`;

        const prj = presensiState.assignedProject;
        const pts = prj && Array.isArray(prj.geofencePoints) ? prj.geofencePoints : [];

        if (!prj || prj.isUnconfiguredOffice || pts.length === 0) {
          presensiState.isWithinRadius = false;
          if (iconEl) {
            iconEl.className = 'w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg shrink-0';
            iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
          }
          if (titleEl) titleEl.innerText = 'Titik Geofence Lokasi Belum Diatur';
          if (badgeEl) {
            badgeEl.className = 'px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-xs font-extrabold shrink-0';
            badgeEl.innerText = 'BELUM SET';
          }
          renderPresensiMap();
          resolve(presensiState.userCoords);
          return;
        }

        let minDist = Infinity;
        let matched = null;
        let nearest = pts[0] || { label: 'Lokasi', radius: 120 };

        pts.forEach(pt => {
          const d = calcHaversineJS(lat, lng, pt.lat, pt.lng);
          if (d < minDist) {
            minDist = d;
            nearest = pt;
          }
          if (d <= (Number(pt.radius) || 120) && !matched) {
            matched = pt;
          }
        });

        presensiState.isWithinRadius = Boolean(matched);
        presensiState.nearestDistance = minDist;
        presensiState.nearestPointLabel = matched ? matched.label : nearest.label;

        if (matched) {
          if (iconEl) {
            iconEl.className = 'w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-lg shrink-0';
            iconEl.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
          }
          if (titleEl) titleEl.innerText = `Dalam Radius: ${matched.label} (${minDist}m)`;
          if (badgeEl) {
            badgeEl.className = 'px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold shrink-0';
            badgeEl.innerText = 'VALID';
          }
        } else {
          if (iconEl) {
            iconEl.className = 'w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center text-lg shrink-0';
            iconEl.innerHTML = '<i class="fa-solid fa-location-dot"></i>';
          }
          if (titleEl) titleEl.innerText = `Luar Radius (${minDist}m dari ${nearest.label})`;
          if (badgeEl) {
            badgeEl.className = 'px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-xs font-extrabold shrink-0';
            badgeEl.innerText = `MAKS ${nearest.radius}M`;
          }
        }

        renderPresensiMap();
        resolve(presensiState.userCoords);
      },
      (err) => {
        if (iconEl) {
          iconEl.className = 'w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg shrink-0';
          iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
        }
        if (titleEl) titleEl.innerText = 'Izin Lokasi Ditolak / Tidak Terjangkau';
        if (detailEl) detailEl.innerText = err.message;
        if (badgeEl) badgeEl.innerText = 'GPS OFF';
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}

function renderPresensiMap() {
  if (isPureOwnerRole()) return;

  const container = document.getElementById('presensi-leaflet-map');
  if (!container || typeof L === 'undefined') return;

  const prj = presensiState.assignedProject;
  const hasConfiguredPts = prj && Array.isArray(prj.geofencePoints) && prj.geofencePoints.length > 0;
  const pts = hasConfiguredPts
    ? prj.geofencePoints
    : [{ label: prj && prj.id === 'PRJ-OFFICE' ? 'Kantor Pusat (Belum Diset)' : 'Pusat Lokasi', lat: 1.1304, lng: 104.0530, radius: 120 }];

  if (presensiState.mapInstance) {
    presensiState.mapInstance.remove();
    presensiState.mapInstance = null;
  }

  const centerLat = presensiState.userCoords ? presensiState.userCoords.lat : pts[0].lat;
  const centerLng = presensiState.userCoords ? presensiState.userCoords.lng : pts[0].lng;

  const map = L.map('presensi-leaflet-map', { attributionControl: false }).setView([centerLat, centerLng], 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19
  }).addTo(map);

  if (hasConfiguredPts) {
    pts.forEach(pt => {
      const isMatched = presensiState.isWithinRadius && presensiState.nearestPointLabel === pt.label;
      L.circle([pt.lat, pt.lng], {
        color: isMatched ? '#059669' : '#2563eb',
        fillColor: isMatched ? '#10b981' : '#3b82f6',
        fillOpacity: 0.2,
        radius: Number(pt.radius) || 120
      }).addTo(map).bindPopup(`<b>${pt.label}</b><br>Radius Maks: ${pt.radius}m`);
    });
  }

  if (presensiState.userCoords) {
    L.marker([presensiState.userCoords.lat, presensiState.userCoords.lng])
      .addTo(map)
      .bindPopup('<b>Posisi Anda Sekarang</b>')
      .openPopup();
  }

  presensiState.mapInstance = map;
  setTimeout(() => map.invalidateSize(), 150);
}

// ============================================================================
// MANAJEMEN KAMERA LIVE + FALLBACK IZIN KAMERA + AUTO-CAPTURE WATERMARK
// ============================================================================

function stopPresensiCameraStream() {
  if (presensiState.cameraStream) {
    try {
      presensiState.cameraStream.getTracks().forEach(t => t.stop());
    } catch (e) {}
    presensiState.cameraStream = null;
  }
  const video = document.getElementById('pres-camera-video');
  if (video) {
    video.srcObject = null;
    video.classList.add('hidden');
  }
  const overlay = document.getElementById('pres-camera-countdown-overlay');
  if (overlay) overlay.classList.add('hidden');
}

async function startPresensiCamera() {
  if (isPureOwnerRole()) return { ok: false, reason: 'OWNER' };

  const video = document.getElementById('pres-camera-video');
  const snap = document.getElementById('pres-camera-snapshot');
  const placeholder = document.getElementById('pres-camera-placeholder');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return { ok: false, reason: 'UNSUPPORTED' };
  }

  try {
    stopPresensiCameraStream();

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
    } catch (firstErr) {
      stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });
    }

    presensiState.cameraStream = stream;
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;

    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      video.onloadedmetadata = () => {
        video.play().then(finish).catch(finish);
      };
      setTimeout(finish, 1200);
    });

    video.classList.remove('hidden');
    if (snap) snap.classList.add('hidden');
    if (placeholder) placeholder.classList.add('hidden');

    return { ok: true };
  } catch (err) {
    const errName = String(err && err.name ? err.name : '');
    return { ok: false, reason: errName || 'DENIED', message: err && err.message ? err.message : '' };
  }
}

async function testPreviewPresensiCamera() {
  const camRes = await startPresensiCamera();
  if (camRes.ok) {
    AppNotify.toast('Kamera Aktif', 'Kamera depan berhasil terhubung dan siap digunakan.', 'success');
  } else {
    AppNotify.toast(
      'Akses Kamera Terbatas',
      'Browser membatasi live kamera. Saat klik Absen, sistem otomatis menggunakan kamera bawaan HP Anda.',
      'warning'
    );
  }
}

function applyWatermarkToImageSource(imgSource, srcWidth, srcHeight, watermarkHeader) {
  const canvas = document.getElementById('pres-camera-canvas');
  const snap = document.getElementById('pres-camera-snapshot');
  const placeholder = document.getElementById('pres-camera-placeholder');

  const maxW = 720;
  const scale = srcWidth > maxW ? (maxW / srcWidth) : 1;
  const w = Math.round((srcWidth || 640) * scale);
  const h = Math.round((srcHeight || 480) * scale);

  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgSource, 0, 0, w, h);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.fillRect(0, h - 82, w, 82);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`${watermarkHeader} • ${window.DB.currentUser.name} (${window.DB.currentUser.username})`, 14, h - 54);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '12px monospace';
  const timeLabel = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB';
  const coordLabel = presensiState.userCoords
    ? `${presensiState.userCoords.lat.toFixed(5)}, ${presensiState.userCoords.lng.toFixed(5)} (${presensiState.nearestPointLabel || presensiState.userProjectId})`
    : 'GPS Verified';
  ctx.fillText(`${timeLabel} | ${coordLabel}`, 14, h - 26);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  if (snap) {
    snap.src = dataUrl;
    snap.classList.remove('hidden');
  }
  if (placeholder) placeholder.classList.add('hidden');
  return dataUrl;
}

function captureWatermarkedSelfieFromVideo(watermarkHeader) {
  const video = document.getElementById('pres-camera-video');
  if (!video || video.readyState < 2 || !video.videoWidth) return '';
  return applyWatermarkToImageSource(video, video.videoWidth, video.videoHeight, watermarkHeader);
}

function captureSelfieViaNativeFallback(watermarkHeader) {
  return new Promise((resolve) => {
    const fileInp = document.getElementById('pres-camera-file-fallback');
    if (!fileInp) {
      resolve('');
      return;
    }
    fileInp.value = '';
    fileInp.onchange = () => {
      const file = fileInp.files && fileInp.files[0];
      if (!file) {
        resolve('');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const dataUrl = applyWatermarkToImageSource(img, img.width, img.height, watermarkHeader);
          resolve(dataUrl);
        };
        img.onerror = () => resolve('');
        img.src = reader.result;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    };
    fileInp.click();
  });
}

async function runCountdownAndAutoCapture(watermarkHeader) {
  const overlay = document.getElementById('pres-camera-countdown-overlay');
  const numEl = document.getElementById('pres-countdown-number');
  const lblEl = document.getElementById('pres-countdown-label');

  if (overlay) overlay.classList.remove('hidden');

  for (let sec = 2; sec >= 1; sec--) {
    if (numEl) numEl.innerText = String(sec);
    if (lblEl) lblEl.innerText = `Tahan posisi wajah... ${sec}`;
    await new Promise(r => setTimeout(r, 900));
  }

  if (numEl) numEl.innerHTML = '<i class="fa-solid fa-camera"></i>';
  if (lblEl) lblEl.innerText = 'Mengambil foto...';
  await new Promise(r => setTimeout(r, 180));

  const photoBase64 = captureWatermarkedSelfieFromVideo(watermarkHeader);
  stopPresensiCameraStream();
  return photoBase64;
}

async function handleTriggerAttendance(actionType) {
  if (isPureOwnerRole() || presensiState.isCapturingNow) return;

  // 1. Validasi Jendela Waktu & Status Tombol sebelum menyalakan kamera
  const winState = evaluateAttendanceWindowState();
  if (actionType === 'IN' && !winState.canIn) {
    AppNotify.toast('Absen Masuk Tidak Tersedia', winState.inReason, 'warning');
    updateAttendanceButtonsBySchedule();
    return;
  }
  if (actionType === 'OUT' && !winState.canOut) {
    AppNotify.toast('Absen Pulang Tidak Tersedia', winState.outReason, 'warning');
    updateAttendanceButtonsBySchedule();
    return;
  }

  // 2. Pastikan GPS terkunci & valid dalam radius geofence sebelum kamera menyala
  if (!presensiState.userCoords) {
    AppNotify.toast('Mengunci GPS', 'Mendeteksi lokasi GPS Anda sebelum membuka kamera...', 'info');
    await refreshUserGpsPosition();
    if (!presensiState.userCoords) {
      AppNotify.toast('GPS Gagal Terkunci', 'Pastikan izin lokasi (GPS) pada browser aktif.', 'error');
      return;
    }
  }

  if (!presensiState.isWithinRadius) {
    AppNotify.toast(
      'Di Luar Radius Lokasi',
      'Posisi Anda masih di luar radius geofence. Kamera tidak diaktifkan sebelum Anda masuk area absen.',
      'error'
    );
    return;
  }

  const btnIn = document.getElementById('btn-clock-in');
  const btnOut = document.getElementById('btn-clock-out');
  const activeBtn = actionType === 'IN' ? btnIn : btnOut;
  const origBtnHtml = activeBtn ? activeBtn.innerHTML : '';

  presensiState.isCapturingNow = true;
  if (btnIn) btnIn.disabled = true;
  if (btnOut) btnOut.disabled = true;
  if (activeBtn) {
    activeBtn.innerHTML = `<i class="fa-solid fa-camera fa-beat"></i> <span>Menyiapkan Kamera...</span>`;
  }

  const watermarkHeader = actionType === 'IN'
    ? 'ABSEN MASUK'
    : (winState.isEarlyOut ? 'PULANG LEBIH AWAL' : 'ABSEN PULANG');

  try {
    // 3. Nyalakan Kamera Otomatis + Hitung Mundur 2 Detik + Auto-Capture
    let photoBase64 = '';
    const camRes = await startPresensiCamera();

    if (camRes.ok) {
      photoBase64 = await runCountdownAndAutoCapture(watermarkHeader);
    } else {
      AppNotify.toast(
        'Gunakan Kamera Perangkat',
        'Browser membatasi kamera langsung. Silakan ambil foto dari kamera HP Anda.',
        'info'
      );
      photoBase64 = await captureSelfieViaNativeFallback(watermarkHeader);
    }

    if (!photoBase64) {
      presensiState.isCapturingNow = false;
      if (activeBtn) activeBtn.innerHTML = origBtnHtml;
      updateAttendanceButtonsBySchedule();
      AppNotify.toast('Foto Dibatalkan', 'Pengambilan foto selfie belum selesai sehingga absensi belum disimpan.', 'warning');
      return;
    }

    // 4. Langsung Simpan Otomatis ke Server
    const notes = document.getElementById('pres-notes-input').value.trim();

    if (!AppCore.isGAS) {
      presensiState.isCapturingNow = false;
      if (activeBtn) activeBtn.innerHTML = origBtnHtml;
      const nowStr = new Date().toLocaleTimeString('id-ID', { hour12: false, timeZone: 'Asia/Jakarta' });
      if (!presensiState.todayMyLog) {
        presensiState.todayMyLog = { clockIn: '', clockOut: '', lateMin: 0, overtimeMin: 0, status: 'HADIR', notes: '' };
      }
      if (actionType === 'IN') {
        presensiState.todayMyLog.clockIn = nowStr;
      } else {
        presensiState.todayMyLog.clockOut = nowStr;
        presensiState.todayMyLog.status = winState.isEarlyOut ? 'PULANG LEBIH AWAL' : 'HADIR';
      }
      renderPresensiUI();
      AppNotify.toast(`Simulasi ${watermarkHeader} Berhasil`, `Foto terambil & tersimpan otomatis pada ${nowStr} WIB.`, 'success');
      return;
    }

    if (activeBtn) {
      activeBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>Menyimpan...</span>`;
    }
    AppCore.setSyncIndicator('saving');

    google.script.run
      .withSuccessHandler((res) => {
        AppCore.setSyncIndicator('synced');
        presensiState.isCapturingNow = false;
        if (activeBtn) activeBtn.innerHTML = origBtnHtml;
        if (res && res.success) {
          AppNotify.toast(`${watermarkHeader} Tersimpan`, res.message, 'success');
          document.getElementById('pres-notes-input').value = '';
          initPresensiModule();
        } else {
          updateAttendanceButtonsBySchedule();
          AppNotify.toast('Absensi Ditolak', res?.message || 'Gagal mencatat presensi.', 'error');
        }
      })
      .withFailureHandler((err) => {
        AppCore.setSyncIndicator('sandbox');
        presensiState.isCapturingNow = false;
        if (activeBtn) activeBtn.innerHTML = origBtnHtml;
        updateAttendanceButtonsBySchedule();
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .submitGpsAttendance({
        companyId: window.DB.companyId,
        username: window.DB.currentUser.username,
        actionType: actionType,
        lat: presensiState.userCoords.lat,
        lng: presensiState.userCoords.lng,
        photoBase64: photoBase64,
        notes: notes
      });
  } catch (e) {
    stopPresensiCameraStream();
    presensiState.isCapturingNow = false;
    if (activeBtn) activeBtn.innerHTML = origBtnHtml;
    updateAttendanceButtonsBySchedule();
    AppNotify.toast('Kendala Kamera', 'Gagal memproses kamera: ' + String(e), 'error');
  }
}

// ============================================================================
// FILTER, PENCARIAN & RENDER TABEL DETAIL LOG PRESENSI + REKAP PER KARYAWAN
// ============================================================================

function onPresensiDetailFilterChange() {
  renderAttendanceHistoryTable();
  renderRecapSummaryTable();
}

function resetPresensiFilters() {
  const s = document.getElementById('filter-pres-search');
  const m = document.getElementById('filter-pres-month');
  const d = document.getElementById('filter-pres-date');
  const st = document.getElementById('filter-pres-status');
  const wt = document.getElementById('filter-pres-worktype');
  const prj = document.getElementById('filter-pres-project');
  if (s) s.value = '';
  if (m) m.value = '';
  if (d) d.value = '';
  if (st) st.value = 'ALL';
  if (wt) wt.value = 'ALL';
  if (prj) prj.value = 'ALL';
  onPresensiDetailFilterChange();
}

function renderAttendanceHistoryTable() {
  const tbody = document.getElementById('pres-attendance-table-body');
  const badge = document.getElementById('pres-log-count-badge');
  const scrollInfo = document.getElementById('pres-log-scroll-info');
  if (!tbody) return;

  const searchQ = (document.getElementById('filter-pres-search')?.value || '').trim().toLowerCase();
  const monthFilter = document.getElementById('filter-pres-month')?.value || '';
  const dateFilter = document.getElementById('filter-pres-date')?.value || '';
  const statusFilter = document.getElementById('filter-pres-status')?.value || 'ALL';
  const wtFilter = document.getElementById('filter-pres-worktype')?.value || 'ALL';
  const prjFilter = document.getElementById('filter-pres-project')?.value || 'ALL';

  const allTotal = (presensiState.attendanceLogs || []).length;
  const logs = (presensiState.attendanceLogs || []).filter(l => {
    if (wtFilter !== 'ALL' && l.workType !== wtFilter) return false;
    if (prjFilter !== 'ALL' && l.projectId !== prjFilter) return false;
    if (monthFilter && !String(l.date || '').startsWith(monthFilter)) return false;
    if (dateFilter && String(l.date || '') !== dateFilter) return false;

    const stUpper = String(l.status || 'HADIR').toUpperCase();
    if (statusFilter === 'HADIR' && stUpper !== 'HADIR') return false;
    if (statusFilter === 'TERLAMBAT' && stUpper.indexOf('TERLAMBAT') === -1) return false;
    if (statusFilter === 'PULANG_AWAL' && stUpper.indexOf('PULANG') === -1) return false;

    if (searchQ) {
      const hay = `${l.fullName} ${l.username} ${l.jabatan} ${l.projectName} ${l.shiftId} ${l.notes} ${l.date}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    return true;
  });

  presensiState.filteredLogsCache = logs;
  if (badge) badge.innerText = `${logs.length} Log`;
  if (scrollInfo) scrollInfo.innerText = `Menampilkan ${logs.length} dari ${allTotal} catatan presensi`;

  const kpiTotal = document.getElementById('kpi-pres-total');
  const kpiOntime = document.getElementById('kpi-pres-ontime');
  const kpiLate = document.getElementById('kpi-pres-late');
  const kpiOt = document.getElementById('kpi-pres-otmin');

  if (kpiTotal) kpiTotal.innerText = String(logs.length);
  if (kpiOntime) kpiOntime.innerText = String(logs.filter(x => String(x.status || '').toUpperCase() === 'HADIR').length);
  if (kpiLate) kpiLate.innerText = String(logs.filter(x => String(x.status || '').toUpperCase() !== 'HADIR').length);
  if (kpiOt) {
    const totalOt = logs.reduce((acc, x) => acc + (Number(x.overtimeMin) || 0), 0);
    kpiOt.innerText = `${totalOt} mnt`;
  }

  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-6 text-center text-slate-400">Tidak ada catatan presensi pada filter yang dipilih.</td></tr>`;
    return;
  }

  tbody.innerHTML = logs.map(l => {
    const stUpper = String(l.status || 'HADIR').toUpperCase();
    let statusBadge = `<span class="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-xs">${stUpper}</span>`;
    if (stUpper.indexOf('PULANG') !== -1) {
      statusBadge = `<span class="px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 font-bold text-xs">${stUpper}</span>`;
    } else if (stUpper === 'TERLAMBAT') {
      statusBadge = `<span class="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold text-xs">TERLAMBAT</span>`;
    }

    const catBadge = l.workType === 'SHIFTER'
      ? `<span class="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[11px] font-bold">LAPANGAN • SHIFTER</span>`
      : `<span class="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-[11px] font-bold">OFFICE • REGULER</span>`;

    const locLabel = l.projectId === 'PRJ-OFFICE'
      ? 'PRJ-OFFICE • Kantor Pusat'
      : `${l.projectId} • ${l.projectName}`;

    const inLink = l.inPhotoUrl
      ? `<a href="${l.inPhotoUrl}" target="_blank" class="text-office-accent hover:underline font-bold"><i class="fa-solid fa-image mr-1"></i>Foto Masuk</a>`
      : '<span class="text-slate-400">-</span>';
    const outLink = l.outPhotoUrl
      ? `<a href="${l.outPhotoUrl}" target="_blank" class="text-emerald-600 dark:text-emerald-400 hover:underline font-bold"><i class="fa-solid fa-image mr-1"></i>Foto Pulang</a>`
      : '<span class="text-slate-400">-</span>';

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3">
          <span class="font-mono font-bold text-slate-900 dark:text-white block">${l.date}</span>
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-200 block">${l.fullName}</span>
          <span class="text-[11px] text-slate-400">${l.jabatan || l.username}</span>
        </td>
        <td class="p-3 text-xs space-y-1">
          <div>${catBadge}</div>
          <span class="block font-mono font-bold text-slate-700 dark:text-slate-300">${locLabel}</span>
          <span class="text-slate-500">Jadwal: ${l.shiftId}</span>
          ${l.notes ? `<span class="block text-[11px] text-slate-400 italic truncate max-w-[210px]" title="${l.notes}">${l.notes}</span>` : ''}
        </td>
        <td class="p-3 font-mono text-xs whitespace-nowrap">
          <span class="block text-emerald-600 dark:text-emerald-400 font-bold">IN: ${l.clockIn || '-'} (${l.inDistM}m)</span>
          <span class="block text-amber-600 dark:text-amber-400 font-bold">OUT: ${l.clockOut || '-'} ${l.clockOut ? '(' + l.outDistM + 'm)' : ''}</span>
        </td>
        <td class="p-3 text-xs whitespace-nowrap">
          <span class="block ${l.lateMin > 0 ? 'text-rose-600 font-bold' : 'text-slate-400'}">Telat: ${l.lateMin} mnt</span>
          <span class="block ${l.overtimeMin > 0 ? 'text-blue-600 font-bold' : 'text-slate-400'}">Lembur: ${l.overtimeMin} mnt</span>
        </td>
        <td class="p-3 text-xs space-y-1 whitespace-nowrap">
          <div>${inLink}</div>
          <div>${outLink}</div>
        </td>
        <td class="p-3 whitespace-nowrap">${statusBadge}</td>
      </tr>
    `;
  }).join('');
}

function resetRecapSummaryFilters() {
  const s = document.getElementById('filter-recap-search');
  const f = document.getElementById('filter-recap-flag');
  const wt = document.getElementById('filter-recap-worktype');
  const prj = document.getElementById('filter-recap-project');
  if (s) s.value = '';
  if (f) f.value = 'ALL';
  if (wt) wt.value = 'ALL';
  if (prj) prj.value = 'ALL';
  renderRecapSummaryTable();
}

function renderRecapSummaryTable() {
  const tbody = document.getElementById('pres-recap-summary-body');
  const badge = document.getElementById('pres-recap-count-badge');
  const scrollInfo = document.getElementById('pres-recap-scroll-info');
  if (!tbody) return;

  const monthFilter = document.getElementById('filter-pres-month')?.value || '';
  const dateFilter = document.getElementById('filter-pres-date')?.value || '';

  const recapSearch = (document.getElementById('filter-recap-search')?.value || '').trim().toLowerCase();
  const recapFlag = document.getElementById('filter-recap-flag')?.value || 'ALL';
  const recapWt = document.getElementById('filter-recap-worktype')?.value || 'ALL';
  const recapPrj = document.getElementById('filter-recap-project')?.value || 'ALL';

  const byUserMap = {};
  (presensiState.attendanceLogs || []).forEach(l => {
    if (monthFilter && !String(l.date || '').startsWith(monthFilter)) return;
    if (dateFilter && String(l.date || '') !== dateFilter) return;

    const key = String(l.username || l.fullName || 'unknown').toLowerCase();
    if (!byUserMap[key]) {
      byUserMap[key] = {
        username: l.username,
        fullName: l.fullName || l.username,
        jabatan: l.jabatan || '-',
        workType: l.workType || 'REGULER',
        projectId: l.projectId || 'PRJ-OFFICE',
        projectName: l.projectName || 'Kantor Pusat (PRJ-OFFICE)',
        totalDays: 0,
        onTimeDays: 0,
        lateDays: 0,
        totalLateMin: 0,
        earlyOutDays: 0,
        totalOvertimeMin: 0
      };
    }

    const acc = byUserMap[key];
    acc.totalDays += 1;
    const stUpper = String(l.status || 'HADIR').toUpperCase();
    if (stUpper === 'HADIR') {
      acc.onTimeDays += 1;
    }
    if (stUpper.indexOf('TERLAMBAT') !== -1 || Number(l.lateMin) > 0) {
      acc.lateDays += 1;
      acc.totalLateMin += Number(l.lateMin) || 0;
    }
    if (stUpper.indexOf('PULANG') !== -1) {
      acc.earlyOutDays += 1;
    }
    acc.totalOvertimeMin += Number(l.overtimeMin) || 0;
  });

  const allRecaps = Object.values(byUserMap);
  const filteredRecaps = allRecaps.filter(r => {
    if (recapWt !== 'ALL' && r.workType !== recapWt) return false;
    if (recapPrj !== 'ALL' && r.projectId !== recapPrj) return false;
    if (recapFlag === 'LATE' && r.lateDays === 0) return false;
    if (recapFlag === 'EARLY' && r.earlyOutDays === 0) return false;
    if (recapFlag === 'OT' && r.totalOvertimeMin === 0) return false;
    if (recapSearch) {
      const hay = `${r.fullName} ${r.username} ${r.jabatan} ${r.projectName} ${r.projectId}`.toLowerCase();
      if (!hay.includes(recapSearch)) return false;
    }
    return true;
  }).sort((a, b) => a.fullName.localeCompare(b.fullName));

  presensiState.filteredRecapCache = filteredRecaps;
  if (badge) badge.innerText = `${filteredRecaps.length} Pegawai`;
  if (scrollInfo) scrollInfo.innerText = `Menampilkan rekap ${filteredRecaps.length} dari ${allRecaps.length} pegawai`;

  if (filteredRecaps.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-400">Tidak ada data rekap karyawan pada filter yang dipilih.</td></tr>`;
    return;
  }

  tbody.innerHTML = filteredRecaps.map(r => {
    const catBadge = r.workType === 'SHIFTER'
      ? `<span class="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-bold">SHIFTER</span>`
      : `<span class="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-[10px] font-bold">REGULER</span>`;

    const locText = r.projectId === 'PRJ-OFFICE' ? 'PRJ-OFFICE • Kantor Pusat' : `${r.projectId} • ${r.projectName}`;

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3">
          <span class="font-bold text-slate-900 dark:text-white block">${r.fullName}</span>
          <span class="text-[11px] text-slate-400 font-mono">${r.username} • ${r.jabatan}</span>
        </td>
        <td class="p-3 text-xs space-y-1">
          <div>${catBadge}</div>
          <span class="block font-mono text-slate-600 dark:text-slate-300">${locText}</span>
        </td>
        <td class="p-3 text-center font-mono font-extrabold text-slate-900 dark:text-white">${r.totalDays} hari</td>
        <td class="p-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">${r.onTimeDays} hari</td>
        <td class="p-3 text-center font-mono text-xs">
          ${r.lateDays > 0
            ? `<span class="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold">${r.lateDays}x (${r.totalLateMin} mnt)</span>`
            : `<span class="text-slate-400">0x</span>`}
        </td>
        <td class="p-3 text-center font-mono text-xs">
          ${r.earlyOutDays > 0
            ? `<span class="px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 font-bold">${r.earlyOutDays}x</span>`
            : `<span class="text-slate-400">0x</span>`}
        </td>
        <td class="p-3 text-right font-mono font-bold ${r.totalOvertimeMin > 0 ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'}">
          ${r.totalOvertimeMin} mnt
        </td>
      </tr>
    `;
  }).join('');
}

function exportPresensiCsv() {
  const rows = presensiState.filteredLogsCache || [];
  if (rows.length === 0) {
    AppNotify.toast('Data Kosong', 'Tidak ada data presensi untuk diekspor.', 'warning');
    return;
  }
  const headers = ['LOG_ID', 'TANGGAL', 'USERNAME', 'NAMA', 'KATEGORI', 'PROJECT_ID', 'LOKASI', 'SHIFT', 'CLOCK_IN', 'JARAK_IN_M', 'CLOCK_OUT', 'JARAK_OUT_M', 'TELAT_MNT', 'LEMBUR_MNT', 'STATUS', 'CATATAN'];
  const csvLines = [headers.join(',')];
  rows.forEach(r => {
    const vals = [
      r.logId, r.date, r.username, `"${String(r.fullName).replace(/"/g, '""')}"`,
      r.workType, r.projectId, `"${String(r.projectName).replace(/"/g, '""')}"`,
      r.shiftId, r.clockIn, r.inDistM, r.clockOut, r.outDistM, r.lateMin, r.overtimeMin, r.status,
      `"${String(r.notes || '').replace(/"/g, '""')}"`
    ];
    csvLines.push(vals.join(','));
  });
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Detail_Log_Presensi_${presensiState.todayDate || 'Export'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportRecapSummaryCsv() {
  const rows = presensiState.filteredRecapCache || [];
  if (rows.length === 0) {
    AppNotify.toast('Data Kosong', 'Tidak ada data rekap karyawan untuk diekspor.', 'warning');
    return;
  }
  const headers = ['USERNAME', 'NAMA_LENGKAP', 'JABATAN', 'KATEGORI', 'PROJECT_ID', 'LOKASI', 'TOTAL_HADIR_HARI', 'TEPAT_WAKTU_HARI', 'TERLAMBAT_KALI', 'TOTAL_TELAT_MNT', 'PULANG_AWAL_KALI', 'TOTAL_LEMBUR_MNT'];
  const csvLines = [headers.join(',')];
  rows.forEach(r => {
    const vals = [
      r.username,
      `"${String(r.fullName).replace(/"/g, '""')}"`,
      `"${String(r.jabatan).replace(/"/g, '""')}"`,
      r.workType,
      r.projectId,
      `"${String(r.projectName).replace(/"/g, '""')}"`,
      r.totalDays,
      r.onTimeDays,
      r.lateDays,
      r.totalLateMin,
      r.earlyOutDays,
      r.totalOvertimeMin
    ];
    csvLines.push(vals.join(','));
  });
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_Per_Karyawan_${presensiState.todayDate || 'Export'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// PENGAJUAN, FILTER, PENCARIAN & TABEL PERSETUJUAN LEMBUR (OT)
// ============================================================================

function handleSubmitOvertimeForm(e) {
  e.preventDefault();
  if (isPureOwnerRole()) return;

  const btn = document.getElementById('btn-submit-ot');
  const fileInput = document.getElementById('ot-proof-file');
  const u = window.DB.currentUser;

  const sendRequest = (base64Proof) => {
    if (!AppCore.isGAS) {
      AppNotify.toast('Simulasi Lembur', 'Pengajuan lembur dicatat pada mode preview.', 'success');
      return;
    }
    btn.disabled = true;
    btn.innerText = 'Mengirim Pengajuan...';
    google.script.run
      .withSuccessHandler((res) => {
        btn.disabled = false;
        btn.innerText = 'Kirim Pengajuan Lembur';
        if (res && res.success) {
          AppNotify.toast('Pengajuan Terkirim', res.message, 'success');
          document.getElementById('ot-reason-input').value = '';
          if (fileInput) fileInput.value = '';
          initPresensiModule();
        } else {
          AppNotify.toast('Gagal', res?.message || 'Tidak dapat mengirim lembur.', 'error');
        }
      })
      .withFailureHandler((err) => {
        btn.disabled = false;
        btn.innerText = 'Kirim Pengajuan Lembur';
        AppNotify.toast('Error', String(err), 'error');
      })
      .submitOvertimeRequest({
        companyId: window.DB.companyId,
        username: u.username,
        fullName: u.name,
        projectId: u.projectId || (presensiState.assignedProject ? presensiState.assignedProject.id : 'PRJ-OFFICE'),
        date: document.getElementById('ot-date-input').value,
        startTime: document.getElementById('ot-start-input').value,
        endTime: document.getElementById('ot-end-input').value,
        reason: document.getElementById('ot-reason-input').value.trim(),
        proofBase64: base64Proof
      });
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = () => sendRequest(reader.result);
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    sendRequest('');
  }
}

function resetOvertimeFilters() {
  const s = document.getElementById('filter-ot-search');
  const m = document.getElementById('filter-ot-month');
  const st = document.getElementById('filter-ot-status');
  const prj = document.getElementById('filter-ot-project');
  if (s) s.value = '';
  if (m) m.value = '';
  if (st) st.value = 'ALL';
  if (prj) prj.value = 'ALL';
  renderOvertimeTable();
}

function renderOvertimeTable() {
  const tbody = document.getElementById('pres-overtime-table-body');
  const badge = document.getElementById('ot-count-badge');
  const scrollInfo = document.getElementById('pres-ot-scroll-info');
  if (!tbody) return;

  const searchQ = (document.getElementById('filter-ot-search')?.value || '').trim().toLowerCase();
  const monthFilter = document.getElementById('filter-ot-month')?.value || '';
  const statusFilter = document.getElementById('filter-ot-status')?.value || 'ALL';
  const prjFilter = document.getElementById('filter-ot-project')?.value || 'ALL';

  const allOt = presensiState.overtimeLogs || [];
  const list = allOt.filter(o => {
    if (monthFilter && !String(o.date || '').startsWith(monthFilter)) return false;
    if (statusFilter !== 'ALL' && String(o.status || '').toUpperCase() !== statusFilter) return false;
    if (prjFilter !== 'ALL' && String(o.projectId || '') !== prjFilter) return false;
    if (searchQ) {
      const hay = `${o.fullName} ${o.username} ${o.reason} ${o.projectName || ''} ${o.otId}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    return true;
  });

  presensiState.filteredOvertimeCache = list;
  if (badge) badge.innerText = `${list.length} Pengajuan`;
  if (scrollInfo) scrollInfo.innerText = `Menampilkan ${list.length} dari ${allOt.length} pengajuan lembur`;

  const isApprover = window.DB.currentUser && ['OWNER', 'ADMIN', 'HRD'].includes(String(window.DB.currentUser.role || '').toUpperCase());

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-400">Tidak ada pengajuan lembur pada filter yang dipilih.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(o => {
    const stColors = {
      APPROVED: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
      REJECTED: 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300',
      PENDING: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
    };
    const stClass = stColors[o.status] || stColors.PENDING;
    const proofHtml = o.proofUrl
      ? `<a href="${o.proofUrl}" target="_blank" class="text-office-accent hover:underline font-bold block mt-1"><i class="fa-solid fa-paperclip mr-1"></i>Lihat Bukti</a>`
      : '';

    const locTag = o.projectId
      ? `<span class="text-[11px] font-mono text-slate-400 block">${o.projectId}${o.projectName ? ' • ' + o.projectName : ''}</span>`
      : '';

    const actionHtml = isApprover && o.status === 'PENDING'
      ? `<div class="flex justify-end gap-1.5">
          <button type="button" onclick="handleApproveOvertime('${o.otId}', 'APPROVED')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">Setujui</button>
          <button type="button" onclick="handleApproveOvertime('${o.otId}', 'REJECTED')" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">Tolak</button>
         </div>`
      : `<span class="text-xs text-slate-400">${o.approvedBy ? 'Oleh: ' + o.approvedBy : '-'}</span>`;

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3">
          <span class="font-mono font-bold text-slate-900 dark:text-white block">${o.date}</span>
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-200 block">${o.fullName}</span>
          ${locTag}
        </td>
        <td class="p-3 font-mono text-xs whitespace-nowrap">
          <span class="block font-bold">${o.startTime} - ${o.endTime}</span>
          <span class="text-office-accent font-bold">${o.durationMin} Menit</span>
        </td>
        <td class="p-3 text-xs">
          <span class="text-slate-700 dark:text-slate-200">${o.reason}</span>
          ${proofHtml}
        </td>
        <td class="p-3 whitespace-nowrap"><span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold ${stClass}">${o.status}</span></td>
        <td class="p-3 text-right whitespace-nowrap">${actionHtml}</td>
      </tr>
    `;
  }).join('');
}

function exportOvertimeCsv() {
  const rows = presensiState.filteredOvertimeCache || [];
  if (rows.length === 0) {
    AppNotify.toast('Data Kosong', 'Tidak ada data lembur untuk diekspor.', 'warning');
    return;
  }
  const headers = ['OT_ID', 'TANGGAL', 'USERNAME', 'NAMA', 'PROJECT_ID', 'LOKASI', 'JAM_MULAI', 'JAM_SELESAI', 'DURASI_MNT', 'ALASAN', 'STATUS', 'DISETUJUI_OLEH'];
  const csvLines = [headers.join(',')];
  rows.forEach(o => {
    const vals = [
      o.otId,
      o.date,
      o.username,
      `"${String(o.fullName).replace(/"/g, '""')}"`,
      o.projectId,
      `"${String(o.projectName || '').replace(/"/g, '""')}"`,
      o.startTime,
      o.endTime,
      o.durationMin,
      `"${String(o.reason || '').replace(/"/g, '""')}"`,
      o.status,
      `"${String(o.approvedBy || '').replace(/"/g, '""')}"`
    ];
    csvLines.push(vals.join(','));
  });
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_Lembur_${presensiState.todayDate || 'Export'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleApproveOvertime(otId, decision) {
  if (!AppCore.isGAS) return;
  AppNotify.toast('Memproses Lembur', `Menyimpan keputusan ${decision}...`, 'info');
  google.script.run
    .withSuccessHandler((res) => {
      if (res && res.success) {
        AppNotify.toast('Status Diperbarui', res.message, 'success');
        initPresensiModule();
      } else {
        AppNotify.toast('Gagal', res?.message || 'Gagal memproses lembur.', 'error');
      }
    })
    .withFailureHandler((err) => AppNotify.toast('Error', String(err), 'error'))
    .updateOvertimeApproval(window.DB.companyId, otId, decision, window.DB.currentUser.name);
}
