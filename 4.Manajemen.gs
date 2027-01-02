// ================================================================================
// NAMA FILE: 4.Manajemen.gs (VERSI: v15.0_UNIFIED_CORE - Tahap 3 Upgrade) (UPGRADE SUPER-FAST v2.1: UNIFIED SHIFTER SCHEDULER,
//            SCHEMA-BYPASS CACHE, LAZY-LOAD INVOICES, ACTIVE-WINDOW SCHEDULES,
//            IN-PLACE BATCH WRITE & ATOMIC LOCKSERVICE)
// ================================================================================

const HEADERS_CLIENT_INVOICES_MGT = [
  'INVOICE_NO', 'TANGGAL', 'JATUH_TEMPO', 'SCOPE_TYPE', 'PROJECT_ID',
  'KLIEN_NAMA', 'PERIODE', 'HEADCOUNT', 'SUBTOTAL_DASAR', 'MGMT_FEE_AMT',
  'LAIN_LAIN_AMT', 'PPN_AMT', 'PPH23_AMT', 'GRAND_TOTAL', 'ITEMS_JSON',
  'STATUS', 'CREATED_BY', 'CREATED_AT'
];

const HEADERS_OFFICE_WORK_RULES = [
  'RULE_KEY', 'RULE_JSON', 'UPDATED_AT'
];

const HEADERS_SHIFTER_DAILY_SCHEDULES = [
  'SCHEDULE_ID', 'MONTH_KEY', 'TANGGAL', 'DAY_NAME', 'PROJECT_ID',
  'USERNAME', 'NAMA_KARYAWAN', 'SHIFT_ID', 'SHIFT_NAME',
  'JAM_MASUK', 'JAM_PULANG', 'SPARE_HOURS', 'UPDATED_AT'
];

// ================================================================================
// HELPER BATCH WRITE CEPAT, SCHEMA CACHE & CHUNKED CACHE
// ================================================================================

function writeSheetTableFast_(sheet, headers, bgColor, rows, stringColsOneBased) {
  const numCols = headers.length;
  const prevLastRow = sheet.getLastRow();

  if (prevLastRow === 0 || sheet.getLastColumn() < numCols) {
    styleSheetHeader_(sheet, headers, bgColor);
  }

  const rowCount = Array.isArray(rows) ? rows.length : 0;
  if (rowCount > 0) {
    if (Array.isArray(stringColsOneBased)) {
      stringColsOneBased.forEach(colIdx => {
        if (colIdx >= 1 && colIdx <= numCols) {
          sheet.getRange(2, colIdx, rowCount, 1).setNumberFormat('@STRING@');
        }
      });
    }
    sheet.getRange(2, 1, rowCount, numCols).setValues(rows);
  }

  const newLastRow = rowCount + 1;
  if (prevLastRow > newLastRow) {
    sheet.getRange(newLastRow + 1, 1, prevLastRow - newLastRow, numCols).clearContent();
  }
}

function getFastManajemenSheets_(ss, companyId) {
  const cache = getScriptCacheSafe_();
  const schemaKey = 'MGT_SCHEMA_V2_' + String(companyId || '').trim();
  if (cache && cache.get(schemaKey) === '1') {
    const shShifts = ss.getSheetByName('Master_Shifts');
    const shProjects = ss.getSheetByName('Master_Projects');
    const shUsers = ss.getSheetByName('Company_Users');
    const shRules = ss.getSheetByName('Office_Work_Rules');
    const shDaily = ss.getSheetByName('Shifter_Daily_Schedules');
    if (shShifts && shProjects && shUsers && shRules && shDaily) {
      return { shShifts, shProjects, shUsers, shRules, shDaily };
    }
  }

  const shShifts = ensureSheetWithHeaders_(ss, 'Master_Shifts', HEADERS_MASTER_SHIFTS, '#334155');
  const shProjects = ensureSheetWithHeaders_(ss, 'Master_Projects', HEADERS_MASTER_PROJECTS, '#1d4ed8');
  const shUsers = ensureSheetWithHeaders_(ss, 'Company_Users', HEADERS_COMPANY_USERS, '#0f766e');
  const shRules = ensureSheetWithHeaders_(ss, 'Office_Work_Rules', HEADERS_OFFICE_WORK_RULES, '#0f172a');
  const shDaily = ensureSheetWithHeaders_(ss, 'Shifter_Daily_Schedules', HEADERS_SHIFTER_DAILY_SCHEDULES, '#b45309');

  if (cache) {
    try { cache.put(schemaKey, '1', 21600); } catch (e) {}
  }
  return { shShifts, shProjects, shUsers, shRules, shDaily };
}

function putChunkedManajemenCache_(baseKey, objPayload, ttlSec) {
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    const rawStr = JSON.stringify(objPayload);
    const chunkSize = 88000;
    const totalChunks = Math.ceil(rawStr.length / chunkSize);
    if (totalChunks > 6) return;

    const entries = {};
    entries[baseKey + '_META'] = String(totalChunks);
    for (let i = 0; i < totalChunks; i++) {
      entries[baseKey + '_' + i] = rawStr.slice(i * chunkSize, (i + 1) * chunkSize);
    }
    cache.putAll(entries, ttlSec || 600);
  } catch (e) {}
}

function getChunkedManajemenCache_(baseKey) {
  const cache = getScriptCacheSafe_();
  if (!cache) return null;
  try {
    const meta = cache.get(baseKey + '_META');
    if (!meta) return null;
    const totalChunks = Number(meta);
    if (!totalChunks || totalChunks < 1 || totalChunks > 6) return null;

    const keys = [];
    for (let i = 0; i < totalChunks; i++) {
      keys.push(baseKey + '_' + i);
    }
    const fetched = cache.getAll(keys);
    let combined = '';
    for (let i = 0; i < totalChunks; i++) {
      const part = fetched[baseKey + '_' + i];
      if (part === undefined || part === null) return null;
      combined += part;
    }
    return JSON.parse(combined);
  } catch (e) {
    return null;
  }
}

function invalidateManajemenCache_(companyId) {
  const cleanId = String(companyId || '').trim();
  if (!cleanId) return;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    const keysToRemove = [
      'MGT_INV_' + cleanId
    ];
    ['ACTIVE', 'ALL'].forEach(mode => {
      const baseKey = 'MGT_DATA_' + cleanId + '_' + mode;
      keysToRemove.push(
        baseKey + '_META',
        baseKey + '_0',
        baseKey + '_1',
        baseKey + '_2',
        baseKey + '_3',
        baseKey + '_4',
        baseKey + '_5'
      );
    });
    cache.removeAll(keysToRemove);
  } catch (e) {}
}

