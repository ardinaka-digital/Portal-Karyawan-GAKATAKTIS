// ================================================================================
// NAMA FILE: 2.Login.gs (AUTENTIKASI 3-LAPIS, HASHING AMAN, SESSION TOKEN,
//            DETEKSI MASA AKTIF, EMAIL & PROFIL)
// VERSI: v15.0_UNIFIED_CORE (Tahap 1 Upgrade)
// ================================================================================

const DEV_USERNAME = 'kaikai';
const LEGACY_DEV_SALT_FALLBACK = 'MYCOMPANY_VAULT_SALT_2026_SECURE';
const HASH_PREFIX = 'sha256$';

function getDevSalt_() {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('DEV_SALT');
  if (!salt) {
    // Jika vault lama sudah ada tanpa DEV_SALT tersimpan, gunakan salt legacy agar akun tidak terkunci
    if (props.getProperty('DEV_PASS_HASH')) {
      return LEGACY_DEV_SALT_FALLBACK;
    }
    salt = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('DEV_SALT', salt);
  }
  return salt;
}

function hashSecret_(rawPassword, customSalt) {
  const salt = customSalt || getDevSalt_();
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + '::' + String(rawPassword || '').trim(),
    Utilities.Charset.UTF_8
  );
  return bytes.map(function (b) {
    return ('0' + (b & 0xFF).toString(16)).slice(-2);
  }).join('');
}

function hashUserPassword_(rawPassword) {
  return HASH_PREFIX + hashSecret_(rawPassword);
}

function verifyPasswordMatch_(rawInput, storedValue) {
  const input = String(rawInput || '').trim();
  const stored = String(storedValue || '').trim();
  if (!input || !stored) return false;
  if (stored.indexOf(HASH_PREFIX) === 0) {
    const targetHex = stored.substring(HASH_PREFIX.length);
    return hashSecret_(input) === targetHex || hashSecret_(input, LEGACY_DEV_SALT_FALLBACK) === targetHex;
  }
  // Kompatibilitas mundur untuk password lama yang belum di-hash
  return stored === input;
}

function ensureDeveloperVault_() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('DEV_PASS_HASH')) {
    const initialSalt = props.getProperty('DEV_SALT') || (Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
    // Ambil password awal dari ScriptProperty DEV_INITIAL_PASS bila sudah diset manual, jika belum pakai fallback bootstrap
    const initialPass = props.getProperty('DEV_INITIAL_PASS') || 'kaikai123';
    props.setProperties({
      DEV_USERNAME: DEV_USERNAME,
      DEV_SALT: initialSalt,
      DEV_FULL_NAME: 'Andi Ramadhan (Lead Developer)',
      DEV_PASS_HASH: hashSecret_(initialPass, initialSalt)
    }, false);
    if (props.getProperty('DEV_INITIAL_PASS')) {
      props.deleteProperty('DEV_INITIAL_PASS');
    }
  }
  return props;
}

// Wrapper kompatibilitas mundur (delegasi ke 1.Code.gs agar nol duplikasi)
function normalizeDateYMD_(val) {
  return sharedNormalizeDateYMD_(val);
}

function normalizeWhatsappNumber_(rawWa) {
  return sharedNormalizeWhatsapp_(rawWa);
}

function escapeHtmlEmail_(val) {
  return sharedEscapeHtml_(val);
}

function isCompanyExpired_(expiredDateVal) {
  const exp = sharedNormalizeDateYMD_(expiredDateVal);
  if (!exp) return false;
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  return todayStr > exp;
}

