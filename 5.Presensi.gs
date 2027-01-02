// ================================================================================
// NAMA FILE: 5.Presensi.gs (VERSI: v15.0_UNIFIED_CORE - Tahap 4 Upgrade) (UPGRADE FASE 4.0: FULL TAIL-READ O(1) REALTIME,
//            TOMBOL KHUSUS ABSEN PULANG SHIFT 3 H-1 + NOTIF SUDAH PULANG)
// VERSI OPTIMASI: Cross-Module Cache Reuse, Tail-Read O(1) & Atomic LockService
// ================================================================================

const HEADERS_ATTENDANCE_LOGS = [
  'LOG_ID', 'DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID', 'SHIFT_ID',
  'CLOCK_IN', 'IN_LAT', 'IN_LNG', 'IN_DIST_M', 'IN_PHOTO_URL',
  'CLOCK_OUT', 'OUT_LAT', 'OUT_LNG', 'OUT_DIST_M', 'OUT_PHOTO_URL',
  'LATE_MIN', 'OVERTIME_MIN', 'STATUS', 'NOTES'
];

const HEADERS_OVERTIME_LOGS = [
  'OT_ID', 'DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
  'START_TIME', 'END_TIME', 'DURATION_MIN', 'REASON', 'PROOF_URL', 'STATUS', 'APPROVED_BY'
];

function invalidatePresensiCache_(companyId) {
  const cleanId = String(companyId || '').trim();
  if (!cleanId) return;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    const verKey = 'PRES_VER_' + cleanId;
    const curVer = Number(cache.get(verKey) || '1');
    cache.put(verKey, String(curVer + 1), 21600);
  } catch (e) {}
}

function getPresensiCacheVersion_(companyId) {
  const cache = getScriptCacheSafe_();
  if (!cache) return '1';
  try {
    return cache.get('PRES_VER_' + String(companyId || '').trim()) || '1';
  } catch (e) {
    return '1';
  }
}

function getTodayYMDWIB_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function getYesterdayYMDWIB_() {
  const yesterday = new Date(Date.now() - 86400000);
  return Utilities.formatDate(yesterday, 'Asia/Jakarta', 'yyyy-MM-dd');
}

function getTimeHMSWIB_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'HH:mm:ss');
}

function presNormalizeDateYMD_(val) {
  return sharedNormalizeDateYMD_(val);
}

function presNormalizeTimeHM_(val, fallback) {
  return sharedNormalizeTimeHM_(val, fallback);
}

function presNormalizeTimeHMS_(val) {
  return sharedNormalizeTimeHMS_(val);
}