function getDefaultOfficeWorkRules_() {
  return sharedGetDefaultOfficeWorkRules_();
}

function normalizePureTimeStr_(val) {
  return sharedNormalizeTimeHM_(val, '08:00');
}

function normalizePureDateStr_(val) {
  return sharedNormalizeDateYMD_(val);
}

function normalizeOfficeWorkRules_(rawObj) {
  return sharedNormalizeOfficeWorkRules_(rawObj);
}

function parseProjectCol8Payload_(rawCol8, fallbackLat, fallbackLng, fallbackRadius, projectId) {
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

  if (!Array.isArray(pts) || pts.length === 0) {
    pts = [{
      id: 'PT-01',
      label: projectId === 'PRJ-OFFICE' ? 'Kantor Pusat Operasional' : 'Titik Utama Site',
      lat: Number(fallbackLat) || 1.1304,
      lng: Number(fallbackLng) || 104.0530,
      radius: Number(fallbackRadius) || 120
    }];
  }

  const siteType = String(meta.siteType || (projectId === 'PRJ-OFFICE' ? 'OFFICE' : 'PROJECT')).toUpperCase();
  const normalizedMeta = {
    siteType: siteType,
    defaultBaseSalary: meta.defaultBaseSalary !== undefined ? Number(meta.defaultBaseSalary) : (siteType === 'OFFICE' ? 4000000 : 3800000),
    defaultAllowance: meta.defaultAllowance !== undefined ? Number(meta.defaultAllowance) : 0,
    latePenaltyMin: meta.latePenaltyMin !== undefined ? Number(meta.latePenaltyMin) : 2000,
    noClockInPenalty: meta.noClockInPenalty !== undefined ? Number(meta.noClockInPenalty) : 50000,
    noClockOutPenalty: meta.noClockOutPenalty !== undefined ? Number(meta.noClockOutPenalty) : 50000,
    alphaPenaltyDay: meta.alphaPenaltyDay !== undefined ? Number(meta.alphaPenaltyDay) : 150000,
    shifterPeriodStart: String(meta.shifterPeriodStart || '').trim(),
    shifterPeriodEnd: String(meta.shifterPeriodEnd || '').trim(),
    pksStartDate: normalizePureDateStr_(meta.pksStartDate || ''),
    pksEndDate: normalizePureDateStr_(meta.pksEndDate || ''),
    pksDocUrl: String(meta.pksDocUrl || '').trim(),
    officeSchedule: meta.officeSchedule ? normalizeOfficeWorkRules_(meta.officeSchedule) : null
  };

  return { points: pts, meta: normalizedMeta };
}

function buildProjectCol8Json_(projectObj, officeRulesObj) {
  const pts = Array.isArray(projectObj.geofencePoints) && projectObj.geofencePoints.length > 0
    ? projectObj.geofencePoints
    : [{
        id: 'PT-01',
        label: 'Titik Utama',
        lat: Number(projectObj.lat) || 1.1304,
        lng: Number(projectObj.lng) || 104.0530,
        radius: Number(projectObj.radius) || 120
      }];

  const siteType = String(projectObj.siteType || (projectObj.id === 'PRJ-OFFICE' ? 'OFFICE' : 'PROJECT')).toUpperCase();
  const metaPayload = {
    siteType: siteType,
    defaultBaseSalary: Number(projectObj.defaultBaseSalary) || 0,
    defaultAllowance: Number(projectObj.defaultAllowance) || 0,
    latePenaltyMin: Number(projectObj.latePenaltyMin) || 0,
    noClockInPenalty: Number(projectObj.noClockInPenalty) || 0,
    noClockOutPenalty: Number(projectObj.noClockOutPenalty) || 0,
    alphaPenaltyDay: Number(projectObj.alphaPenaltyDay) || 0,
    shifterPeriodStart: String(projectObj.shifterPeriodStart || '').trim(),
    shifterPeriodEnd: String(projectObj.shifterPeriodEnd || '').trim(),
    pksStartDate: normalizePureDateStr_(projectObj.pksStartDate || ''),
    pksEndDate: normalizePureDateStr_(projectObj.pksEndDate || ''),
    pksDocUrl: String(projectObj.pksDocUrl || '').trim()
  };

  if (siteType === 'OFFICE' && officeRulesObj) {
    metaPayload.officeSchedule = normalizeOfficeWorkRules_(officeRulesObj);
  }

  return JSON.stringify({
    points: pts,
    meta: metaPayload
  });
}

function readOfficeWorkRulesFromSheetObj_(shRules, fallbackMetaRules) {
  if (shRules && shRules.getLastRow() >= 2) {
    const rows = shRules.getRange(2, 1, shRules.getLastRow() - 1, HEADERS_OFFICE_WORK_RULES.length).getValues();
    const found = rows.find(r => String(r[0]).trim() === 'OFFICE_SCHEDULE');
    if (found && found[1]) {
      try {
        return normalizeOfficeWorkRules_(JSON.parse(String(found[1])));
      } catch (e) {}
    }
  }
  return normalizeOfficeWorkRules_(fallbackMetaRules || getDefaultOfficeWorkRules_());
}

function writeOfficeWorkRulesToSheet_(ss, rulesObj, nowStr) {
  const normalized = normalizeOfficeWorkRules_(rulesObj);
  const shRules = ensureSheetWithHeaders_(ss, 'Office_Work_Rules', HEADERS_OFFICE_WORK_RULES, '#0f172a');
  writeSheetTableFast_(shRules, HEADERS_OFFICE_WORK_RULES, '#0f172a', [
    ['OFFICE_SCHEDULE', JSON.stringify(normalized), nowStr || getNowWIB_()]
  ]);
  return normalized;
}

function getActiveMonthWindowBounds_() {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const next2 = new Date(now.getFullYear(), now.getMonth() + 2, 1);
  const minMonthKey = Utilities.formatDate(prev, 'Asia/Jakarta', 'yyyy-MM');
  const maxMonthKey = Utilities.formatDate(next2, 'Asia/Jakarta', 'yyyy-MM');
  return { minMonthKey, maxMonthKey };
}