function generateSecureCompanyId_(regSheet) {
  const companyNum = regSheet.getLastRow() >= 2 ? regSheet.getLastRow() : 1;
  const seqPart = String(companyNum).padStart(3, '0');

  const existingIds = {};
  const lastRow = regSheet.getLastRow();
  if (lastRow >= 2) {
    const idVals = regSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < idVals.length; i++) {
      const idStr = String(idVals[i][0] || '').trim().toUpperCase();
      if (idStr) existingIds[idStr] = true;
    }
  }

  const digits = '0123456789';
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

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
    if (!existingIds[candidate]) {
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
    const ownerWhatsapp = sharedNormalizeWhatsapp_(payload.ownerWhatsapp);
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
      const dup = existingUsers.some(function (r) { return String(r[0]).trim().toLowerCase() === ownerUsername; });
      if (dup) {
        return { success: false, message: 'Username Owner "' + ownerUsername + '" sudah digunakan perusahaan lain.' };
      }
    }

    const nowStr = getNowWIB_();
    const expStr = getFutureDateWIB_(30);
    const companyId = generateSecureCompanyId_(regSheet);
    const storedPassword = hashUserPassword_(ownerPassword);

    // 1. Folder Perusahaan & 3 Sub-Folder Storage
    const companyFolder = getOrCreateFolder_(sysFolder, companyId + ' - ' + companyName);
    const storageFolder = getOrCreateFolder_(companyFolder, 'Storage_Lampiran');
    getOrCreateFolder_(storageFolder, 'Storage_Foto_Presensi');
    getOrCreateFolder_(storageFolder, 'Storage_Lampiran_Cuti');
    getOrCreateFolder_(storageFolder, 'Storage_Bukti_Keuangan');

    // 2. Buat 4 File Database Fitur dengan skema lengkap dari 1.Code.gs
    const createFeatureDB = function (fileName) {
      const ss = SpreadsheetApp.create(fileName);
      DriveApp.getFileById(ss.getId()).moveTo(companyFolder);
      return ss;
    };

    const ssManajemen = createFeatureDB('1_DB_Manajemen_Master_' + companyId);
    const ssPresensi = createFeatureDB('2_DB_Presensi_GPS_' + companyId);
    const ssHC = createFeatureDB('3_DB_Human_Capital_' + companyId);
    const ssKeuangan = createFeatureDB('4_DB_Keuangan_Pajak_' + companyId);

    const shUsers = ensureSheetWithHeaders_(ssManajemen, 'Company_Users', getSchemaHeaders_('Company_Users'), '#0f766e');
    const shProjects = ensureSheetWithHeaders_(ssManajemen, 'Master_Projects', getSchemaHeaders_('Master_Projects'), '#1d4ed8');
    const shShifts = ensureSheetWithHeaders_(ssManajemen, 'Master_Shifts', getSchemaHeaders_('Master_Shifts'), '#334155');
    ensureSheetWithHeaders_(ssManajemen, 'Shift_Roster', getSchemaHeaders_('Shift_Roster'), '#b45309');
    const shOfficeRules = ensureSheetWithHeaders_(ssManajemen, 'Office_Work_Rules', getSchemaHeaders_('Office_Work_Rules'), '#0f172a');
    ensureSheetWithHeaders_(ssManajemen, 'Shifter_Daily_Schedules', getSchemaHeaders_('Shifter_Daily_Schedules'), '#0369a1');

    const defaultSheetM = ssManajemen.getSheetByName('Sheet1');
    if (defaultSheetM && ssManajemen.getSheets().length > 1) ssManajemen.deleteSheet(defaultSheetM);

    shShifts.getRange(2, 1, 3, 5).setValues([
      ['SH-01', 'Shift 1 Pagi', '07:15', '15:15', 2],
      ['SH-02', 'Shift 2 Siang', '15:15', '23:15', 2],
      ['SH-03', 'Shift 3 Malam', '23:15', '07:15', 2]
    ]);

    shOfficeRules.getRange(2, 1, 1, 3).setValues([
      ['DEFAULT', JSON.stringify(sharedGetDefaultOfficeWorkRules_()), nowStr]
    ]);

    const defaultPts = JSON.stringify([
      { id: 'PT-01', label: 'Pos Utama Site', lat: 1.1304, lng: 104.0530, radius: 120 }
    ]);
    shProjects.getRange(2, 1, 1, 9).setValues([
      ['PRJ-01', 'Site Klien Utama - ' + companyName, 1.1304, 104.0530, 120, 4500000, '10%', defaultPts, 'AKTIF']
    ]);

    shUsers.getRange(2, 1, 1, HEADERS_COMPANY_USERS.length).setValues([[
      ownerUsername, storedPassword, ownerName, 'OWNER', 'Owner Agensi', '',
      'REGULER', 'WEEKEND', 'K/1', 0, 0,
      'SH-01', '{}', 0, 0, 0, 0, 12, 'AKTIF', nowStr
    ]]);

    ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', getSchemaHeaders_('Attendance_Logs'), '#0369a1');
    ensureSheetWithHeaders_(ssPresensi, 'Overtime_Logs', getSchemaHeaders_('Overtime_Logs'), '#0369a1');
    const defP = ssPresensi.getSheetByName('Sheet1');
    if (defP && ssPresensi.getSheets().length > 1) ssPresensi.deleteSheet(defP);

    ensureSheetWithHeaders_(ssHC, 'Leave_Requests', getSchemaHeaders_('Leave_Requests'), '#4338ca');
    ensureSheetWithHeaders_(ssHC, 'Warning_Letters', getSchemaHeaders_('Warning_Letters'), '#991b1b');
    ensureSheetWithHeaders_(ssHC, 'Talent_Pool', getSchemaHeaders_('Talent_Pool'), '#0f766e');
    const defH = ssHC.getSheetByName('Sheet1');
    if (defH && ssHC.getSheets().length > 1) ssHC.deleteSheet(defH);

    ensureSheetWithHeaders_(ssKeuangan, 'Payroll_Slips', getSchemaHeaders_('Payroll_Slips'), '#0f766e');
    ensureSheetWithHeaders_(ssKeuangan, 'Client_Invoices', getSchemaHeaders_('Client_Invoices'), '#0f766e');
    ensureSheetWithHeaders_(ssKeuangan, 'Cash_Ledger', getSchemaHeaders_('Cash_Ledger'), '#334155');
    const defK = ssKeuangan.getSheetByName('Sheet1');
    if (defK && ssKeuangan.getSheets().length > 1) ssKeuangan.deleteSheet(defK);

    // 3. Catat ke Registry_Perusahaan & Master_Users Pusat
    const storageLimit = typeof DEFAULT_COMPANY_STORAGE_MB !== 'undefined' ? DEFAULT_COMPANY_STORAGE_MB : 100;
    const regRow = [
      companyId, companyName, ownerUsername, ownerName,
      companyFolder.getId(), storageFolder.getId(),
      ssManajemen.getId(), ssPresensi.getId(), ssHC.getId(), ssKeuangan.getId(),
      SCHEMA_VERSION, nowStr, expStr, nowStr, ownerName + ' (OWNER)', storageLimit
    ];
    regSheet.appendRow(regRow);

    const baseUserCols = HEADERS_CENTRAL_USERS.length;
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
      ownerUsername, storedPassword, ownerName, 'OWNER', 'Owner Agensi',
      companyId, companyName, 'AKTIF', nowStr
    ]]);
    contactRange.setValues([[ownerEmail, String(ownerWhatsapp)]]);

    invalidateAllTenantCaches_(companyId, ['registry', 'dev']);
    const links = buildCompanyLinks_(sysFolder.getId(), masterSS.getId(), regRow);

    const sessionToken = createSessionToken_({
      username: ownerUsername,
      name: ownerName,
      role: 'OWNER',
      companyId: companyId
    });

    // 4. Kirim Email Konfirmasi Pendaftaran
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
      sessionToken: sessionToken,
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

    // LAPIS 0: Akun Developer di ScriptProperties Vault
    const props = ensureDeveloperVault_();
    if (unameInput === DEV_USERNAME) {
      const savedHash = props.getProperty('DEV_PASS_HASH');
      const isValidDev = (hashSecret_(passInput) === savedHash) || (hashSecret_(passInput, LEGACY_DEV_SALT_FALLBACK) === savedHash);
      if (isValidDev) {
        const devName = props.getProperty('DEV_FULL_NAME') || 'Andi Ramadhan (Developer)';
        const devToken = createSessionToken_({
          username: DEV_USERNAME,
          name: devName,
          role: 'DEVELOPER',
          companyId: 'DEV-MASTER'
        });
        return {
          success: true,
          sessionToken: devToken,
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
            name: devName,
            role: 'DEVELOPER',
            jabatan: 'System Architect & Developer'
          }
        };
      }
      return { success: false, message: 'Password Developer tidak valid.' };
    }

    // LAPIS 1: Cek Akun Owner di DB_Master_Users Pusat
    const centralLast = userSheet.getLastRow();
    if (centralLast >= 2) {
      const cRows = userSheet.getRange(2, 1, centralLast - 1, HEADERS_CENTRAL_USERS.length).getValues();
      for (let i = 0; i < cRows.length; i++) {
        const u = String(cRows[i][0] || '').trim().toLowerCase();
        const storedP = String(cRows[i][1] || '').trim();
        const status = String(cRows[i][7] || 'AKTIF').trim().toUpperCase();
        if (u === unameInput && verifyPasswordMatch_(passInput, storedP)) {
          if (status !== 'AKTIF') {
            return { success: false, message: 'Akun Owner ini berstatus NON-AKTIF.' };
          }
          const compId = String(cRows[i][5] || '').trim();
          const regFound = findRegistryRowByCompanyId_(regSheet, compId);
          const expDateStr = regFound ? sharedNormalizeDateYMD_(regFound.data[12]) : '';
          const expiredFlag = regFound ? isCompanyExpired_(regFound.data[12]) : false;

          // Auto-upgrade password lama plaintext ke hash saat berhasil login
          if (storedP.indexOf(HASH_PREFIX) !== 0) {
            try { userSheet.getRange(i + 2, 2).setValue(hashUserPassword_(passInput)); } catch (e) {}
          }

          if (regFound) {
            recordCompanyLoginActivity_(regSheet, regFound.rowIndex, String(cRows[i][2]).trim(), 'OWNER', compId);
          }

          const ownerName = String(cRows[i][2]).trim();
          const ownerRole = String(cRows[i][3] || 'OWNER').trim().toUpperCase();
          const ownerToken = createSessionToken_({
            username: String(cRows[i][0]).trim(),
            name: ownerName,
            role: ownerRole,
            companyId: compId
          });

          const links = regFound ? buildCompanyLinks_(sysFolder.getId(), masterSS.getId(), regFound.data) : null;
          return {
            success: true,
            sessionToken: ownerToken,
            companyId: compId,
            companyName: String(cRows[i][6] || ''),
            expiredAt: expDateStr,
            isExpired: expiredFlag,
            links: links,
            user: {
              username: String(cRows[i][0]).trim(),
              name: ownerName,
              role: ownerRole,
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

      const indexedRegList = regRows.map(function (reg, idx) { return { reg: reg, rowIndex: idx + 2 }; });
      if (hintedCompId) {
        indexedRegList.sort(function (a, b) {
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
            const storedP = String(uRows[j][1] || '').trim();
            const status = String(uRows[j][18] || 'AKTIF').trim().toUpperCase();
            if (u === unameInput && verifyPasswordMatch_(passInput, storedP)) {
              if (status !== 'AKTIF') {
                return { success: false, message: 'Akun Anda berstatus NON-AKTIF. Hubungi HRD/Owner.' };
              }

              if (cache) {
                try { cache.put(hintKey, compId, 21600); } catch (e) {}
              }

              const roleFound = String(uRows[j][3] || 'KARYAWAN').trim().toUpperCase();
              const fullNameFound = String(uRows[j][2]).trim();
              const expDateStr = sharedNormalizeDateYMD_(reg[12]);
              const expiredFlag = isCompanyExpired_(reg[12]);

              recordCompanyLoginActivity_(regSheet, regRowIndex, fullNameFound, roleFound, compId);

              const userToken = createSessionToken_({
                username: String(uRows[j][0]).trim(),
                name: fullNameFound,
                role: roleFound,
                companyId: compId
              });

              const links = buildCompanyLinks_(sysFolder.getId(), masterSS.getId(), reg);
              return {
                success: true,
                sessionToken: userToken,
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

function logoutSession(sessionToken) {
  return revokeSessionToken_(sessionToken);
}

// ================================================================================
// CEK STATUS MASA AKTIF LIVE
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
    const expStr = sharedNormalizeDateYMD_(regFound.data[12]);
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
// UPDATE PROFIL (NAMA & PASSWORD) + INVALIDASI CACHE LINTAS MODUL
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
        const savedHash = props.getProperty('DEV_PASS_HASH');
        const okCur = (hashSecret_(currentPassword) === savedHash) || (hashSecret_(currentPassword, LEGACY_DEV_SALT_FALLBACK) === savedHash);
        if (!okCur) {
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
      let newHashedPass = '';
      if (cLast >= 2) {
        const cRows = userSheet.getRange(2, 1, cLast - 1, HEADERS_CENTRAL_USERS.length).getValues();
        for (let i = 0; i < cRows.length; i++) {
          const rowUname = String(cRows[i][0]).trim().toLowerCase();
          const rowCompId = String(cRows[i][5]).trim();
          if (rowUname === username && (!companyId || rowCompId === companyId)) {
            if (newPassword) {
              if (!currentPassword || !verifyPasswordMatch_(currentPassword, cRows[i][1])) {
                return { success: false, message: 'Password saat ini tidak sesuai.' };
              }
              newHashedPass = hashUserPassword_(newPassword);
              userSheet.getRange(i + 2, 2).setValue(newHashedPass);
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

        const ssManajemen = SpreadsheetApp.openById(String(regFound.data[6]).trim());
        const compUserSheet = ssManajemen.getSheetByName('Company_Users');
        if (compUserSheet && compUserSheet.getLastRow() >= 2) {
          const uRows = compUserSheet.getRange(2, 1, compUserSheet.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
          for (let j = 0; j < uRows.length; j++) {
            if (String(uRows[j][0]).trim().toLowerCase() === username) {
              if (newHashedPass) compUserSheet.getRange(j + 2, 2).setValue(newHashedPass);
              compUserSheet.getRange(j + 2, 3).setValue(newName);
              break;
            }
          }
        }
        invalidateAllTenantCaches_(companyId);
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
          if (!currentPassword || !verifyPasswordMatch_(currentPassword, uRows[j][1])) {
            return { success: false, message: 'Password saat ini tidak sesuai.' };
          }
          compUserSheet.getRange(j + 2, 2).setValue(hashUserPassword_(newPassword));
        }
        compUserSheet.getRange(j + 2, 3).setValue(newName);
        invalidateAllTenantCaches_(companyId, ['manajemen', 'presensi', 'hc', 'keuangan']);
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

function sendCompanyRegistrationEmail_(data) {
  const toEmail = String(data.toEmail || '').trim();
  if (!toEmail) throw new Error('Alamat email tujuan kosong.');

  const companyId = sharedEscapeHtml_(data.companyId || 'CMP-001');
  const companyName = sharedEscapeHtml_(data.companyName || '-');
  const ownerName = sharedEscapeHtml_(data.ownerName || '-');
  const ownerEmail = sharedEscapeHtml_(toEmail);
  const ownerWhatsapp = sharedEscapeHtml_(data.ownerWhatsapp || '-');
  const ownerUsername = sharedEscapeHtml_(data.ownerUsername || '-');
  const ownerPassword = sharedEscapeHtml_(data.ownerPassword || '-');
  const expiredAt = sharedEscapeHtml_(data.expiredAt || '-');
  const storageMb = Number(data.storageLimitMb) || 100;
  const webAppUrl = String(data.webAppUrl || '').trim();

  const subject = '[GaKa Taktis] Terima Kasih, Registrasi Berhasil — ' + data.companyName + ' (' + data.companyId + ')';

  const plainBody = [
    'GaKa Taktis — Gerbang Administrasi Kantor',
    'by ARDINAKA Digital | Elevate Your Digital Presence',
    '',
    'Terima kasih! Registrasi perusahaan Anda telah berhasil diproses.',
    '',
    'INFORMASI AKUN OWNER & TENANT:',
    '- Company ID      : ' + data.companyId,
    '- Nama Perusahaan : ' + data.companyName,
    '- Nama Owner      : ' + data.ownerName,
    '- Email Terdaftar : ' + toEmail,
    '- No. WhatsApp    : ' + (data.ownerWhatsapp || '-'),
    '- Username Login  : ' + data.ownerUsername,
    '- Password Login  : ' + data.ownerPassword,
    '- Masa Aktif      : 30 Hari (Aktif s/d ' + data.expiredAt + ')',
    '- Kuota Storage   : ' + storageMb + ' MB',
    webAppUrl ? '\nAkses Portal Aplikasi: ' + webAppUrl : '',
    '',
    'Demi keamanan, segera ubah password Anda di menu Pengaturan Profil setelah login pertama.',
    '',
    'by ARDINAKA Digital — Elevate Your Digital Presence',
    'Instagram: https://www.instagram.com/ardinaka.digital | Pemesanan & Support: ARDINAKADIGITAL@gmail.com'
  ].filter(Boolean).join('\n');

  const portalButtonHtml = webAppUrl
    ? '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:6px;margin-bottom:6px;"><tr><td align="center">' +
      '<a href="' + sharedEscapeHtml_(webAppUrl) + '" target="_blank" style="display:block;width:100%;box-sizing:border-box;padding:14px 20px;background-color:#0d9488;color:#ffffff;font-family:Plus Jakarta Sans,Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;text-align:center;">Masuk ke Portal GaKa Taktis &rarr;</a>' +
      '</td></tr></table>'
    : '';

  const htmlBody =
    '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">' +
    '<title>Registrasi Berhasil — GaKa Taktis</title></head>' +
    '<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Plus Jakarta Sans,Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f1f5f9;padding:28px 12px;"><tr><td align="center">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #cbd5e1;">' +
    '<tr><td style="border-top:5px solid #f59e0b;background-color:#0f172a;padding:28px 24px;text-align:left;">' +
    '<span style="display:inline-block;background-color:rgba(245,158,11,0.16);border:1px solid #f59e0b;color:#fcd34d;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;padding:4px 10px;border-radius:999px;">GaKa Taktis &bull; Enterprise Suite</span>' +
    '<h1 style="margin:12px 0 0 0;font-size:24px;font-weight:800;color:#ffffff;">GaKa Taktis</h1>' +
    '<p style="margin:6px 0 0 0;font-size:13px;line-height:1.5;color:#cbd5e1;"><strong style="color:#ffffff;">Gerbang Administrasi Kantor</strong> &mdash; Tenaga Alih Daya, Akuntansi PSAK, Presensi GPS Multi-Titik, Invoice Client &amp; Site Management</p>' +
    '</td></tr>' +
    '<tr><td style="padding:24px;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#ecfdf5;border:1px solid #10b981;border-radius:12px;margin-bottom:20px;"><tr><td style="padding:14px 16px;font-size:14px;font-weight:700;color:#065f46;">&#10004; Terima Kasih! Registrasi Perusahaan Berhasil<div style="font-size:12px;font-weight:400;color:#047857;margin-top:3px;">Workspace perusahaan Anda telah aktif dan siap digunakan.</div></td></tr></table>' +
    '<p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#334155;">Halo <strong style="color:#0f172a;">' + ownerName + '</strong>,<br>Terima kasih telah mendaftarkan <strong style="color:#0f172a;">' + companyName + '</strong> di <strong style="color:#0f766e;">GaKa Taktis</strong>. Berikut informasi akun Owner Anda:</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-left:4px solid #2563eb;border-radius:12px;margin-bottom:20px;"><tr><td style="padding:16px 18px;">' +
    '<div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.07em;color:#1d4ed8;margin-bottom:10px;">Informasi Akun Owner &amp; Perusahaan</div>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="font-size:13px;border-collapse:collapse;">' +
    '<tr><td width="40%" style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Company ID</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#0f172a;font-weight:700;font-family:Consolas,monospace;">' + companyId + '</td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Nama Perusahaan</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#0f172a;font-weight:700;">' + companyName + '</td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Nama Owner</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#0f172a;font-weight:700;">' + ownerName + '</td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Email Owner</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#0f172a;">' + ownerEmail + '</td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">WhatsApp Owner</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#0f172a;font-family:Consolas,monospace;">' + ownerWhatsapp + '</td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Username Login</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#1d4ed8;font-weight:700;font-family:Consolas,monospace;">' + ownerUsername + '</td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Password Login</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;"><span style="background:#fff;border:1px solid #93c5fd;padding:2px 8px;border-radius:6px;font-family:Consolas,monospace;font-weight:700;">' + ownerPassword + '</span></td></tr>' +
    '<tr><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#475569;font-weight:600;">Masa Aktif</td><td style="padding:7px 4px;border-bottom:1px solid #dbeafe;color:#047857;font-weight:700;">30 Hari (Aktif s/d ' + expiredAt + ')</td></tr>' +
    '<tr><td style="padding:7px 4px;color:#475569;font-weight:600;">Kuota Storage</td><td style="padding:7px 4px;color:#0f172a;font-weight:700;">' + storageMb + ' MB</td></tr>' +
    '</table></td></tr></table>' +
    portalButtonHtml +
    '<p style="margin:14px 0 0 0;font-size:12px;color:#64748b;text-align:center;">Segera perbarui password melalui menu <strong>Pengaturan Profil</strong> setelah login pertama kali.</p>' +
    '</td></tr>' +
    '<tr><td style="background-color:#0f172a;padding:20px 24px;text-align:center;border-top:3px solid #0f766e;">' +
    '<p style="margin:0;font-size:14px;font-weight:800;color:#ffffff;">by <a href="https://www.instagram.com/ardinaka.digital" target="_blank" style="color:#f59e0b;text-decoration:none;">ARDINAKA Digital</a></p>' +
    '<p style="margin:4px 0 0 0;font-size:12px;color:#38bdf8;font-style:italic;">&ldquo;Elevate Your Digital Presence&rdquo;</p>' +
    '<p style="margin:10px 0 0 0;font-size:12px;color:#cbd5e1;">Instagram: @ardinaka.digital &bull; Support: ARDINAKADIGITAL@gmail.com</p>' +
    '</td></tr></table></td></tr></table></body></html>';

  MailApp.sendEmail({
    to: toEmail,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
    name: 'GaKa Taktis — ARDINAKA Digital'
  });
}

// ================================================================================
// TRIGGER OTORISASI IZIN EMAIL (JALANKAN 1X DI EDITOR APPS SCRIPT SAAT SETUP AWAL)
// ================================================================================
function triggerIzinEmail() {
  const sisaKuota = MailApp.getRemainingDailyQuota();
  Logger.log('Izin MailApp AKTIF. Sisa kuota kirim email hari ini: ' + sisaKuota);
  return { success: true, remainingQuota: sisaKuota };
}
