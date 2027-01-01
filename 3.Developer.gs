// ================================================================================
// NAMA FILE: 3.Developer.gs (KONSOL SUPER ADMIN KAIKAI: MONITORING, DUMMY, STORAGE & RESET)
// VERSI: v15.0_UNIFIED_CORE (Tahap 2 Upgrade — Guard Sesi Developer & Cache Lintas Modul)
// ================================================================================

function invalidateDevSummaryCache_() {
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    cache.remove('DEV_COMPANIES_SUMMARY_CACHE');
  } catch (e) {}
}


function guardDeveloperAccess_(sessionToken) {
  if (typeof requireSessionRole_ === 'function') {
    return requireSessionRole_(sessionToken, ['DEVELOPER'], null);
  }
  return { ok: true, legacyFallback: true, session: null };
}

function getDeveloperCompaniesSummary(sessionToken) {
  const authCheck = guardDeveloperAccess_(sessionToken);
  if (!authCheck.ok) return { success: false, message: authCheck.message };
  try {
    const cache = getScriptCacheSafe_();
    if (cache) {
      try {
        const cachedStr = cache.get('DEV_COMPANIES_SUMMARY_CACHE');
        if (cachedStr) {
          const parsed = JSON.parse(cachedStr);
          if (parsed && parsed.success && Array.isArray(parsed.companies)) {
            return parsed;
          }
        }
      } catch (e) {}
    }

    const infra = getOrCreateMasterInfra_();
    const { regSheet } = infra;
    const lastRow = regSheet.getLastRow();

    if (lastRow < 2) {
      const emptyRes = { success: true, companies: [] };
      if (cache) {
        try { cache.put('DEV_COMPANIES_SUMMARY_CACHE', JSON.stringify(emptyRes), 60); } catch (e) {}
      }
      return emptyRes;
    }

    const regRows = regSheet.getRange(2, 1, lastRow - 1, HEADERS_REGISTRY.length).getValues();
    const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const summaries = [];

    for (let i = 0; i < regRows.length; i++) {
      const r = regRows[i];
      const compId = String(r[0] || '').trim();
      if (!compId) continue;

      const dbManajemenId = String(r[6] || '').trim();
      const dbHCId = String(r[8] || '').trim();
      let totalUsers = 0;
      let totalProjects = 0;
      let totalCandidates = 0;
      let folderAccessible = true;

      try {
        const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
        const shUsers = ssManajemen.getSheetByName('Company_Users');
        const shProjects = ssManajemen.getSheetByName('Master_Projects');
        totalUsers = shUsers && shUsers.getLastRow() >= 2 ? shUsers.getLastRow() - 1 : 0;
        totalProjects = shProjects && shProjects.getLastRow() >= 2 ? shProjects.getLastRow() - 1 : 0;

        if (dbHCId) {
          const ssHC = SpreadsheetApp.openById(dbHCId);
          const shTalent = ssHC.getSheetByName('Talent_Pool');
          totalCandidates = shTalent && shTalent.getLastRow() >= 2 ? shTalent.getLastRow() - 1 : 0;
        }
      } catch (e) {
        folderAccessible = false;
      }

      const expiredAt = sharedNormalizeDateYMD_(r[12]);
      const isExpired = expiredAt ? todayStr > expiredAt : false;
      const storageUsage = getCompanyStorageUsage_(compId);

      summaries.push({
        companyId: compId,
        companyName: String(r[1] || '').trim(),
        ownerUsername: String(r[2] || '').trim(),
        ownerName: String(r[3] || '').trim(),
        folderUrl: 'https://drive.google.com/drive/folders/' + String(r[4] || '').trim(),
        dbManajemenUrl: 'https://docs.google.com/spreadsheets/d/' + dbManajemenId,
        schemaVersion: String(r[10] || SCHEMA_VERSION).trim(),
        createdAt: String(r[11] || '').trim(),
        expiredAt: expiredAt || 'Belum Diatur',
        isExpired: isExpired,
        lastLoginAt: String(r[13] || 'Belum Pernah Login').trim(),
        lastLoginUser: String(r[14] || '-').trim(),
        totalUsers: totalUsers,
        totalProjects: totalProjects,
        totalCandidates: totalCandidates,
        storageUsedMB: storageUsage.usedMB,
        storageLimitMB: storageUsage.limitMB,
        storagePercent: storageUsage.percentUsed,
        storageIsFull: storageUsage.isFull,
        folderAccessible: folderAccessible
      });
    }

    const resultPayload = { success: true, schemaVersion: SCHEMA_VERSION, companies: summaries };
    if (cache) {
      try {
        cache.put('DEV_COMPANIES_SUMMARY_CACHE', JSON.stringify(resultPayload), 60);
      } catch (e) {}
    }
    return resultPayload;
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

// ================================================================================
// HELPER NAMA ACAK INDONESIA & UTILITAS GENERATOR SIMULASI
// ================================================================================

function generateRandomIndonesianPerson_(usedNamesSet) {
  const firstNames = [
    'Adi', 'Agung', 'Ahmad', 'Aji', 'Aldi', 'Alif', 'Andi', 'Angga', 'Anisa', 'Arif',
    'Ayu', 'Bagas', 'Bayu', 'Bima', 'Budi', 'Cahya', 'Citra', 'Dani', 'Dedi', 'Desi',
    'Devi', 'Dewi', 'Dimas', 'Dina', 'Dodi', 'Doni', 'Dwi', 'Eka', 'Eko', 'Endah',
    'Erna', 'Fajar', 'Farhan', 'Fauzan', 'Febri', 'Fitri', 'Galih', 'Gilang', 'Gita', 'Hadi',
    'Hendra', 'Heru', 'Ilham', 'Imam', 'Indah', 'Indra', 'Intan', 'Irfan', 'Irma', 'Irwan',
    'Joko', 'Kartika', 'Kevin', 'Kurnia', 'Lestari', 'Linda', 'Lukman', 'Maya', 'Mega', 'Melati',
    'Miftah', 'Muhammad', 'Nadia', 'Nanda', 'Nia', 'Novi', 'Nurul', 'Oki', 'Pandu', 'Putra',
    'Putri', 'Rahmat', 'Raka', 'Rani', 'Ratna', 'Rendi', 'Reza', 'Rian', 'Rina', 'Rio',
    'Riska', 'Rizki', 'Roni', 'Rudi', 'Sari', 'Satria', 'Septian', 'Sinta', 'Siti', 'Sri',
    'Surya', 'Taufik', 'Teguh', 'Tiara', 'Tono', 'Tri', 'Wahyu', 'Widi', 'Wulan', 'Yudi', 'Yuni'
  ];

  const lastNames = [
    'Pratama', 'Saputra', 'Wijaya', 'Santoso', 'Kusuma', 'Hidayat', 'Nugroho', 'Setiawan',
    'Permana', 'Ramadhan', 'Siregar', 'Nasution', 'Lubis', 'Harahap', 'Simanjuntak', 'Tampubolon',
    'Lestari', 'Kartika', 'Anggraini', 'Puspita', 'Sari', 'Rahayu', 'Handayani', 'Wulandari',
    'Utami', 'Maharani', 'Safitri', 'Oktaviani', 'Febrianti', 'Kurniawan', 'Susanto', 'Gunawan',
    'Hermawan', 'Suryadi', 'Mulyadi', 'Firmansyah', 'Ardiansyah', 'Fadillah', 'Hakim', 'Maulana',
    'Zulkarnain', 'Syahputra', 'Prabowo', 'Subagio', 'Wibowo', 'Yulianto', 'Hartono', 'Budiman'
  ];

  for (let attempt = 0; attempt < 200; attempt++) {
    const f = firstNames[Math.floor(Math.random() * firstNames.length)];
    const l = lastNames[Math.floor(Math.random() * lastNames.length)];
    const full = f + ' ' + l;
    if (!usedNamesSet[full.toLowerCase()]) {
      usedNamesSet[full.toLowerCase()] = true;
      return { firstName: f, lastName: l, fullName: full };
    }
  }
  const fallbackNum = Object.keys(usedNamesSet).length + 1;
  const fallback = 'Karyawan Site ' + fallbackNum;
  usedNamesSet[fallback.toLowerCase()] = true;
  return { firstName: 'Karyawan', lastName: 'Site' + fallbackNum, fullName: fallback };
}

function pad2_(n) {
  return typeof sharedPad2_ === 'function' ? sharedPad2_(n) : (n < 10 ? '0' + n : String(n));
}

// ================================================================================
// GENERATOR PERUSAHAAN DUMMY & DATA SIMULASI LENGKAP (4 SITE, 10-20 ORG/SITE,
// PRESENSI JAN-NOV 2026 & KEUANGAN MUTASI BANK MASUK/KELUAR LENGKAP)
// ================================================================================

function createDummyCompanySimulation(payload, sessionToken) {
  const authCheck = guardDeveloperAccess_(sessionToken || (payload && payload.sessionToken));
  if (!authCheck.ok) return { success: false, message: authCheck.message };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);

    const rawCompanyName = String(payload.companyName || '').trim();
    const ownerName = String(payload.ownerName || '').trim();
    const ownerUsername = String(payload.ownerUsername || '').trim().toLowerCase().replace(/\s+/g, '');
    const ownerPassword = String(payload.ownerPassword || '').trim();
    const activeDays = Number(payload.activeDays) || 30;

    if (!rawCompanyName || !ownerName || !ownerUsername || !ownerPassword) {
      return { success: false, message: 'Nama Perusahaan, Nama Owner, Username, dan Password wajib diisi lengkap.' };
    }
    if (ownerUsername === DEV_USERNAME) {
      return { success: false, message: 'Username "' + DEV_USERNAME + '" dicadangkan khusus untuk sistem.' };
    }

    const companyName = rawCompanyName.toUpperCase().indexOf('DUMMY') !== -1
      ? rawCompanyName
      : rawCompanyName + ' [DUMMY]';
    const ownerFullLabel = ownerName.toUpperCase().indexOf('DUMMY') !== -1
      ? ownerName
      : ownerName + ' [DUMMY]';

    const infra = getOrCreateMasterInfra_();
    const { sysFolder, regSheet, userSheet } = infra;

    // Cek duplikasi username di pusat & seluruh perusahaan
    const centralLastRow = userSheet.getLastRow();
    if (centralLastRow >= 2) {
      const existingCentral = userSheet.getRange(2, 1, centralLastRow - 1, 1).getValues();
      if (existingCentral.some(r => String(r[0]).trim().toLowerCase() === ownerUsername)) {
        return { success: false, message: 'Username "' + ownerUsername + '" sudah digunakan akun lain.' };
      }
    }

    const prefix = ownerUsername.replace(/[^a-z0-9]/g, '').slice(0, 10) || 'sim';
    const hrdUsername = prefix + '_hrd';
    const finUsername = prefix + '_fin';

    const regLastCheck = regSheet.getLastRow();
    let maxCmpNum = 0;

    if (regLastCheck >= 2) {
      const regCheckRows = regSheet.getRange(2, 1, regLastCheck - 1, HEADERS_REGISTRY.length).getValues();
      for (let r = 0; r < regCheckRows.length; r++) {
        const existingIdStr = String(regCheckRows[r][0] || '');
        const m = existingIdStr.match(/CMP-(\d+)/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > maxCmpNum) maxCmpNum = n;
        }

        const dbMId = String(regCheckRows[r][6] || '').trim();
        if (!dbMId) continue;
        try {
          const ssCheck = SpreadsheetApp.openById(dbMId);
          const shUCheck = ssCheck.getSheetByName('Company_Users');
          if (shUCheck && shUCheck.getLastRow() >= 2) {
            const uCheckList = shUCheck.getRange(2, 1, shUCheck.getLastRow() - 1, 1).getValues().map(x => String(x[0]).trim().toLowerCase());
            if (uCheckList.indexOf(ownerUsername) !== -1 || uCheckList.indexOf(hrdUsername) !== -1 || uCheckList.indexOf(finUsername) !== -1) {
              return { success: false, message: 'Username "' + ownerUsername + '" atau turunannya sudah dipakai. Gunakan username lain.' };
            }
          }
        } catch (e) {}
      }
    }

    const nowStr = getNowWIB_();
    const todayStr = getTodayYMDWIB_();
    const expStr = getFutureDateWIB_(activeDays);
    const companyId = 'CMP-' + String(maxCmpNum + 1).padStart(3, '0');

    // 1. Buat Folder Perusahaan & 3 Sub-Folder Storage (Struktur Tetap)
    const companyFolder = getOrCreateFolder_(sysFolder, companyId + ' - ' + companyName);
    const storageFolder = getOrCreateFolder_(companyFolder, 'Storage_Lampiran');
    getOrCreateFolder_(storageFolder, 'Storage_Foto_Presensi');
    getOrCreateFolder_(storageFolder, 'Storage_Dokumen_HR');
    getOrCreateFolder_(storageFolder, 'Storage_Bukti_Keuangan');

    const createFeatureDB = (fileName) => {
      const ss = SpreadsheetApp.create(fileName);
      DriveApp.getFileById(ss.getId()).moveTo(companyFolder);
      return ss;
    };

    const ssManajemen = createFeatureDB('1_DB_Manajemen_Master_' + companyId);
    const ssPresensi = createFeatureDB('2_DB_Presensi_GPS_' + companyId);
    const ssHC = createFeatureDB('3_DB_Human_Capital_' + companyId);
    const ssKeuangan = createFeatureDB('4_DB_Keuangan_Pajak_' + companyId);

    // ============================================================================
    // 2. DATABASE 1: DB_MANAJEMEN_MASTER (3 Shift, 4 Site, 10-20 Karyawan Acak/Site)
    // ============================================================================
    const shUsers = ensureSheetWithHeaders_(ssManajemen, 'Company_Users', HEADERS_COMPANY_USERS, '#0f766e');
    const shProjects = ensureSheetWithHeaders_(ssManajemen, 'Master_Projects', HEADERS_MASTER_PROJECTS, '#1d4ed8');
    const shShifts = ensureSheetWithHeaders_(ssManajemen, 'Master_Shifts', HEADERS_MASTER_SHIFTS, '#334155');
    const shRoster = ensureSheetWithHeaders_(ssManajemen, 'Shift_Roster', HEADERS_SHIFT_ROSTER, '#b45309');

    const defM = ssManajemen.getSheetByName('Sheet1');
    if (defM && ssManajemen.getSheets().length > 1) ssManajemen.deleteSheet(defM);

    shShifts.getRange(2, 1, 3, 5).setValues([
      ['SH-01', 'Shift 1 Pagi [DUMMY]', '07:15', '15:15', 2],
      ['SH-02', 'Shift 2 Siang [DUMMY]', '15:15', '23:15', 2],
      ['SH-03', 'Shift 3 Malam [DUMMY]', '23:15', '07:15', 2]
    ]);

    const sitesConfig = [
      {
        id: 'PRJ-01',
        name: 'Site Kawasan Industri Batamindo [DUMMY]',
        lat: 1.0622,
        lng: 104.0185,
        radius: 150,
        billing: 4850000,
        mgmtFeePct: 10,
        mgmtFeeStr: '10%',
        points: [
          { id: 'PT-01', label: 'Pos Utama Gate 1 Batamindo', lat: 1.0622, lng: 104.0185, radius: 150 },
          { id: 'PT-02', label: 'Gudang Logistik Lot 14', lat: 1.0630, lng: 104.0192, radius: 120 }
        ],
        rolesPool: ['Security Guard', 'Danru Security', 'Operator Produksi', 'Admin Gudang', 'Teknisi Utility']
      },
      {
        id: 'PRJ-02',
        name: 'Site Pelabuhan & Logistik Batu Ampar [DUMMY]',
        lat: 1.1618,
        lng: 104.0012,
        radius: 180,
        billing: 4750000,
        mgmtFeePct: 12,
        mgmtFeeStr: '12%',
        points: [
          { id: 'PT-01', label: 'Dermaga Utama Batu Ampar', lat: 1.1618, lng: 104.0012, radius: 180 },
          { id: 'PT-02', label: 'Pos Kontainer Utara', lat: 1.1625, lng: 104.0020, radius: 140 }
        ],
        rolesPool: ['Checker Logistik', 'Operator Forklift', 'Security Pelabuhan', 'Admin Tally', 'Driver Operasional']
      },
      {
        id: 'PRJ-03',
        name: 'Site Perkantoran & Mall Batam Centre [DUMMY]',
        lat: 1.1304,
        lng: 104.0530,
        radius: 130,
        billing: 4550000,
        mgmtFeePct: 10,
        mgmtFeeStr: '10%',
        points: [
          { id: 'PT-01', label: 'Lobby Utama Gedung', lat: 1.1304, lng: 104.0530, radius: 130 }
        ],
        rolesPool: ['Cleaning Service', 'Receptionist', 'Teknisi Gedung (MEP)', 'Security Lobby', 'Kurir Internal']
      },
      {
        id: 'PRJ-04',
        name: 'Site Galangan & Offshore Tanjung Uncang [DUMMY]',
        lat: 1.0785,
        lng: 103.9125,
        radius: 200,
        billing: 5150000,
        mgmtFeePct: 12,
        mgmtFeeStr: '12%',
        points: [
          { id: 'PT-01', label: 'Pos Utama Shipyard', lat: 1.0785, lng: 103.9125, radius: 200 },
          { id: 'PT-02', label: 'Workshop Fabrikasi B', lat: 1.0793, lng: 103.9134, radius: 150 }
        ],
        rolesPool: ['Helper Fabrikasi', 'Safety Officer (HSE)', 'Security Patroli', 'Admin Proyek', 'Rigger Lapangan']
      }
    ];

    const projectRows = sitesConfig.map(s => [
      s.id, s.name, s.lat, s.lng, s.radius, s.billing, s.mgmtFeeStr, JSON.stringify(s.points), 'AKTIF'
    ]);
    shProjects.getRange(2, 1, projectRows.length, HEADERS_MASTER_PROJECTS.length).setValues(projectRows);

    const rosterTemplates = [
      {
        str: '{"1":"SH-01","2":"SH-01","3":"SH-01","4":"SH-01","5":"SH-01","6":"SH-01","0":"OFF"}',
        arr: ['SH-01', 'SH-01', 'SH-01', 'SH-01', 'SH-01', 'SH-01', 'OFF'],
        defaultShift: 'SH-01'
      },
      {
        str: '{"1":"SH-02","2":"SH-02","3":"SH-02","4":"SH-02","5":"SH-02","6":"OFF","0":"SH-02"}',
        arr: ['SH-02', 'SH-02', 'SH-02', 'SH-02', 'SH-02', 'OFF', 'SH-02'],
        defaultShift: 'SH-02'
      },
      {
        str: '{"1":"OFF","2":"SH-03","3":"SH-03","4":"SH-03","5":"SH-03","6":"SH-03","0":"SH-03"}',
        arr: ['OFF', 'SH-03', 'SH-03', 'SH-03', 'SH-03', 'SH-03', 'SH-03'],
        defaultShift: 'SH-03'
      }
    ];

    const ptkpOptions = ['TK/0', 'TK/0', 'K/0', 'K/1', 'K/2'];
    const usedNamesSet = {};
    const allUsersRows = [];
    const rosterRows = [];
    const fieldEmployees = [];

    allUsersRows.push([
      ownerUsername, ownerPassword, ownerFullLabel, 'OWNER', 'Owner Perusahaan [DUMMY]', '',
      'REGULER', 'WEEKEND', 'K/1', 0, 0, 'SH-01', '{}', 0, 0, 0, 0, 12, 'AKTIF', nowStr
    ]);
    allUsersRows.push([
      hrdUsername, ownerPassword, 'Rina Kartika [DUMMY]', 'HRD', 'Manager HRD & HC [DUMMY]', 'PRJ-01',
      'REGULER', 'WEEKEND', 'TK/0', 6500000, 750000, 'SH-01', '{}', 2000, 50000, 50000, 200000, 12, 'AKTIF', nowStr
    ]);
    allUsersRows.push([
      finUsername, ownerPassword, 'Dimas Pratama [DUMMY]', 'FINANCE', 'Spv Finance & Pajak [DUMMY]', 'PRJ-01',
      'REGULER', 'WEEKEND', 'K/0', 6800000, 800000, 'SH-01', '{}', 2000, 50000, 50000, 200000, 12, 'AKTIF', nowStr
    ]);

    let empSeq = 1;
    const siteCountsSummary = [];

    sitesConfig.forEach((site, sIdx) => {
      const countInSite = 12 + Math.floor(Math.random() * 7);
      siteCountsSummary.push({ site: site, count: countInSite });

      for (let k = 0; k < countInSite; k++) {
        const person = generateRandomIndonesianPerson_(usedNamesSet);
        const empUsername = prefix + '_s' + (sIdx + 1) + '_' + String(empSeq).padStart(2, '0');
        empSeq++;

        const isShifter = (k % 3 !== 0);
        const workType = isShifter ? 'SHIFTER' : 'REGULER';
        const offRule = isShifter ? 'NONE' : 'WEEKEND';
        const jabatan = site.rolesPool[k % site.rolesPool.length];
        const ptkp = ptkpOptions[(k + sIdx) % ptkpOptions.length];

        const baseSalary = (site.billing - 550000) + ((k % 4) * 150000);
        const allowanceFixed = 300000 + ((k % 5) * 100000);
        const latePenaltyMin = 2000;
        const noClockInPenalty = 50000;
        const noClockOutPenalty = 50000;
        const alphaPenaltyDay = 150000;
        const leaveQuota = 10 + (k % 3);

        const rTpl = rosterTemplates[(k + sIdx) % rosterTemplates.length];
        const shiftId = isShifter ? rTpl.defaultShift : 'SH-01';
        const rosterJsonStr = isShifter ? rTpl.str : '{}';

        allUsersRows.push([
          empUsername,
          ownerPassword,
          person.fullName,
          'KARYAWAN',
          jabatan,
          site.id,
          workType,
          offRule,
          ptkp,
          baseSalary,
          allowanceFixed,
          shiftId,
          rosterJsonStr,
          latePenaltyMin,
          noClockInPenalty,
          noClockOutPenalty,
          alphaPenaltyDay,
          leaveQuota,
          'AKTIF',
          nowStr
        ]);

        if (isShifter) {
          rosterRows.push([
            empUsername,
            person.fullName,
            site.id,
            rTpl.arr[0], rTpl.arr[1], rTpl.arr[2], rTpl.arr[3], rTpl.arr[4], rTpl.arr[5], rTpl.arr[6],
            nowStr
          ]);
        }

        fieldEmployees.push({
          username: empUsername,
          fullName: person.fullName,
          jabatan: jabatan,
          site: site,
          workType: workType,
          shiftId: shiftId,
          rosterArr: isShifter ? rTpl.arr : ['SH-01', 'SH-01', 'SH-01', 'SH-01', 'SH-01', 'OFF', 'OFF'],
          baseSalary: baseSalary,
          allowanceFixed: allowanceFixed,
          latePenaltyMin: latePenaltyMin,
          noClockInPenalty: noClockInPenalty,
          noClockOutPenalty: noClockOutPenalty,
          alphaPenaltyDay: alphaPenaltyDay
        });
      }
    });

    shUsers.getRange(2, 1, allUsersRows.length, HEADERS_COMPANY_USERS.length).setValues(allUsersRows);
    if (rosterRows.length > 0) {
      shRoster.getRange(2, 1, rosterRows.length, HEADERS_SHIFT_ROSTER.length).setValues(rosterRows);
    }

    // ============================================================================
    // 3. DATABASE 2: DB_PRESENSI_GPS (JANUARI 2026 S/D NOVEMBER 2026 LENGKAP!)
    // ============================================================================
    const shAtt = ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', HEADERS_ATTENDANCE_LOGS, '#0369a1');
    const shOt = ensureSheetWithHeaders_(ssPresensi, 'Overtime_Logs', HEADERS_OVERTIME_LOGS, '#0369a1');
    const defP = ssPresensi.getSheetByName('Sheet1');
    if (defP && ssPresensi.getSheets().length > 1) ssPresensi.deleteSheet(defP);

    const shiftTimesMap = {
      'SH-01': { startH: 7, startM: 15, endH: 15, endM: 15 },
      'SH-02': { startH: 15, startM: 15, endH: 23, endM: 15 },
      'SH-03': { startH: 23, startM: 15, endH: 7, endM: 15 }
    };

    const startSimDate = new Date(Date.UTC(2026, 0, 1));
    const endSimParts = todayStr.split('-').map(Number);
    const endSimDate = (endSimParts.length === 3 && endSimParts[0] === 2026)
      ? new Date(Date.UTC(endSimParts[0], endSimParts[1] - 1, endSimParts[2]))
      : new Date(Date.UTC(2026, 10, 21));

    const attendanceRows = [];
    const overtimeRows = [];
    const leaveRows = [];

    const monthlySiteMetrics = {};
    const ensureMonthSiteMetric = (ym, pid) => {
      const k = ym + '|' + pid;
      if (!monthlySiteMetrics[k]) {
        monthlySiteMetrics[k] = {
          overtimePay: 0,
          overtimeMin: 0,
          penaltyTotal: 0,
          lateCount: 0,
          alphaCount: 0
        };
      }
      return monthlySiteMetrics[k];
    };

    let attCounter = 1;
    let otCounter = 1;
    let lvCounter = 1;

    for (let dt = new Date(startSimDate.getTime()); dt.getTime() <= endSimDate.getTime(); dt.setUTCDate(dt.getUTCDate() + 1)) {
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      const ymStr = y + '-' + pad2_(m);
      const dateStr = ymStr + '-' + pad2_(d);
      const isToday = (dateStr === todayStr);
      const jsDay = dt.getUTCDay();
      const rosterIdx = jsDay === 0 ? 6 : (jsDay - 1);

      for (let eIdx = 0; eIdx < fieldEmployees.length; eIdx++) {
        const emp = fieldEmployees[eIdx];
        const scheduledShift = emp.rosterArr[rosterIdx];
        if (!scheduledShift || scheduledShift === 'OFF') continue;

        const mMetric = ensureMonthSiteMetric(ymStr, emp.site.id);
        const sTime = shiftTimesMap[scheduledShift] || shiftTimesMap['SH-01'];

        const roll = ((d * 31) + (eIdx * 17) + (m * 13) + Math.floor(Math.random() * 100)) % 100;

        if (!isToday && roll < 2) {
          attendanceRows.push([
            'ATT-' + ymStr.replace('-', '') + '-' + String(attCounter++).padStart(5, '0'),
            dateStr, emp.username, emp.fullName, emp.site.id, scheduledShift,
            '-', 0, 0, 0, '',
            '-', 0, 0, 0, '',
            0, 0, 'ALPHA', '[DUMMY] Tidak hadir tanpa keterangan'
          ]);
          mMetric.penaltyTotal += emp.alphaPenaltyDay;
          mMetric.alphaCount += 1;
          continue;
        }

        if (!isToday && roll >= 2 && roll < 4) {
          const isSakit = (eIdx + d) % 2 === 0;
          const statusShort = isSakit ? 'SAKIT' : 'CUTI';
          attendanceRows.push([
            'ATT-' + ymStr.replace('-', '') + '-' + String(attCounter++).padStart(5, '0'),
            dateStr, emp.username, emp.fullName, emp.site.id, 'HC-LEAVE',
            '-', 0, 0, 0, '',
            '-', 0, 0, 0, '',
            0, 0, statusShort, isSakit ? '[DUMMY] Surat Keterangan Dokter' : '[DUMMY] Cuti Tahunan Disetujui'
          ]);

          if (lvCounter <= 35 && d % 5 === 0) {
            leaveRows.push([
              'LV-' + ymStr.replace('-', '') + '-' + String(lvCounter++).padStart(3, '0'),
              dateStr, emp.username, emp.fullName, emp.site.id,
              isSakit ? 'SAKIT' : 'CUTI_TAHUNAN', dateStr, dateStr, 1,
              isSakit ? '[DUMMY] Demam & Istirahat Dokter' : '[DUMMY] Keperluan Keluarga',
              '', 'APPROVED', 'Rina Kartika [DUMMY]', 'Disetujui HRD'
            ]);
          }
          continue;
        }

        const latJitter = ((eIdx % 7) - 3) * 0.00004;
        const lngJitter = ((d % 7) - 3) * 0.00004;
        const distM = 8 + ((eIdx + d) % 38);
        const ptLabel = emp.site.points[0].label;

        let lateMin = 0;
        let statusLabel = 'HADIR';
        let clockInStr = '';

        if (roll >= 4 && roll < 16) {
          lateMin = 5 + ((eIdx * 3 + d * 5) % 38);
          statusLabel = 'TERLAMBAT';
          const totalInMin = (sTime.startH * 60 + sTime.startM + lateMin) % (24 * 60);
          const inH = Math.floor(totalInMin / 60);
          const inM = totalInMin % 60;
          const inS = (eIdx * 11 + d) % 59;
          clockInStr = pad2_(inH) + ':' + pad2_(inM) + ':' + pad2_(inS);

          mMetric.penaltyTotal += (lateMin * emp.latePenaltyMin);
          mMetric.lateCount += 1;
        } else {
          const earlyMin = 2 + ((eIdx + d) % 13);
          const totalInMin = (sTime.startH * 60 + sTime.startM - earlyMin + 24 * 60) % (24 * 60);
          const inH = Math.floor(totalInMin / 60);
          const inM = totalInMin % 60;
          const inS = (eIdx * 7 + d * 3) % 59;
          clockInStr = pad2_(inH) + ':' + pad2_(inM) + ':' + pad2_(inS);
        }

        let clockOutStr = '';
        let outLat = 0;
        let outLng = 0;
        let outDist = 0;
        let otMin = 0;
        let noteText = lateMin > 0
          ? ('[DUMMY] Terlambat ' + lateMin + ' menit @ ' + ptLabel)
          : ('[DUMMY] Tepat Waktu @ ' + ptLabel);

        if (!isToday) {
          if (roll >= 16 && roll < 19) {
            clockOutStr = '';
            noteText += ' | Lupa Absen Pulang';
            mMetric.penaltyTotal += emp.noClockOutPenalty;
          } else {
            if (roll >= 19 && roll < 27) {
              otMin = ((eIdx + d) % 2 === 0) ? 60 : 120;
              const otPay = Math.round((otMin / 60) * (emp.baseSalary / 173) * 1.5);
              mMetric.overtimeMin += otMin;
              mMetric.overtimePay += otPay;

              if (otCounter <= 60 && (eIdx + d) % 4 === 0) {
                const otEndTotal = (sTime.endH * 60 + sTime.endM + otMin) % (24 * 60);
                const otStartStr = pad2_(sTime.endH) + ':' + pad2_(sTime.endM);
                const otEndStr = pad2_(Math.floor(otEndTotal / 60)) + ':' + pad2_(otEndTotal % 60);
                overtimeRows.push([
                  'OT-' + ymStr.replace('-', '') + '-' + String(otCounter++).padStart(3, '0'),
                  dateStr, emp.username, emp.fullName, emp.site.id,
                  otStartStr, otEndStr, otMin,
                  '[DUMMY] Lembur Operasional & Pengawalan Site', '',
                  'APPROVED', 'Rina Kartika [DUMMY]'
                ]);
              }
            }

            const extraOut = otMin > 0 ? otMin : (2 + ((eIdx + d) % 12));
            const totalOutMin = (sTime.endH * 60 + sTime.endM + extraOut) % (24 * 60);
            const outH = Math.floor(totalOutMin / 60);
            const outM = totalOutMin % 60;
            const outS = (eIdx * 13 + d * 5) % 59;
            clockOutStr = pad2_(outH) + ':' + pad2_(outM) + ':' + pad2_(outS);
            outLat = Number((emp.site.lat + latJitter).toFixed(6));
            outLng = Number((emp.site.lng + lngJitter).toFixed(6));
            outDist = distM + 2;
          }
        }

        attendanceRows.push([
          'ATT-' + ymStr.replace('-', '') + '-' + String(attCounter++).padStart(5, '0'),
          dateStr, emp.username, emp.fullName, emp.site.id, scheduledShift,
          clockInStr, Number((emp.site.lat + latJitter).toFixed(6)), Number((emp.site.lng + lngJitter).toFixed(6)), distM, '',
          clockOutStr, outLat, outLng, outDist, '',
          lateMin, otMin, statusLabel, noteText
        ]);
      }
    }

    if (fieldEmployees.length >= 2) {
      overtimeRows.push([
        'OT-PENDING-001', todayStr, fieldEmployees[0].username, fieldEmployees[0].fullName, fieldEmployees[0].site.id,
        '15:15', '17:15', 120, '[DUMMY] Pengawalan Bongkar Muat Ekstra', '', 'PENDING', ''
      ]);
      overtimeRows.push([
        'OT-PENDING-002', todayStr, fieldEmployees[1].username, fieldEmployees[1].fullName, fieldEmployees[1].site.id,
        '15:15', '18:15', 180, '[DUMMY] Back-up Personel Cuti Mendadak', '', 'PENDING', ''
      ]);
    }

    if (attendanceRows.length > 0) {
      shAtt.getRange(2, 1, attendanceRows.length, HEADERS_ATTENDANCE_LOGS.length).setValues(attendanceRows);
    }
    if (overtimeRows.length > 0) {
      shOt.getRange(2, 1, overtimeRows.length, HEADERS_OVERTIME_LOGS.length).setValues(overtimeRows);
    }

    // ============================================================================
    // 4. DATABASE 3: DB_HUMAN_CAPITAL (Leave_Requests, Warning_Letters, Talent_Pool)
    // ============================================================================
    const shLeaves = ensureSheetWithHeaders_(ssHC, 'Leave_Requests', HEADERS_LEAVE_REQUESTS, '#4338ca');
    const shWarnings = ensureSheetWithHeaders_(ssHC, 'Warning_Letters', HEADERS_WARNING_LETTERS, '#991b1b');
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');
    const defH = ssHC.getSheetByName('Sheet1');
    if (defH && ssHC.getSheets().length > 1) ssHC.deleteSheet(defH);

    if (fieldEmployees.length >= 4) {
      leaveRows.push([
        'LV-PENDING-001', todayStr, fieldEmployees[2].username, fieldEmployees[2].fullName, fieldEmployees[2].site.id,
        'CUTI_TAHUNAN', addDaysYMD_(todayStr, 3), addDaysYMD_(todayStr, 4), 2,
        '[DUMMY] Acara Pernikahan Keluarga', '', 'PENDING', '', ''
      ]);
      leaveRows.push([
        'LV-PENDING-002', todayStr, fieldEmployees[3].username, fieldEmployees[3].fullName, fieldEmployees[3].site.id,
        'IZIN_KHUSUS', addDaysYMD_(todayStr, 1), addDaysYMD_(todayStr, 1), 1,
        '[DUMMY] Pengurusan Dokumen Kependudukan', '', 'PENDING', '', ''
      ]);
    }

    if (leaveRows.length > 0) {
      shLeaves.getRange(2, 1, leaveRows.length, HEADERS_LEAVE_REQUESTS.length).setValues(leaveRows);
    }

    const warningRows = [];
    for (let w = 0; w < Math.min(6, fieldEmployees.length); w++) {
      const empW = fieldEmployees[w * 3] || fieldEmployees[w];
      const spLvl = w % 3 === 0 ? 'SP-2' : 'SP-1';
      const issuedDt = '2026-' + pad2_(4 + w) + '-15';
      warningRows.push([
        'SP-2026-' + String(w + 1).padStart(3, '0'),
        issuedDt,
        empW.username,
        empW.fullName,
        empW.site.id,
        spLvl,
        w % 2 === 0 ? '[DUMMY] Keterlambatan Berulang > 4x Sebulan' : '[DUMMY] Kelalaian Absen Pulang & Seragam',
        'Teguran tertulis resmi dari HRD berdasarkan rekap presensi bulanan site.',
        addDaysYMD_(issuedDt, 180),
        '',
        'Rina Kartika [DUMMY]',
        'AKTIF'
      ]);
    }
    if (warningRows.length > 0) {
      shWarnings.getRange(2, 1, warningRows.length, HEADERS_WARNING_LETTERS.length).setValues(warningRows);
    }

    const stagesPool = ['NEW', 'SCREENING', 'INTERVIEW', 'OFFERING', 'NEW', 'INTERVIEW', 'SCREENING', 'HIRED'];
    const eduPool = ['SMA/SMK', 'D3 Manajemen', 'S1 Akuntansi', 'SMK Teknik', 'SMA', 'D3 Teknik Elektro', 'S1 Psikologi', 'SMK Pelayaran'];
    const domPool = ['Batam Centre', 'Batu Aji', 'Tiban Indah', 'Bengkong', 'Sagulung', 'Nagoya', 'Sekupang', 'Nongsa'];
    const talentRows = [];

    for (let t = 0; t < 8; t++) {
      const candPerson = generateRandomIndonesianPerson_(usedNamesSet);
      const targetSite = sitesConfig[t % sitesConfig.length];
      const posName = targetSite.rolesPool[t % targetSite.rolesPool.length];
      const stg = stagesPool[t];
      talentRows.push([
        'TP-2026-' + String(t + 1).padStart(3, '0'),
        todayStr,
        candPerson.fullName + ' [DUMMY]',
        posName,
        t % 2 === 0 ? 'SHIFTER' : 'REGULER',
        targetSite.id,
        '08127010' + String(1000 + t * 137),
        candPerson.firstName.toLowerCase() + '.dummy' + (t + 1) + '@example.com',
        eduPool[t],
        1 + (t % 5),
        domPool[t],
        '',
        '',
        stg,
        stg === 'INTERVIEW' ? addDaysYMD_(todayStr, 2) : '',
        '[DUMMY] Kandidat siap penempatan ' + targetSite.name,
        nowStr
      ]);
    }
    shTalent.getRange(2, 7, talentRows.length, 1).setNumberFormat('@STRING@');
    shTalent.getRange(2, 1, talentRows.length, HEADERS_TALENT_POOL.length).setValues(talentRows);

    // ============================================================================
    // 5. DATABASE 4: DB_KEUANGAN_PAJAK (11 PERIODE JAN-NOV 2026)
    // ============================================================================
    if (typeof ensureKeuanganSchemas_ === 'function') {
      ensureKeuanganSchemas_(ssKeuangan);
    }
    const defK = ssKeuangan.getSheetByName('Sheet1');
    if (defK && ssKeuangan.getSheets().length > 1) ssKeuangan.deleteSheet(defK);

    const shKeuPeriode = ssKeuangan.getSheetByName(KEU_SHEETS.PERIODE_MASTER);
    const shKeuDetail = ssKeuangan.getSheetByName(KEU_SHEETS.TRANSAKSI_DETAIL);
    const shKeuReq = ensureKeuPengajuanSheet_(ssKeuangan);

    const siteSalarySummary = {};
    let totalAllEmployees = fieldEmployees.length;
    let totalBillingWeighted = 0;

    sitesConfig.forEach(s => {
      const empsInSite = fieldEmployees.filter(e => e.site.id === s.id);
      const sumGajiTunj = empsInSite.reduce((acc, e) => acc + e.baseSalary + e.allowanceFixed, 0);
      const sumGajiPokok = empsInSite.reduce((acc, e) => acc + e.baseSalary, 0);
      siteSalarySummary[s.id] = {
        site: s,
        hc: empsInSite.length,
        sumGajiTunj: sumGajiTunj,
        sumGajiPokok: sumGajiPokok
      };
      totalBillingWeighted += (empsInSite.length * s.billing);
    });

    const avgBillableRate = totalAllEmployees > 0 ? Math.round(totalBillingWeighted / totalAllEmployees) : 4800000;

    const keuReqRows = [];
    if (fieldEmployees.length >= 6) {
      keuReqRows.push(
        ['REQ-DMY-001', fieldEmployees[0].username, '2026-09-10', 'KASBON', 2400000, '[DUMMY] Pinjaman Renovasi Rumah', 'APPROVED', 1200000, 400000, ''],
        ['REQ-DMY-002', fieldEmployees[4].username, '2026-10-05', 'KASBON', 1500000, '[DUMMY] Biaya Pendidikan Anak', 'APPROVED', 1000000, 500000, ''],
        ['REQ-DMY-003', fieldEmployees[8].username, '2026-10-18', 'KASBON', 1200000, '[DUMMY] Kebutuhan Keluarga Mendesak', 'APPROVED', 900000, 300000, ''],
        ['REQ-DMY-004', fieldEmployees[12].username, '2026-11-08', 'REIMBURSE', 385000, '[DUMMY] Klaim BBM & Tol Patroli Site', 'APPROVED', 0, 0, ''],
        ['REQ-DMY-005', fieldEmployees[15].username, todayStr, 'KASBON', 2000000, '[DUMMY] Pengajuan Pinjaman Karyawan', 'PENDING', 2000000, 500000, ''],
        ['REQ-DMY-006', fieldEmployees[18].username, todayStr, 'REIMBURSE', 450000, '[DUMMY] Klaim Pembelian Perlengkapan P3K Site', 'PENDING', 0, 0, '']
      );
      shKeuReq.getRange(2, 1, keuReqRows.length, 10).setValues(keuReqRows);
    }

    const periodeMasterRows = [];
    const allDetailRows = [];
    let trxSeq = 1;

    let saldoMandiri = 285000000;
    let saldoBca = 195000000;
    let saldoBni = 95000000;

    for (let monthNum = 1; monthNum <= 11; monthNum++) {
      const ym = '2026-' + pad2_(monthNum);
      const tglPayroll = ym + '-28';
      const tglInvoice = ym + '-25';
      const tglOps = ym + '-15';
      const isCurrentMonth = (monthNum === 11);

      const periodeDetails = [];

      sitesConfig.forEach((site, sIdx) => {
        const sSum = siteSalarySummary[site.id];
        const mMetric = ensureMonthSiteMetric(ym, site.id);
        const bankTerimaCoa = (sIdx % 2 === 0) ? '1-101' : '1-102';
        const bankTerimaNama = (sIdx % 2 === 0) ? 'Bank Mandiri' : 'Bank BCA';

        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'COGS',
          tanggal: tglPayroll,
          site_unit: site.name,
          kategori_transaksi: 'Gaji Pokok & Tunjangan Site',
          keterangan: '[DUMMY] Payroll Gaji & Tunjangan (' + sSum.hc + ' Personel)',
          kode_bank_coa: '1-102',
          nama_bank: 'Bank BCA',
          nominal: sSum.sumGajiTunj,
          ppn: 0,
          pph23: 0,
          persen_lunas: 100,
          coa_debit: '5-101',
          coa_kredit: '2-107'
        });

        if (mMetric.overtimePay > 0) {
          periodeDetails.push({
            id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
            id_periode: ym,
            tipe_bagian: 'COGS',
            tanggal: tglPayroll,
            site_unit: site.name,
            kategori_transaksi: 'Upah Lembur Tenaga Kerja Site',
            keterangan: '[DUMMY] Lembur Approved (' + Math.round(mMetric.overtimeMin / 60) + ' Jam)',
            kode_bank_coa: '1-102',
            nama_bank: 'Bank BCA',
            nominal: mMetric.overtimePay,
            ppn: 0,
            pph23: 0,
            persen_lunas: 100,
            coa_debit: '5-101',
            coa_kredit: '2-107'
          });
        }

        const bpjsPerusahaan = Math.round(sSum.sumGajiPokok * 0.0624);
        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'COGS',
          tanggal: tglPayroll,
          site_unit: site.name,
          kategori_transaksi: 'Iuran BPJS Kesehatan & TK (Perusahaan)',
          keterangan: '[DUMMY] Iuran BPJS Porsi Perusahaan (' + sSum.hc + ' Personel)',
          kode_bank_coa: '1-101',
          nama_bank: 'Bank Mandiri',
          nominal: bpjsPerusahaan,
          ppn: 0,
          pph23: 0,
          persen_lunas: 100,
          coa_debit: '5-102',
          coa_kredit: '2-104'
        });

        const cadanganThr = Math.round(sSum.sumGajiPokok / 12);
        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'AKRUAL',
          tanggal: tglPayroll,
          site_unit: site.name,
          kategori_transaksi: 'Akrual Cadangan THR (1/12)',
          keterangan: '[DUMMY] Penyisihan Cadangan THR PSAK 24',
          kode_bank_coa: '1-102',
          nama_bank: 'Bank BCA',
          nominal: cadanganThr,
          ppn: 0,
          pph23: 0,
          persen_lunas: 100,
          coa_debit: '5-103',
          coa_kredit: '2-105'
        });

        const bpjsKaryawan = Math.round(sSum.sumGajiPokok * 0.03);
        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'AKRUAL',
          tanggal: tglPayroll,
          site_unit: site.name,
          kategori_transaksi: 'Potongan BPJS Karyawan (3%)',
          keterangan: '[DUMMY] Potongan BPJS Kes & JHT Karyawan',
          kode_bank_coa: '1-101',
          nama_bank: 'Bank Mandiri',
          nominal: bpjsKaryawan,
          ppn: 0,
          pph23: 0,
          persen_lunas: 100,
          coa_debit: '2-107',
          coa_kredit: '2-104'
        });

        if (mMetric.penaltyTotal > 0) {
          periodeDetails.push({
            id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
            id_periode: ym,
            tipe_bagian: 'AKRUAL',
            tanggal: tglPayroll,
            site_unit: site.name,
            kategori_transaksi: 'Potongan Denda Keterlambatan / Absensi',
            keterangan: '[DUMMY] Denda Absensi (' + mMetric.lateCount + 'x Telat, ' + mMetric.alphaCount + 'x Alpha)',
            kode_bank_coa: '1-102',
            nama_bank: 'Bank BCA',
            nominal: mMetric.penaltyTotal,
            ppn: 0,
            pph23: 0,
            persen_lunas: 100,
            coa_debit: '2-107',
            coa_kredit: '4-201'
          });
        }

        const dasarReimburse = (sSum.hc * site.billing) + bpjsPerusahaan + mMetric.overtimePay;
        const persenLunasReimburse = isCurrentMonth && (sIdx >= 2) ? 50 : 100;
        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'PENDAPATAN',
          tanggal: tglInvoice,
          site_unit: site.name,
          kategori_transaksi: 'Reimburse Gaji & Tunjangan Klien',
          keterangan: '[DUMMY] Invoice Reimburse Tenaga Kerja (' + sSum.hc + ' Personel)',
          kode_bank_coa: bankTerimaCoa,
          nama_bank: bankTerimaNama,
          nominal: dasarReimburse,
          ppn: 0,
          pph23: 0,
          persen_lunas: persenLunasReimburse,
          coa_debit: bankTerimaCoa,
          coa_kredit: '4-101'
        });

        const mgmtFeeNominal = Math.round(dasarReimburse * (site.mgmtFeePct / 100));
        const ppnNominal = Math.round(mgmtFeeNominal * 0.11);
        const pph23Nominal = Math.round(mgmtFeeNominal * 0.02);
        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'PENDAPATAN',
          tanggal: tglInvoice,
          site_unit: site.name,
          kategori_transaksi: 'Management Fee / Jasa Pengelolaan',
          keterangan: '[DUMMY] Management Fee ' + site.mgmtFeeStr + ' ' + site.name,
          kode_bank_coa: bankTerimaCoa,
          nama_bank: bankTerimaNama,
          nominal: mgmtFeeNominal,
          ppn: ppnNominal,
          pph23: pph23Nominal,
          persen_lunas: persenLunasReimburse,
          coa_debit: bankTerimaCoa,
          coa_kredit: '4-102'
        });
      });

      if (monthNum >= 9) {
        const totalCicilanBulanIni = monthNum === 9 ? 400000 : 1200000;
        periodeDetails.push({
          id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
          id_periode: ym,
          tipe_bagian: 'AKRUAL',
          tanggal: tglPayroll,
          site_unit: sitesConfig[0].name,
          kategori_transaksi: 'Potongan Kasbon Karyawan',
          keterangan: '[DUMMY] Pemotongan Cicilan Kasbon Karyawan Periode ' + ym,
          kode_bank_coa: '1-102',
          nama_bank: 'Bank BCA',
          nominal: totalCicilanBulanIni,
          ppn: 0,
          pph23: 0,
          persen_lunas: 100,
          coa_debit: '2-107',
          coa_kredit: '1-106'
        });
      }

      periodeDetails.push({
        id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
        id_periode: ym,
        tipe_bagian: 'PENDAPATAN',
        tanggal: tglPayroll,
        site_unit: 'Kantor Pusat (HO)',
        kategori_transaksi: 'Pendapatan Jasa Giro & Bunga Bank',
        keterangan: '[DUMMY] Jasa Giro Bulanan Rekening Perusahaan',
        kode_bank_coa: '1-101',
        nama_bank: 'Bank Mandiri',
        nominal: 425000 + (monthNum * 15000),
        ppn: 0,
        pph23: 0,
        persen_lunas: 100,
        coa_debit: '1-101',
        coa_kredit: '4-202'
      });

      const opsHoNominal = 8500000 + ((monthNum % 3) * 750000);
      periodeDetails.push({
        id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
        id_periode: ym,
        tipe_bagian: 'OPERASIONAL',
        tanggal: tglOps,
        site_unit: 'Kantor Pusat (HO)',
        kategori_transaksi: 'Operasional & ATK Kantor Pusat',
        keterangan: '[DUMMY] Sewa Kantor, Listrik, Internet & ATK HO',
        kode_bank_coa: '1-103',
        nama_bank: 'Bank BNI',
        nominal: opsHoNominal,
        ppn: 0,
        pph23: 0,
        persen_lunas: 100,
        coa_debit: '6-101',
        coa_kredit: '1-103'
      });

      const rekrutNominal = 2750000 + ((monthNum % 4) * 450000);
      periodeDetails.push({
        id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
        id_periode: ym,
        tipe_bagian: 'OPERASIONAL',
        tanggal: tglOps,
        site_unit: 'Kantor Pusat (HO)',
        kategori_transaksi: 'Biaya Rekrutmen, Pelatihan & MCU',
        keterangan: '[DUMMY] MCU & Sertifikasi Tenaga Kerja Baru',
        kode_bank_coa: '1-102',
        nama_bank: 'Bank BCA',
        nominal: rekrutNominal,
        ppn: 0,
        pph23: 0,
        persen_lunas: 100,
        coa_debit: '5-106',
        coa_kredit: '1-102'
      });

      periodeDetails.push({
        id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
        id_periode: ym,
        tipe_bagian: 'OPERASIONAL',
        tanggal: tglPayroll,
        site_unit: 'Kantor Pusat (HO)',
        kategori_transaksi: 'Beban Administrasi Bank & Transfer Payroll',
        keterangan: '[DUMMY] Biaya BI-FAST / Bulk Transfer Gaji Karyawan',
        kode_bank_coa: '1-102',
        nama_bank: 'Bank BCA',
        nominal: 325000,
        ppn: 0,
        pph23: 0,
        persen_lunas: 100,
        coa_debit: '6-103',
        coa_kredit: '1-102'
      });

      periodeDetails.push({
        id_detail: 'TRX-' + ym.replace('-', '') + '-' + String(trxSeq++).padStart(4, '0'),
        id_periode: ym,
        tipe_bagian: 'OPERASIONAL',
        tanggal: tglPayroll,
        site_unit: 'Kantor Pusat (HO)',
        kategori_transaksi: 'Beban Penyusutan Aset Tetap (Non-Kas)',
        keterangan: '[DUMMY] Penyusutan Kendaraan & Perangkat IT Kantor',
        kode_bank_coa: '1-102',
        nama_bank: 'Bank BCA',
        nominal: 3500000,
        ppn: 0,
        pph23: 0,
        persen_lunas: 100,
        coa_debit: '6-102',
        coa_kredit: '1-202'
      });

      const bankSnapshot = {
        '1-101': saldoMandiri,
        '1-102': saldoBca,
        '1-103': saldoBni
      };

      const sisaPiutang = isCurrentMonth ? 98500000 : 18500000;
      const sisaKasbonPeriod = monthNum >= 9 ? 3100000 : 1500000;

      periodeMasterRows.push([
        ym,
        'Konsolidasi All Site',
        JSON.stringify(bankSnapshot),
        sisaPiutang,
        6500000,
        sisaKasbonPeriod,
        Math.max(12000000, 32000000 - (monthNum * 1500000)),
        420000000,
        35000000 + (monthNum * 3500000),
        14500000,
        500000000,
        totalAllEmployees + 2,
        totalAllEmployees,
        monthNum % 3 === 0 ? 1 : 0,
        avgBillableRate,
        isCurrentMonth ? 12500000 : 0,
        nowStr
      ]);

      periodeDetails.forEach(d => {
        allDetailRows.push([
          d.id_detail, d.id_periode, d.tipe_bagian, d.tanggal, d.site_unit,
          d.kategori_transaksi, d.keterangan, d.kode_bank_coa, d.nama_bank,
          d.nominal, d.ppn, d.pph23, d.persen_lunas, d.coa_debit, d.coa_kredit
        ]);
      });

      if (typeof syncToLegacyCodeGsSheets_ === 'function') {
        syncToLegacyCodeGsSheets_(ssKeuangan, ym, periodeDetails, {
          rekening_payroll_coa: '1-102',
          rekening_payroll_nama: 'Bank BCA',
          rekening_bpjs_coa: '1-101',
          rekening_bpjs_nama: 'Bank Mandiri'
        }, nowStr);
      }

      saldoMandiri += 14500000;
      saldoBca += 11200000;
      saldoBni += 3400000;
    }

    if (shKeuPeriode && periodeMasterRows.length > 0) {
      shKeuPeriode.getRange(2, 1, periodeMasterRows.length, periodeMasterRows[0].length).setValues(periodeMasterRows);
    }
    if (shKeuDetail && allDetailRows.length > 0) {
      shKeuDetail.getRange(2, 1, allDetailRows.length, allDetailRows[0].length).setValues(allDetailRows);
    }

    // ============================================================================
    // 6. DAFTARKAN KE REGISTRY_PERUSAHAAN & MASTER_USERS PUSAT
    // ============================================================================
    const regRow = [
      companyId, companyName, ownerUsername, ownerFullLabel,
      companyFolder.getId(), storageFolder.getId(),
      ssManajemen.getId(), ssPresensi.getId(), ssHC.getId(), ssKeuangan.getId(),
      SCHEMA_VERSION, nowStr, expStr, 'Belum Pernah Login', '-', DEFAULT_COMPANY_STORAGE_MB
    ];
    regSheet.appendRow(regRow);

    userSheet.appendRow([
      ownerUsername, ownerPassword, ownerFullLabel, 'OWNER', 'Owner Perusahaan [DUMMY]',
      companyId, companyName, 'AKTIF', nowStr
    ]);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(companyId, ['registry', 'storage', 'dev']);
    } else {
      invalidateRegistryCache_(companyId);
      invalidateDevSummaryCache_();
    }

    const siteBreakdownText = siteCountsSummary.map(x => x.site.id + ': ' + x.count + ' org').join(', ');

    return {
      success: true,
      companyId: companyId,
      companyName: companyName,
      credentials: {
        owner: ownerUsername,
        hrd: hrdUsername,
        finance: finUsername,
        sampleEmployee: fieldEmployees.length > 0 ? fieldEmployees[0].username : '',
        password: ownerPassword
      },
      message: 'Perusahaan simulasi "' + companyName + '" (' + companyId + ') berhasil dibuat! ' +
        'Terisi 4 Site (' + siteBreakdownText + '), ' + attendanceRows.length.toLocaleString('id-ID') +
        ' log presensi (Jan–Nov 2026), dan 11 periode laporan keuangan & mutasi bank.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal membuat akun dummy simulasi: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function updateCompanyExpiryDate(companyId, newExpiredDate, sessionToken) {
  const authCheck = guardDeveloperAccess_(sessionToken);
  if (!authCheck.ok) return { success: false, message: authCheck.message };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const cleanDate = sharedNormalizeDateYMD_(newExpiredDate);
    if (!cleanDate) {
      return { success: false, message: 'Tanggal masa aktif tidak valid.' };
    }

    const cell = infra.regSheet.getRange(regFound.rowIndex, 13);
    cell.setNumberFormat('@STRING@');
    cell.setValue(cleanDate);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(companyId, ['registry', 'storage', 'dev']);
    } else {
      invalidateRegistryCache_(companyId);
      invalidateDevSummaryCache_();
    }

    return {
      success: true,
      message: 'Masa aktif ' + regFound.data[1] + ' diperbarui hingga ' + cleanDate + '.'
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function updateCompanyStorageLimit(companyId, newLimitMB, sessionToken) {
  const authCheck = guardDeveloperAccess_(sessionToken);
  if (!authCheck.ok) return { success: false, message: authCheck.message };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const parsedLimit = Number(newLimitMB);
    if (isNaN(parsedLimit) || parsedLimit < 10) {
      return { success: false, message: 'Kapasitas minimal penyimpanan adalah 10 MB.' };
    }

    infra.regSheet.getRange(regFound.rowIndex, 16).setValue(parsedLimit);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(companyId, ['registry', 'storage', 'dev']);
    } else {
      invalidateRegistryCache_(companyId);
      invalidateDevSummaryCache_();
    }

    return {
      success: true,
      message: 'Batas penyimpanan ' + regFound.data[1] + ' diperbarui menjadi ' + parsedLimit + ' MB.'
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function resetCompanyDatabaseClean(companyId, sessionToken) {
  const authCheck = guardDeveloperAccess_(sessionToken);
  if (!authCheck.ok) return { success: false, message: authCheck.message };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const reg = regFound.data;
    const compName = String(reg[1] || '').trim();
    const ownerUsername = String(reg[2] || '').trim().toLowerCase();
    const ownerName = String(reg[3] || '').trim();
    const dbManajemenId = String(reg[6] || '').trim();
    const dbPresensiId = String(reg[7] || '').trim();
    const dbHCId = String(reg[8] || '').trim();
    const dbKeuanganId = String(reg[9] || '').trim();
    const nowStr = getNowWIB_();

    let ownerPass = 'pass123';
    const cLast = infra.userSheet.getLastRow();
    if (cLast >= 2) {
      const cRows = infra.userSheet.getRange(2, 1, cLast - 1, HEADERS_CENTRAL_USERS.length).getValues();
      for (let i = 0; i < cRows.length; i++) {
        if (String(cRows[i][0]).trim().toLowerCase() === ownerUsername) {
          ownerPass = String(cRows[i][1] || 'pass123').trim();
          break;
        }
      }
    }

    if (dbManajemenId) {
      const ssM = SpreadsheetApp.openById(dbManajemenId);
      const shUsers = ensureSheetWithHeaders_(ssM, 'Company_Users', HEADERS_COMPANY_USERS, '#0f766e');
      writeSheetTableFast_(shUsers, HEADERS_COMPANY_USERS, '#0f766e', [[
        ownerUsername, ownerPass, ownerName, 'OWNER', 'Owner Agensi', '',
        'REGULER', 'WEEKEND', 'K/1', 0, 0,
        'SH-01', '{}', 0, 0, 0, 0, 12, 'AKTIF', nowStr
      ]]);

      const shPrj = ensureSheetWithHeaders_(ssM, 'Master_Projects', HEADERS_MASTER_PROJECTS, '#1d4ed8');
      writeSheetTableFast_(shPrj, HEADERS_MASTER_PROJECTS, '#1d4ed8', []);

      const shShift = ensureSheetWithHeaders_(ssM, 'Master_Shifts', HEADERS_MASTER_SHIFTS, '#334155');
      writeSheetTableFast_(shShift, HEADERS_MASTER_SHIFTS, '#334155', [['SH-01', 'Shift 1 Pagi', '07:15', '15:15', 2]]);

      const shRoster = ensureSheetWithHeaders_(ssM, 'Shift_Roster', HEADERS_SHIFT_ROSTER, '#b45309');
      writeSheetTableFast_(shRoster, HEADERS_SHIFT_ROSTER, '#b45309', []);

      const shDaily = ssM.getSheetByName('Shifter_Daily_Schedules');
      if (shDaily && shDaily.getLastRow() >= 2) {
        shDaily.getRange(2, 1, shDaily.getLastRow() - 1, shDaily.getLastColumn()).clearContent();
      }
    }

    const clearAllSheetsData = (ssId) => {
      if (!ssId) return;
      const ss = SpreadsheetApp.openById(ssId);
      ss.getSheets().forEach(sh => {
        if (sh.getLastRow() >= 2) {
          sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
        }
      });
    };

    clearAllSheetsData(dbPresensiId);
    clearAllSheetsData(dbHCId);
    clearAllSheetsData(dbKeuanganId);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(companyId);
    } else {
      invalidateRegistryCache_(companyId);
      invalidateCompanyStorageCache_(companyId);
      if (typeof invalidateManajemenCache_ === 'function') invalidateManajemenCache_(companyId);
      invalidateDevSummaryCache_();
    }

    return {
      success: true,
      message: 'Seluruh data operasional "' + compName + '" berhasil di-reset bersih. Akun login Owner tetap aktif.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal mereset database perusahaan: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function deleteCompanyPermanently(companyId, sessionToken) {
  const authCheck = guardDeveloperAccess_(sessionToken);
  if (!authCheck.ok) return { success: false, message: authCheck.message };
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
    const compName = String(reg[1] || '').trim();
    const companyFolderId = String(reg[4] || '').trim();

    if (companyFolderId) {
      try {
        const folder = DriveApp.getFolderById(companyFolderId);
        folder.setTrashed(true);
      } catch (driveErr) {}
    }

    regSheet.deleteRow(regFound.rowIndex);

    const cLast = userSheet.getLastRow();
    if (cLast >= 2) {
      const cRows = userSheet.getRange(2, 1, cLast - 1, HEADERS_CENTRAL_USERS.length).getValues();
      for (let i = cRows.length - 1; i >= 0; i--) {
        if (String(cRows[i][5] || '').trim() === String(companyId).trim()) {
          userSheet.deleteRow(i + 2);
        }
      }
    }

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(companyId);
    } else {
      invalidateRegistryCache_(companyId);
      invalidateCompanyStorageCache_(companyId);
      if (typeof invalidateManajemenCache_ === 'function') invalidateManajemenCache_(companyId);
      invalidateDevSummaryCache_();
    }

    return {
      success: true,
      message: 'Perusahaan "' + compName + '" beserta seluruh folder dan databasenya telah dihapus permanen.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal menghapus perusahaan secara permanen: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