function readShifterDailySchedulesFast_(shDaily, activeWindowOnly) {
  if (!shDaily || shDaily.getLastRow() < 2) {
    return { items: [], totalRowsCount: 0, isWindowFiltered: false };
  }
  const totalRowsCount = shDaily.getLastRow() - 1;
  const rows = shDaily.getRange(2, 1, totalRowsCount, HEADERS_SHIFTER_DAILY_SCHEDULES.length).getValues();
  const bounds = activeWindowOnly ? getActiveMonthWindowBounds_() : null;
  const out = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const schedId = String(r[0]).trim();
    if (!schedId) continue;
    const mKey = String(r[1]).replace(/^'+/, '').trim();
    if (bounds && mKey && (mKey < bounds.minMonthKey || mKey > bounds.maxMonthKey)) {
      continue;
    }
    const shfId = String(r[7]).trim() || 'OFF';
    out.push({
      scheduleId: schedId,
      monthKey: mKey,
      tanggal: normalizePureDateStr_(r[2]),
      dayName: String(r[3]).trim(),
      projectId: String(r[4]).trim(),
      username: String(r[5]).trim(),
      name: String(r[6]).trim(),
      shiftId: shfId,
      shiftName: String(r[8]).trim(),
      start: shfId === 'OFF' ? '' : normalizePureTimeStr_(r[9]),
      end: shfId === 'OFF' ? '' : normalizePureTimeStr_(r[10]),
      spareHours: Number(r[11]) || 2,
      updatedAt: String(r[12]).trim()
    });
  }

  return {
    items: out,
    totalRowsCount: totalRowsCount,
    isWindowFiltered: Boolean(activeWindowOnly && out.length < totalRowsCount)
  };
}

// ================================================================================
// ENDPOINT UTAMA SUPER-FAST: LOAD DATA MANAJEMEN
// ================================================================================

function scopeManajemenResultForClientSite_(resObj, siteProjectId) {
  if (!resObj || !resObj.success) return resObj;
  const targetPid = String(siteProjectId || '').trim();
  const safeProjects = (resObj.projects || []).filter(function (p) {
    return String(p.id || '').trim() === targetPid;
  }).map(function (p) {
    return Object.assign({}, p, { billingRate: 0, mgmtFee: '0%' });
  });
  const safeUsers = (resObj.users || []).filter(function (u) {
    const r = String(u.role || '').trim().toUpperCase();
    return String(u.projectId || '').trim() === targetPid && r === 'KARYAWAN';
  }).map(function (u) {
    return Object.assign({}, u, {
      password: '',
      baseSalary: 0,
      allowanceFixed: 0,
      latePenaltyMin: 0,
      noClockInPenalty: 0,
      noClockOutPenalty: 0,
      alphaPenaltyDay: 0
    });
  });
  const safeSchedules = (resObj.shifterDailySchedules || []).filter(function (s) {
    return String(s.projectId || '').trim() === targetPid;
  });
  const allShifts = resObj.shifts || [];
  const siteOwnShifts = allShifts.filter(function (s) {
    return String(s.projectId || 'GLOBAL').trim() === targetPid;
  });
  const safeShifts = siteOwnShifts.length > 0
    ? siteOwnShifts
    : allShifts.filter(function (s) { return String(s.projectId || 'GLOBAL').trim() === 'GLOBAL'; });

  return Object.assign({}, resObj, {
    shifts: safeShifts,
    projects: safeProjects,
    users: safeUsers,
    shifterDailySchedules: safeSchedules,
    invoices: [],
    clientSiteScoped: true
  });
}