function haversineMeters_(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function parseTimeToMinutes_(hhmm) {
  const parts = String(hhmm || '00:00').trim().split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

function formatMinutesToHM_(totalMin) {
  const norm = ((totalMin % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function evaluateServerAttendanceWindow_(activeShift, nowMinutes, forceNextDayContext) {
  const spareH = Math.max(1, Number(activeShift.spareHours) || 2);
  const inSpareMin = spareH * 60;          // 2 jam sebelum & 2 jam setelah masuk
  const outEarlyOpenMin = spareH * 2 * 60; // 4 jam (2x spare) sebelum pulang
  const outLateCloseMin = spareH * 60;     // 2 jam (1x spare) setelah pulang

  const sStart = parseTimeToMinutes_(activeShift.start || '08:00');
  let sEnd = parseTimeToMinutes_(activeShift.end || '17:00');
  const isOvernight = sEnd <= sStart;
  if (isOvernight) sEnd += 1440;

  const inOpenMin = sStart - inSpareMin;
  const inCloseMin = sStart + inSpareMin;
  const outOpenMin = sEnd - outEarlyOpenMin;
  const outCloseMin = sEnd + outLateCloseMin;

  let adjNow = nowMinutes;
  if (isOvernight && (forceNextDayContext || adjNow < inOpenMin)) {
    adjNow += 1440;
  }

  return {
    sStart: sStart,
    sEnd: sEnd,
    isOvernight: isOvernight,
    adjNow: adjNow,
    inOpenMin: inOpenMin,
    inCloseMin: inCloseMin,
    outOpenMin: outOpenMin,
    outCloseMin: outCloseMin,
    inOpenLabel: formatMinutesToHM_(inOpenMin),
    inCloseLabel: formatMinutesToHM_(inCloseMin),
    outOpenLabel: formatMinutesToHM_(outOpenMin),
    outCloseLabel: formatMinutesToHM_(outCloseMin),
    isEarlyOut: adjNow < sEnd,
    earlyOutMin: adjNow < sEnd ? Math.max(0, sEnd - adjNow) : 0
  };
}

function saveBase64ToCompanyStorage_(storageFolderId, subFolderName, fileNamePrefix, base64DataUrl, companyId) {
  if (!base64DataUrl || String(base64DataUrl).indexOf('base64,') === -1) return '';
  if (typeof saveBase64FileWithQuota_ === 'function' && companyId) {
    try {
      return saveBase64FileWithQuota_(companyId, storageFolderId || '', subFolderName, fileNamePrefix, base64DataUrl, '');
    } catch (qErr) {
      const msg = String(qErr && qErr.message ? qErr.message : qErr);
      if (msg.indexOf('KAPASITAS PENYIMPANAN PENUH') !== -1 || msg.indexOf('melebihi batas unggah') !== -1) {
        throw qErr;
      }
      // Jika DriveApp folder hilang/exception, lanjut ke fallback di bawah agar absen tetap tersimpan
    }
  }
  try {
    let storageFolder = null;
    try {
      if (storageFolderId) storageFolder = DriveApp.getFolderById(String(storageFolderId).trim());
    } catch (fErr) {
      storageFolder = null;
    }
    if (!storageFolder) {
      storageFolder = getOrCreateFolder_(DriveApp.getRootFolder(), 'GaKaTaktis_Storage_Fallback');
    }
    const targetSub = getOrCreateFolder_(storageFolder, subFolderName);
    const splitData = String(base64DataUrl).split(',');
    const mimeMatch = splitData[0].match(/data:(.*?);base64/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const ext = mimeType.indexOf('pdf') !== -1 ? '.pdf' : (mimeType.indexOf('png') !== -1 ? '.png' : '.jpg');
    const bytes = Utilities.base64Decode(splitData[1]);
    const blob = Utilities.newBlob(bytes, mimeType, fileNamePrefix + '_' + Date.now() + ext);
    const file = targetSub.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {}
    if (companyId && typeof invalidateCompanyStorageCache_ === 'function') {
      invalidateCompanyStorageCache_(companyId);
    }
    return file.getUrl();
  } catch (err) {
    return '';
  }
}

function presParseProjectCol8_(rawCol8, fallbackLat, fallbackLng, fallbackRadius, projectId) {
  let parsed = null;
  try {
    parsed = JSON.parse(String(rawCol8 || '[]'));
  } catch (e) {
    parsed = [];
  }

  let pts = [];
  let meta = {};

  if (Array.isArray(parsed)) {
    pts = parsed;
  } else if (parsed && typeof parsed === 'object') {
    pts = Array.isArray(parsed.points) ? parsed.points : [];
    meta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {};
  }

  const hasValidCoords = Array.isArray(pts) && pts.length > 0 && !isNaN(Number(pts[0].lat)) && !isNaN(Number(pts[0].lng));
  if (!hasValidCoords) {
    const latNum = Number(fallbackLat);
    const lngNum = Number(fallbackLng);
    if (!isNaN(latNum) && !isNaN(lngNum) && (latNum !== 0 || lngNum !== 0)) {
      pts = [{
        id: 'PT-01',
        label: projectId === 'PRJ-OFFICE' ? 'Kantor Pusat Operasional' : 'Titik Utama Site',
        lat: latNum,
        lng: lngNum,
        radius: Number(fallbackRadius) || 120
      }];
    } else {
      pts = [];
    }
  }

  const siteType = String(meta.siteType || (projectId === 'PRJ-OFFICE' ? 'OFFICE' : 'PROJECT')).toUpperCase();
  return {
    points: pts,
    meta: {
      siteType: siteType,
      shifterPeriodStart: presNormalizeDateYMD_(meta.shifterPeriodStart || ''),
      shifterPeriodEnd: presNormalizeDateYMD_(meta.shifterPeriodEnd || ''),
      officeSchedule: meta.officeSchedule && typeof meta.officeSchedule === 'object' ? meta.officeSchedule : null
    }
  };
}

function presReadOfficeWorkRules_(ssManajemen, fallbackMetaSchedule) {
  const def = {
    officeStart: '08:00',
    officeEnd: '17:00',
    officeFridayEnd: '17:00',
    lateToleranceMin: 15,
    spareHours: 2,
    workDays: ['1', '2', '3', '4', '5'],
    followNationalHoliday: true
  };

  let raw = fallbackMetaSchedule || null;
  const shRules = ssManajemen.getSheetByName('Office_Work_Rules');
  if (shRules && shRules.getLastRow() >= 2) {
    const rows = shRules.getRange(2, 1, shRules.getLastRow() - 1, 2).getValues();
    const found = rows.find(r => String(r[0]).trim() === 'OFFICE_SCHEDULE');
    if (found && found[1]) {
      try {
        raw = JSON.parse(String(found[1]));
      } catch (e) {}
    }
  }

  const src = raw && typeof raw === 'object' ? raw : {};
  const validDays = Array.isArray(src.workDays) && src.workDays.length > 0
    ? src.workDays.map(d => String(d))
    : def.workDays;

  return {
    officeStart: presNormalizeTimeHM_(src.officeStart, def.officeStart),
    officeEnd: presNormalizeTimeHM_(src.officeEnd, def.officeEnd),
    officeFridayEnd: presNormalizeTimeHM_(src.officeFridayEnd || src.officeEnd, def.officeFridayEnd),
    lateToleranceMin: src.lateToleranceMin !== undefined ? Number(src.lateToleranceMin) : def.lateToleranceMin,
    spareHours: src.spareHours !== undefined ? Number(src.spareHours) : def.spareHours,
    workDays: validDays,
    followNationalHoliday: src.followNationalHoliday !== undefined ? Boolean(src.followNationalHoliday) : true
  };
}

function presReadUserDailySchedulesMap_(ssManajemen, username) {
  const mapByDate = {};
  const shDaily = ssManajemen.getSheetByName('Shifter_Daily_Schedules');
  if (!shDaily) return mapByDate;
  const lastDailyRow = shDaily.getLastRow();
  if (lastDailyRow < 2) return mapByDate;

  // Baca seluruh jadwal harian aktif agar jadwal H-1 (Shift 3 kemarin) tidak pernah terpotong
  // meski baris jadwal melebihi 1.000 entri
  const readCount = lastDailyRow - 1;
  const targetUser = String(username || '').trim().toLowerCase();
  const rows = shDaily.getRange(2, 1, readCount, 12).getValues();
  rows.forEach(r => {
    const rowUser = String(r[5] || '').trim().toLowerCase();
    if (rowUser !== targetUser) return;
    const tgl = presNormalizeDateYMD_(r[2]);
    if (!tgl) return;
    const shfId = String(r[7] || 'OFF').trim() || 'OFF';
    mapByDate[tgl] = {
      scheduleId: String(r[0]).trim(),
      tanggal: tgl,
      projectId: String(r[4]).trim(),
      shiftId: shfId,
      shiftName: String(r[8] || (shfId === 'OFF' ? 'OFF / Libur' : shfId)).trim(),
      start: shfId === 'OFF' ? '' : presNormalizeTimeHM_(r[9], '08:00'),
      end: shfId === 'OFF' ? '' : presNormalizeTimeHM_(r[10], '17:00'),
      spareHours: Number(r[11]) || 2
    };
  });
  return mapByDate;
}

/**
 * Helper: Resolve definisi shift untuk tanggal tertentu (Hari Ini ataupun Kemarin H-1)
 */
function resolveShiftDefinitionForDate_(dateYmd, dayIndexStr, isOfficeWorker, officeWorkRules, dailySchedulesMap, userProfile, shiftsMap) {
  if (isOfficeWorker) {
    const isWorkDay = officeWorkRules.workDays.indexOf(dayIndexStr) !== -1;
    const isFriday = dayIndexStr === '5';
    const endToday = isFriday ? officeWorkRules.officeFridayEnd : officeWorkRules.officeEnd;

    if (isWorkDay) {
      return {
        shiftId: 'OFFICE-REG',
        scheduleSource: 'OFFICE_WORK_RULES',
        shift: {
          id: 'OFFICE-REG',
          name: isFriday ? 'Jam Kerja Kantor (Jumat)' : 'Jam Kerja Kantor Reguler',
          start: officeWorkRules.officeStart,
          end: endToday,
          spareHours: officeWorkRules.spareHours,
          lateToleranceMin: officeWorkRules.lateToleranceMin
        }
      };
    }
    return {
      shiftId: 'OFF',
      scheduleSource: 'OFFICE_WORK_RULES',
      shift: {
        id: 'OFF',
        name: 'Hari Libur Kantor (Akhir Pekan)',
        start: officeWorkRules.officeStart,
        end: officeWorkRules.officeEnd,
        spareHours: officeWorkRules.spareHours,
        lateToleranceMin: officeWorkRules.lateToleranceMin
      }
    };
  }

  const dailyItem = dailySchedulesMap[dateYmd];
  if (dailyItem) {
    return {
      shiftId: dailyItem.shiftId,
      scheduleSource: 'DAILY_SCHEDULE',
      shift: {
        id: dailyItem.shiftId,
        name: dailyItem.shiftName,
        start: dailyItem.start || '08:00',
        end: dailyItem.end || '17:00',
        spareHours: dailyItem.spareHours || 2,
        lateToleranceMin: 0
      }
    };
  }

  let sId = 'SH-01';
  if (userProfile && userProfile.weeklyRoster && userProfile.weeklyRoster[dayIndexStr]) {
    sId = userProfile.weeklyRoster[dayIndexStr];
  } else if (userProfile && userProfile.defaultShiftId) {
    sId = userProfile.defaultShiftId;
  }

  const foundShift = shiftsMap[sId];
  return {
    shiftId: sId,
    scheduleSource: 'WEEKLY_ROSTER',
    shift: foundShift
      ? Object.assign({ lateToleranceMin: 0 }, foundShift)
      : {
          id: sId,
          name: sId === 'OFF' ? 'Jadwal Libur (OFF)' : sId,
          start: '08:00',
          end: '17:00',
          spareHours: 2,
          lateToleranceMin: 0
        }
  };
}

function resolveUserTodayShift_(dbManajemenId, username, companyId) {
  const targetUserLower = String(username || '').trim().toLowerCase();
  const shiftsMap = {};
  const projectsMap = {};
  const usersMetaMap = {};
  let officeWorkRules = null;
  let userProfile = null;
  let dailySchedulesMap = {};

  const cleanCompKey = String(companyId || '').trim();
  const cachedMgt = (cleanCompKey && typeof getChunkedManajemenCache_ === 'function')
    ? (getChunkedManajemenCache_('MGT_DATA_' + cleanCompKey + '_ACTIVE') ||
       getChunkedManajemenCache_('MGT_DATA_' + cleanCompKey))
    : null;

  if (cachedMgt && cachedMgt.success && Array.isArray(cachedMgt.users)) {
    (cachedMgt.shifts || []).forEach(s => {
      if (s && s.id) {
        shiftsMap[s.id] = {
          id: s.id,
          name: s.name,
          start: presNormalizeTimeHM_(s.start, '08:00'),
          end: presNormalizeTimeHM_(s.end, '17:00'),
          spareHours: Number(s.spareHours) || 2
        };
      }
    });

    (cachedMgt.projects || []).forEach(p => {
      if (!p || !p.id) return;
      const pts = Array.isArray(p.geofencePoints) ? p.geofencePoints : [];
      const hasValidCoords = pts.length > 0 && !isNaN(Number(pts[0].lat)) && !isNaN(Number(pts[0].lng)) && (Number(pts[0].lat) !== 0 || Number(pts[0].lng) !== 0);
      const sType = String(p.siteType || (p.id === 'PRJ-OFFICE' ? 'OFFICE' : 'PROJECT')).toUpperCase();
      projectsMap[p.id] = {
        id: p.id,
        name: p.name || (p.id === 'PRJ-OFFICE' ? 'Kantor Pusat (PRJ-OFFICE)' : p.id),
        siteType: sType,
        isOffice: p.id === 'PRJ-OFFICE' || sType === 'OFFICE',
        isUnconfiguredOffice: !hasValidCoords,
        geofencePoints: hasValidCoords ? pts : [],
        shifterPeriodStart: presNormalizeDateYMD_(p.shifterPeriodStart || ''),
        shifterPeriodEnd: presNormalizeDateYMD_(p.shifterPeriodEnd || '')
      };
    });

    officeWorkRules = cachedMgt.officeWorkRules || presReadOfficeWorkRules_({ getSheetByName: () => null }, null);

    (cachedMgt.users || []).forEach(u => {
      const uname = String(u.username || '').trim();
      if (!uname) return;
      const uRole = String(u.role || 'KARYAWAN').trim().toUpperCase();
      const rawWorkType = String(u.workType || '').trim().toUpperCase();
      const rawPrjId = String(u.projectId || '').trim();
      const isOfficeRole = ['OWNER', 'OFFICE', 'ADMIN', 'HRD', 'FINANCE'].indexOf(uRole) !== -1;
      const normalizedPrjId = rawPrjId || (isOfficeRole || rawWorkType === 'REGULER' ? 'PRJ-OFFICE' : '');
      const wType = rawWorkType || (normalizedPrjId === 'PRJ-OFFICE' ? 'REGULER' : 'SHIFTER');

      usersMetaMap[uname.toLowerCase()] = {
        workType: wType,
        jabatan: String(u.jabatan || '').trim(),
        projectId: normalizedPrjId,
        role: uRole
      };

      if (uname.toLowerCase() === targetUserLower) {
        const roster = (u.weeklyRoster && typeof u.weeklyRoster === 'object') ? u.weeklyRoster : {};
        userProfile = {
          username: uname,
          fullName: String(u.name || uname).trim(),
          role: uRole,
          jabatan: String(u.jabatan || '').trim(),
          projectId: normalizedPrjId,
          workType: wType,
          defaultShiftId: String(u.shiftId || 'SH-01').trim() || 'SH-01',
          weeklyRoster: roster,
          rosterValidFrom: presNormalizeDateYMD_(roster.validFrom || roster.startDate || ''),
          rosterValidTo: presNormalizeDateYMD_(roster.validTo || roster.endDate || '')
        };
      }
    });

    (cachedMgt.shifterDailySchedules || []).forEach(d => {
      if (String(d.username || '').trim().toLowerCase() === targetUserLower) {
        const tgl = presNormalizeDateYMD_(d.tanggal);
        if (tgl) {
          const shfId = String(d.shiftId || 'OFF').trim() || 'OFF';
          const refSh = shiftsMap[shfId] || null;
          dailySchedulesMap[tgl] = {
            scheduleId: String(d.scheduleId || '').trim(),
            tanggal: tgl,
            projectId: String(d.projectId || '').trim(),
            shiftId: shfId,
            shiftName: String(d.shiftName || (refSh ? refSh.name : '') || (shfId === 'OFF' ? 'OFF / Libur' : shfId)).trim(),
            start: shfId === 'OFF' ? '' : presNormalizeTimeHM_(d.start || (refSh ? refSh.start : ''), '08:00'),
            end: shfId === 'OFF' ? '' : presNormalizeTimeHM_(d.end || (refSh ? refSh.end : ''), '17:00'),
            spareHours: Number(d.spareHours) || (refSh ? Number(refSh.spareHours) : 0) || 2
          };
        }
      }
    });

    const chkToday = getTodayYMDWIB_();
    const chkYesterday = getYesterdayYMDWIB_();
    if (userProfile && userProfile.workType === 'SHIFTER' && (!dailySchedulesMap[chkYesterday] || !dailySchedulesMap[chkToday])) {
      try {
        const ssMgtFallback = SpreadsheetApp.openById(dbManajemenId);
        const sheetDailyMap = presReadUserDailySchedulesMap_(ssMgtFallback, userProfile.username);
        Object.keys(sheetDailyMap).forEach(k => {
          if (!dailySchedulesMap[k]) dailySchedulesMap[k] = sheetDailyMap[k];
        });
      } catch (e) {}
    }
  } else {
    const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
    const shUsers = ssManajemen.getSheetByName('Company_Users');
    const shShifts = ssManajemen.getSheetByName('Master_Shifts');
    const shProjects = ssManajemen.getSheetByName('Master_Projects');

    if (shShifts && shShifts.getLastRow() >= 2) {
      const sRows = shShifts.getRange(2, 1, shShifts.getLastRow() - 1, 5).getValues();
      sRows.forEach(r => {
        const sid = String(r[0]).trim();
        if (sid) {
          shiftsMap[sid] = {
            id: sid,
            name: String(r[1]).trim(),
            start: presNormalizeTimeHM_(r[2], '08:00'),
            end: presNormalizeTimeHM_(r[3], '17:00'),
            spareHours: Number(r[4]) || 2
          };
        }
      });
    }

    let officeMetaSchedule = null;
    if (shProjects && shProjects.getLastRow() >= 2) {
      const pRows = shProjects.getRange(2, 1, shProjects.getLastRow() - 1, 8).getValues();
      pRows.forEach(r => {
        const pId = String(r[0]).trim();
        if (!pId) return;
        const parsed8 = presParseProjectCol8_(r[7], r[2], r[3], r[4], pId);
        if (parsed8.meta.siteType === 'OFFICE' && parsed8.meta.officeSchedule) {
          officeMetaSchedule = parsed8.meta.officeSchedule;
        }
        projectsMap[pId] = {
          id: pId,
          name: String(r[1]).trim() || (pId === 'PRJ-OFFICE' ? 'Kantor Pusat (PRJ-OFFICE)' : pId),
          siteType: parsed8.meta.siteType,
          isOffice: pId === 'PRJ-OFFICE' || parsed8.meta.siteType === 'OFFICE',
          isUnconfiguredOffice: parsed8.points.length === 0,
          geofencePoints: parsed8.points,
          shifterPeriodStart: parsed8.meta.shifterPeriodStart,
          shifterPeriodEnd: parsed8.meta.shifterPeriodEnd
        };
      });
    }

    officeWorkRules = presReadOfficeWorkRules_(ssManajemen, officeMetaSchedule);

    if (shUsers && shUsers.getLastRow() >= 2) {
      const lastCol = Math.max(shUsers.getLastColumn(), 19);
      const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, lastCol).getValues();
      for (let i = 0; i < uRows.length; i++) {
        const uname = String(uRows[i][0]).trim();
        if (!uname) continue;

        const uRole = String(uRows[i][3] || 'KARYAWAN').trim().toUpperCase();
        const rawWorkType = String(uRows[i][6] || '').trim().toUpperCase();
        const rawPrjId = String(uRows[i][5] || '').trim();
        const isOfficeRole = ['OWNER', 'OFFICE', 'ADMIN', 'HRD', 'FINANCE'].indexOf(uRole) !== -1;

        const normalizedPrjId = rawPrjId || (isOfficeRole || rawWorkType === 'REGULER' ? 'PRJ-OFFICE' : '');
        const wType = rawWorkType || (normalizedPrjId === 'PRJ-OFFICE' ? 'REGULER' : 'SHIFTER');

        usersMetaMap[uname.toLowerCase()] = {
          workType: wType,
          jabatan: String(uRows[i][4] || '').trim(),
          projectId: normalizedPrjId,
          role: uRole
        };

        if (uname.toLowerCase() === targetUserLower) {
          let roster = {};
          try { roster = JSON.parse(String(uRows[i][12] || '{}')); } catch (e) { roster = {}; }

          userProfile = {
            username: uname,
            fullName: String(uRows[i][2]).trim(),
            role: uRole,
            jabatan: String(uRows[i][4]).trim(),
            projectId: normalizedPrjId,
            workType: wType,
            defaultShiftId: String(uRows[i][11]).trim() || 'SH-01',
            weeklyRoster: roster,
            rosterValidFrom: presNormalizeDateYMD_(roster.validFrom || roster.startDate || ''),
            rosterValidTo: presNormalizeDateYMD_(roster.validTo || roster.endDate || '')
          };
        }
      }
    }

    dailySchedulesMap = userProfile ? presReadUserDailySchedulesMap_(ssManajemen, userProfile.username) : {};
  }

  let assignedProject = null;
  const targetPrjId = userProfile ? userProfile.projectId : '';

  if (targetPrjId === 'PRJ-OFFICE' || (!targetPrjId && userProfile && userProfile.workType === 'REGULER')) {
    if (projectsMap['PRJ-OFFICE']) {
      assignedProject = projectsMap['PRJ-OFFICE'];
    } else {
      assignedProject = {
        id: 'PRJ-OFFICE',
        name: 'Kantor Pusat (PRJ-OFFICE)',
        siteType: 'OFFICE',
        isOffice: true,
        isUnconfiguredOffice: true,
        geofencePoints: [],
        shifterPeriodStart: '',
        shifterPeriodEnd: ''
      };
    }
  } else if (targetPrjId && projectsMap[targetPrjId]) {
    assignedProject = projectsMap[targetPrjId];
  } else {
    assignedProject = Object.values(projectsMap)[0] || null;
  }

  const allProjectsList = Object.values(projectsMap);
  if (!projectsMap['PRJ-OFFICE']) {
    allProjectsList.unshift({
      id: 'PRJ-OFFICE',
      name: 'Kantor Pusat (PRJ-OFFICE)',
      siteType: 'OFFICE',
      isOffice: true,
      isUnconfiguredOffice: true,
      geofencePoints: [],
      shifterPeriodStart: '',
      shifterPeriodEnd: ''
    });
  }

  if (userProfile && assignedProject) {
    if (!userProfile.rosterValidFrom && assignedProject.shifterPeriodStart) {
      userProfile.rosterValidFrom = assignedProject.shifterPeriodStart;
    }
    if (!userProfile.rosterValidTo && assignedProject.shifterPeriodEnd) {
      userProfile.rosterValidTo = assignedProject.shifterPeriodEnd;
    }
  }

  const nowWib = new Date();
  const yesterdayWib = new Date(nowWib.getTime() - 86400000);
  const todayStr = getTodayYMDWIB_();
  const yesterdayStr = getYesterdayYMDWIB_();
  const todayDayIdx = String(Number(Utilities.formatDate(nowWib, 'Asia/Jakarta', 'u')) % 7);
  const yesterdayDayIdx = String(Number(Utilities.formatDate(yesterdayWib, 'Asia/Jakarta', 'u')) % 7);

  let isRosterExpired = false;
  if (userProfile && userProfile.rosterValidTo && todayStr > userProfile.rosterValidTo) {
    isRosterExpired = true;
  }

  const isOfficeWorker = !userProfile || userProfile.workType === 'REGULER' || (assignedProject && assignedProject.isOffice);

  const todayResolved = resolveShiftDefinitionForDate_(
    todayStr, todayDayIdx, isOfficeWorker, officeWorkRules, dailySchedulesMap, userProfile, shiftsMap
  );
  const yesterdayResolved = resolveShiftDefinitionForDate_(
    yesterdayStr, yesterdayDayIdx, isOfficeWorker, officeWorkRules, dailySchedulesMap, userProfile, shiftsMap
  );

  return {
    userProfile: userProfile,
    usersMetaMap: usersMetaMap,
    shiftsMap: shiftsMap,
    projectsMap: projectsMap,
    officeWorkRules: officeWorkRules,
    dailySchedulesMap: dailySchedulesMap,
    scheduleSource: todayResolved.scheduleSource,
    activeShiftId: todayResolved.shiftId,
    activeShift: todayResolved.shift,
    yesterdayShiftId: yesterdayResolved.shiftId,
    yesterdayShift: yesterdayResolved.shift,
    isRosterExpired: isRosterExpired,
    assignedProject: assignedProject,
    allProjects: allProjectsList
  };
}

// ================================================================================
// MUAT DATA PRESENSI HARI INI, SESI LINTAS HARI (H-1), RIWAYAT & LEMBUR
// ================================================================================

function filterPresensiForClientSite_(resObj, siteProjectId) {
  if (!resObj || !resObj.success || !siteProjectId) return resObj;
  const pid = String(siteProjectId).trim();
  return Object.assign({}, resObj, {
    allProjects: (resObj.allProjects || []).filter(function (p) { return String(p.id || '').trim() === pid; }),
    attendanceLogs: (resObj.attendanceLogs || []).filter(function (l) { return String(l.projectId || '').trim() === pid; }),
    overtimeLogs: (resObj.overtimeLogs || []).filter(function (o) { return String(o.projectId || '').trim() === pid; }),
    clientSiteScoped: true,
    scopedProjectId: pid
  });
}


// ================================================================================
// RETENSI OTOMATIS 90 HARI — HAPUS LOG & FOTO ABSENSI LAMA TANPA TRIGGER MANUAL
// Berjalan otomatis 1x/hari per perusahaan saat user membuka presensi/absen.
// ================================================================================
function autoPruneAttendance90Days_(companyId, shAtt) {
  try {
    const cid = String(companyId || '').trim();
    if (!cid || !shAtt) return 0;
    const todayStr = getTodayYMDWIB_();
    const propKey = 'PRUNE90_' + cid;
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(propKey) === todayStr) return 0;

    const lastRow = shAtt.getLastRow();
    if (lastRow < 2) {
      props.setProperty(propKey, todayStr);
      return 0;
    }

    const cutoffDate = new Date(Date.now() - 90 * 86400000);
    const cutoffStr = Utilities.formatDate(cutoffDate, 'Asia/Jakarta', 'yyyy-MM-dd');
    const values = shAtt.getRange(2, 1, lastRow - 1, 16).getValues();
    const delRows = [];
    const fileIds = [];

    for (let i = 0; i < values.length; i++) {
      const ymd = presNormalizeDateYMD_(values[i][1]);
      if (ymd && ymd < cutoffStr) {
        delRows.push(i + 2);
        [values[i][10], values[i][15]].forEach(u => {
          const s = String(u || '');
          const m1 = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
          const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
          const fid = (m1 && m1[1]) || (m2 && m2[1]) || '';
          if (fid) fileIds.push(fid);
        });
      }
    }

    // Hapus file foto lama ke Trash Drive (aman, skip jika sudah terhapus)
    for (let j = 0; j < Math.min(fileIds.length, 60); j++) {
      try { DriveApp.getFileById(fileIds[j]).setTrashed(true); } catch (e) {}
    }

    // Hapus baris dari bawah ke atas secara berkelompok (cepat & aman)
    if (delRows.length > 0) {
      let endIdx = delRows.length - 1;
      while (endIdx >= 0) {
        let startIdx = endIdx;
        while (startIdx > 0 && delRows[startIdx - 1] === delRows[startIdx] - 1) {
          startIdx--;
        }
        shAtt.deleteRows(delRows[startIdx], endIdx - startIdx + 1);
        endIdx = startIdx - 1;
      }
      invalidatePresensiCache_(cid);
    }

    props.setProperty(propKey, todayStr);
    return delRows.length;
  } catch (err) {
    return 0;
  }
}

function loadPresensiDashboard(companyId, username, role, opts) {
  try {
    const cleanCompId = String(companyId || '').trim();
    const cleanUser = String(username || '').trim();
    const upperRole = String(role || '').toUpperCase();
    const todayStr = getTodayYMDWIB_();
    const reqOpts = opts && typeof opts === 'object' ? opts : {};
    const rawDays = reqOpts.days === 'ALL' ? 'ALL' : (Number(reqOpts.days) > 0 ? Math.min(365, Math.floor(Number(reqOpts.days))) : 7);
    const rangeStartDate = (function () {
      if (rawDays === 'ALL') return '';
      const p = todayStr.split('-').map(Number);
      const dt = new Date(Date.UTC(p[0], (p[1] || 1) - 1, p[2] || 1));
      dt.setUTCDate(dt.getUTCDate() - (rawDays - 1));
      const yy = dt.getUTCFullYear();
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      return yy + '-' + mm + '-' + dd;
    })();
    const activeRangeKey = rawDays === 'ALL' ? 'ALL' : ('D' + rawDays);
    const cacheVer = getPresensiCacheVersion_(cleanCompId);
    const dashCacheKey = 'PRES_DASH_V3_' + cacheVer + '_' + cleanCompId + '_' + cleanUser.toLowerCase() + '_' + upperRole + '_' + todayStr + '_' + activeRangeKey;

    if (typeof getChunkedManajemenCache_ === 'function') {
      const cachedDash = getChunkedManajemenCache_(dashCacheKey);
      if (cachedDash && cachedDash.success) {
        return cachedDash;
      }
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cleanCompId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbPresensiId = String(regFound.data[7] || '').trim();
    const ssPresensi = SpreadsheetApp.openById(dbPresensiId);

    const shAtt = ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', HEADERS_ATTENDANCE_LOGS, '#0369a1');
    autoPruneAttendance90Days_(cleanCompId, shAtt);
    const shOt = ensureSheetWithHeaders_(ssPresensi, 'Overtime_Logs', HEADERS_OVERTIME_LOGS, '#0369a1');

    const contextInfo = resolveUserTodayShift_(dbManajemenId, cleanUser, cleanCompId);
    const yesterdayStr = getYesterdayYMDWIB_();
    const canViewAllLogs = ['OWNER', 'OFFICE', 'ADMIN', 'HRD', 'FINANCE', 'CLIENT_SITE'].indexOf(upperRole) !== -1;

    const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const nowWib = new Date();
    const todayDayIdx = Number(Utilities.formatDate(nowWib, 'Asia/Jakarta', 'u')) % 7;
    const diffToMonday = todayDayIdx === 0 ? -6 : (1 - todayDayIdx);
    const mondayDate = new Date(nowWib.getTime() + diffToMonday * 86400000);

    const weeklySchedule = [];
    for (let offset = 0; offset < 7; offset++) {
      const dObj = new Date(mondayDate.getTime() + offset * 86400000);
      const ymd = Utilities.formatDate(dObj, 'Asia/Jakarta', 'yyyy-MM-dd');
      const shortDate = Utilities.formatDate(dObj, 'Asia/Jakarta', 'dd/MM');
      const dIdx = Number(Utilities.formatDate(dObj, 'Asia/Jakarta', 'u')) % 7;
      const dName = dayNames[dIdx];
      const isToday = ymd === todayStr;

      let sId = 'SH-01';
      let sName = 'Shift';
      let tRange = '-';
      let isDailyOverride = false;

      if (contextInfo.userProfile && contextInfo.userProfile.workType === 'SHIFTER') {
        const dailyItem = contextInfo.dailySchedulesMap[ymd];
        if (dailyItem) {
          sId = dailyItem.shiftId;
          sName = dailyItem.shiftName;
          tRange = sId === 'OFF' ? 'OFF' : (dailyItem.start + ' - ' + dailyItem.end);
          isDailyOverride = true;
        } else {
          sId = contextInfo.userProfile.weeklyRoster[String(dIdx)] || contextInfo.userProfile.defaultShiftId || 'SH-01';
          const shObj = contextInfo.shiftsMap[sId] || { id: sId, name: sId === 'OFF' ? 'LIBUR' : sId, start: '08:00', end: '17:00' };
          sName = shObj.name;
          tRange = sId === 'OFF' ? 'OFF' : (shObj.start + ' - ' + shObj.end);
        }
      } else {
        const isWork = contextInfo.officeWorkRules.workDays.indexOf(String(dIdx)) !== -1;
        sId = isWork ? 'OFFICE' : 'OFF';
        sName = isWork ? 'Kerja Kantor' : 'Libur';
        const endT = dIdx === 5 ? contextInfo.officeWorkRules.officeFridayEnd : contextInfo.officeWorkRules.officeEnd;
        tRange = isWork ? (contextInfo.officeWorkRules.officeStart + ' - ' + endT) : 'OFF';
      }

      weeklySchedule.push({
        dayIndex: dIdx,
        dayName: dName,
        dateYmd: ymd,
        shortDate: shortDate,
        isToday: isToday,
        isDailyOverride: isDailyOverride,
        shiftId: sId,
        shiftName: sName,
        timeRange: tRange
      });
    }

    const allLogs = [];
    const todayMyLogsList = [];
    let yesterdayOpenLog = null;
    let yesterdayClosedLog = null;

    // TAIL-READ O(1): Hanya baca baris paling akhir (300 baris untuk karyawan, 1500 baris untuk Admin/HRD/Owner)
    const lastAttRow = shAtt.getLastRow();
    if (lastAttRow >= 2) {
      const maxReadAtt = canViewAllLogs ? 1500 : 300;
      const attCount = Math.min(lastAttRow - 1, maxReadAtt);
      const startAttRow = lastAttRow - attCount + 1;
      const aRows = shAtt.getRange(startAttRow, 1, attCount, HEADERS_ATTENDANCE_LOGS.length).getValues();

      for (let i = aRows.length - 1; i >= 0; i--) {
        const r = aRows[i];
        const logDate = presNormalizeDateYMD_(r[1]);
        const logUser = String(r[2] || '').trim();
        const isSelf = logUser.toLowerCase() === cleanUser.toLowerCase();

        if (!canViewAllLogs && !isSelf) continue;

        const uMeta = contextInfo.usersMetaMap[logUser.toLowerCase()] || { workType: 'REGULER', jabatan: '-' };
        const prjId = String(r[4]).trim() || 'PRJ-OFFICE';
        const prjObj = contextInfo.projectsMap[prjId];
        const resolvedPrjName = prjObj
          ? prjObj.name
          : (prjId === 'PRJ-OFFICE' ? 'Kantor Pusat (PRJ-OFFICE)' : prjId);

        const cleanInTime = presNormalizeTimeHMS_(r[6]);
        const cleanOutTime = presNormalizeTimeHMS_(r[11]);

        const item = {
          logId: String(r[0]).trim(),
          date: logDate,
          username: logUser,
          fullName: String(r[3]).trim(),
          workType: uMeta.workType,
          jabatan: uMeta.jabatan,
          projectId: prjId,
          projectName: resolvedPrjName,
          shiftId: String(r[5]).trim(),
          clockIn: cleanInTime,
          inLat: Number(r[7]) || 0,
          inLng: Number(r[8]) || 0,
          inDistM: Number(r[9]) || 0,
          inPhotoUrl: String(r[10]).trim(),
          clockOut: cleanOutTime,
          outLat: Number(r[12]) || 0,
          outLng: Number(r[13]) || 0,
          outDistM: Number(r[14]) || 0,
          outPhotoUrl: String(r[15]).trim(),
          lateMin: Number(r[16]) || 0,
          overtimeMin: Number(r[17]) || 0,
          status: String(r[18]).trim(),
          notes: String(r[19]).trim()
        };

        if (isSelf) {
          if (logDate === todayStr) {
            todayMyLogsList.push(item);
          } else if (logDate === yesterdayStr) {
            if (item.clockOut && !yesterdayClosedLog) {
              yesterdayClosedLog = item;
            } else if (item.clockIn && !item.clockOut && !yesterdayOpenLog) {
              yesterdayOpenLog = item;
            }
          }
        }

        const inDateRange = !rangeStartDate || !logDate || logDate >= rangeStartDate;
        if (inDateRange && allLogs.length < maxReadAtt) {
          allLogs.push(item);
        }
      }
    }

    // Evaluasi tombol khusus Absen Pulang Shift Kemarin (H-1):
    // HANYA muncul jika jadwal kemarin adalah shift lewat hari (isOvernight: Shift 3 / Malam).
    // Tetap muncul baik sudah absen masuk kemarin maupun belum ada attendance log kemarin.
    let pendingCrossDayLog = null;
    let pendingCrossDayShift = null;
    const nowMin = parseTimeToMinutes_(getTimeHMSWIB_().substring(0, 5));

    const refYesterdayLog = yesterdayClosedLog || yesterdayOpenLog;
    let yShiftObj = null;
    if (refYesterdayLog) {
      yShiftObj = (contextInfo.yesterdayShift && contextInfo.yesterdayShift.id === refYesterdayLog.shiftId)
        ? contextInfo.yesterdayShift
        : (contextInfo.shiftsMap[refYesterdayLog.shiftId] || contextInfo.yesterdayShift || null);
    } else if (contextInfo.yesterdayShift && contextInfo.yesterdayShift.id !== 'OFF') {
      yShiftObj = contextInfo.yesterdayShift;
    }

    if (yShiftObj && yShiftObj.id !== 'OFF') {
      const yWin = evaluateServerAttendanceWindow_(yShiftObj, nowMin, true);
      if (yWin.isOvernight) {
        pendingCrossDayShift = Object.assign({ lateToleranceMin: 0 }, yShiftObj);
        if (yesterdayClosedLog) {
          pendingCrossDayLog = Object.assign({ isAlreadyClockedOut: true }, yesterdayClosedLog);
        } else if (yesterdayOpenLog) {
          pendingCrossDayLog = Object.assign({ isAlreadyClockedOut: false }, yesterdayOpenLog);
        } else {
          pendingCrossDayLog = {
            logId: '',
            date: yesterdayStr,
            username: cleanUser,
            shiftId: yShiftObj.id,
            clockIn: '',
            clockOut: '',
            isMissingClockIn: true,
            isAlreadyClockedOut: false
          };
        }
      }
    }

    // Kartu utama hari ini tetap murni menampilkan jadwal & log hari ini
    let todayMyLog = null;
    if (todayMyLogsList.length > 0) {
      const openToday = todayMyLogsList.find(x => x.clockIn && !x.clockOut);
      if (openToday) {
        todayMyLog = openToday;
      } else {
        const sameShiftToday = todayMyLogsList.find(x => x.shiftId === contextInfo.activeShiftId);
        if (sameShiftToday) {
          todayMyLog = sameShiftToday;
        }
      }
    }

    // TAIL-READ O(1) untuk Overtime_Logs (150 baris untuk karyawan, 500 baris untuk Admin/HRD/Owner)
    const overtimeList = [];
    const lastOtRow = shOt.getLastRow();
    if (lastOtRow >= 2) {
      const maxReadOt = canViewAllLogs ? 500 : 150;
      const otCount = Math.min(lastOtRow - 1, maxReadOt);
      const startOtRow = lastOtRow - otCount + 1;
      const oRows = shOt.getRange(startOtRow, 1, otCount, HEADERS_OVERTIME_LOGS.length).getValues();

      for (let j = oRows.length - 1; j >= 0; j--) {
        const r = oRows[j];
        const otUser = String(r[2] || '').trim();
        if (canViewAllLogs || otUser.toLowerCase() === cleanUser.toLowerCase()) {
          const otPrjId = String(r[4]).trim() || 'PRJ-OFFICE';
          const otPrjObj = contextInfo.projectsMap[otPrjId];
          const otPrjName = otPrjObj
            ? otPrjObj.name
            : (otPrjId === 'PRJ-OFFICE' ? 'Kantor Pusat (PRJ-OFFICE)' : otPrjId);
          const otMeta = contextInfo.usersMetaMap[otUser.toLowerCase()] || { workType: 'REGULER', jabatan: '-' };

          const otDateClean = presNormalizeDateYMD_(r[1]);
          const otStatusUpper = String(r[10] || '').trim().toUpperCase();
          const currentMonthPrefix = todayStr.slice(0, 7);
          if (rangeStartDate && otDateClean && otDateClean < rangeStartDate && otStatusUpper !== 'PENDING' && otDateClean.slice(0, 7) !== currentMonthPrefix) continue;
          overtimeList.push({
            otId: String(r[0]).trim(),
            date: otDateClean,
            username: otUser,
            fullName: String(r[3]).trim(),
            workType: otMeta.workType,
            jabatan: otMeta.jabatan,
            projectId: otPrjId,
            projectName: otPrjName,
            startTime: presNormalizeTimeHM_(r[5], ''),
            endTime: presNormalizeTimeHM_(r[6], ''),
            durationMin: Number(r[7]) || 0,
            reason: String(r[8]).trim(),
            proofUrl: String(r[9]).trim(),
            status: String(r[10]).trim(),
            approvedBy: String(r[11]).trim()
          });
          if (overtimeList.length >= maxReadOt) break;
        }
      }
    }

    const responseObj = {
      success: true,
      todayDate: todayStr,
      activeRangeDays: rawDays,
      rangeStartDate: rangeStartDate,
      rangeEndDate: todayStr,
      userWorkType: contextInfo.userProfile ? contextInfo.userProfile.workType : 'REGULER',
      userProjectId: contextInfo.userProfile ? contextInfo.userProfile.projectId : 'PRJ-OFFICE',
      rosterValidFrom: contextInfo.userProfile ? contextInfo.userProfile.rosterValidFrom : '',
      rosterValidTo: contextInfo.userProfile ? contextInfo.userProfile.rosterValidTo : '',
      isRosterExpired: contextInfo.isRosterExpired,
      isCrossDaySession: Boolean(pendingCrossDayLog),
      scheduleSource: contextInfo.scheduleSource,
      officeWorkRules: contextInfo.officeWorkRules,
      weeklySchedule: weeklySchedule,
      activeShiftId: contextInfo.activeShiftId,
      activeShift: contextInfo.activeShift,
      assignedProject: contextInfo.assignedProject,
      allProjects: contextInfo.allProjects,
      todayMyLog: todayMyLog,
      pendingCrossDayLog: pendingCrossDayLog,
      pendingCrossDayShift: pendingCrossDayShift,
      attendanceLogs: allLogs,
      overtimeLogs: overtimeList
    };

    const finalResp = (upperRole === 'CLIENT_SITE')
      ? filterPresensiForClientSite_(responseObj, contextInfo.userProfile ? contextInfo.userProfile.projectId : '')
      : responseObj;

    if (typeof putChunkedManajemenCache_ === 'function') {
      putChunkedManajemenCache_(dashCacheKey, finalResp, 45);
    }

    return finalResp;
  } catch (err) {
    return { success: false, message: 'Gagal memuat data presensi: ' + err.toString() };
  }
}

// ================================================================================
// PROSES SUBMIT ABSENSI GPS MULTI-TITIK (CROSS-DAY H-1 & MULTI-SHIFT SUPPORT)
// ================================================================================

function submitGpsAttendance(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const username = String(payload.username || '').trim();
    const actionType = String(payload.actionType || 'IN').toUpperCase();
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    const photoBase64 = String(payload.photoBase64 || '');
    const notes = String(payload.notes || '').trim();

    if (!companyId || !username) {
      return { success: false, message: 'Sesi pengguna tidak valid.' };
    }
    if (isNaN(lat) || isNaN(lng)) {
      return { success: false, message: 'Koordinat GPS tidak terbaca. Pastikan izin lokasi aktif.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbPresensiId = String(regFound.data[7] || '').trim();

    const ctx = resolveUserTodayShift_(dbManajemenId, username, companyId);
    const userFullName = ctx.userProfile ? ctx.userProfile.fullName : username;
    const project = ctx.assignedProject;

    if (!project) {
      return { success: false, message: 'Lokasi tugas Anda belum dikonfigurasi oleh HRD/Admin.' };
    }

    if (project.isUnconfiguredOffice || !Array.isArray(project.geofencePoints) || project.geofencePoints.length === 0) {
      const locTitle = project.id === 'PRJ-OFFICE' ? 'Kantor Pusat (PRJ-OFFICE)' : project.name;
      return {
        success: false,
        message: 'Titik koordinat GPS untuk ' + locTitle + ' belum diatur. Hubungi Admin/HRD untuk menyimpan koordinat lokasi di menu Manajemen.'
      };
    }

    // Validasi Radius Geofence
    let minDistance = Infinity;
    let matchedPoint = null;
    let nearestPoint = project.geofencePoints[0];

    project.geofencePoints.forEach(pt => {
      const dist = haversineMeters_(lat, lng, pt.lat, pt.lng);
      if (dist < minDistance) {
        minDistance = dist;
        nearestPoint = pt;
      }
      if (dist <= (Number(pt.radius) || 120) && !matchedPoint) {
        matchedPoint = pt;
      }
    });

    if (!matchedPoint) {
      const areaPrefix = project.id === 'PRJ-OFFICE' ? 'Kantor Pusat' : project.name;
      return {
        success: false,
        message: 'Posisi Anda berada di luar radius geofence ' + areaPrefix + '! Jarak terdekat ke "' + nearestPoint.label + '" adalah ' + minDistance + 'm (maksimal ' + nearestPoint.radius + 'm).'
      };
    }

    const ssPresensi = SpreadsheetApp.openById(dbPresensiId);
    const shAtt = ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', HEADERS_ATTENDANCE_LOGS, '#0369a1');

    const todayStr = getTodayYMDWIB_();
    const yesterdayStr = getYesterdayYMDWIB_();
    const nowTimeStr = getTimeHMSWIB_();
    const nowMinutes = parseTimeToMinutes_(nowTimeStr.substring(0, 5));

    // Tail-Read O(1): baca maksimal 350 baris terakhir untuk menemukan sesi kemarin (H-1) & hari ini
    const lastRow = shAtt.getLastRow();
    const todayCandidateRows = [];
    let yesterdayOpenCandidate = null;
    let yesterdayClosedCandidate = null;

    if (lastRow >= 2) {
      const tailCount = Math.min(lastRow - 1, 350);
      const startReadRow = lastRow - tailCount + 1;
      const rows = shAtt.getRange(startReadRow, 1, tailCount, HEADERS_ATTENDANCE_LOGS.length).getValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        const rDate = presNormalizeDateYMD_(rows[i][1]);
        const rUser = String(rows[i][2]).trim().toLowerCase();
        if (rUser !== username.toLowerCase()) continue;

        const rIn = presNormalizeTimeHMS_(rows[i][6]);
        const rOut = presNormalizeTimeHMS_(rows[i][11]);

        if (rDate === todayStr) {
          todayCandidateRows.push({
            rowIndex: startReadRow + i,
            data: rows[i],
            shiftId: String(rows[i][5]).trim(),
            clockIn: rIn,
            clockOut: rOut
          });
        } else if (rDate === yesterdayStr) {
          if (rOut && !yesterdayClosedCandidate) {
            yesterdayClosedCandidate = {
              rowIndex: startReadRow + i,
              data: rows[i],
              shiftId: String(rows[i][5]).trim(),
              clockIn: rIn,
              clockOut: rOut
            };
          } else if (rIn && !rOut && !yesterdayOpenCandidate) {
            yesterdayOpenCandidate = {
              rowIndex: startReadRow + i,
              data: rows[i],
              shiftId: String(rows[i][5]).trim(),
              clockIn: rIn,
              clockOut: rOut
            };
          }
        }
      }
    }

    if (actionType === 'IN') {
      const isOffDay = (ctx.activeShiftId === 'OFF');
      const winEval = evaluateServerAttendanceWindow_(ctx.activeShift, nowMinutes, false);

      // 1. Validasi Jendela Waktu Absen Masuk (kecuali hari OFF / Libur: tetap dibuka agar tercatat)
      if (!isOffDay && (winEval.adjNow < winEval.inOpenMin || winEval.adjNow > winEval.inCloseMin)) {
        return {
          success: false,
          message: 'Absen Masuk hanya dibuka pada pukul ' + winEval.inOpenLabel + ' - ' + winEval.inCloseLabel + ' WIB.'
        };
      }

      // 2. Cek apakah sudah ada Absen Masuk hari ini untuk SHIFT YANG SAMA (atau masih ada sesi terbuka hari ini)
      const activeTodayOpen = todayCandidateRows.find(x => x.clockIn && !x.clockOut);
      if (activeTodayOpen) {
        return {
          success: false,
          message: 'Anda sudah melakukan Absen Masuk hari ini pada pukul ' + activeTodayOpen.clockIn + ' WIB dan belum Absen Pulang.'
        };
      }

      const duplicateSameShift = todayCandidateRows.find(x => x.shiftId === ctx.activeShiftId && x.clockIn);
      if (duplicateSameShift) {
        return {
          success: false,
          message: 'Anda sudah tercatat hadir pada jadwal ' + ctx.activeShiftId + ' hari ini (Masuk: ' + duplicateSameShift.clockIn + ' WIB).'
        };
      }

      const siteSubFolderIn = 'Sites/' + String(project.id || 'PRJ-OFFICE').replace(/[^a-zA-Z0-9_-]/g, '') + '/Foto_Absensi/' + String(todayStr || '').slice(0, 7);
      const photoUrl = saveBase64ToCompanyStorage_(
        storageFolderId,
        siteSubFolderIn,
        'IN_' + username + '_' + todayStr + '_' + ctx.activeShiftId,
        photoBase64,
        companyId
      );

      const isShifterPending = !isOffDay && (ctx.userProfile && ctx.userProfile.workType === 'SHIFTER' && ctx.scheduleSource !== 'DAILY_SCHEDULE');
      const toleranceMin = Number(ctx.activeShift.lateToleranceMin) || 0;
      const rawDiffMin = winEval.adjNow - winEval.sStart;
      const lateMin = (isOffDay || isShifterPending) ? 0 : (rawDiffMin > toleranceMin ? rawDiffMin : 0);
      const statusLabel = isOffDay
        ? 'ABSEN_OFF'
        : (isShifterPending ? 'PENDING_SHIFT' : (lateMin > 0 ? 'TERLAMBAT' : 'HADIR'));
      const logId = 'ATT-' + todayStr.replace(/-/g, '') + '-' + String(lastRow).padStart(4, '0');
      const baseNote = notes || ('Titik: ' + matchedPoint.label);
      const inNotes = isOffDay
        ? ('[ABSEN_OFF] Absen pada Hari OFF / Libur | ' + baseNote)
        : (isShifterPending
          ? ('[PENDING_SHIFT] Menunggu Penyesuaian Shift oleh PIC/HRD | ' + baseNote)
          : (lateMin > 0 ? ('Terlambat (' + lateMin + ' mnt) | ' + baseNote) : baseNote));

      const newRow = [
        logId, todayStr, username, userFullName, project.id, ctx.activeShiftId,
        nowTimeStr, lat, lng, minDistance, photoUrl,
        '', '', '', '', '',
        lateMin, 0, statusLabel,
        inNotes
      ];
      shAtt.appendRow(newRow);

      // Paksa format teks pada kolom DATE & CLOCK_IN agar tidak berubah menjadi Sat Dec 30 1899
      const insertedRow = shAtt.getLastRow();
      shAtt.getRange(insertedRow, 2).setNumberFormat('@STRING@').setValue(todayStr);
      shAtt.getRange(insertedRow, 7).setNumberFormat('@STRING@').setValue(nowTimeStr);

      invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);

      return {
        success: true,
        photoUrl: photoUrl,
        message: 'Absen Masuk (' + (isOffDay ? 'Hari OFF / Libur' : ctx.activeShift.name) + ') berhasil di "' + matchedPoint.label + '" (' + minDistance + 'm).' + (isOffDay ? ' Tercatat sebagai ABSEN_OFF.' : (lateMin > 0 ? ' Terlambat ' + lateMin + ' menit.' : ' Tepat waktu!'))
      };
    } else if (actionType === 'OUT_CROSSDAY') {
      const targetCrossCandidate = yesterdayOpenCandidate || yesterdayClosedCandidate;
      const isUpdateCrossOut = Boolean(!yesterdayOpenCandidate && yesterdayClosedCandidate);

      let targetShiftObj = null;
      if (targetCrossCandidate) {
        targetShiftObj = (ctx.yesterdayShift && ctx.yesterdayShift.id === targetCrossCandidate.shiftId)
          ? ctx.yesterdayShift
          : (ctx.shiftsMap[targetCrossCandidate.shiftId] || ctx.yesterdayShift || ctx.activeShift);
      } else {
        targetShiftObj = ctx.yesterdayShift;
      }

      if (!targetShiftObj || targetShiftObj.id === 'OFF') {
        return { success: false, message: 'Tidak ditemukan jadwal shift lintas hari kemarin.' };
      }

      const winEval = evaluateServerAttendanceWindow_(targetShiftObj, nowMinutes, true);
      if (!winEval.isOvernight) {
        return { success: false, message: 'Jadwal kemarin bukan merupakan shift lintas hari.' };
      }
      if (winEval.adjNow < winEval.outOpenMin) {
        return {
          success: false,
          message: 'Absen Pulang shift kemarin baru dapat dilakukan mulai pukul ' + winEval.outOpenLabel + ' WIB.'
        };
      }

      // Batas akhir update pulang H-1: min(outCloseMin, jendela masuk shift hari ini) agar tidak tabrakan shift berikutnya
      let effectiveCrossCloseMin = winEval.outCloseMin;
      if (ctx.activeShift && ctx.activeShift.id !== 'OFF') {
        const todayStartMin = parseTimeToMinutes_(ctx.activeShift.start || '08:00');
        const todaySpareMin = Math.max(1, Number(ctx.activeShift.spareHours) || 2) * 60;
        const todayInOpenNextDay = (todayStartMin - todaySpareMin) + 1440;
        if (todayInOpenNextDay > winEval.outOpenMin && todayInOpenNextDay < effectiveCrossCloseMin) {
          effectiveCrossCloseMin = todayInOpenNextDay;
        }
      }
      if (isUpdateCrossOut && winEval.adjNow > effectiveCrossCloseMin) {
        return {
          success: false,
          message: 'Batas waktu pembaruan Absen Pulang shift kemarin telah berakhir (pukul ' + formatMinutesToHM_(effectiveCrossCloseMin) + ' WIB).'
        };
      }

      const photoUrl = saveBase64ToCompanyStorage_(
        storageFolderId,
        'Sites/' + String((typeof project !== 'undefined' && project && project.id) ? project.id : 'UMUM').replace(/[^a-zA-Z0-9_-]/g, '') + '/Foto_Absensi/' + String(todayStr || '').slice(0, 7),
        'OUT_' + username + '_' + yesterdayStr + '_' + targetShiftObj.id,
        photoBase64,
        companyId
      );

      const overtimeMin = Math.max(0, winEval.adjNow - winEval.sEnd);
      const earlyOutMin = winEval.isEarlyOut ? winEval.earlyOutMin : 0;

      if (targetCrossCandidate) {
        const prevLateMin = Number(targetCrossCandidate.data[16]) || 0;
        let updatedStatus = prevLateMin > 0 ? 'TERLAMBAT' : 'HADIR';
        if (earlyOutMin > 0) {
          updatedStatus = prevLateMin > 0 ? 'TERLAMBAT & PULANG AWAL' : 'PULANG LEBIH AWAL';
        }

        const rawPrevNotes = String(targetCrossCandidate.data[19] || '').trim();
        const baseInNotes = rawPrevNotes.split(' | Pulang')[0].trim();
        const outNoteTag = earlyOutMin > 0
          ? 'Pulang Lebih Awal (' + earlyOutMin + ' mnt)' + (notes ? ': ' + notes : '')
          : (notes ? 'Pulang: ' + notes : 'Pulang: ' + matchedPoint.label);
        const combinedNotes = baseInNotes ? (baseInNotes + ' | ' + outNoteTag) : outNoteTag;

        shAtt.getRange(targetCrossCandidate.rowIndex, 12).setNumberFormat('@STRING@');
        shAtt.getRange(targetCrossCandidate.rowIndex, 12, 1, 5).setValues([[
          nowTimeStr, lat, lng, minDistance, photoUrl
        ]]);
        shAtt.getRange(targetCrossCandidate.rowIndex, 18, 1, 3).setValues([[
          overtimeMin, updatedStatus, combinedNotes
        ]]);

        invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);

        const detailSuffix = earlyOutMin > 0
          ? ' Status: Pulang Lebih Awal (' + earlyOutMin + ' menit).'
          : (overtimeMin > 0 ? ' Lembur terdeteksi ' + overtimeMin + ' menit.' : '');
        const crossPrefix = isUpdateCrossOut
          ? 'Pembaruan Absen Pulang (menimpa jam pulang terakhir) Shift Kemarin ' + yesterdayStr
          : 'Absen Pulang (Sesi Shift Kemarin ' + yesterdayStr + ')';

        return {
          success: true,
          photoUrl: photoUrl,
          message: crossPrefix + ' berhasil di "' + matchedPoint.label + '" (' + minDistance + 'm).' + detailSuffix
        };
      } else {
        // Karyawan lupa Absen Masuk kemarin -> buat baris catatan baru di tanggal kemarin (H-1)
        const logId = 'ATT-' + yesterdayStr.replace(/-/g, '') + '-' + String(lastRow).padStart(4, '0');
        const statusLabel = earlyOutMin > 0 ? 'PULANG AWAL (TANPA MASUK)' : 'PULANG (TANPA MASUK)';
        const outNote = 'Tidak Absen Masuk | Pulang Shift Kemarin' +
          (earlyOutMin > 0 ? ' (Pulang Lebih Awal ' + earlyOutMin + ' mnt)' : '') +
          (notes ? ': ' + notes : ' | Titik: ' + matchedPoint.label);

        const newRow = [
          logId, yesterdayStr, username, userFullName, project.id, targetShiftObj.id,
          '', '', '', '', '',
          nowTimeStr, lat, lng, minDistance, photoUrl,
          0, overtimeMin, statusLabel, outNote
        ];
        shAtt.appendRow(newRow);

        const insertedRow = shAtt.getLastRow();
        shAtt.getRange(insertedRow, 2).setNumberFormat('@STRING@').setValue(yesterdayStr);
        shAtt.getRange(insertedRow, 12).setNumberFormat('@STRING@').setValue(nowTimeStr);

        invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);

        return {
          success: true,
          photoUrl: photoUrl,
          message: 'Absen Pulang Shift Kemarin (' + yesterdayStr + ') tercatat tanpa Clock-In di "' + matchedPoint.label + '" (' + minDistance + 'm).'
        };
      }
    } else {
      // ACTION TYPE: OUT (Hanya untuk sesi shift hari ini)
      let targetCandidate = null;
      let targetShiftObj = ctx.activeShift;

      const openToday = todayCandidateRows.find(x => x.clockIn && !x.clockOut);
      if (openToday) {
        targetCandidate = openToday;
        targetShiftObj = ctx.shiftsMap[openToday.shiftId] || ctx.activeShift;
      } else if (todayCandidateRows.length > 0) {
        const sameShiftClosed = todayCandidateRows.find(x => x.shiftId === ctx.activeShiftId && x.clockIn);
        if (sameShiftClosed) {
          targetCandidate = sameShiftClosed;
          targetShiftObj = ctx.shiftsMap[sameShiftClosed.shiftId] || ctx.activeShift;
        }
      }

      if (!targetCandidate || !targetCandidate.clockIn) {
        return { success: false, message: 'Anda belum melakukan Absen Masuk untuk sesi shift aktif hari ini.' };
      }

      const isOutOffDay = (targetCandidate.shiftId === 'OFF') || (String(targetCandidate.data[18] || '').toUpperCase() === 'ABSEN_OFF');
      const winEval = evaluateServerAttendanceWindow_(targetShiftObj, nowMinutes, false);

      // Validasi Jendela Waktu Absen Pulang:
      // Setelah Absen Masuk, karyawan dapat Absen Pulang & memperbarui (menimpa) jam pulang terbaru hingga ganti hari (23:59 WIB).
      if (!isOutOffDay && !targetCandidate.clockOut && winEval.adjNow < winEval.outOpenMin) {
        return {
          success: false,
          message: 'Absen Pulang baru dibuka mulai pukul ' + winEval.outOpenLabel + ' WIB (dapat diperbarui hingga 23:59 WIB).'
        };
      }

      const isUpdateOut = Boolean(targetCandidate.clockOut);
      const logDateRef = presNormalizeDateYMD_(targetCandidate.data[1]) || todayStr;
      const photoUrl = saveBase64ToCompanyStorage_(
        storageFolderId,
        'Sites/' + String((typeof project !== 'undefined' && project && project.id) ? project.id : 'UMUM').replace(/[^a-zA-Z0-9_-]/g, '') + '/Foto_Absensi/' + String(todayStr || '').slice(0, 7),
        'OUT_' + username + '_' + logDateRef + '_' + targetCandidate.shiftId,
        photoBase64,
        companyId
      );

      const overtimeMin = isOutOffDay ? 0 : Math.max(0, winEval.adjNow - winEval.sEnd);
      const earlyOutMin = isOutOffDay ? 0 : (winEval.isEarlyOut ? winEval.earlyOutMin : 0);
      const prevLateMin = Number(targetCandidate.data[16]) || 0;

      let updatedStatus = isOutOffDay ? 'ABSEN_OFF' : (prevLateMin > 0 ? 'TERLAMBAT' : 'HADIR');
      if (!isOutOffDay && earlyOutMin > 0) {
        updatedStatus = prevLateMin > 0 ? 'TERLAMBAT & PULANG AWAL' : 'PULANG LEBIH AWAL';
      }

      const rawPrevNotes = String(targetCandidate.data[19] || '').trim();
      const baseInNotes = rawPrevNotes.split(' | Pulang')[0].trim();
      const outNoteTag = earlyOutMin > 0
        ? 'Pulang Lebih Awal (' + earlyOutMin + ' mnt)' + (notes ? ': ' + notes : '')
        : (notes ? 'Pulang: ' + notes : 'Pulang: ' + matchedPoint.label);
      const combinedNotes = baseInNotes ? (baseInNotes + ' | ' + outNoteTag) : outNoteTag;

      shAtt.getRange(targetCandidate.rowIndex, 12).setNumberFormat('@STRING@');
      shAtt.getRange(targetCandidate.rowIndex, 12, 1, 5).setValues([[
        nowTimeStr, lat, lng, minDistance, photoUrl
      ]]);
      shAtt.getRange(targetCandidate.rowIndex, 18, 1, 3).setValues([[
        overtimeMin, updatedStatus, combinedNotes
      ]]);

      invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);

      const actionPrefix = isUpdateOut ? 'Pembaruan Absen Pulang berhasil (menimpa jam pulang terakhir)' : 'Absen Pulang berhasil';
      const detailSuffix = earlyOutMin > 0
        ? ' Status: Pulang Lebih Awal (' + earlyOutMin + ' menit).'
        : (overtimeMin > 0 ? ' Lembur terdeteksi ' + overtimeMin + ' menit.' : '');

      return {
        success: true,
        photoUrl: photoUrl,
        message: actionPrefix + ' di "' + matchedPoint.label + '" (' + minDistance + 'm).' + detailSuffix
      };
    }
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan presensi: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// PENGAJUAN & PERSETUJUAN LEMBUR (OVERTIME_LOGS)
// ================================================================================

function submitOvertimeRequest(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const companyId = String(payload.companyId || '').trim();
    const username = String(payload.username || '').trim();
    const fullName = String(payload.fullName || username).trim();
    const projectId = String(payload.projectId || 'PRJ-OFFICE').trim();
    const dateStr = presNormalizeDateYMD_(payload.date) || getTodayYMDWIB_();
    const startTime = presNormalizeTimeHM_(payload.startTime, '');
    const endTime = presNormalizeTimeHM_(payload.endTime, '');
    const reason = String(payload.reason || '').trim();
    const proofBase64 = String(payload.proofBase64 || '');

    if (!startTime || !endTime || !reason) {
      return { success: false, message: 'Jam mulai, jam selesai, dan alasan lembur wajib diisi.' };
    }

    const startMin = parseTimeToMinutes_(startTime);
    let endMin = parseTimeToMinutes_(endTime);
    if (endMin <= startMin) endMin += 24 * 60;
    const durationMin = endMin - startMin;

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan.' };
    }

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbPresensiId = String(regFound.data[7] || '').trim();
    const ssPresensi = SpreadsheetApp.openById(dbPresensiId);
    const shOt = ensureSheetWithHeaders_(ssPresensi, 'Overtime_Logs', HEADERS_OVERTIME_LOGS, '#0369a1');

    const proofUrl = saveBase64ToCompanyStorage_(
      storageFolderId,
      'Sites/' + String(projectId || 'PRJ-OFFICE').replace(/[^a-zA-Z0-9_-]/g, '') + '/Bukti_Lembur/' + String(dateStr || '').slice(0, 7),
      'OT_' + username + '_' + dateStr,
      proofBase64,
      companyId
    );

    const otId = 'OT-' + dateStr.replace(/-/g, '') + '-' + String(shOt.getLastRow()).padStart(3, '0');
    shOt.appendRow([
      otId, dateStr, username, fullName, projectId,
      startTime, endTime, durationMin, reason, proofUrl, 'PENDING', ''
    ]);

    const insertedOtRow = shOt.getLastRow();
    shOt.getRange(insertedOtRow, 2).setNumberFormat('@STRING@').setValue(dateStr);
    shOt.getRange(insertedOtRow, 6, 1, 2).setNumberFormat('@STRING@').setValues([[startTime, endTime]]);

    invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);

    return {
      success: true,
      message: 'Pengajuan lembur (' + durationMin + ' menit) berhasil dikirim dan menunggu persetujuan.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal mengajukan lembur: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function updateOvertimeApproval(companyId, otId, decision, approverName) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const ssPresensi = SpreadsheetApp.openById(String(regFound.data[7]).trim());
    const shOt = ensureSheetWithHeaders_(ssPresensi, 'Overtime_Logs', HEADERS_OVERTIME_LOGS, '#0369a1');
    const lastRow = shOt.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data lembur kosong.' };

    const cleanOtId = String(otId).trim();

    // Tail-Read O(1): cek 500 baris terakhir terlebih dahulu
    const tailCount = Math.min(lastRow - 1, 500);
    const startTailRow = lastRow - tailCount + 1;
    const tailRows = shOt.getRange(startTailRow, 1, tailCount, HEADERS_OVERTIME_LOGS.length).getValues();
    for (let i = tailRows.length - 1; i >= 0; i--) {
      if (String(tailRows[i][0]).trim() === cleanOtId) {
        shOt.getRange(startTailRow + i, 11, 1, 2).setValues([[decision, approverName]]);
        invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);
        return { success: true, message: 'Status lembur ' + otId + ' diubah menjadi ' + decision + '.' };
      }
    }

    // Fallback hanya jika ID lembur berada di baris lama di atas 500 baris terakhir
    if (startTailRow > 2) {
      const olderCount = startTailRow - 2;
      const olderRows = shOt.getRange(2, 1, olderCount, HEADERS_OVERTIME_LOGS.length).getValues();
      for (let i = olderRows.length - 1; i >= 0; i--) {
        if (String(olderRows[i][0]).trim() === cleanOtId) {
          shOt.getRange(i + 2, 11, 1, 2).setValues([[decision, approverName]]);
          invalidateAllTenantCaches_(companyId, ['presensi', 'keuangan']);
          return { success: true, message: 'Status lembur ' + otId + ' diubah menjadi ' + decision + '.' };
        }
      }
    }

    return { success: false, message: 'ID Lembur tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// FITUR PIC SITE: KOREKSI ABSEN MANUAL (NON-SISTEM) & TUKAR / SWITCH SHIFT
// ================================================================================
const HEADERS_SHIFT_CHANGE_LOGS = [
  'REQ_ID', 'DATE', 'PROJECT_ID', 'REQUESTER_USER', 'REQUESTER_NAME',
  'FROM_SHIFT', 'TO_SHIFT', 'REPLACE_USER', 'REPLACE_NAME', 'REASON',
  'TYPE', 'STATUS', 'DECIDED_BY', 'DECISION_NOTE', 'CREATED_AT'
];

function applyDailyShiftOverride_(dbManajemenId, dateYmd, username, shiftId, noteStr, optProjectId, optFullName) {
  try {
    if (!dbManajemenId || !dateYmd || !username || !shiftId) return false;
    const ssMgmt = SpreadsheetApp.openById(dbManajemenId);
    const sh = ssMgmt.getSheetByName('Shifter_Daily_Schedules');
    if (!sh) return false;

    const cleanShiftId = String(shiftId || '').trim() || 'OFF';
    const isOff = cleanShiftId.toUpperCase() === 'OFF';
    let shiftName = isOff ? 'OFF / Libur' : cleanShiftId;
    let jamMasuk = '';
    let jamPulang = '';
    let spareHours = 0;

    if (!isOff) {
      const shShifts = ssMgmt.getSheetByName('Master_Shifts');
      if (shShifts && shShifts.getLastRow() >= 2) {
        const sRows = shShifts.getRange(2, 1, shShifts.getLastRow() - 1, Math.min(shShifts.getLastColumn(), 8)).getValues();
        for (let s = 0; s < sRows.length; s++) {
          if (String(sRows[s][0] || '').trim().toUpperCase() === cleanShiftId.toUpperCase()) {
            shiftName = String(sRows[s][1] || cleanShiftId).trim();
            jamMasuk = presNormalizeTimeHM_(sRows[s][2], '08:00');
            jamPulang = presNormalizeTimeHM_(sRows[s][3], '17:00');
            spareHours = Number(sRows[s][4]) || 0;
            break;
          }
        }
      }
    }

    const nowStr = getNowWIB_();
    const monthKey = dateYmd.slice(0, 7);
    const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const p = dateYmd.split('-');
    const dayName = p.length === 3 ? dayNames[new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()] : '';
    const targetUser = String(username).trim().toLowerCase();

    const lastRow = sh.getLastRow();
    if (lastRow >= 2) {
      const vals = sh.getRange(2, 1, lastRow - 1, 13).getValues();
      for (let i = 0; i < vals.length; i++) {
        const d = presNormalizeDateYMD_(vals[i][2]);
        const u = String(vals[i][5] || '').trim().toLowerCase();
        if (d === dateYmd && u === targetUser) {
          sh.getRange(i + 2, 8, 1, 6).setValues([[
            cleanShiftId, shiftName, jamMasuk, jamPulang, spareHours, nowStr
          ]]);
          return true;
        }
      }
    }

    const schedId = 'SCH-' + dateYmd.replace(/-/g, '') + '-' + targetUser.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    sh.appendRow([
      schedId, monthKey, dateYmd, dayName, String(optProjectId || '').trim(),
      String(username).trim(), String(optFullName || username).trim(),
      cleanShiftId, shiftName, jamMasuk, jamPulang, spareHours, nowStr
    ]);
    const nr = sh.getLastRow();
    sh.getRange(nr, 2).setNumberFormat('@STRING@').setValue(monthKey);
    sh.getRange(nr, 3).setNumberFormat('@STRING@').setValue(dateYmd);
    return true;
  } catch (e) {
    Logger.log('applyDailyShiftOverride_ warning: ' + e);
    return false;
  }
}


function presTimeToMinSimple_(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function recalculateAttendanceFromShift_(dbManajemenId, ssPres, dateYmd, username, shiftId, optAuditTag) {
  try {
    if (!dbManajemenId || !ssPres || !dateYmd || !username || !shiftId) return null;
    const cleanShiftId = String(shiftId || '').trim();
    if (!cleanShiftId || cleanShiftId.toUpperCase() === 'OFF') return null;

    const ssMgmt = SpreadsheetApp.openById(dbManajemenId);
    const shShifts = ssMgmt.getSheetByName('Master_Shifts');
    if (!shShifts || shShifts.getLastRow() < 2) return null;
    let startStr = '', endStr = '';
    const sRows = shShifts.getRange(2, 1, shShifts.getLastRow() - 1, Math.min(shShifts.getLastColumn(), 8)).getValues();
    for (let s = 0; s < sRows.length; s++) {
      if (String(sRows[s][0] || '').trim().toUpperCase() === cleanShiftId.toUpperCase()) {
        startStr = presNormalizeTimeHM_(sRows[s][2], '08:00');
        endStr = presNormalizeTimeHM_(sRows[s][3], '17:00');
        break;
      }
    }
    const startMin = presTimeToMinSimple_(startStr);
    let endMin = presTimeToMinSimple_(endStr);
    if (startMin === null || endMin === null) return null;
    const isOvernight = endMin <= startMin;
    if (isOvernight) endMin += 1440;

    const shAtt = ssPres.getSheetByName('Attendance_Logs');
    if (!shAtt || shAtt.getLastRow() < 2) return null;
    const targetUser = String(username).trim().toLowerCase();
    const attRows = shAtt.getRange(2, 1, shAtt.getLastRow() - 1, HEADERS_ATTENDANCE_LOGS.length).getValues();
    let rowIdx = -1;
    let cur = null;
    for (let i = attRows.length - 1; i >= 0; i--) {
      if (presNormalizeDateYMD_(attRows[i][1]) === dateYmd && String(attRows[i][2] || '').trim().toLowerCase() === targetUser) {
        rowIdx = i + 2;
        cur = attRows[i];
        break;
      }
    }
    if (rowIdx < 2 || !cur) return null;

    const curStatus = String(cur[18] || '').trim().toUpperCase();
    if (['SAKIT', 'IZIN', 'CUTI', 'ALPA'].indexOf(curStatus) !== -1) return null;

    const inMinRaw = presTimeToMinSimple_(cur[6]);
    const outMinRaw = presTimeToMinSimple_(cur[11]);
    let lateMin = 0;
    let overtimeMin = 0;
    let earlyLeaveMin = 0;

    if (inMinRaw !== null) {
      let inMin = inMinRaw;
      if (isOvernight && inMin < 360 && startMin >= 720) inMin += 1440;
      lateMin = Math.max(0, inMin - startMin);
    }
    if (outMinRaw !== null) {
      let outMin = outMinRaw;
      if (isOvernight && outMin < startMin) outMin += 1440;
      else if (inMinRaw !== null && outMin < inMinRaw) outMin += 1440;
      overtimeMin = Math.max(0, outMin - endMin);
      earlyLeaveMin = Math.max(0, endMin - outMin);
    }

    let newStatus = 'HADIR';
    if (lateMin > 0 && earlyLeaveMin > 0) newStatus = 'TERLAMBAT & PULANG AWAL';
    else if (lateMin > 0) newStatus = 'TERLAMBAT';
    else if (earlyLeaveMin > 0) newStatus = 'PULANG LEBIH AWAL';

    let otNoteTag = '';
    if (overtimeMin > 0) {
      let otState = 'BELUM DIAJUKAN';
      const shOt = ssPres.getSheetByName('Overtime_Logs');
      if (shOt && shOt.getLastRow() >= 2) {
        const otRows = shOt.getRange(2, 1, shOt.getLastRow() - 1, Math.min(shOt.getLastColumn(), 12)).getValues();
        for (let k = otRows.length - 1; k >= 0; k--) {
          if (presNormalizeDateYMD_(otRows[k][1]) === dateYmd && String(otRows[k][2] || '').trim().toLowerCase() === targetUser) {
            const st = String(otRows[k][10] || 'PENDING').trim().toUpperCase();
            if (st === 'APPROVED') otState = 'APPROVED';
            else if (st === 'REJECTED') otState = 'DITOLAK';
            else otState = 'PENDING APPROVAL';
            break;
          }
        }
      }
      otNoteTag = '[Lembur ' + overtimeMin + ' mnt: ' + otState + ']';
    }

    cur[5] = cleanShiftId;
    cur[16] = lateMin;
    cur[17] = overtimeMin;
    cur[18] = newStatus;

    let cleanNotes = String(cur[19] || '').replace(/\s*\|\|\s*\[Lembur [^\]]+\]/g, '').replace(/\[Lembur [^\]]+\]/g, '').trim();
    if (optAuditTag && cleanNotes.indexOf(optAuditTag) === -1) {
      cleanNotes = (cleanNotes ? cleanNotes + ' || ' : '') + optAuditTag;
    }
    if (otNoteTag) {
      cleanNotes = (cleanNotes ? cleanNotes + ' || ' : '') + otNoteTag;
    }
    cur[19] = cleanNotes;

    shAtt.getRange(rowIdx, 1, 1, HEADERS_ATTENDANCE_LOGS.length).setValues([cur]);
    shAtt.getRange(rowIdx, 2).setNumberFormat('@STRING@').setValue(dateYmd);
    shAtt.getRange(rowIdx, 7).setNumberFormat('@STRING@').setValue(String(cur[6] || ''));
    shAtt.getRange(rowIdx, 12).setNumberFormat('@STRING@').setValue(String(cur[11] || ''));

    return { status: newStatus, lateMin: lateMin, overtimeMin: overtimeMin, earlyLeaveMin: earlyLeaveMin, otNote: otNoteTag };
  } catch (e) {
    Logger.log('recalculateAttendanceFromShift_ warning: ' + e);
    return null;
  }
}

function manualEditAttendanceLog(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const companyId = String((payload && payload.companyId) || '').trim();
    const actorRole = String((payload && payload.actorRole) || '').toUpperCase();
    const actorName = String((payload && payload.actorName) || 'PIC').trim();
    const actorProjectId = String((payload && payload.actorProjectId) || '').trim();
    const targetUsername = String((payload && payload.targetUsername) || '').trim();
    const targetName = String((payload && payload.targetName) || targetUsername).trim();
    const targetProjectId = String((payload && payload.targetProjectId) || actorProjectId || 'PRJ-OFFICE').trim();
    const dateYmd = presNormalizeDateYMD_(payload && payload.date);
    const shiftId = String((payload && payload.shiftId) || 'SH-01').trim();
    const clockIn = String((payload && payload.clockIn) || '').trim();
    const clockOut = String((payload && payload.clockOut) || '').trim();
    const manualLoc = String((payload && payload.manualLocation) || 'Lokasi Site (Manual)').trim();
    const statusVal = String((payload && payload.status) || 'HADIR_MANUAL').trim().toUpperCase();
    const reason = String((payload && payload.reason) || '').trim();
    const logIdEdit = String((payload && payload.logId) || '').trim();

    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD', 'CLIENT_SITE'].indexOf(actorRole) === -1) {
      return { success: false, message: 'Akses ditolak. Hanya PIC Site / Admin / HRD / Owner yang dapat mengedit absen manual.' };
    }
    if (actorRole === 'CLIENT_SITE' && actorProjectId && targetProjectId && targetProjectId !== actorProjectId) {
      return { success: false, message: 'Akses ditolak. Anda hanya dapat mengoreksi absensi karyawan pada site Anda.' };
    }
    if (!companyId || !targetUsername || !dateYmd || !reason) {
      return { success: false, message: 'Karyawan, tanggal, dan alasan koreksi manual wajib diisi.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };
    const ssPres = SpreadsheetApp.openById(String(regFound.data[7] || '').trim());
    const shAtt = ensureSheetWithHeaders_(ssPres, 'Attendance_Logs', HEADERS_ATTENDANCE_LOGS, '#0369a1');

    const nowStr = getNowWIB_();
    const auditTag = '[MANUAL oleh ' + actorRole + ': ' + actorName + '] ' + reason + ' | Lokasi: ' + manualLoc + ' | ' + nowStr;

    const lastRow = shAtt.getLastRow();
    let foundRow = -1;
    if (lastRow >= 2) {
      const rows = shAtt.getRange(2, 1, lastRow - 1, HEADERS_ATTENDANCE_LOGS.length).getValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        const rid = String(rows[i][0] || '').trim();
        const rDate = presNormalizeDateYMD_(rows[i][1]);
        const rUser = String(rows[i][2] || '').trim().toLowerCase();
        if ((logIdEdit && rid === logIdEdit) || (!logIdEdit && rDate === dateYmd && rUser === targetUsername.toLowerCase())) {
          foundRow = i + 2;
          break;
        }
      }
    }

    if (foundRow >= 2) {
      const cur = shAtt.getRange(foundRow, 1, 1, HEADERS_ATTENDANCE_LOGS.length).getValues()[0];
      if (shiftId) cur[5] = shiftId;
      if (clockIn) cur[6] = clockIn;
      if (clockOut) cur[11] = clockOut;
      cur[18] = statusVal || cur[18] || 'HADIR_MANUAL';
      const oldNotes = String(cur[19] || '').trim();
      cur[19] = (oldNotes ? oldNotes + ' || ' : '') + auditTag;
      shAtt.getRange(foundRow, 1, 1, HEADERS_ATTENDANCE_LOGS.length).setValues([cur]);
      shAtt.getRange(foundRow, 2).setNumberFormat('@STRING@').setValue(presNormalizeDateYMD_(cur[1]));
      shAtt.getRange(foundRow, 7).setNumberFormat('@STRING@').setValue(String(cur[6] || ''));
      shAtt.getRange(foundRow, 12).setNumberFormat('@STRING@').setValue(String(cur[11] || ''));
    } else {
      const newLogId = 'LOG-M-' + dateYmd.replace(/-/g, '') + '-' + String(Date.now()).slice(-4);
      shAtt.appendRow([
        newLogId, dateYmd, targetUsername, targetName, targetProjectId, shiftId,
        clockIn || '', '', '', 0, '',
        clockOut || '', '', '', 0, '',
        0, 0, statusVal, auditTag
      ]);
      const nr = shAtt.getLastRow();
      shAtt.getRange(nr, 2).setNumberFormat('@STRING@').setValue(dateYmd);
      shAtt.getRange(nr, 7).setNumberFormat('@STRING@').setValue(clockIn || '');
      shAtt.getRange(nr, 12).setNumberFormat('@STRING@').setValue(clockOut || '');
    }

    const dbMgmtIdForManual = String(regFound.data[6] || '').trim();
    let recalcInfo = null;
    if (shiftId && shiftId.toUpperCase() !== 'OFF' && ['SAKIT', 'IZIN', 'CUTI', 'ALPA', 'OFF'].indexOf(statusVal) === -1) {
      applyDailyShiftOverride_(dbMgmtIdForManual, dateYmd, targetUsername, shiftId, '[KOREKSI PIC: ' + actorName + '] ' + reason, targetProjectId, targetName);
      recalcInfo = recalculateAttendanceFromShift_(dbMgmtIdForManual, ssPres, dateYmd, targetUsername, shiftId, '');
    }

    invalidateAllTenantCaches_(companyId, ['presensi', 'manajemen', 'keuangan']);
    let extraMsg = '';
    if (recalcInfo) {
      extraMsg = ' Status otomatis: ' + recalcInfo.status + ' (Telat: ' + recalcInfo.lateMin + ' mnt, Lembur: ' + recalcInfo.overtimeMin + ' mnt' + (recalcInfo.otNote ? ' ' + recalcInfo.otNote : '') + ').';
    }
    return {
      success: true,
      message: 'Koreksi absensi manual atas nama ' + targetName + ' (' + dateYmd + ') berhasil disimpan beserta log audit PIC.' + extraMsg
    };
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan koreksi manual: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function getShiftChangeRequests(companyId, role, username, projectId) {
  try {
    const cid = String(companyId || '').trim();
    const uRole = String(role || '').toUpperCase();
    const uName = String(username || '').trim().toLowerCase();
    const uPrj = String(projectId || '').trim();
    if (!cid) return { success: false, message: 'Company ID kosong.', requests: [], siteUsers: [] };

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cid);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.', requests: [], siteUsers: [] };

    const dbMgmtId = String(regFound.data[6] || '').trim();
    const dbPresId = String(regFound.data[7] || '').trim();
    const ssPres = SpreadsheetApp.openById(dbPresId);
    const shReq = ensureSheetWithHeaders_(ssPres, 'Shift_Change_Requests', HEADERS_SHIFT_CHANGE_LOGS, '#4338ca');

    const requests = [];
    const lastRow = shReq.getLastRow();
    if (lastRow >= 2) {
      const vals = shReq.getRange(2, 1, lastRow - 1, HEADERS_SHIFT_CHANGE_LOGS.length).getValues();
      for (let i = vals.length - 1; i >= 0; i--) {
        const r = vals[i];
        const rPrj = String(r[2] || '').trim();
        const rUser = String(r[3] || '').trim().toLowerCase();
        const rRep = String(r[7] || '').trim().toLowerCase();
        if (uRole === 'CLIENT_SITE' && uPrj && rPrj !== uPrj) continue;
        if (uRole === 'KARYAWAN' && rUser !== uName && rRep !== uName) continue;
        requests.push({
          reqId: String(r[0] || '').trim(),
          date: presNormalizeDateYMD_(r[1]),
          projectId: rPrj,
          requesterUser: String(r[3] || '').trim(),
          requesterName: String(r[4] || '').trim(),
          fromShift: String(r[5] || '').trim(),
          toShift: String(r[6] || '').trim(),
          replaceUser: String(r[7] || '').trim(),
          replaceName: String(r[8] || '').trim(),
          reason: String(r[9] || '').trim(),
          type: String(r[10] || 'REQUEST').trim(),
          status: String(r[11] || 'PENDING').trim().toUpperCase(),
          decidedBy: String(r[12] || '').trim(),
          decisionNote: String(r[13] || '').trim(),
          createdAt: String(r[14] || '').trim()
        });
        if (requests.length >= 250) break;
      }
    }

    const siteUsers = [];
    const shiftsList = [];
    try {
      const ssMgmt = SpreadsheetApp.openById(dbMgmtId);
      const shU = ssMgmt.getSheetByName('Company_Users');
      if (shU && shU.getLastRow() >= 2) {
        const uVals = shU.getRange(2, 1, shU.getLastRow() - 1, 12).getValues();
        uVals.forEach(ur => {
          const usr = String(ur[0] || '').trim();
          const prj = String(ur[5] || '').trim();
          const rl = String(ur[3] || '').toUpperCase();
          if (!usr || rl === 'DEVELOPER') return;
          if ((uRole === 'CLIENT_SITE' || uRole === 'KARYAWAN') && uPrj && prj !== uPrj) return;
          siteUsers.push({
            username: usr,
            name: String(ur[2] || usr).trim(),
            role: rl,
            jabatan: String(ur[4] || '').trim(),
            projectId: prj,
            shiftId: String(ur[11] || 'SH-01').trim()
          });
        });
      }
      const shS = ssMgmt.getSheetByName('Master_Shifts');
      if (shS && shS.getLastRow() >= 2) {
        const sVals = shS.getRange(2, 1, shS.getLastRow() - 1, 4).getValues();
        sVals.forEach(sr => {
          const sid = String(sr[0] || '').trim();
          if (sid) shiftsList.push({ id: sid, name: String(sr[1] || sid).trim(), start: presNormalizeTimeHM_(sr[2], '08:00'), end: presNormalizeTimeHM_(sr[3], '17:00') });
        });
      }
    } catch (e) {}

    return { success: true, requests: requests, siteUsers: siteUsers, shiftsList: shiftsList };
  } catch (err) {
    return { success: false, message: err.toString(), requests: [], siteUsers: [], shiftsList: [] };
  }
}

function submitShiftChangeRequest(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const companyId = String((payload && payload.companyId) || '').trim();
    const projectId = String((payload && payload.projectId) || 'PRJ-OFFICE').trim();
    const dateYmd = presNormalizeDateYMD_(payload && payload.date);
    const reqUser = String((payload && payload.requesterUser) || '').trim();
    const reqName = String((payload && payload.requesterName) || reqUser).trim();
    const fromShift = String((payload && payload.fromShift) || '').trim();
    const toShift = String((payload && payload.toShift) || '').trim();
    const repUser = String((payload && payload.replaceUser) || '').trim();
    const repName = String((payload && payload.replaceName) || '').trim();
    const reason = String((payload && payload.reason) || '').trim();
    const isDirectPic = Boolean(payload && payload.isDirectPic);
    const actorRole = String((payload && payload.actorRole) || '').toUpperCase();
    const actorName = String((payload && payload.actorName) || reqName).trim();

    if (!companyId || !dateYmd || !reqUser || !toShift || !reason) {
      return { success: false, message: 'Tanggal, karyawan, shift tujuan, dan alasan wajib diisi.' };
    }
    if (isDirectPic && ['OWNER', 'OFFICE', 'ADMIN', 'HRD', 'CLIENT_SITE'].indexOf(actorRole) === -1) {
      return { success: false, message: 'Akses ditolak untuk switch shift langsung.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };
    const dbMgmtId = String(regFound.data[6] || '').trim();
    const dbPresId = String(regFound.data[7] || '').trim();
    const ssPres = SpreadsheetApp.openById(dbPresId);
    const shReq = ensureSheetWithHeaders_(ssPres, 'Shift_Change_Requests', HEADERS_SHIFT_CHANGE_LOGS, '#4338ca');

    const nowStr = getNowWIB_();
    const reqId = 'SHC-' + dateYmd.replace(/-/g, '') + '-' + String(Date.now()).slice(-4);
    const status = isDirectPic ? 'APPROVED' : 'PENDING';
    const type = isDirectPic ? 'DIRECT_PIC' : 'REQUEST';
    const decidedBy = isDirectPic ? (actorRole + ': ' + actorName) : '';
    const decisionNote = isDirectPic ? ('[SWITCH LANGSUNG] ' + reason) : '';

    shReq.appendRow([
      reqId, dateYmd, projectId, reqUser, reqName,
      fromShift, toShift, repUser, repName, reason,
      type, status, decidedBy, decisionNote, nowStr
    ]);
    shReq.getRange(shReq.getLastRow(), 2).setNumberFormat('@STRING@').setValue(dateYmd);

    if (isDirectPic) {
      applyDailyShiftOverride_(dbMgmtId, dateYmd, reqUser, toShift, '[SWITCH PIC: ' + actorName + '] ' + reason, projectId, reqName);
      recalculateAttendanceFromShift_(dbMgmtId, ssPres, dateYmd, reqUser, toShift, '[SWITCH PIC: ' + actorName + '] ' + reason);
      if (repUser && fromShift) {
        applyDailyShiftOverride_(dbMgmtId, dateYmd, repUser, fromShift, '[SWAP PIC: ' + actorName + '] ' + reason, projectId, repName);
        recalculateAttendanceFromShift_(dbMgmtId, ssPres, dateYmd, repUser, fromShift, '[SWAP PIC: ' + actorName + '] ' + reason);
      }
      invalidateAllTenantCaches_(companyId, ['presensi', 'manajemen', 'keuangan']);
    }

    return {
      success: true,
      reqId: reqId,
      message: isDirectPic
        ? ('Switch shift langsung (' + reqName + ' → ' + toShift + ') berhasil disimpan & diterapkan.')
        : 'Permohonan tukar shift berhasil dikirim ke PIC Site (status: PENDING).'
    };
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan tukar shift: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function decideShiftChangeRequest(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const companyId = String((payload && payload.companyId) || '').trim();
    const reqId = String((payload && payload.reqId) || '').trim();
    const decision = String((payload && payload.decision) || '').toUpperCase();
    const decisionNote = String((payload && payload.decisionNote) || '').trim();
    const actorRole = String((payload && payload.actorRole) || '').toUpperCase();
    const actorName = String((payload && payload.actorName) || 'PIC').trim();
    const actorProjectId = String((payload && payload.actorProjectId) || '').trim();

    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD', 'CLIENT_SITE'].indexOf(actorRole) === -1) {
      return { success: false, message: 'Akses ditolak.' };
    }
    if (!reqId || (decision !== 'APPROVED' && decision !== 'REJECTED') || !decisionNote) {
      return { success: false, message: 'Keputusan dan alasan/catatan wajib diisi.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };
    const dbMgmtId = String(regFound.data[6] || '').trim();
    const dbPresId = String(regFound.data[7] || '').trim();
    const ssPres = SpreadsheetApp.openById(dbPresId);
    const shReq = ensureSheetWithHeaders_(ssPres, 'Shift_Change_Requests', HEADERS_SHIFT_CHANGE_LOGS, '#4338ca');

    const lastRow = shReq.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data permohonan kosong.' };
    const rows = shReq.getRange(2, 1, lastRow - 1, HEADERS_SHIFT_CHANGE_LOGS.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === reqId) {
        const rPrj = String(rows[i][2] || '').trim();
        if (actorRole === 'CLIENT_SITE' && actorProjectId && rPrj !== actorProjectId) {
          return { success: false, message: 'Akses ditolak. Permohonan ini bukan untuk site Anda.' };
        }
        shReq.getRange(i + 2, 12, 1, 3).setValues([[decision, actorRole + ': ' + actorName, decisionNote]]);
        if (decision === 'APPROVED') {
          const dYmd = presNormalizeDateYMD_(rows[i][1]);
          const rqUser = String(rows[i][3] || '').trim();
          const fShift = String(rows[i][5] || '').trim();
          const tShift = String(rows[i][6] || '').trim();
          const rpUser = String(rows[i][7] || '').trim();
          const rqName = String(rows[i][4] || rqUser).trim();
          const rpName = String(rows[i][8] || rpUser).trim();
          applyDailyShiftOverride_(dbMgmtId, dYmd, rqUser, tShift, '[APPROVED oleh ' + actorName + '] ' + decisionNote, rPrj, rqName);
          recalculateAttendanceFromShift_(dbMgmtId, ssPres, dYmd, rqUser, tShift, '[TUKAR SHIFT APPROVED oleh ' + actorName + '] ' + decisionNote);
          if (rpUser && fShift) {
            applyDailyShiftOverride_(dbMgmtId, dYmd, rpUser, fShift, '[SWAP APPROVED oleh ' + actorName + '] ' + decisionNote, rPrj, rpName);
            recalculateAttendanceFromShift_(dbMgmtId, ssPres, dYmd, rpUser, fShift, '[SWAP SHIFT APPROVED oleh ' + actorName + '] ' + decisionNote);
          }
          invalidateAllTenantCaches_(companyId, ['presensi', 'manajemen', 'keuangan']);
        }
        return { success: true, message: 'Permohonan ' + reqId + ' telah di-' + decision + '.' };
      }
    }
    return { success: false, message: 'ID Permohonan tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
