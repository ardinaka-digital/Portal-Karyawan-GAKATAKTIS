// ================================================================================
// NAMA FILE: Login.gs (AUTENTIKASI 3-LAPIS, DETEKSI MASA AKTIF, EMAIL & PROFIL)
// VERSI OPTIMASI: Fast Bootstrap, User-Company Index Cache & Strict Tenant Guard
// ================================================================================

const DEV_USERNAME = 'kaikai';
const DEV_SALT = 'MYCOMPANY_VAULT_SALT_2026_SECURE';

function hashSecret_(rawPassword) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    DEV_SALT + '::' + String(rawPassword || '').trim(),
    Utilities.Charset.UTF_8
  );
  return bytes.map(b => ('0' + (b & 0xFF).toString(16)).slice(-2)).join('');
}

function ensureDeveloperVault_() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('DEV_PASS_HASH')) {
    props.setProperties({
      DEV_USERNAME: DEV_USERNAME,
      DEV_FULL_NAME: 'Andi Ramadhan (Lead Developer)',
      DEV_PASS_HASH: hashSecret_('kaikai123')
    }, false);
  }
  return props;
}

function normalizeDateYMD_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10);
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return '';
}

function isCompanyExpired_(expiredDateVal) {
  const exp = normalizeDateYMD_(expiredDateVal);
  if (!exp) return false;
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  return todayStr > exp;
}

function normalizeWhatsappNumber_(rawWa) {
  let cleaned = String(rawWa || '').trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+62')) {
    cleaned = '0' + cleaned.substring(3);
  } else if (cleaned.startsWith('62') && cleaned.length >= 10) {
    cleaned = '0' + cleaned.substring(2);
  } else if (cleaned.startsWith('8')) {
    cleaned = '0' + cleaned;
  }
  cleaned = cleaned.replace(/[^0-9]/g, '');
  if (cleaned && !cleaned.startsWith('0')) {
    cleaned = '0' + cleaned;
  }
  return cleaned;
}

function generateSecureCompanyId_(regSheet) {
  const companyNum = regSheet.getLastRow() >= 2 ? regSheet.getLastRow() : 1;
  const seqPart = String(companyNum).padStart(3, '0');

  const existingIds = new Set();
  const lastRow = regSheet.getLastRow();
  if (lastRow >= 2) {
    const idVals = regSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < idVals.length; i++) {
      const idStr = String(idVals[i][0] || '').trim().toUpperCase();
      if (idStr) existingIds.add(idStr);
    }
  }

  const digits = '0123456789';
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Tanpa I & O agar mudah dibaca

  for (let attempt = 0; attempt < 25; attempt++) {
    const pool = [];
    for (let d = 0; d < 3; d++) {
      pool.push(digits.charAt(Math.floor(Math.random() * digits.length)));
    }
    for (let l = 0; l < 3; l++) {
      pool.push(letters.charAt(Math.floor(Math.random() * letters.length)));
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const candidate = 'CMP-' + seqPart + '-' + pool.join('');
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }

  return 'CMP-' + seqPart + '-' + String(Date.now()).slice(-6);
}

function recordCompanyLoginActivity_(regSheet, rowIndex, userFullName, role, companyId) {
  const nowStr = getNowWIB_();
  regSheet.getRange(rowIndex, 14, 1, 2).setValues([[nowStr, userFullName + ' (' + role + ')']]);
  if (companyId) {
    invalidateRegistryCache_(companyId);
  }
}

function getSystemBootstrap() {
  try {
    const cache = getScriptCacheSafe_();
    if (cache) {
      try {
        const cachedBootstrap = cache.get('SYS_BOOTSTRAP_CACHE');
        if (cachedBootstrap) {
          return JSON.parse(cachedBootstrap);
        }
      } catch (e) {}
    }

    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('LAST_MIGRATED_SCHEMA_VERSION') !== SCHEMA_VERSION) {
      upgradeExistingDatabases();
    }

    const infra = getOrCreateMasterInfra_();
    const lastRow = infra.regSheet.getLastRow();
    const totalCompanies = lastRow >= 2 ? lastRow - 1 : 0;
    let firstCompanyName = '';
    if (totalCompanies > 0) {
      firstCompanyName = String(infra.regSheet.getRange(2, 2).getValue() || '');
    }

    const payloadResult = {
      isInitialized: totalCompanies > 0,
      totalCompanies: totalCompanies,
      companyName: firstCompanyName,
      schemaVersion: SCHEMA_VERSION
    };

    if (cache) {
      try {
        cache.put('SYS_BOOTSTRAP_CACHE', JSON.stringify(payloadResult), 600);
      } catch (e) {}
    }

    return payloadResult;
  } catch (err) {
    return { isInitialized: false, totalCompanies: 0, error: err.toString() };
  }
}