function loadManajemenData(companyId, options) {
  try {
    const cleanCompId = String(companyId || '').trim();
    const opts = options && typeof options === 'object' ? options : {};
    const loadAllSchedules = Boolean(opts.loadAllSchedules);
    const actorRole = String(opts.role || '').trim().toUpperCase();
    const actorProjectId = String(opts.projectId || '').trim();
    const isClientSiteReq = actorRole === 'CLIENT_SITE' && Boolean(actorProjectId);
    const cacheMode = loadAllSchedules ? 'ALL' : 'ACTIVE';
    const cacheKey = 'MGT_DATA_' + cleanCompId + '_' + cacheMode;

    const cachedData = getChunkedManajemenCache_(cacheKey);
    if (cachedData && cachedData.success) {
      return isClientSiteReq ? scopeManajemenResultForClientSite_(cachedData, actorProjectId) : cachedData;
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cleanCompId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const compName = String(regFound.data[1] || '').trim();
    const dbManajemenId = String(regFound.data[6] || '').trim();
    const ss = SpreadsheetApp.openById(dbManajemenId);

    const { shShifts, shProjects, shUsers, shRules, shDaily } = getFastManajemenSheets_(ss, cleanCompId);

    // 1. Baca Shifts
    const shifts = [];
    if (shShifts.getLastRow() >= 2) {
      const sRows = shShifts.getRange(2, 1, shShifts.getLastRow() - 1, HEADERS_MASTER_SHIFTS.length).getValues();
      sRows.forEach(r => {
        if (String(r[0]).trim()) {
          shifts.push({
            id: String(r[0]).trim(),
            name: String(r[1]).trim(),
            start: normalizePureTimeStr_(r[2]),
            end: normalizePureTimeStr_(r[3]),
            spareHours: Number(r[4]) || 2,
            projectId: String(r[5] || '').trim() || 'GLOBAL'
          });
        }
      });
    }

    // 2. Baca Projects
    const projects = [];
    let officeMetaRules = null;
    if (shProjects.getLastRow() >= 2) {
      const pRows = shProjects.getRange(2, 1, shProjects.getLastRow() - 1, HEADERS_MASTER_PROJECTS.length).getValues();
      pRows.forEach(r => {
        const pid = String(r[0]).trim();
        if (pid) {
          const parsed8 = parseProjectCol8Payload_(r[7], r[2], r[3], r[4], pid);
          const pts = parsed8.points;
          const meta = parsed8.meta;
          if (meta.siteType === 'OFFICE' && meta.officeSchedule) {
            officeMetaRules = meta.officeSchedule;
          }
          projects.push({
            id: pid,
            name: String(r[1]).trim(),
            lat: Number(r[2]) || pts[0].lat,
            lng: Number(r[3]) || pts[0].lng,
            radius: Number(r[4]) || pts[0].radius,
            billing: meta.siteType === 'OFFICE' ? 0 : (Number(r[5]) || 4500000),
            mgmtFee: meta.siteType === 'OFFICE' ? '0%' : String(r[6] || '10%').trim(),
            geofencePoints: pts,
            siteType: meta.siteType,
            defaultBaseSalary: meta.defaultBaseSalary,
            defaultAllowance: meta.defaultAllowance,
            latePenaltyMin: meta.latePenaltyMin,
            noClockInPenalty: meta.noClockInPenalty,
            noClockOutPenalty: meta.noClockOutPenalty,
            alphaPenaltyDay: meta.alphaPenaltyDay,
            shifterPeriodStart: meta.shifterPeriodStart,
            shifterPeriodEnd: meta.shifterPeriodEnd,
            pksStartDate: meta.pksStartDate || '',
            pksEndDate: meta.pksEndDate || '',
            pksDocUrl: meta.pksDocUrl || ''
          });
        }
      });
    }

    const officeWorkRules = readOfficeWorkRulesFromSheetObj_(shRules, officeMetaRules);

    const hasOfficeSite = projects.some(p => p.id === 'PRJ-OFFICE' || p.siteType === 'OFFICE');
    if (!hasOfficeSite) {
      const firstPt = projects[0]?.geofencePoints?.[0] || { lat: 1.1304, lng: 104.0530, radius: 120 };
      const defaultOfficePrj = {
        id: 'PRJ-OFFICE',
        name: 'Kantor Pusat / Operasional Office',
        lat: firstPt.lat,
        lng: firstPt.lng,
        radius: 120,
        billing: 0,
        mgmtFee: '0%',
        geofencePoints: [{
          id: 'PT-01',
          label: 'Kantor Pusat (Geofence Utama)',
          lat: firstPt.lat,
          lng: firstPt.lng,
          radius: 120
        }],
        siteType: 'OFFICE',
        defaultBaseSalary: 4000000,
        defaultAllowance: 250000,
        latePenaltyMin: 2000,
        noClockInPenalty: 50000,
        noClockOutPenalty: 50000,
        alphaPenaltyDay: 150000,
        shifterPeriodStart: '',
        shifterPeriodEnd: ''
      };
      projects.unshift(defaultOfficePrj);
    }

    // 3. Baca Semua Pegawai & Akun (Company_Users)
    const users = [];
    if (shUsers.getLastRow() >= 2) {
      const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
      uRows.forEach(r => {
        if (String(r[0]).trim()) {
          let rosterObj = {};
          try { rosterObj = JSON.parse(String(r[12] || '{}')); } catch (e) { rosterObj = {}; }
          const uRole = String(r[3] || 'KARYAWAN').trim().toUpperCase();
          let uPrj = String(r[5] || '').trim() || null;
          if (!uPrj && ['OWNER', 'HRD', 'FINANCE', 'ADMIN'].includes(uRole)) {
            uPrj = 'PRJ-OFFICE';
          }
          users.push({
            username: String(r[0]).trim(),
            pass: String(r[1] || 'pass123').trim(),
            name: String(r[2]).trim(),
            role: uRole,
            jabatan: String(r[4] || 'Staff').trim(),
            projectId: uPrj,
            workType: String(r[6] || 'SHIFTER').trim(),
            offDayRule: String(r[7] || 'NONE').trim(),
            statusPTKP: String(r[8] || 'TK/0').trim(),
            baseSalary: Number(r[9]) || 0,
            allowanceFixed: Number(r[10]) || 0,
            shiftId: String(r[11] || 'SH-01').trim(),
            weeklyRoster: rosterObj,
            latePenaltyMin: Number(r[13]) || 0,
            noClockInPenalty: Number(r[14]) || 0,
            noClockOutPenalty: Number(r[15]) || 0,
            alphaPenaltyDay: Number(r[16]) || 0,
            leaveQuota: Number(r[17]) || 12,
            status: String(r[18] || 'AKTIF').trim(),
            pkwtStart: r[20] ? normalizePureDateStr_(r[20]) : '',
            pkwtEnd: r[21] ? normalizePureDateStr_(r[21]) : ''
          });
        }
      });
    }

    // 4. Baca Jadwal Harian Shifter (Window Aktif vs Semua Arsip)
    const schedData = readShifterDailySchedulesFast_(shDaily, !loadAllSchedules);

    const resultPayload = {
      success: true,
      companyName: compName,
      shifts: shifts,
      officeWorkRules: officeWorkRules,
      projects: projects,
      users: users,
      shifterDailySchedules: schedData.items,
      hasArchivedSchedules: schedData.isWindowFiltered,
      totalScheduleRows: schedData.totalRowsCount
    };

    putChunkedManajemenCache_(cacheKey, resultPayload, 600);
    return isClientSiteReq ? scopeManajemenResultForClientSite_(resultPayload, actorProjectId) : resultPayload;
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

// ================================================================================
// ENDPOINT LAZY-LOAD KHUSUS RIWAYAT INVOICE KLIEN (OWNER / FINANCE)
// ================================================================================
function loadManajemenInvoicesOnly(companyId) {
  try {
    const cleanCompId = String(companyId || '').trim();
    const cache = getScriptCacheSafe_();
    const invCacheKey = 'MGT_INV_' + cleanCompId;
    if (cache) {
      const hit = cache.get(invCacheKey);
      if (hit) {
        try { return JSON.parse(hit); } catch (e) {}
      }
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cleanCompId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const dbKeuanganId = String(regFound.data[9] || '').trim();
    const invoices = readClientInvoicesFromKeuangan_(dbKeuanganId);
    const res = { success: true, invoices: invoices };

    if (cache) {
      try {
        const serialized = JSON.stringify(res);
        if (serialized.length < 90000) {
          cache.put(invCacheKey, serialized, 600);
        }
      } catch (e) {}
    }
    return res;
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

function saveManajemenData(companyId, payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);

    const infra = getOrCreateMasterInfra_();
    const { regSheet, userSheet } = infra;
    const regFound = findRegistryRowByCompanyId_(regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const reg = regFound.data;
    const compId = String(reg[0]).trim();
    const compName = String(reg[1]).trim();
    const dbManajemenId = String(reg[6]).trim();
    const ss = SpreadsheetApp.openById(dbManajemenId);
    const nowStr = getNowWIB_();

    const shifts = Array.isArray(payload.shifts) ? payload.shifts : [];
    const projects = Array.isArray(payload.projects) ? payload.projects : [];
    const users = Array.isArray(payload.users) ? payload.users : [];
    const { shShifts, shProjects, shUsers, shRules, shDaily } = getFastManajemenSheets_(ss, compId);

    const officeWorkRules = payload.officeWorkRules
      ? writeOfficeWorkRulesToSheet_(ss, payload.officeWorkRules, nowStr)
      : readOfficeWorkRulesFromSheetObj_(shRules, null);

    // 1. Simpan Master_Shifts
    const shiftRows = shifts.map(s => [
      s.id,
      s.name,
      normalizePureTimeStr_(s.start),
      normalizePureTimeStr_(s.end),
      Number(s.spareHours) || 2,
      String(s.projectId || '').trim() || 'GLOBAL'
    ]);
    writeSheetTableFast_(shShifts, HEADERS_MASTER_SHIFTS, '#334155', shiftRows, [3, 4]);

    // 2. Simpan Master_Projects
    const prjRows = projects.map(p => {
      const pts = Array.isArray(p.geofencePoints) && p.geofencePoints.length > 0
        ? p.geofencePoints
        : [{ id: 'PT-01', label: 'Titik Utama', lat: Number(p.lat) || 1.1304, lng: Number(p.lng) || 104.0530, radius: Number(p.radius) || 120 }];
      const isOffice = String(p.siteType || (p.id === 'PRJ-OFFICE' ? 'OFFICE' : 'PROJECT')).toUpperCase() === 'OFFICE';
      return [
        p.id,
        p.name,
        pts[0].lat,
        pts[0].lng,
        pts[0].radius,
        isOffice ? 0 : (Number(p.billing) || 4500000),
        isOffice ? '0%' : String(p.mgmtFee || '10%'),
        buildProjectCol8Json_(p, isOffice ? officeWorkRules : null),
        'AKTIF'
      ];
    });
    writeSheetTableFast_(shProjects, HEADERS_MASTER_PROJECTS, '#1d4ed8', prjRows);

    // 3. Simpan Company_Users
    const userRows = users.map(u => [
      u.username, u.pass || 'pass123', u.name, String(u.role || 'KARYAWAN').toUpperCase(),
      u.jabatan || 'Staff', u.projectId || '', u.workType || 'SHIFTER', u.offDayRule || 'NONE',
      u.statusPTKP || 'TK/0', Number(u.baseSalary) || 0, Number(u.allowanceFixed) || 0,
      u.shiftId || 'SH-01', JSON.stringify(u.weeklyRoster || {}),
      Number(u.latePenaltyMin) || 0, Number(u.noClockInPenalty) || 0,
      Number(u.noClockOutPenalty) || 0, Number(u.alphaPenaltyDay) || 0,
      Number(u.leaveQuota) || 12, u.status || 'AKTIF', nowStr,
      u.pkwtStart ? normalizePureDateStr_(u.pkwtStart) : '',
      u.pkwtEnd ? normalizePureDateStr_(u.pkwtEnd) : ''
    ]);
    writeSheetTableFast_(shUsers, HEADERS_COMPANY_USERS, '#0f766e', userRows);

    // 4. Simpan Shift_Roster (Backup Pola Mingguan)
    const shRoster = ensureSheetWithHeaders_(ss, 'Shift_Roster', HEADERS_SHIFT_ROSTER, '#b45309');
    const shifters = users.filter(u => String(u.workType || 'SHIFTER') === 'SHIFTER');
    const rosterRows = shifters.map(w => {
      const r = w.weeklyRoster || {};
      return [
        w.username, w.name, w.projectId || '',
        r['1'] || 'OFF', r['2'] || 'OFF', r['3'] || 'OFF',
        r['4'] || 'OFF', r['5'] || 'OFF', r['6'] || 'OFF', r['0'] || 'OFF', nowStr
      ];
    });
    writeSheetTableFast_(shRoster, HEADERS_SHIFT_ROSTER, '#b45309', rosterRows);

    // 5. Sinkronkan HANYA akun OWNER ke DB_Master_Users Pusat
    const centralLast = userSheet.getLastRow();
    const allCentralRows = centralLast >= 2
      ? userSheet.getRange(2, 1, centralLast - 1, HEADERS_CENTRAL_USERS.length).getValues()
      : [];

    const keptOtherCompanies = allCentralRows.filter(row => {
      const rowCompId = String(row[5] || '').trim();
      const rowRole = String(row[3] || '').trim().toUpperCase();
      return rowCompId !== compId && rowRole === 'OWNER';
    });

    const centralOwners = users
      .filter(u => String(u.role || '').toUpperCase() === 'OWNER')
      .map(u => [
        u.username, u.pass || 'pass123', u.name, 'OWNER',
        u.jabatan || 'Owner Agensi', compId, compName, u.status || 'AKTIF', nowStr
      ]);

    const combinedCentral = [...keptOtherCompanies, ...centralOwners];
    writeSheetTableFast_(userSheet, HEADERS_CENTRAL_USERS, '#1e3a8a', combinedCentral);

    const cache = getScriptCacheSafe_();
    if (cache && users.length > 0 && users.length <= 250) {
      try {
        const hintMap = {};
        users.forEach(u => {
          const uname = String(u.username || '').trim().toLowerCase();
          if (uname && String(u.role || '').toUpperCase() !== 'OWNER') {
            hintMap['USER_COMP_HINT_' + uname] = compId;
          }
        });
        if (Object.keys(hintMap).length > 0) {
          cache.putAll(hintMap, 21600);
        }
      } catch (e) {}
    }

    invalidateAllTenantCaches_(compId, ['manajemen', 'presensi', 'hc', 'keuangan', 'dev']);

    return { success: true };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function writeAllShifterDailySchedules_(shDaily, scheduleList, shiftsList, nowStr) {
  if (!Array.isArray(scheduleList) || scheduleList.length === 0) {
    writeSheetTableFast_(shDaily, HEADERS_SHIFTER_DAILY_SCHEDULES, '#b45309', []);
    return [];
  }

  const shiftMap = {};
  (shiftsList || []).forEach(s => { shiftMap[s.id] = s; });

  // Smart Upsert Anti-Bentrok: 1 Karyawan + 1 Tanggal = wajib 1 baris unik (terbaru menimpa yang lama)
  const dedupMap = {};
  const dedupOrder = [];
  scheduleList.forEach(item => {
    const tglKey = normalizePureDateStr_(item.tanggal);
    const uKey = String(item.username || '').trim().toLowerCase();
    const compositeKey = uKey + '|' + tglKey;
    if (!(compositeKey in dedupMap)) dedupOrder.push(compositeKey);
    dedupMap[compositeKey] = item;
  });
  const uniqueScheduleList = dedupOrder.map(k => dedupMap[k]);

  const normalizedOut = [];
  const rows = uniqueScheduleList.map(item => {
    const tgl = normalizePureDateStr_(item.tanggal);
    const mKey = String(item.monthKey || tgl.slice(0, 7)).trim();
    const shfId = String(item.shiftId || 'OFF').trim();
    const shfObj = shiftMap[shfId];
    const isOff = shfId === 'OFF' || !shfObj;

    const schedId = item.scheduleId || `${item.projectId}_${item.username}_${tgl}`;
    const finalShiftId = isOff ? 'OFF' : shfObj.id;
    const finalShiftName = isOff ? 'OFF / Libur' : shfObj.name;
    const finalStart = isOff ? '' : normalizePureTimeStr_(shfObj.start);
    const finalEnd = isOff ? '' : normalizePureTimeStr_(shfObj.end);
    const finalSpare = isOff ? 0 : (Number(shfObj.spareHours) || 2);

    normalizedOut.push({
      scheduleId: schedId,
      monthKey: mKey,
      tanggal: tgl,
      dayName: String(item.dayName || '').trim(),
      projectId: String(item.projectId || '').trim(),
      username: String(item.username || '').trim(),
      name: String(item.name || '').trim(),
      shiftId: finalShiftId,
      shiftName: finalShiftName,
      start: finalStart,
      end: finalEnd,
      spareHours: finalSpare || 2,
      updatedAt: nowStr
    });

    return [
      schedId,
      mKey,
      tgl,
      String(item.dayName || '').trim(),
      String(item.projectId || '').trim(),
      String(item.username || '').trim(),
      String(item.name || '').trim(),
      finalShiftId,
      finalShiftName,
      finalStart,
      finalEnd,
      finalSpare,
      nowStr
    ];
  });

  writeSheetTableFast_(shDaily, HEADERS_SHIFTER_DAILY_SCHEDULES, '#b45309', rows, [2, 3, 10, 11]);
  return normalizedOut;
}

// ================================================================================
// ENDPOINT KHUSUS: SIMPAN / UPDATE BATCH JADWAL SHIFTER (SINGLE SOURCE OF TRUTH)
// ================================================================================
function saveShifterScheduleBatch(companyId, batchPayload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const dbManajemenId = String(regFound.data[6] || '').trim();
    const ss = SpreadsheetApp.openById(dbManajemenId);
    const nowStr = getNowWIB_();
    const { shShifts, shUsers, shDaily } = getFastManajemenSheets_(ss, companyId);

    const projectId = String(batchPayload.projectId || '').trim();
    const startDate = normalizePureDateStr_(batchPayload.startDate);
    const endDate = normalizePureDateStr_(batchPayload.endDate);
    const monthKey = String(batchPayload.monthKey || (startDate ? startDate.slice(0, 7) : '')).trim();
    const selectedUsernames = Array.isArray(batchPayload.selectedUsernames) ? batchPayload.selectedUsernames : [];
    const weeklyMap = batchPayload.weeklyMap && typeof batchPayload.weeklyMap === 'object' ? batchPayload.weeklyMap : {};
    const dailyEntries = Array.isArray(batchPayload.dailyEntries) ? batchPayload.dailyEntries : [];

    const shiftsList = [];
    if (shShifts.getLastRow() >= 2) {
      shShifts.getRange(2, 1, shShifts.getLastRow() - 1, HEADERS_MASTER_SHIFTS.length).getValues().forEach(r => {
        if (String(r[0]).trim()) {
          shiftsList.push({
            id: String(r[0]).trim(),
            name: String(r[1]).trim(),
            start: normalizePureTimeStr_(r[2]),
            end: normalizePureTimeStr_(r[3]),
            spareHours: Number(r[4]) || 2
          });
        }
      });
    }

    // Sinkronkan pola mingguan cadangan di profil user (Company_Users & Shift_Roster)
    const userNameLookup = {};
    if (shUsers.getLastRow() >= 2) {
      const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
      uRows.forEach(r => {
        const uname = String(r[0]).trim();
        userNameLookup[uname] = String(r[2]).trim();
        if (weeklyMap[uname]) {
          r[12] = JSON.stringify(weeklyMap[uname]);
          const firstActiveDay = ['1', '2', '3', '4', '5', '6', '0'].find(d => weeklyMap[uname][d] && weeklyMap[uname][d] !== 'OFF');
          if (firstActiveDay) r[11] = weeklyMap[uname][firstActiveDay];
          r[19] = nowStr;
        }
      });
      shUsers.getRange(2, 1, uRows.length, HEADERS_COMPANY_USERS.length).setValues(uRows);

      const shRoster = ensureSheetWithHeaders_(ss, 'Shift_Roster', HEADERS_SHIFT_ROSTER, '#b45309');
      const shifterRows = uRows
        .filter(r => String(r[0]).trim() && String(r[6] || 'SHIFTER').trim() === 'SHIFTER')
        .map(r => {
          let rObj = {};
          try { rObj = JSON.parse(String(r[12] || '{}')); } catch (e) {}
          return [
            String(r[0]).trim(), String(r[2]).trim(), String(r[5]).trim(),
            rObj['1'] || 'OFF', rObj['2'] || 'OFF', rObj['3'] || 'OFF',
            rObj['4'] || 'OFF', rObj['5'] || 'OFF', rObj['6'] || 'OFF', rObj['0'] || 'OFF', nowStr
          ];
        });
      writeSheetTableFast_(shRoster, HEADERS_SHIFT_ROSTER, '#b45309', shifterRows);
    }

    // Timpa jadwal harian per tanggal untuk site, pekerja, dan rentang tanggal terpilih
    const existingAll = readShifterDailySchedulesFast_(shDaily, false).items;
    const targetUserSet = new Set(selectedUsernames);

    const preserved = existingAll.filter(item => {
      const sameSite = item.projectId === projectId;
      const sameWorker = targetUserSet.has(item.username);
      const inRange = (startDate && endDate)
        ? (item.tanggal >= startDate && item.tanggal <= endDate)
        : (item.monthKey === monthKey);
      return !(sameSite && sameWorker && inRange);
    });

    const enrichedNew = dailyEntries.map(entry => {
      const tgl = normalizePureDateStr_(entry.tanggal);
      return {
        scheduleId: `${projectId}_${entry.username}_${tgl}`,
        monthKey: tgl.slice(0, 7) || monthKey,
        tanggal: tgl,
        dayName: String(entry.dayName || '').trim(),
        projectId: projectId,
        username: String(entry.username || '').trim(),
        name: String(entry.name || userNameLookup[entry.username] || entry.username).trim(),
        shiftId: String(entry.shiftId || 'OFF').trim()
      };
    });

    const mergedAll = [...preserved, ...enrichedNew];
    const updatedAll = writeAllShifterDailySchedules_(shDaily, mergedAll, shiftsList, nowStr);

    invalidateAllTenantCaches_(companyId, ['manajemen', 'presensi', 'keuangan']);

    const bounds = getActiveMonthWindowBounds_();
    const activeSlice = updatedAll.filter(x => !x.monthKey || (x.monthKey >= bounds.minMonthKey && x.monthKey <= bounds.maxMonthKey));

    return {
      success: true,
      shifterDailySchedules: activeSlice,
      hasArchivedSchedules: activeSlice.length < updatedAll.length
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// ENDPOINT KHUSUS: HAPUS PAKET JADWAL SHIFTER TERSIMPAN
// ================================================================================
function deleteShifterScheduleBatch(companyId, deletePayload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const dbManajemenId = String(regFound.data[6] || '').trim();
    const ss = SpreadsheetApp.openById(dbManajemenId);
    const nowStr = getNowWIB_();
    const { shShifts, shDaily } = getFastManajemenSheets_(ss, companyId);

    const projectId = String(deletePayload.projectId || '').trim();
    const startDate = normalizePureDateStr_(deletePayload.startDate);
    const endDate = normalizePureDateStr_(deletePayload.endDate);
    const usernames = Array.isArray(deletePayload.usernames) ? deletePayload.usernames : [];
    const userSet = new Set(usernames);

    const shiftsList = [];
    if (shShifts.getLastRow() >= 2) {
      shShifts.getRange(2, 1, shShifts.getLastRow() - 1, HEADERS_MASTER_SHIFTS.length).getValues().forEach(r => {
        if (String(r[0]).trim()) {
          shiftsList.push({
            id: String(r[0]).trim(),
            name: String(r[1]).trim(),
            start: normalizePureTimeStr_(r[2]),
            end: normalizePureTimeStr_(r[3]),
            spareHours: Number(r[4]) || 2
          });
        }
      });
    }

    const existingAll = readShifterDailySchedulesFast_(shDaily, false).items;
    const remaining = existingAll.filter(item => {
      const matchSite = item.projectId === projectId;
      const matchDate = (!startDate || !endDate) ? true : (item.tanggal >= startDate && item.tanggal <= endDate);
      const matchUser = userSet.size === 0 ? true : userSet.has(item.username);
      return !(matchSite && matchDate && matchUser);
    });

    const updatedAll = writeAllShifterDailySchedules_(shDaily, remaining, shiftsList, nowStr);
    invalidateAllTenantCaches_(companyId, ['manajemen', 'presensi', 'keuangan']);

    const bounds = getActiveMonthWindowBounds_();
    const activeSlice = updatedAll.filter(x => !x.monthKey || (x.monthKey >= bounds.minMonthKey && x.monthKey <= bounds.maxMonthKey));

    return {
      success: true,
      shifterDailySchedules: activeSlice,
      hasArchivedSchedules: activeSlice.length < updatedAll.length
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// ENDPOINT KHUSUS: HAPUS DATA / AKUN PEGAWAI SECARA PERMANEN
// ================================================================================
function deleteManajemenUserPermanent(companyId, targetUsername, actorUsername, actorRole) {
  if (String(actorRole || '').toUpperCase() === 'CLIENT_SITE') {
    return { success: false, message: 'Akun PIC Site Klien tidak diizinkan menghapus akun permanen.' };
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const cleanTarget = String(targetUsername || '').trim();
    const cleanActor = String(actorUsername || '').trim();
    if (!cleanTarget) {
      return { success: false, message: 'Username target tidak valid.' };
    }
    if (cleanTarget.toLowerCase() === cleanActor.toLowerCase()) {
      return { success: false, message: 'Akun yang sedang aktif login tidak dapat dihapus permanen.' };
    }

    const infra = getOrCreateMasterInfra_();
    const { regSheet, userSheet } = infra;
    const regFound = findRegistryRowByCompanyId_(regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const reg = regFound.data;
    const compId = String(reg[0]).trim();
    const compName = String(reg[1]).trim();
    const dbManajemenId = String(reg[6]).trim();
    const ss = SpreadsheetApp.openById(dbManajemenId);
    const nowStr = getNowWIB_();
    const { shShifts, shUsers, shDaily } = getFastManajemenSheets_(ss, compId);

    if (shUsers.getLastRow() < 2) {
      return { success: false, message: 'Data pegawai kosong.' };
    }

    const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
    const targetRow = uRows.find(r => String(r[0]).trim().toLowerCase() === cleanTarget.toLowerCase());
    if (!targetRow) {
      return { success: false, message: `Akun '${cleanTarget}' tidak ditemukan.` };
    }

    const remainingRows = uRows.filter(r => String(r[0]).trim() && String(r[0]).trim().toLowerCase() !== cleanTarget.toLowerCase());
    if (String(targetRow[3]).trim().toUpperCase() === 'OWNER') {
      const remainingOwners = remainingRows.filter(r => String(r[3]).trim().toUpperCase() === 'OWNER' && String(r[18] || 'AKTIF').trim().toUpperCase() === 'AKTIF');
      if (remainingOwners.length === 0) {
        return { success: false, message: 'Minimal harus tersisa 1 akun OWNER aktif di perusahaan ini.' };
      }
    }

    writeSheetTableFast_(shUsers, HEADERS_COMPANY_USERS, '#0f766e', remainingRows);

    const shRoster = ensureSheetWithHeaders_(ss, 'Shift_Roster', HEADERS_SHIFT_ROSTER, '#b45309');
    const shifterRows = remainingRows
      .filter(r => String(r[6] || 'SHIFTER').trim() === 'SHIFTER')
      .map(r => {
        let rObj = {};
        try { rObj = JSON.parse(String(r[12] || '{}')); } catch (e) {}
        return [
          String(r[0]).trim(), String(r[2]).trim(), String(r[5]).trim(),
          rObj['1'] || 'OFF', rObj['2'] || 'OFF', rObj['3'] || 'OFF',
          rObj['4'] || 'OFF', rObj['5'] || 'OFF', rObj['6'] || 'OFF', rObj['0'] || 'OFF', nowStr
        ];
      });
    writeSheetTableFast_(shRoster, HEADERS_SHIFT_ROSTER, '#b45309', shifterRows);

    const shiftsList = [];
    if (shShifts.getLastRow() >= 2) {
      shShifts.getRange(2, 1, shShifts.getLastRow() - 1, HEADERS_MASTER_SHIFTS.length).getValues().forEach(r => {
        if (String(r[0]).trim()) {
          shiftsList.push({
            id: String(r[0]).trim(),
            name: String(r[1]).trim(),
            start: normalizePureTimeStr_(r[2]),
            end: normalizePureTimeStr_(r[3]),
            spareHours: Number(r[4]) || 2
          });
        }
      });
    }
    const remainingDaily = readShifterDailySchedulesFast_(shDaily, false).items.filter(
      item => item.username.toLowerCase() !== cleanTarget.toLowerCase()
    );
    const updatedDaily = writeAllShifterDailySchedules_(shDaily, remainingDaily, shiftsList, nowStr);

    if (String(targetRow[3]).trim().toUpperCase() === 'OWNER') {
      const centralLast = userSheet.getLastRow();
      const allCentralRows = centralLast >= 2
        ? userSheet.getRange(2, 1, centralLast - 1, HEADERS_CENTRAL_USERS.length).getValues()
        : [];
      const keptOtherCompanies = allCentralRows.filter(row => {
        const rowCompId = String(row[5] || '').trim();
        const rowRole = String(row[3] || '').trim().toUpperCase();
        return rowCompId !== compId && rowRole === 'OWNER';
      });
      const centralOwners = remainingRows
        .filter(r => String(r[3]).trim().toUpperCase() === 'OWNER')
        .map(r => [
          String(r[0]).trim(), String(r[1] || 'pass123').trim(), String(r[2]).trim(), 'OWNER',
          String(r[4] || 'Owner Agensi').trim(), compId, compName, String(r[18] || 'AKTIF').trim(), nowStr
        ]);
      const combinedCentral = [...keptOtherCompanies, ...centralOwners];
      writeSheetTableFast_(userSheet, HEADERS_CENTRAL_USERS, '#1e3a8a', combinedCentral);
    }

    const cache = getScriptCacheSafe_();
    if (cache) {
      try { cache.remove('USER_COMP_HINT_' + cleanTarget.toLowerCase()); } catch (e) {}
    }

    invalidateAllTenantCaches_(compId, ['manajemen', 'presensi', 'hc', 'keuangan', 'dev']);

    return {
      success: true,
      shifterDailySchedules: updatedDaily
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// INVOICE GENERATOR SYNC KE 4_DB_KEUANGAN_PAJAK (Client_Invoices)
// ================================================================================
function readClientInvoicesFromKeuangan_(dbKeuanganId) {
  if (!dbKeuanganId) return [];
  try {
    const ssKeu = SpreadsheetApp.openById(dbKeuanganId);
    const shInv = ensureSheetWithHeaders_(ssKeu, 'Client_Invoices', HEADERS_CLIENT_INVOICES_MGT, '#047857');
    if (shInv.getLastRow() < 2) return [];
    const rows = shInv.getRange(2, 1, shInv.getLastRow() - 1, HEADERS_CLIENT_INVOICES_MGT.length).getValues();
    return rows.filter(r => String(r[0]).trim()).map(r => {
      let items = [];
      try { items = JSON.parse(String(r[14] || '[]')); } catch (e) { items = []; }
      return {
        invoiceNo: String(r[0]).trim(),
        tanggal: String(r[1]).trim(),
        jatuhTempo: String(r[2]).trim(),
        scopeType: String(r[3]).trim(),
        projectId: String(r[4]).trim(),
        klienNama: String(r[5]).trim(),
        periode: String(r[6]).trim(),
        headcount: Number(r[7]) || 0,
        subtotalDasar: Number(r[8]) || 0,
        mgmtFeeAmt: Number(r[9]) || 0,
        lainLainAmt: Number(r[10]) || 0,
        ppnAmt: Number(r[11]) || 0,
        pph23Amt: Number(r[12]) || 0,
        grandTotal: Number(r[13]) || 0,
        items: items,
        status: String(r[15] || 'TERBIT').trim(),
        createdBy: String(r[16] || '').trim(),
        createdAt: String(r[17] || '').trim()
      };
    }).reverse();
  } catch (e) {
    return [];
  }
}

function saveManajemenInvoice(companyId, inv) {
  if (inv && String(inv.actorRole || '').toUpperCase() === 'CLIENT_SITE') {
    return { success: false, message: 'Akun PIC Site Klien tidak diizinkan mengakses atau membuat Invoice.' };
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const dbKeuanganId = String(regFound.data[9] || '').trim();
    if (!dbKeuanganId) {
      return { success: false, message: 'ID Database Keuangan belum tersedia untuk perusahaan ini.' };
    }

    const ssKeu = SpreadsheetApp.openById(dbKeuanganId);
    const shInv = ensureSheetWithHeaders_(ssKeu, 'Client_Invoices', HEADERS_CLIENT_INVOICES_MGT, '#047857');
    const nowStr = getNowWIB_();

    const rowData = [
      String(inv.invoiceNo || '').trim(),
      String(inv.tanggal || '').trim(),
      String(inv.jatuhTempo || '').trim(),
      String(inv.scopeType || 'PER_SITE').trim(),
      String(inv.projectId || 'GLOBAL').trim(),
      String(inv.klienNama || '').trim(),
      String(inv.periode || '').trim(),
      Number(inv.headcount) || 0,
      Number(inv.subtotalDasar) || 0,
      Number(inv.mgmtFeeAmt) || 0,
      Number(inv.lainLainAmt) || 0,
      Number(inv.ppnAmt) || 0,
      Number(inv.pph23Amt) || 0,
      Number(inv.grandTotal) || 0,
      JSON.stringify(Array.isArray(inv.items) ? inv.items : []),
      String(inv.status || 'TERBIT').trim(),
      String(inv.createdBy || 'ADMIN').trim(),
      nowStr
    ];

    shInv.appendRow(rowData);
    invalidateAllTenantCaches_(companyId, ['manajemen', 'presensi', 'keuangan']);

    const updatedList = readClientInvoicesFromKeuangan_(dbKeuanganId);
    return { success: true, invoices: updatedList };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// UPLOAD DOKUMEN PKS (PERJANJIAN KERJA SAMA) PER SITE — MAKS 5 MB
// ================================================================================
function uploadSitePksDocument(payload) {
  try {
    const cid = String((payload && payload.companyId) || '').trim();
    const role = String((payload && payload.role) || '').toUpperCase();
    const prjId = String((payload && payload.projectId) || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const b64 = String((payload && payload.base64) || '').trim();
    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD'].indexOf(role) === -1) {
      return { success: false, message: 'Akses ditolak. Hanya OWNER/OFFICE/ADMIN/HRD yang dapat mengunggah dokumen PKS.' };
    }
    if (!cid || !prjId || !b64) {
      return { success: false, message: 'Data perusahaan, site, atau file PKS tidak lengkap.' };
    }
    const clean = b64.split(',').pop().replace(/\s/g, '');
    if (Math.floor((clean.length * 3) / 4) > 5 * 1024 * 1024) {
      return { success: false, message: 'Ukuran file PKS melebihi batas maksimal 5 MB.' };
    }
    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cid);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };
    const storageFolderId = String(regFound.data[5] || '').trim();
    const safeName = 'PKS_' + prjId + '_' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmm');
    const url = saveBase64ToCompanyStorage_(storageFolderId, 'Sites/' + prjId + '/PKS', safeName, b64, cid);
    invalidateManajemenCache_(cid);
    return { success: true, url: url, message: 'Dokumen PKS site berhasil diunggah.' };
  } catch (err) {
    return { success: false, message: 'Gagal mengunggah PKS: ' + err.toString() };
  }
}