function registerCompanyInfrastructure(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);

    const companyName = String(payload.companyName || '').trim();
    const ownerName = String(payload.ownerName || '').trim();
    const ownerEmail = String(payload.ownerEmail || '').trim().toLowerCase();
    const ownerWhatsapp = normalizeWhatsappNumber_(payload.ownerWhatsapp);
    const ownerUsername = String(payload.ownerUsername || '').trim().toLowerCase();
    const ownerPassword = String(payload.ownerPassword || '').trim();

    if (!companyName || !ownerName || !ownerEmail || !ownerWhatsapp || !ownerUsername || !ownerPassword) {
      return { success: false, message: 'Semua kolom pendaftaran termasuk Email & WhatsApp Owner wajib diisi lengkap.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      return { success: false, message: 'Format alamat Email Owner tidak valid.' };
    }
    if (ownerWhatsapp.length < 9 || ownerWhatsapp.length > 16) {
      return { success: false, message: 'Format nomor WhatsApp Owner tidak valid (gunakan awalan 08...).' };
    }
    if (ownerPassword.length < 5) {
      return { success: false, message: 'Password Owner minimal terdiri dari 5 karakter.' };
    }
    if (ownerUsername === DEV_USERNAME) {
      return { success: false, message: 'Username "' + DEV_USERNAME + '" dicadangkan khusus untuk sistem.' };
    }

    const infra = getOrCreateMasterInfra_();
    const { sysFolder, masterSS, regSheet, userSheet } = infra;

    const centralLastRow = userSheet.getLastRow();
    if (centralLastRow >= 2) {
      const existingUsers = userSheet.getRange(2, 1, centralLastRow - 1, 1).getValues();
      const dup = existingUsers.some(r => String(r[0]).trim().toLowerCase() === ownerUsername);
      if (dup) {
        return { success: false, message: 'Username Owner "' + ownerUsername + '" sudah digunakan perusahaan lain.' };
      }
    }

    const nowStr = getNowWIB_();
    const expStr = getFutureDateWIB_(30); // Default masa aktif awal 30 hari
    const companyId = generateSecureCompanyId_(regSheet);

    // 1. Folder Perusahaan & 3 Sub-Folder Storage
    const companyFolder = getOrCreateFolder_(sysFolder, companyId + ' - ' + companyName);
    const storageFolder = getOrCreateFolder_(companyFolder, 'Storage_Lampiran');
    getOrCreateFolder_(storageFolder, 'Storage_Foto_Presensi');
    getOrCreateFolder_(storageFolder, 'Storage_Lampiran_Cuti');
    getOrCreateFolder_(storageFolder, 'Storage_Bukti_Keuangan');

    // 2. Buat 4 File Database Fitur
    const createFeatureDB = (fileName) => {
      const ss = SpreadsheetApp.create(fileName);
      DriveApp.getFileById(ss.getId()).moveTo(companyFolder);
      return ss;
    };

    const ssManajemen = createFeatureDB('1_DB_Manajemen_Master_' + companyId);
    const ssPresensi = createFeatureDB('2_DB_Presensi_GPS_' + companyId);
    const ssHC = createFeatureDB('3_DB_Human_Capital_' + companyId);
    const ssKeuangan = createFeatureDB('4_DB_Keuangan_Pajak_' + companyId);

    const shUsers = ensureSheetWithHeaders_(ssManajemen, 'Company_Users', HEADERS_COMPANY_USERS, '#0f766e');
    const shProjects = ensureSheetWithHeaders_(ssManajemen, 'Master_Projects', HEADERS_MASTER_PROJECTS, '#1d4ed8');
    const shShifts = ensureSheetWithHeaders_(ssManajemen, 'Master_Shifts', HEADERS_MASTER_SHIFTS, '#334155');
    ensureSheetWithHeaders_(ssManajemen, 'Shift_Roster', HEADERS_SHIFT_ROSTER, '#b45309');

    const defaultSheetM = ssManajemen.getSheetByName('Sheet1');
    if (defaultSheetM && ssManajemen.getSheets().length > 1) ssManajemen.deleteSheet(defaultSheetM);

    shShifts.getRange(2, 1, 3, 5).setValues([
      ['SH-01', 'Shift 1 Pagi', '07:15', '15:15', 2],
      ['SH-02', 'Shift 2 Siang', '15:15', '23:15', 2],
      ['SH-03', 'Shift 3 Malam', '23:15', '07:15', 2]
    ]);

    const defaultPts = JSON.stringify([
      { id: 'PT-01', label: 'Pos Utama Site', lat: 1.1304, lng: 104.0530, radius: 120 }
    ]);
    shProjects.getRange(2, 1, 1, 9).setValues([
      ['PRJ-01', 'Site Klien Utama - ' + companyName, 1.1304, 104.0530, 120, 4500000, '10%', defaultPts, 'AKTIF']
    ]);

    shUsers.getRange(2, 1, 1, HEADERS_COMPANY_USERS.length).setValues([[
      ownerUsername, ownerPassword, ownerName, 'OWNER', 'Owner Agensi', '',
      'REGULER', 'WEEKEND', 'K/1', 0, 0,
      'SH-01', '{}', 0, 0, 0, 0, 12, 'AKTIF', nowStr
    ]]);

    ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', [
      'LOG_ID', 'DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID', 'SHIFT_ID',
      'CLOCK_IN', 'IN_LAT', 'IN_LNG', 'IN_DIST_M', 'IN_PHOTO_URL',
      'CLOCK_OUT', 'OUT_LAT', 'OUT_LNG', 'OUT_DIST_M', 'OUT_PHOTO_URL',
      'LATE_MIN', 'OVERTIME_MIN', 'STATUS', 'NOTES'
    ], '#0369a1');
    const defP = ssPresensi.getSheetByName('Sheet1');
    if (defP && ssPresensi.getSheets().length > 1) ssPresensi.deleteSheet(defP);

    ensureSheetWithHeaders_(ssHC, 'Leave_Requests', [
      'REQ_ID', 'SUBMITTED_AT', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
      'LEAVE_TYPE', 'START_DATE', 'END_DATE', 'TOTAL_DAYS', 'REASON',
      'ATTACHMENT_URL', 'STATUS', 'REVIEWED_BY'
    ], '#4338ca');
    const defH = ssHC.getSheetByName('Sheet1');
    if (defH && ssHC.getSheets().length > 1) ssHC.deleteSheet(defH);

    ensureSheetWithHeaders_(ssKeuangan, 'Payroll_Slips', [
      'SLIP_ID', 'PERIOD', 'USERNAME', 'FULL_NAME', 'PROJECT_ID', 'STATUS_PTKP',
      'BASE_SALARY', 'ALLOWANCE_FIXED', 'OVERTIME_PAY', 'PENALTY_TOTAL',
      'BPJS_EMP', 'PPH21_TER', 'TAKE_HOME_PAY', 'STATUS', 'GENERATED_AT'
    ], '#0f766e');
    const defK = ssKeuangan.getSheetByName('Sheet1');
    if (defK && ssKeuangan.getSheets().length > 1) ssKeuangan.deleteSheet(defK);

    // 3. Catat ke Registry_Perusahaan & Master_Users Pusat (Dengan Kolom Email & WA Format Teks)
    const storageLimit = typeof DEFAULT_COMPANY_STORAGE_MB !== 'undefined' ? DEFAULT_COMPANY_STORAGE_MB : 100;
    const regRow = [
      companyId, companyName, ownerUsername, ownerName,
      companyFolder.getId(), storageFolder.getId(),
      ssManajemen.getId(), ssPresensi.getId(), ssHC.getId(), ssKeuangan.getId(),
      SCHEMA_VERSION, nowStr, expStr, nowStr, ownerName + ' (OWNER)', storageLimit
    ];
    regSheet.appendRow(regRow);

    // Pastikan header kolom tambahan OWNER_EMAIL & OWNER_WHATSAPP tersedia secara eksplisit
    const baseUserCols = HEADERS_CENTRAL_USERS.length; // 9 kolom utama
    const headerCheck = String(userSheet.getRange(1, baseUserCols + 1).getValue() || '').trim().toUpperCase();
    if (headerCheck !== 'OWNER_EMAIL') {
      const extraHeadersRange = userSheet.getRange(1, baseUserCols + 1, 1, 2);
      extraHeadersRange.setValues([['OWNER_EMAIL', 'OWNER_WHATSAPP']]);
      extraHeadersRange.setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
    }

    const targetUserRow = userSheet.getLastRow() + 1;
    userSheet.getRange(2, baseUserCols + 2, Math.max(targetUserRow - 1, 1), 1).setNumberFormat('@');
    const contactRange = userSheet.getRange(targetUserRow, baseUserCols + 1, 1, 2);
    contactRange.setNumberFormat('@');

    userSheet.getRange(targetUserRow, 1, 1, baseUserCols).setValues([[
      ownerUsername, ownerPassword, ownerName, 'OWNER', 'Owner Agensi',
      companyId, companyName, 'AKTIF', nowStr
    ]]);
    contactRange.setValues([[ownerEmail, String(ownerWhatsapp)]]);

    invalidateRegistryCache_(companyId);
    const links = buildCompanyLinks_(sysFolder.getId(), masterSS.getId(), regRow);

    // 4. Kirim Email Konfirmasi & Informasi Akun Owner
    let emailStatus = { sent: false, note: '' };
    try {
      let webAppUrl = '';
      try {
        webAppUrl = ScriptApp.getService().getUrl() || '';
      } catch (urlErr) {}

      sendCompanyRegistrationEmail_({
        toEmail: ownerEmail,
        ownerWhatsapp: ownerWhatsapp,
        companyId: companyId,
        companyName: companyName,
        ownerName: ownerName,
        ownerUsername: ownerUsername,
        ownerPassword: ownerPassword,
        expiredAt: expStr,
        storageLimitMb: storageLimit,
        webAppUrl: webAppUrl
      });
      emailStatus.sent = true;
    } catch (mailErr) {
      emailStatus.sent = false;
      emailStatus.note = mailErr.message || String(mailErr);
    }

    return {
      success: true,
      emailSent: emailStatus.sent,
      emailNote: emailStatus.note,
      companyId: companyId,
      companyName: companyName,
      expiredAt: expStr,
      isExpired: false,
      links: links,
      user: {
        username: ownerUsername,
        name: ownerName,
        role: 'OWNER',
        jabatan: 'Owner Agensi'
      }
    };
  } catch (err) {
    return { success: false, message: 'Gagal memproses pendaftaran: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function authenticateUser(username, password) {
  try {
    const unameInput = String(username || '').trim().toLowerCase();
    const passInput = String(password || '').trim();

    if (!unameInput || !passInput) {
      return { success: false, message: 'Username dan password wajib diisi.' };
    }
    if (unameInput.length > 100 || passInput.length > 200) {
      return { success: false, message: 'Format kredensial tidak valid.' };
    }

    const infra = getOrCreateMasterInfra_();
    const { sysFolder, masterSS, regSheet, userSheet } = infra;

    // LAPIS 0: Akun Khusus Developer (kaikai) di Brankas Terenkripsi ScriptProperties
    const props = ensureDeveloperVault_();
    if (unameInput === DEV_USERNAME) {
      const savedHash = props.getProperty('DEV_PASS_HASH');
      if (hashSecret_(passInput) === savedHash) {
        return {
          success: true,
          companyId: 'DEV-MASTER',
          companyName: 'GaKa Taktis Developer Console',
          expiredAt: 'UNLIMITED',
          isExpired: false,
          links: {
            sysFolderUrl: 'https://drive.google.com/drive/folders/' + sysFolder.getId(),
            masterUsersUrl: 'https://docs.google.com/spreadsheets/d/' + masterSS.getId()
          },
          user: {
            username: DEV_USERNAME,
            name: props.getProperty('DEV_FULL_NAME') || 'Andi Ramadhan (Developer)',
            role: 'DEVELOPER',
            jabatan: 'System Architect & Developer'
          }
        };
      } else {
        return { success: false, message: 'Password Developer tidak valid.' };
      }
    }

    // LAPIS 1: Cek Akun Owner di DB_Master_Users Pusat
    const centralLast = userSheet.getLastRow();
    if (centralLast >= 2) {
      const cRows = userSheet.getRange(2, 1, centralLast - 1, HEADERS_CENTRAL_USERS.length).getValues();
      for (let i = 0; i < cRows.length; i++) {
        const u = String(cRows[i][0] || '').trim().toLowerCase();
        const p = String(cRows[i][1] || '').trim();
        const status = String(cRows[i][7] || 'AKTIF').trim().toUpperCase();
        if (u === unameInput && p === passInput) {
          if (status !== 'AKTIF') {
            return { success: false, message: 'Akun Owner ini berstatus NON-AKTIF.' };
          }
          const compId = String(cRows[i][5] || '').trim();
          const regFound = findRegistryRowByCompanyId_(regSheet, compId);
          const expDateStr = regFound ? normalizeDateYMD_(regFound.data[12]) : '';
          const expiredFlag = regFound ? isCompanyExpired_(regFound.data[12]) : false;

          if (regFound) {
            recordCompanyLoginActivity_(regSheet, regFound.rowIndex, String(cRows[i][2]).trim(), 'OWNER', compId);
          }

          const links = regFound ? buildCompanyLinks_(sysFolder.getId(), masterSS.getId(), regFound.data) : null;
          return {
            success: true,
            companyId: compId,
            companyName: String(cRows[i][6] || ''),
            expiredAt: expDateStr,
            isExpired: expiredFlag,
            links: links,
            user: {
              username: String(cRows[i][0]).trim(),
              name: String(cRows[i][2]).trim(),
              role: String(cRows[i][3] || 'OWNER').trim().toUpperCase(),
              jabatan: String(cRows[i][4] || 'Owner Agensi').trim()
            }
          };
        }
      }
    }

    // LAPIS 2: Cek Karyawan / HRD / Finance pada Company_Users Perusahaan
    const regLast = regSheet.getLastRow();
    if (regLast >= 2) {
      const regRows = _MEM_REGISTRY_ROWS || regSheet.getRange(2, 1, regLast - 1, HEADERS_REGISTRY.length).getValues();
      _MEM_REGISTRY_ROWS = regRows;

      const cache = getScriptCacheSafe_();
      const hintKey = 'USER_COMP_HINT_' + unameInput;
      let hintedCompId = '';
      if (cache) {
        try { hintedCompId = String(cache.get(hintKey) || '').trim(); } catch (e) {}
      }

      const indexedRegList = regRows.map((reg, idx) => ({ reg: reg, rowIndex: idx + 2 }));
      if (hintedCompId) {
        indexedRegList.sort((a, b) => {
          const aMatch = String(a.reg[0] || '').trim() === hintedCompId ? 0 : 1;
          const bMatch = String(b.reg[0] || '').trim() === hintedCompId ? 0 : 1;
          return aMatch - bMatch;
        });
      }

      for (let r = 0; r < indexedRegList.length; r++) {
        const reg = indexedRegList[r].reg;
        const regRowIndex = indexedRegList[r].rowIndex;
        const compId = String(reg[0] || '').trim();
        const compName = String(reg[1] || '').trim();
        const dbManajemenId = String(reg[6] || '').trim();
        if (!dbManajemenId) continue;

        try {
          const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
          const compUserSheet = ssManajemen.getSheetByName('Company_Users');
          if (!compUserSheet || compUserSheet.getLastRow() < 2) continue;

          const uRows = compUserSheet.getRange(2, 1, compUserSheet.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
          for (let j = 0; j < uRows.length; j++) {
            const u = String(uRows[j][0] || '').trim().toLowerCase();
            const p = String(uRows[j][1] || '').trim();
            const status = String(uRows[j][18] || 'AKTIF').trim().toUpperCase();
            if (u === unameInput && p === passInput) {
              if (status !== 'AKTIF') {
                return { success: false, message: 'Akun Anda berstatus NON-AKTIF. Hubungi HRD/Owner.' };
              }

              if (cache) {
                try { cache.put(hintKey, compId, 21600); } catch (e) {}
              }

              const roleFound = String(uRows[j][3] || 'KARYAWAN').trim().toUpperCase();
              const fullNameFound = String(uRows[j][2]).trim();
              const expDateStr = normalizeDateYMD_(reg[12]);
              const expiredFlag = isCompanyExpired_(reg[12]);

              recordCompanyLoginActivity_(regSheet, regRowIndex, fullNameFound, roleFound, compId);

              const links = buildCompanyLinks_(sysFolder.getId(), masterSS.getId(), reg);
              return {
                success: true,
                companyId: compId,
                companyName: compName,
                expiredAt: expDateStr,
                isExpired: expiredFlag,
                links: links,
                user: {
                  username: String(uRows[j][0]).trim(),
                  name: fullNameFound,
                  role: roleFound,
                  jabatan: String(uRows[j][4] || 'Karyawan').trim(),
                  projectId: String(uRows[j][5] || '').trim()
                }
              };
            }
          }
        } catch (innerErr) {}
      }
    }

    return { success: false, message: 'Username atau password tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Error autentikasi: ' + err.toString() };
  }
}

// ================================================================================
// CEK STATUS MASA AKTIF LIVE (DIPANGGIL SAAT REFRESH / INTERVAL)
// ================================================================================

function checkCompanySubscriptionStatus(companyId) {
  try {
    if (!companyId || companyId === 'DEV-MASTER') {
      return { success: true, isExpired: false, expiredAt: 'UNLIMITED' };
    }
    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan.' };
    }
    const expStr = normalizeDateYMD_(regFound.data[12]);
    return {
      success: true,
      expiredAt: expStr,
      isExpired: isCompanyExpired_(regFound.data[12])
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

// ================================================================================
// UPDATE PROFIL (NAMA & PASSWORD) UNTUK SEMUA ROLE (DENGAN LOCK & TENANT GUARD)
// ================================================================================

function updateUserAccountProfile(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const username = String(payload.username || '').trim().toLowerCase();
    const role = String(payload.role || '').trim().toUpperCase();
    const companyId = String(payload.companyId || '').trim();
    const newName = String(payload.newName || '').trim();
    const currentPassword = String(payload.currentPassword || '').trim();
    const newPassword = String(payload.newPassword || '').trim();

    if (!newName) {
      return { success: false, message: 'Nama lengkap tidak boleh kosong.' };
    }

    if (role === 'DEVELOPER' || username === DEV_USERNAME) {
      const props = ensureDeveloperVault_();
      if (newPassword) {
        if (!currentPassword) {
          return { success: false, message: 'Masukkan password saat ini untuk mengganti password baru.' };
        }
        if (hashSecret_(currentPassword) !== props.getProperty('DEV_PASS_HASH')) {
          return { success: false, message: 'Password saat ini tidak sesuai.' };
        }
        props.setProperty('DEV_PASS_HASH', hashSecret_(newPassword));
      }
      props.setProperty('DEV_FULL_NAME', newName);
      return { success: true, updatedName: newName, message: 'Profil & keamanan akun Developer diperbarui.' };
    }

    const infra = getOrCreateMasterInfra_();
    const { regSheet, userSheet } = infra;

    if (role === 'OWNER') {
      const cLast = userSheet.getLastRow();
      let ownerVerified = false;
      if (cLast >= 2) {
        const cRows = userSheet.getRange(2, 1, cLast - 1, HEADERS_CENTRAL_USERS.length).getValues();
        for (let i = 0; i < cRows.length; i++) {
          const rowUname = String(cRows[i][0]).trim().toLowerCase();
          const rowCompId = String(cRows[i][5]).trim();
          if (rowUname === username && (!companyId || rowCompId === companyId)) {
            if (newPassword) {
              if (!currentPassword || String(cRows[i][1]).trim() !== currentPassword) {
                return { success: false, message: 'Password saat ini tidak sesuai.' };
              }
              userSheet.getRange(i + 2, 2).setValue(newPassword);
            }
            userSheet.getRange(i + 2, 3).setValue(newName);
            ownerVerified = true;
            break;
          }
        }
      }
      if (!ownerVerified) {
        return { success: false, message: 'Data akun Owner tidak ditemukan di pusat.' };
      }

      const regFound = findRegistryRowByCompanyId_(regSheet, companyId);
      if (regFound) {
        regSheet.getRange(regFound.rowIndex, 4).setValue(newName);
        invalidateRegistryCache_(companyId);

        const ssManajemen = SpreadsheetApp.openById(String(regFound.data[6]).trim());
        const compUserSheet = ssManajemen.getSheetByName('Company_Users');
        if (compUserSheet && compUserSheet.getLastRow() >= 2) {
          const uRows = compUserSheet.getRange(2, 1, compUserSheet.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
          for (let j = 0; j < uRows.length; j++) {
            if (String(uRows[j][0]).trim().toLowerCase() === username) {
              if (newPassword) compUserSheet.getRange(j + 2, 2).setValue(newPassword);
              compUserSheet.getRange(j + 2, 3).setValue(newName);
              break;
            }
          }
        }
      }

      return { success: true, updatedName: newName, message: 'Nama dan keamanan akun Owner berhasil diperbarui.' };
    }

    const regFound = findRegistryRowByCompanyId_(regSheet, companyId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan.' };
    }
    const ssManajemen = SpreadsheetApp.openById(String(regFound.data[6]).trim());
    const compUserSheet = ssManajemen.getSheetByName('Company_Users');
    if (!compUserSheet || compUserSheet.getLastRow() < 2) {
      return { success: false, message: 'Tabel user perusahaan kosong.' };
    }

    const uRows = compUserSheet.getRange(2, 1, compUserSheet.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
    for (let j = 0; j < uRows.length; j++) {
      if (String(uRows[j][0]).trim().toLowerCase() === username) {
        if (newPassword) {
          if (!currentPassword || String(uRows[j][1]).trim() !== currentPassword) {
            return { success: false, message: 'Password saat ini tidak sesuai.' };
          }
          compUserSheet.getRange(j + 2, 2).setValue(newPassword);
        }
        compUserSheet.getRange(j + 2, 3).setValue(newName);
        return { success: true, updatedName: newName, message: 'Profil & password akun Anda berhasil diperbarui.' };
      }
    }

    return { success: false, message: 'Akun tidak ditemukan pada perusahaan ini.' };
  } catch (err) {
    return { success: false, message: 'Gagal memperbarui profil: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// EMAIL KONFIRMASI PENDAFTARAN PERUSAHAAN — GaKa Taktis by ARDINAKA Digital
// ================================================================================

function escapeHtmlEmail_(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendCompanyRegistrationEmail_(data) {
  const toEmail = String(data.toEmail || '').trim();
  if (!toEmail) throw new Error('Alamat email tujuan kosong.');

  const companyId = escapeHtmlEmail_(data.companyId || 'CMP-001');
  const companyName = escapeHtmlEmail_(data.companyName || '-');
  const ownerName = escapeHtmlEmail_(data.ownerName || '-');
  const ownerEmail = escapeHtmlEmail_(toEmail);
  const ownerWhatsapp = escapeHtmlEmail_(data.ownerWhatsapp || '-');
  const ownerUsername = escapeHtmlEmail_(data.ownerUsername || '-');
  const ownerPassword = escapeHtmlEmail_(data.ownerPassword || '-');
  const expiredAt = escapeHtmlEmail_(data.expiredAt || '-');
  const storageMb = Number(data.storageLimitMb) || 100;
  const webAppUrl = String(data.webAppUrl || '').trim();

  const subject = `[GaKa Taktis] Terima Kasih, Registrasi Berhasil — ${data.companyName} (${data.companyId})`;

  const plainBody = [
    'GaKa Taktis — Gerbang Administrasi Kantor',
    'by ARDINAKA Digital | Elevate Your Digital Presence',
    '',
    'Terima kasih! Registrasi perusahaan Anda telah berhasil diproses.',
    '',
    'INFORMASI AKUN OWNER & TENANT:',
    `- Company ID      : ${data.companyId}`,
    `- Nama Perusahaan : ${data.companyName}`,
    `- Nama Owner      : ${data.ownerName}`,
    `- Email Terdaftar : ${toEmail}`,
    `- No. WhatsApp    : ${data.ownerWhatsapp || '-'}`,
    `- Username Login  : ${data.ownerUsername}`,
    `- Password Login  : ${data.ownerPassword}`,
    `- Masa Aktif      : 30 Hari (Aktif s/d ${data.expiredAt})`,
    `- Kuota Storage   : ${storageMb} MB`,
    webAppUrl ? `\nAkses Portal Aplikasi: ${webAppUrl}` : '',
    '',
    'by ARDINAKA Digital — Elevate Your Digital Presence',
    'Instagram: https://www.instagram.com/ardinaka.digital | Pemesanan & Support: ARDINAKADIGITAL@gmail.com'
  ].filter(Boolean).join('\n');

  const portalButtonHtml = webAppUrl
    ? `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top: 6px; margin-bottom: 6px;">
        <tr>
          <td align="center">
            <a href="${escapeHtmlEmail_(webAppUrl)}" target="_blank" style="display: block; width: 100%; box-sizing: border-box; padding: 14px 20px; background-color: #0d9488; color: #ffffff; font-family: 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 700; letter-spacing: 0.01em; text-decoration: none; border-radius: 10px; text-align: center;">
              Masuk ke Portal GaKa Taktis &rarr;
            </a>
          </td>
        </tr>
      </table>`
    : '';

  const htmlBody = `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Terima Kasih, Registrasi Berhasil — GaKa Taktis</title>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f1f5f9; padding: 28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #cbd5e1; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.07);">
          
          <!-- 1. HEADER BANNER: MIDNIGHT SLATE (#0f172a) KE DEEP TEAL (#0f766e) + AKSEN AMBER (#f59e0b) -->
          <tr>
            <td style="border-top: 5px solid #f59e0b; background-color: #0f172a; background: linear-gradient(135deg, #0f172a 0%, #0f766e 100%); padding: 30px 26px; text-align: left;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                <tr>
                  <td>
                    <span style="display: inline-block; background-color: rgba(245, 158, 11, 0.16); border: 1px solid #f59e0b; color: #fcd34d; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 5px 12px; border-radius: 999px;">
                      GaKa Taktis &bull; Enterprise Suite
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top: 14px;">
                    <h1 style="margin: 0; font-size: 25px; line-height: 1.25; font-weight: 800; color: #ffffff; letter-spacing: -0.02em;">
                      GaKa Taktis
                    </h1>
                    <p style="margin: 6px 0 0 0; font-size: 13px; line-height: 1.55; color: #cbd5e1; font-weight: 400;">
                      <strong style="color: #ffffff; font-weight: 600;">Gerbang Administrasi Kantor</strong> &mdash; Tenaga Alih Daya, Akuntansi PSAK, Kendali Multi-Tasking, Time-Tracking GPS Multi-Titik, Invoice Client &amp; Site Management
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- BODY CONTENT -->
          <tr>
            <td style="padding: 26px;">
              
              <!-- 2. BANNER STATUS BERHASIL: EMERALD SOFT -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #ecfdf5; border: 1px solid #10b981; border-radius: 12px; margin-bottom: 22px;">
                <tr>
                  <td style="padding: 15px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                      <tr>
                        <td width="28" valign="top" style="font-size: 18px; line-height: 1.2; color: #059669; font-weight: bold;">
                          &#10004;
                        </td>
                        <td style="font-size: 14.5px; line-height: 1.45; font-weight: 700; color: #065f46;">
                          Terima Kasih! Registrasi Perusahaan Berhasil
                          <div style="font-size: 12.5px; font-weight: 400; color: #047857; margin-top: 3px;">
                            Workspace perusahaan Anda telah aktif dan siap digunakan untuk operasional tim.
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <p style="margin: 0 0 18px 0; font-size: 14px; line-height: 1.65; color: #334155;">
                Halo <strong style="color: #0f172a; font-weight: 700;">${ownerName}</strong>,<br>
                Terima kasih telah mempercayakan digitalisasi operasional <strong style="color: #0f172a; font-weight: 700;">${companyName}</strong> kepada <strong style="color: #0f766e; font-weight: 700;">GaKa Taktis</strong>. Berikut adalah ringkasan informasi akun Owner dan detail keanggotaan tenant Anda:
              </p>

              <!-- 3. KARTU RINGKASAN AKUN OWNER & TENANT -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-left: 4px solid #2563eb; border-radius: 12px; margin-bottom: 22px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <div style="font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.07em; color: #1d4ed8; margin-bottom: 12px;">
                      Informasi Akun Owner &amp; Perusahaan
                    </div>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size: 13px; border-collapse: collapse;">
                      <tr>
                        <td width="40%" style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Company ID</td>
                        <td width="60%" style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #0f172a; font-weight: 700; font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Courier New', monospace; letter-spacing: 0.03em;">${companyId}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Nama Perusahaan</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #0f172a; font-weight: 700;">${companyName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Nama Owner</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #0f172a; font-weight: 700;">${ownerName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Email Owner</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #0f172a; font-weight: 600;">${ownerEmail}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">WhatsApp Owner</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #0f172a; font-weight: 700; font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Courier New', monospace;">${ownerWhatsapp}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Username Login</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #1d4ed8; font-weight: 700; font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Courier New', monospace;">${ownerUsername}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Password Login</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe;">
                          <span style="display: inline-block; background-color: #ffffff; border: 1px solid #93c5fd; color: #0f172a; font-weight: 700; font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Courier New', monospace; padding: 3px 9px; border-radius: 6px;">${ownerPassword}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #475569; font-weight: 600;">Masa Aktif</td>
                        <td style="padding: 8px 6px; border-bottom: 1px solid #dbeafe; color: #047857; font-weight: 700;">30 Hari (Aktif s/d ${expiredAt})</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 6px; color: #475569; font-weight: 600;">Kuota Storage</td>
                        <td style="padding: 8px 6px; color: #0f172a; font-weight: 700;">${storageMb} MB</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- 4. PENJELASAN FITUR UTAMA GAKA TAKTIS -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <div style="font-size: 11.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.07em; color: #0f172a; margin-bottom: 10px;">
                      Layanan &amp; Modul Aktif GaKa Taktis
                    </div>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size: 12.5px; line-height: 1.55; color: #334155;">
                      <tr>
                        <td style="padding: 4px 0; vertical-align: top; width: 18px; color: #0d9488; font-weight: bold;">&bull;</td>
                        <td style="padding: 4px 0;"><strong style="color: #0f172a;">Tenaga Alih Daya &amp; Site Management:</strong> Pengelolaan karyawan kontrak/outsourcing, penempatan multi-site klien, pola shift, dan roster mingguan.</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; vertical-align: top; color: #2563eb; font-weight: bold;">&bull;</td>
                        <td style="padding: 4px 0;"><strong style="color: #0f172a;">Time-Tracking GPS Multi-Titik:</strong> Validasi kehadiran lapangan berbasis geofencing multi-koordinat, kamera langsung, dan pencatatan lembur terukur.</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; vertical-align: top; color: #4338ca; font-weight: bold;">&bull;</td>
                        <td style="padding: 4px 0;"><strong style="color: #0f172a;">Kendali Multi-Tasking &amp; Human Capital:</strong> Pemisahan hak akses berbasis peran (Owner, HRD, Finance, Karyawan), pengajuan cuti/izin digital, Surat Peringatan (SP), dan Talent Pool.</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; vertical-align: top; color: #0f766e; font-weight: bold;">&bull;</td>
                        <td style="padding: 4px 0;"><strong style="color: #0f172a;">Akuntansi PSAK &amp; Payroll Otomatis:</strong> Kalkulasi slip gaji otomatis (gaji pokok, tunjangan, lembur, denda keterlambatan, BPJS, PPh 21 TER) serta laporan keuangan standar PSAK.</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; vertical-align: top; color: #d97706; font-weight: bold;">&bull;</td>
                        <td style="padding: 4px 0;"><strong style="color: #0f172a;">Invoice Client Otomatis:</strong> Penagihan ke perusahaan mitra berdasarkan headcount aktual, management fee, PPN 11%, dan PPh 23.</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- 5. TOMBOL PORTAL WEB (JIKA TERSEDIA) -->
              ${portalButtonHtml}

              <p style="margin: 16px 0 0 0; font-size: 12px; line-height: 1.55; color: #64748b; text-align: center;">
                Demi menjaga kerahasiaan akun, segera perbarui password default melalui menu <strong>Pengaturan Profil</strong> setelah login pertama kali.
              </p>

            </td>
          </tr>

          <!-- 6. FOOTER BRANDING: LATAR GELAP #0f172a -->
          <tr>
            <td style="background-color: #0f172a; padding: 24px 26px; text-align: center; border-top: 3px solid #0f766e;">
              <p style="margin: 0; font-size: 14px; font-weight: 800; color: #ffffff; letter-spacing: 0.02em;">
                by <a href="https://www.instagram.com/ardinaka.digital" target="_blank" style="color: #f59e0b; text-decoration: none;">ARDINAKA Digital</a>
              </p>
              <p style="margin: 4px 0 0 0; font-size: 12px; font-weight: 600; color: #38bdf8; letter-spacing: 0.04em; font-style: italic;">
                &ldquo;Elevate Your Digital Presence&rdquo;
              </p>
              <p style="margin: 12px 0 0 0; font-size: 12px; color: #cbd5e1;">
                Instagram: <a href="https://www.instagram.com/ardinaka.digital" target="_blank" style="color: #93c5fd; text-decoration: none; font-weight: 600;">@ardinaka.digital</a>
                &nbsp;&bull;&nbsp;
                Pemesanan &amp; Support: <a href="mailto:ARDINAKADIGITAL@gmail.com" style="color: #93c5fd; text-decoration: none; font-weight: 600;">ARDINAKADIGITAL@gmail.com</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  MailApp.sendEmail({
    to: toEmail,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
    name: 'GaKa Taktis — ARDINAKA Digital'
  });
}

// ================================================================================
// TRIGGER OTORISASI IZIN EMAIL (JALANKAN 1X DI EDITOR APPS SCRIPT)
// ================================================================================
function triggerIzinEmail() {
  const sisaKuota = MailApp.getRemainingDailyQuota();
  Logger.log('Izin MailApp AKTIF. Sisa kuota kirim email hari ini: ' + sisaKuota);
  return { success: true, remainingQuota: sisaKuota };
}