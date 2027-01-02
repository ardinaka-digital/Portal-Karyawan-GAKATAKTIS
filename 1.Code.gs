// ================================================================================
// NAMA FILE: 1.Code.gs (INTI SISTEM, SINGLE SOURCE SKEMA, HELPER TERPUSAT,
//            SESSION TOKEN VAULT, INVALIDASI CACHE LINTAS MODUL & AUTO-MIGRASI)
// VERSI: v15.0_UNIFIED_CORE (Tahap 1 Upgrade - Kompatibel Mundur Tahap 3-6)
// ================================================================================

const SYSTEM_ROOT_FOLDER_NAME = 'MyCompany_Enterprise_System';
const MASTER_USERS_FILE_NAME = 'DB_Master_Users';
const SCHEMA_VERSION = 'v15.0_UNIFIED_CORE';
const DEFAULT_COMPANY_STORAGE_MB = 100;
const SESSION_TOKEN_TTL_SEC = 21600; // 6 jam

const HEADERS_REGISTRY = [
  'COMPANY_ID', 'COMPANY_NAME', 'OWNER_USERNAME', 'OWNER_NAME',
  'FOLDER_ID', 'STORAGE_ID', 'DB_MANAJEMEN_ID', 'DB_PRESENSI_ID',
  'DB_HC_ID', 'DB_KEUANGAN_ID', 'SCHEMA_VERSION', 'CREATED_AT',
  'EXPIRED_AT', 'LAST_LOGIN_AT', 'LAST_LOGIN_USER', 'STORAGE_LIMIT_MB'
];

const HEADERS_CENTRAL_USERS = [
  'USERNAME', 'PASSWORD', 'FULL_NAME', 'ROLE', 'JABATAN',
  'COMPANY_ID', 'COMPANY_NAME', 'STATUS', 'CREATED_AT'
];

const HEADERS_COMPANY_USERS = [
  'USERNAME', 'PASSWORD', 'FULL_NAME', 'ROLE', 'JABATAN', 'PROJECT_ID',
  'WORK_TYPE', 'OFF_DAY_RULE', 'STATUS_PTKP', 'BASE_SALARY', 'ALLOWANCE_FIXED',
  'SHIFT_ID', 'WEEKLY_ROSTER_JSON', 'LATE_PENALTY_MIN', 'NO_CLOCKIN_PENALTY',
  'NO_CLOCKOUT_PENALTY', 'ALPHA_PENALTY_DAY', 'LEAVE_QUOTA', 'STATUS', 'UPDATED_AT', 'PKWT_START', 'PKWT_END'
];

const HEADERS_MASTER_PROJECTS = [
  'PROJECT_ID', 'PROJECT_NAME', 'LAT', 'LNG', 'RADIUS_METER',
  'BILLING_RATE', 'MGMT_FEE', 'GEOFENCE_POINTS_JSON', 'STATUS'
];

const HEADERS_MASTER_SHIFTS = [
  'SHIFT_ID', 'SHIFT_NAME', 'START_TIME', 'END_TIME', 'SPARE_HOURS', 'PROJECT_ID'
];

const HEADERS_SHIFT_ROSTER = [
  'USERNAME', 'FULL_NAME', 'PROJECT_ID',
  'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU', 'UPDATED_AT'
];

// Single Source of Truth untuk seluruh sheet (nama unik agar tidak bentrok dengan Tahap 3-6)
const CORE_SCHEMA_HEADERS = {
  Registry_Perusahaan: HEADERS_REGISTRY,
  Master_Users: HEADERS_CENTRAL_USERS,
  Company_Users: HEADERS_COMPANY_USERS,
  Master_Projects: HEADERS_MASTER_PROJECTS,
  Master_Shifts: HEADERS_MASTER_SHIFTS,
  Shift_Roster: HEADERS_SHIFT_ROSTER,
  Office_Work_Rules: ['RULE_KEY', 'RULE_JSON', 'UPDATED_AT'],
  Shifter_Daily_Schedules: [
    'SCHEDULE_ID', 'MONTH_KEY', 'TANGGAL', 'DAY_NAME', 'PROJECT_ID',
    'USERNAME', 'NAMA_KARYAWAN', 'SHIFT_ID', 'SHIFT_NAME',
    'JAM_MASUK', 'JAM_PULANG', 'SPARE_HOURS', 'UPDATED_AT'
  ],
  Attendance_Logs: [
    'LOG_ID', 'DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID', 'SHIFT_ID',
    'CLOCK_IN', 'IN_LAT', 'IN_LNG', 'IN_DIST_M', 'IN_PHOTO_URL',
    'CLOCK_OUT', 'OUT_LAT', 'OUT_LNG', 'OUT_DIST_M', 'OUT_PHOTO_URL',
    'LATE_MIN', 'OVERTIME_MIN', 'STATUS', 'NOTES'
  ],
  Overtime_Logs: [
    'OT_ID', 'DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
    'START_TIME', 'END_TIME', 'DURATION_MIN', 'REASON', 'PROOF_URL', 'STATUS', 'APPROVED_BY'
  ],
  Leave_Requests: [
    'REQ_ID', 'SUBMITTED_AT', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
    'LEAVE_TYPE', 'START_DATE', 'END_DATE', 'TOTAL_DAYS', 'REASON',
    'ATTACHMENT_URL', 'STATUS', 'REVIEWED_BY'
  ],
  Warning_Letters: [
    'SP_ID', 'ISSUED_DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
    'LEVEL', 'REASON', 'VALID_UNTIL', 'DOC_URL', 'STATUS', 'ISSUED_BY'
  ],
  Talent_Pool: [
    'CANDIDATE_ID', 'FULL_NAME', 'EMAIL', 'PHONE_WA', 'POSITION_APPLIED',
    'PREFERRED_PROJECT_ID', 'STAGE', 'SOURCE', 'EXPECTED_SALARY', 'NOTES',
    'CV_URL', 'PORTFOLIO_URL', 'CREATED_AT', 'UPDATED_AT'
  ],
  Payroll_Slips: [
    'SLIP_ID', 'PERIOD', 'USERNAME', 'FULL_NAME', 'PROJECT_ID', 'STATUS_PTKP',
    'BASE_SALARY', 'ALLOWANCE_FIXED', 'OVERTIME_PAY', 'PENALTY_TOTAL',
    'BPJS_EMP', 'PPH21_TER', 'TAKE_HOME_PAY', 'STATUS', 'GENERATED_AT'
  ],
  Client_Invoices: [
    'INV_ID', 'PERIOD', 'PROJECT_ID', 'PROJECT_NAME', 'HEADCOUNT',
    'BASE_BILLING', 'MGMT_FEE_AMOUNT', 'PPN_11', 'PPH23_2', 'NET_INVOICE', 'STATUS'
  ],
  Client_Invoices_Mgt: [
    'INVOICE_NO', 'TANGGAL', 'JATUH_TEMPO', 'SCOPE_TYPE', 'PROJECT_ID',
    'KLIEN_NAMA', 'PERIODE', 'HEADCOUNT', 'SUBTOTAL_DASAR', 'MGMT_FEE_AMT',
    'LAIN_LAIN_AMT', 'PPN_AMT', 'PPH23_AMT', 'GRAND_TOTAL', 'ITEMS_JSON',
    'STATUS', 'CREATED_BY', 'CREATED_AT'
  ],
  Cash_Ledger: [
    'TRX_ID', 'DATE', 'TYPE', 'CATEGORY', 'ACCOUNT', 'DESCRIPTION', 'AMOUNT', 'PROOF_URL'
  ]
};

function getSchemaHeaders_(sheetName) {
  return CORE_SCHEMA_HEADERS[String(sheetName || '').trim()] || [];
}

// Memoization tingkat eksekusi (0 ms untuk pemanggilan berulang dalam 1 request)
let _MEM_MASTER_INFRA = null;
let _MEM_REGISTRY_ROWS = null;
const _MEM_VERIFIED_SHEETS = {};

// ================================================================================
// ROUTING WEB APP
// ================================================================================

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const page = String(params.page || '').trim().toLowerCase();
  if (page === 'recruitment' || page === 'karir' || page === 'lamar') {
    const cid = String(params.cid || params.companyId || '').trim();
    const pos = String(params.pos || params.position || '').trim();
    const prj = String(params.prj || params.projectId || '').trim();
    const src = String(params.src || params.source || '').trim();
    let companyName = 'Perusahaan Mitra';
    if (cid) {
      try {
        const infra = getOrCreateMasterInfra_();
        const regFound = findRegistryRowByCompanyId_(infra.regSheet, cid);
        if (regFound && regFound.data) {
          companyName = String(regFound.data[1] || companyName).trim();
        }
      } catch (err) {}
    }
    let companyLogo = '';
    try { companyLogo = getCompanyLogoData_(cid); } catch (err) {}
    const tpl = HtmlService.createTemplateFromFile('RecruitmentForm');
    tpl.companyId = cid;
    tpl.companyName = companyName;
    tpl.companyLogo = companyLogo;
    tpl.prefillPos = pos;
    tpl.prefillPrj = prj;
    tpl.prefillPrjName = prj;
    tpl.prefillSrc = src;
    return tpl.evaluate()
      .setTitle('Formulir Open Recruitment — ' + companyName)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=5.0')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('GaKa Taktis (Gerbang Administrasi Kantor ; Tenaga Alih Daya ; Akuntansi PSAK)')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=5.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createTemplateFromFile(filename)
    .evaluate()
    .getContent();
}

// ================================================================================
// HELPER NORMALISASI TERPUSAT (SINGLE SOURCE — DIPAKAI SEMUA MODUL)
// ================================================================================

function sharedPad2_(n) {
  const num = Number(n) || 0;
  return num < 10 ? '0' + num : String(num);
}

function sharedNormalizeDateYMD_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  const str = String(val).replace(/^'+/, '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10);
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return '';
}

function sharedNormalizeTimeHM_(val, fallback) {
  const def = fallback || '08:00';
  if (val === null || val === undefined || val === '') return def;
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'HH:mm');
  }
  const str = String(val).replace(/^'+/, '').trim();
  const match = str.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    return sharedPad2_(Number(match[1])) + ':' + sharedPad2_(Number(match[2]));
  }
  return str || def;
}

function sharedNormalizeTimeHMS_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'HH:mm:ss');
  }
  const str = String(val).replace(/^'+/, '').trim();
  const match = str.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (match) {
    return sharedPad2_(Number(match[1])) + ':' + sharedPad2_(Number(match[2])) + ':' + sharedPad2_(Number(match[3] || 0));
  }
  return str;
}

function sharedNormalizeWhatsapp_(rawWa) {
  let cleaned = String(rawWa || '').trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.indexOf('+62') === 0) {
    cleaned = '0' + cleaned.substring(3);
  } else if (cleaned.indexOf('62') === 0 && cleaned.length >= 10) {
    cleaned = '0' + cleaned.substring(2);
  } else if (cleaned.indexOf('8') === 0) {
    cleaned = '0' + cleaned;
  }
  cleaned = cleaned.replace(/[^0-9]/g, '');
  if (cleaned && cleaned.indexOf('0') !== 0) {
    cleaned = '0' + cleaned;
  }
  return cleaned;
}

function sharedEscapeHtml_(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sharedGetDefaultOfficeWorkRules_() {
  return {
    officeStart: '08:00',
    officeEnd: '17:00',
    officeFridayEnd: '17:00',
    lateToleranceMin: 15,
    spareHours: 2,
    workDays: ['1', '2', '3', '4', '5'],
    followNationalHoliday: true
  };
}

function sharedNormalizeOfficeWorkRules_(rawObj) {
  const def = sharedGetDefaultOfficeWorkRules_();
  const src = rawObj && typeof rawObj === 'object' ? rawObj : {};
  const validDays = Array.isArray(src.workDays) && src.workDays.length > 0
    ? src.workDays.map(function (d) { return String(d); })
    : def.workDays;
  return {
    officeStart: sharedNormalizeTimeHM_(src.officeStart || def.officeStart, def.officeStart),
    officeEnd: sharedNormalizeTimeHM_(src.officeEnd || def.officeEnd, def.officeEnd),
    officeFridayEnd: sharedNormalizeTimeHM_(src.officeFridayEnd || def.officeFridayEnd, def.officeFridayEnd),
    lateToleranceMin: isNaN(Number(src.lateToleranceMin)) ? def.lateToleranceMin : Math.max(0, Number(src.lateToleranceMin)),
    spareHours: isNaN(Number(src.spareHours)) ? def.spareHours : Math.max(0, Number(src.spareHours)),
    workDays: validDays,
    followNationalHoliday: src.followNationalHoliday !== false
  };
}

function sharedParseProjectCol8_(rawCol8, fallbackLat, fallbackLng, fallbackRadius, projectId) {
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

  if (!pts.length && fallbackLat !== '' && fallbackLng !== '') {
    pts = [{
      id: (projectId || 'PRJ') + '-PT1',
      label: 'Titik Utama',
      lat: Number(fallbackLat) || 0,
      lng: Number(fallbackLng) || 0,
      radius: Number(fallbackRadius) || 120
    }];
  }

  return {
    points: pts,
    meta: meta,
    officeWorkRules: meta.officeWorkRules ? sharedNormalizeOfficeWorkRules_(meta.officeWorkRules) : null
  };
}

function sharedBuildProjectCol8Json_(projectObj, officeRulesObj) {
  const pts = Array.isArray(projectObj && projectObj.points) ? projectObj.points : [];
  const meta = projectObj && projectObj.meta && typeof projectObj.meta === 'object'
    ? Object.assign({}, projectObj.meta)
    : {};
  if (officeRulesObj) {
    meta.officeWorkRules = sharedNormalizeOfficeWorkRules_(officeRulesObj);
  }
  return JSON.stringify({
    points: pts,
    meta: meta
  });
}

// ================================================================================
// HELPER CACHE, INVALIDASI LINTAS MODUL & SESSION TOKEN VAULT
// ================================================================================

function getScriptCacheSafe_() {
  try {
    return CacheService.getScriptCache();
  } catch (e) {
    return null;
  }
}

function invalidateRegistryCache_(companyId) {
  _MEM_REGISTRY_ROWS = null;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    const keys = ['SYS_BOOTSTRAP_CACHE'];
    if (companyId) {
      keys.push('REG_ROW_' + String(companyId).trim());
    }
    cache.removeAll(keys);
  } catch (e) {}
}

function invalidateCompanyStorageCache_(companyId) {
  if (!companyId) return;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    cache.remove('STORAGE_BYTES_' + String(companyId).trim());
  } catch (e) {}
}

function updateCachedStorageBytes_(companyId, newTotalBytes) {
  if (!companyId) return;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    cache.put('STORAGE_BYTES_' + String(companyId).trim(), String(Math.max(0, Number(newTotalBytes) || 0)), 900);
  } catch (e) {}
}

/**
 * Invalidasi cache lintas modul dalam satu pintu agar semua modul selalu sinkron.
 * scopes: array opsional ['registry','storage','dev','manajemen','presensi','hc','keuangan']
 *         Jika dikosongkan, SEMUA modul untuk companyId tersebut akan di-invalidate.
 */
function invalidateAllTenantCaches_(companyId, scopes) {
  const cleanId = String(companyId || '').trim();
  const targetScopes = Array.isArray(scopes) && scopes.length > 0
    ? scopes.map(function (s) { return String(s || '').toLowerCase(); })
    : ['registry', 'storage', 'dev', 'manajemen', 'presensi', 'hc', 'keuangan'];

  const has = function (name) {
    return targetScopes.indexOf(name) !== -1;
  };

  if (has('registry')) {
    invalidateRegistryCache_(cleanId || null);
  }
  if (has('storage') && cleanId) {
    invalidateCompanyStorageCache_(cleanId);
  }
  if (has('dev') && typeof invalidateDevSummaryCache_ === 'function') {
    try { invalidateDevSummaryCache_(); } catch (e) {}
  }
  if (has('manajemen') && cleanId && typeof invalidateManajemenCache_ === 'function') {
    try { invalidateManajemenCache_(cleanId); } catch (e) {}
  }
  if (has('presensi') && cleanId && typeof invalidatePresensiCache_ === 'function') {
    try { invalidatePresensiCache_(cleanId); } catch (e) {}
  }
  if (has('hc') && cleanId && typeof invalidateHumanCapitalCache_ === 'function') {
    try { invalidateHumanCapitalCache_(cleanId); } catch (e) {}
  }
  if (has('keuangan') && cleanId && typeof invalidateKeuanganCache_ === 'function') {
    try { invalidateKeuanganCache_(cleanId); } catch (e) {}
  }
}

function createSessionToken_(sessionData) {
  const rawToken = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const cache = getScriptCacheSafe_();
  const record = {
    username: String(sessionData.username || '').trim().toLowerCase(),
    name: String(sessionData.name || '').trim(),
    role: String(sessionData.role || 'KARYAWAN').trim().toUpperCase(),
    companyId: String(sessionData.companyId || '').trim(),
    issuedAt: Date.now()
  };
  if (cache) {
    try {
      cache.put('SESS_' + rawToken, JSON.stringify(record), SESSION_TOKEN_TTL_SEC);
    } catch (e) {}
  }
  return rawToken;
}

function verifySessionToken_(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken || cleanToken.length < 16) return null;
  const cache = getScriptCacheSafe_();
  if (!cache) return null;
  try {
    const raw = cache.get('SESS_' + cleanToken);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.username || !parsed.role) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function revokeSessionToken_(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return { success: true };
  const cache = getScriptCacheSafe_();
  if (cache) {
    try { cache.remove('SESS_' + cleanToken); } catch (e) {}
  }
  return { success: true };
}

/**
 * Validasi akses sesi server-side.
 * Catatan kompatibilitas: selama transisi Tahap 1-5 (sebelum Index.html/Login.html Tahap 6
 * di-deploy), mode STRICT_SESSION_AUTH di ScriptProperties bernilai 'false'.
 * Jika token dikirim, token tetap diverifikasi ketat. Setelah Tahap 6 selesai,
 * set ScriptProperty STRICT_SESSION_AUTH = 'true' untuk kunci keamanan penuh.
 */
function requireSessionRole_(token, allowedRoles, targetCompanyId) {
  const props = PropertiesService.getScriptProperties();
  const strictMode = String(props.getProperty('STRICT_SESSION_AUTH') || 'false').toLowerCase() === 'true';
  const session = verifySessionToken_(token);

  if (!session) {
    if (strictMode || String(token || '').trim()) {
      return { ok: false, message: 'Sesi login Anda tidak valid atau sudah berakhir. Silakan login ulang.' };
    }
    return { ok: true, legacyFallback: true, session: null };
  }

  const allowed = Array.isArray(allowedRoles)
    ? allowedRoles.map(function (r) { return String(r || '').trim().toUpperCase(); })
    : [];
  if (allowed.length > 0 && allowed.indexOf(session.role) === -1) {
    return { ok: false, message: 'Akses ditolak untuk peran ' + session.role + '.' };
  }

  if (targetCompanyId && session.role !== 'DEVELOPER') {
    if (String(session.companyId || '').trim() !== String(targetCompanyId).trim()) {
      return { ok: false, message: 'Akses lintas perusahaan ditolak.' };
    }
  }

  return { ok: true, legacyFallback: false, session: session };
}

// ================================================================================
// HELPER FOLDER, SPREADSHEET & TANGGAL
// ================================================================================

function getNowWIB_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function getFutureDateWIB_(daysToAdd) {
  const d = new Date();
  d.setDate(d.getDate() + (Number(daysToAdd) || 30));
  return Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd');
}

function getOrCreateFolder_(parentFolder, folderName) {
  const iter = parentFolder.getFoldersByName(folderName);
  if (iter.hasNext()) return iter.next();
  return parentFolder.createFolder(folderName);
}

function styleSheetHeader_(sheet, headers, bgColor) {
  const bg = bgColor || '#0f172a';
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setBackground(bg)
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setHorizontalAlignment('left');
  if (sheet.getFrozenRows() < 1) {
    sheet.setFrozenRows(1);
  }
}

function ensureSheetWithHeaders_(ss, sheetName, expectedHeaders, bgColor) {
  const ssId = ss.getId();
  const headersToUse = Array.isArray(expectedHeaders) && expectedHeaders.length > 0
    ? expectedHeaders
    : getSchemaHeaders_(sheetName);
  const memKey = ssId + '::' + sheetName + '::' + headersToUse.length;
  if (_MEM_VERIFIED_SHEETS[memKey]) {
    const existingFast = ss.getSheetByName(sheetName);
    if (existingFast) return existingFast;
  }

  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    styleSheetHeader_(sheet, headersToUse, bgColor);
    _MEM_VERIFIED_SHEETS[memKey] = true;
    return sheet;
  }

  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    styleSheetHeader_(sheet, headersToUse, bgColor);
    _MEM_VERIFIED_SHEETS[memKey] = true;
    return sheet;
  }

  const currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  const missingHeaders = headersToUse.filter(function (h) { return currentHeaders.indexOf(h) === -1; });

  if (missingHeaders.length > 0) {
    const startCol = lastCol + 1;
    sheet.getRange(1, startCol, 1, missingHeaders.length).setValues([missingHeaders]);
    sheet.getRange(1, 1, 1, lastCol + missingHeaders.length)
      .setBackground(bgColor || '#0f172a')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
  }
  if (sheet.getFrozenRows() < 1) {
    sheet.setFrozenRows(1);
  }
  _MEM_VERIFIED_SHEETS[memKey] = true;
  return sheet;
}

function getOrCreateMasterInfra_() {
  if (_MEM_MASTER_INFRA) {
    return _MEM_MASTER_INFRA;
  }

  const props = PropertiesService.getScriptProperties();
  const cachedSysFolderId = props.getProperty('SYS_FOLDER_ID');
  const cachedMasterDbId = props.getProperty('MASTER_DB_ID');
  const verifiedVer = props.getProperty('MASTER_INFRA_VERIFIED_VER');

  let sysFolder = null;
  let masterSS = null;

  if (cachedSysFolderId && cachedMasterDbId) {
    try {
      const fCheck = DriveApp.getFolderById(cachedSysFolderId);
      const dbFileCheck = DriveApp.getFileById(cachedMasterDbId);
      if (!fCheck.isTrashed() && !dbFileCheck.isTrashed()) {
        sysFolder = fCheck;
        masterSS = SpreadsheetApp.openById(cachedMasterDbId);
      }
    } catch (e) {
      sysFolder = null;
      masterSS = null;
    }
  }

  if (!sysFolder || !masterSS) {
    const rootDrive = DriveApp.getRootFolder();
    sysFolder = getOrCreateFolder_(rootDrive, SYSTEM_ROOT_FOLDER_NAME);

    let masterFile = null;
    const files = sysFolder.getFilesByName(MASTER_USERS_FILE_NAME);
    if (files.hasNext()) {
      masterFile = files.next();
    } else {
      const newSS = SpreadsheetApp.create(MASTER_USERS_FILE_NAME);
      masterFile = DriveApp.getFileById(newSS.getId());
      masterFile.moveTo(sysFolder);
    }

    masterSS = SpreadsheetApp.openById(masterFile.getId());
    props.setProperties({
      SYS_FOLDER_ID: sysFolder.getId(),
      MASTER_DB_ID: masterFile.getId()
    }, false);
  }

  let regSheet = masterSS.getSheetByName('Registry_Perusahaan');
  let userSheet = masterSS.getSheetByName('Master_Users');

  if (!regSheet || !userSheet || verifiedVer !== SCHEMA_VERSION) {
    regSheet = ensureSheetWithHeaders_(masterSS, 'Registry_Perusahaan', HEADERS_REGISTRY, '#0f766e');
    userSheet = ensureSheetWithHeaders_(masterSS, 'Master_Users', HEADERS_CENTRAL_USERS, '#1e3a8a');

    const defaultSheet = masterSS.getSheetByName('Sheet1');
    if (defaultSheet && masterSS.getSheets().length > 1) {
      masterSS.deleteSheet(defaultSheet);
    }
    props.setProperty('MASTER_INFRA_VERIFIED_VER', SCHEMA_VERSION);
  }

  _MEM_MASTER_INFRA = { sysFolder: sysFolder, masterSS: masterSS, regSheet: regSheet, userSheet: userSheet };
  return _MEM_MASTER_INFRA;
}

function buildCompanyLinks_(sysFolderId, masterUsersId, regRow) {
  return {
    sysFolderUrl: 'https://drive.google.com/drive/folders/' + sysFolderId,
    masterUsersUrl: 'https://docs.google.com/spreadsheets/d/' + masterUsersId,
    companyFolderUrl: 'https://drive.google.com/drive/folders/' + regRow[4],
    storageFolderUrl: 'https://drive.google.com/drive/folders/' + regRow[5],
    dbManajemenUrl: 'https://docs.google.com/spreadsheets/d/' + regRow[6],
    dbPresensiUrl: 'https://docs.google.com/spreadsheets/d/' + regRow[7],
    dbHCUrl: 'https://docs.google.com/spreadsheets/d/' + regRow[8],
    dbKeuanganUrl: 'https://docs.google.com/spreadsheets/d/' + regRow[9]
  };
}

function findRegistryRowByCompanyId_(regSheet, companyId) {
  const cleanId = String(companyId || '').trim();
  if (!cleanId) return null;

  const cache = getScriptCacheSafe_();
  const cacheKey = 'REG_ROW_' + cleanId;
  if (cache) {
    try {
      const cachedJson = cache.get(cacheKey);
      if (cachedJson) {
        const parsed = JSON.parse(cachedJson);
        if (parsed && parsed.rowIndex && Array.isArray(parsed.data)) {
          return parsed;
        }
      }
    } catch (e) {}
  }

  if (!_MEM_REGISTRY_ROWS) {
    const lastRow = regSheet.getLastRow();
    if (lastRow < 2) return null;
    _MEM_REGISTRY_ROWS = regSheet.getRange(2, 1, lastRow - 1, HEADERS_REGISTRY.length).getValues();
  }

  for (let i = 0; i < _MEM_REGISTRY_ROWS.length; i++) {
    if (String(_MEM_REGISTRY_ROWS[i][0]).trim() === cleanId) {
      const serializedRow = _MEM_REGISTRY_ROWS[i].map(function (cell) {
        if (Object.prototype.toString.call(cell) === '[object Date]' && !isNaN(cell.getTime())) {
          return Utilities.formatDate(cell, 'Asia/Jakarta', 'yyyy-MM-dd');
        }
        return cell;
      });
      const resultObj = { rowIndex: i + 2, data: serializedRow };
      if (cache) {
        try {
          cache.put(cacheKey, JSON.stringify(resultObj), 180);
        } catch (e) {}
      }
      return resultObj;
    }
  }
  return null;
}

// ================================================================================
// KONTROL KAPASITAS PENYIMPANAN PERUSAHAAN (STORAGE QUOTA ENFORCEMENT + CACHE)
// ================================================================================

function calculateFolderBytesRecursive_(folder, depth) {
  if (!folder || (depth || 0) > 4) return 0;
  let totalBytes = 0;
  try {
    const files = folder.getFiles();
    while (files.hasNext()) {
      const f = files.next();
      if (!f.isTrashed()) {
        totalBytes += Number(f.getSize()) || 0;
      }
    }
    const subFolders = folder.getFolders();
    while (subFolders.hasNext()) {
      const sf = subFolders.next();
      if (!sf.isTrashed()) {
        totalBytes += calculateFolderBytesRecursive_(sf, (depth || 0) + 1);
      }
    }
  } catch (e) {}
  return totalBytes;
}

function getCompanyStorageUsage_(companyId) {
  try {
    const cleanId = String(companyId || '').trim();
    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cleanId);
    if (!regFound) {
      return {
        usedBytes: 0,
        usedMB: 0,
        limitMB: DEFAULT_COMPANY_STORAGE_MB,
        remainingMB: DEFAULT_COMPANY_STORAGE_MB,
        percentUsed: 0,
        isFull: false
      };
    }

    const reg = regFound.data;
    const companyFolderId = String(reg[4] || '').trim();
    const storageFolderId = String(reg[5] || '').trim();
    const rawLimit = Number(reg[15]);
    const limitMB = (!isNaN(rawLimit) && rawLimit > 0) ? rawLimit : DEFAULT_COMPANY_STORAGE_MB;

    let usedBytes = null;
    const cache = getScriptCacheSafe_();
    const storageCacheKey = 'STORAGE_BYTES_' + cleanId;

    if (cache) {
      try {
        const cachedBytesStr = cache.get(storageCacheKey);
        if (cachedBytesStr !== null && cachedBytesStr !== undefined) {
          const parsedBytes = Number(cachedBytesStr);
          if (!isNaN(parsedBytes) && parsedBytes >= 0) {
            usedBytes = parsedBytes;
          }
        }
      } catch (e) {}
    }

    if (usedBytes === null) {
      usedBytes = 0;
      if (companyFolderId) {
        try {
          usedBytes = calculateFolderBytesRecursive_(DriveApp.getFolderById(companyFolderId), 0);
        } catch (e) {
          if (storageFolderId) {
            usedBytes = calculateFolderBytesRecursive_(DriveApp.getFolderById(storageFolderId), 0);
          }
        }
      } else if (storageFolderId) {
        usedBytes = calculateFolderBytesRecursive_(DriveApp.getFolderById(storageFolderId), 0);
      }
      updateCachedStorageBytes_(cleanId, usedBytes);
    }

    const usedMB = Math.round((usedBytes / (1024 * 1024)) * 100) / 100;
    const remainingMB = Math.max(0, Math.round((limitMB - usedMB) * 100) / 100);
    const percentUsed = limitMB > 0 ? Math.min(100, Math.round((usedMB / limitMB) * 1000) / 10) : 100;

    return {
      usedBytes: usedBytes,
      usedMB: usedMB,
      limitMB: limitMB,
      remainingMB: remainingMB,
      percentUsed: percentUsed,
      isFull: usedMB >= limitMB
    };
  } catch (err) {
    return {
      usedBytes: 0,
      usedMB: 0,
      limitMB: DEFAULT_COMPANY_STORAGE_MB,
      remainingMB: DEFAULT_COMPANY_STORAGE_MB,
      percentUsed: 0,
      isFull: false
    };
  }
}

function estimateBase64Bytes_(dataUrlOrBase64) {
  if (!dataUrlOrBase64) return 0;
  const str = String(dataUrlOrBase64);
  const commaIdx = str.indexOf(',');
  const b64 = commaIdx !== -1 ? str.slice(commaIdx + 1) : str;
  return Math.ceil((b64.length * 3) / 4);
}

function saveBase64FileWithQuota_(companyId, storageFolderId, subFolderName, fileNamePrefix, dataUrlOrBase64, originalFileName) {
  if (!dataUrlOrBase64) return '';

  const incomingBytes = estimateBase64Bytes_(dataUrlOrBase64);
  const maxSingleBytes = 12 * 1024 * 1024;
  if (incomingBytes > maxSingleBytes) {
    throw new Error('Ukuran satu berkas melebihi batas unggah maksimal 12 MB per file.');
  }

  const quota = getCompanyStorageUsage_(companyId);
  const incomingMB = Math.round((incomingBytes / (1024 * 1024)) * 100) / 100;

  if ((quota.usedMB + incomingMB) > quota.limitMB) {
    throw new Error(
      'KAPASITAS PENYIMPANAN PENUH (' + quota.usedMB + ' MB / ' + quota.limitMB + ' MB). ' +
      'Berkas sebesar ' + incomingMB + ' MB tidak dapat diunggah. ' +
      'Silakan hubungi Developer (Admin Sistem) untuk menambah kuota penyimpanan perusahaan Anda.'
    );
  }

  let mimeType = 'application/octet-stream';
  let base64Body = String(dataUrlOrBase64);
  const match = base64Body.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    mimeType = match[1];
    base64Body = match[2];
  }

  let ext = '';
  if (originalFileName && String(originalFileName).indexOf('.') !== -1) {
    ext = '.' + String(originalFileName).split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
  } else {
    const mimeExtMap = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'application/pdf': '.pdf',
      'application/x-rar-compressed': '.rar',
      'application/vnd.rar': '.rar',
      'application/zip': '.zip',
      'application/x-zip-compressed': '.zip'
    };
    ext = mimeExtMap[mimeType] || '';
  }

  let rootStorage = null;
  try {
    if (storageFolderId) {
      rootStorage = DriveApp.getFolderById(String(storageFolderId).trim());
    }
  } catch (folderErr) {
    rootStorage = null;
  }
  if (!rootStorage) {
    // Fallback aman jika ID folder storage hilang/terhapus atau akses DriveApp berubah
    const fbRoot = getOrCreateFolder_(DriveApp.getRootFolder(), 'GaKaTaktis_Storage_Fallback');
    rootStorage = companyId ? getOrCreateFolder_(fbRoot, String(companyId).replace(/[^a-zA-Z0-9_-]/g, '')) : fbRoot;
  }
  let targetFolder = rootStorage;
  if (subFolderName) {
    const parts = String(subFolderName).split('/').map(function (seg) { return seg.trim(); }).filter(Boolean);
    for (let pi = 0; pi < parts.length; pi++) {
      targetFolder = getOrCreateFolder_(targetFolder, parts[pi]);
    }
  }
  const decoded = Utilities.base64Decode(base64Body);
  const stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  const finalName = fileNamePrefix + '_' + stamp + ext;

  const blob = Utilities.newBlob(decoded, mimeType, finalName);
  const createdFile = targetFolder.createFile(blob);
  try {
    createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    // Abaikan jika kebijakan domain Workspace membatasi public link sharing
  }

  const actualSavedBytes = Number(createdFile.getSize()) || incomingBytes;
  updateCachedStorageBytes_(companyId, quota.usedBytes + actualSavedBytes);

  return createdFile.getUrl();
}

// ================================================================================
// AUTO-UPGRADE & MIGRASI SKEMA DATABASE KE v15.0_UNIFIED_CORE
// ================================================================================

function upgradeExistingDatabases() {
  const lock = LockService.getScriptLock();
  let hasLock = false;
  try {
    hasLock = lock.tryLock(15000);
    if (typeof ensureDeveloperVault_ === 'function') {
      ensureDeveloperVault_();
    }
    const infra = getOrCreateMasterInfra_();
    const { regSheet, userSheet } = infra;
    const nowStr = getNowWIB_();
    const defaultExpStr = getFutureDateWIB_(365);

    const regLastRow = regSheet.getLastRow();
    if (regLastRow < 2) {
      PropertiesService.getScriptProperties().setProperty('LAST_MIGRATED_SCHEMA_VERSION', SCHEMA_VERSION);
      invalidateAllTenantCaches_(null, ['registry', 'dev']);
      return { success: true, schemaVersion: SCHEMA_VERSION, upgradedCompanies: 0 };
    }

    const regRows = regSheet.getRange(2, 1, regLastRow - 1, HEADERS_REGISTRY.length).getValues();
    const centralLastRow = userSheet.getLastRow();
    const centralRows = centralLastRow >= 2
      ? userSheet.getRange(2, 1, centralLastRow - 1, HEADERS_CENTRAL_USERS.length).getValues()
      : [];

    const nonOwnerByCompany = {};
    const keptCentralOwners = [];

    centralRows.forEach(function (r) {
      const uname = String(r[0] || '').trim();
      if (!uname) return;
      const role = String(r[3] || '').trim().toUpperCase();
      const compId = String(r[5] || '').trim();
      if (role === 'OWNER') {
        keptCentralOwners.push(r);
      } else if (compId) {
        if (!nonOwnerByCompany[compId]) nonOwnerByCompany[compId] = [];
        nonOwnerByCompany[compId].push(r);
      }
    });

    userSheet.clearContents();
    styleSheetHeader_(userSheet, HEADERS_CENTRAL_USERS, '#1e3a8a');
    if (keptCentralOwners.length > 0) {
      userSheet.getRange(2, 1, keptCentralOwners.length, HEADERS_CENTRAL_USERS.length).setValues(keptCentralOwners);
    }

    let upgradedCount = 0;

    for (let i = 0; i < regRows.length; i++) {
      const reg = regRows[i];
      const compId = String(reg[0] || '').trim();
      const dbManajemenId = String(reg[6] || '').trim();
      const dbPresensiId = String(reg[7] || '').trim();
      const dbHCId = String(reg[8] || '').trim();
      const dbKeuanganId = String(reg[9] || '').trim();

      if (!compId || !dbManajemenId) continue;

      if (!String(reg[12] || '').trim()) {
        regRows[i][12] = defaultExpStr;
      }
      if (!String(reg[13] || '').trim()) {
        regRows[i][13] = 'Belum Pernah Login';
      }
      if (!Number(reg[15]) || Number(reg[15]) <= 0) {
        regRows[i][15] = DEFAULT_COMPANY_STORAGE_MB;
      }

      const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
      const oldWorkersSheet = ssManajemen.getSheetByName('Workers_Detail');
      let companyUsersSheet = ssManajemen.getSheetByName('Company_Users');

      if (oldWorkersSheet && !companyUsersSheet) {
        oldWorkersSheet.setName('Company_Users');
        companyUsersSheet = oldWorkersSheet;
      }

      companyUsersSheet = ensureSheetWithHeaders_(ssManajemen, 'Company_Users', getSchemaHeaders_('Company_Users'), '#0f766e');
      ensureSheetWithHeaders_(ssManajemen, 'Master_Projects', getSchemaHeaders_('Master_Projects'), '#1d4ed8');
      ensureSheetWithHeaders_(ssManajemen, 'Master_Shifts', getSchemaHeaders_('Master_Shifts'), '#334155');
      ensureSheetWithHeaders_(ssManajemen, 'Shift_Roster', getSchemaHeaders_('Shift_Roster'), '#b45309');
      ensureSheetWithHeaders_(ssManajemen, 'Office_Work_Rules', getSchemaHeaders_('Office_Work_Rules'), '#0f172a');
      ensureSheetWithHeaders_(ssManajemen, 'Shifter_Daily_Schedules', getSchemaHeaders_('Shifter_Daily_Schedules'), '#0369a1');

      const migratedEmployees = nonOwnerByCompany[compId] || [];
      if (migratedEmployees.length > 0) {
        const existingLast = companyUsersSheet.getLastRow();
        const existingUsernames = existingLast >= 2
          ? companyUsersSheet.getRange(2, 1, existingLast - 1, 1).getValues().map(function (x) { return String(x[0]).trim().toLowerCase(); })
          : [];

        const rowsToAppend = [];
        migratedEmployees.forEach(function (emp) {
          const uname = String(emp[0]).trim();
          if (existingUsernames.indexOf(uname.toLowerCase()) === -1) {
            rowsToAppend.push([
              uname, emp[1] || 'pass123', emp[2] || uname, emp[3] || 'KARYAWAN', emp[4] || 'Staff',
              'PRJ-01', 'SHIFTER', 'NONE', 'TK/0', 3800000, 0, 'SH-01',
              '{"1":"SH-01","2":"SH-01","3":"SH-01","4":"SH-01","5":"SH-01","6":"SH-01","0":"OFF"}',
              2000, 50000, 50000, 150000, 12, emp[7] || 'AKTIF', nowStr
            ]);
          }
        });
        if (rowsToAppend.length > 0) {
          companyUsersSheet.getRange(companyUsersSheet.getLastRow() + 1, 1, rowsToAppend.length, HEADERS_COMPANY_USERS.length).setValues(rowsToAppend);
        }
      }

      if (dbPresensiId) {
        const ssPresensi = SpreadsheetApp.openById(dbPresensiId);
        ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', getSchemaHeaders_('Attendance_Logs'), '#0369a1');
        ensureSheetWithHeaders_(ssPresensi, 'Overtime_Logs', getSchemaHeaders_('Overtime_Logs'), '#0369a1');
      }

      if (dbHCId) {
        const ssHC = SpreadsheetApp.openById(dbHCId);
        ensureSheetWithHeaders_(ssHC, 'Leave_Requests', getSchemaHeaders_('Leave_Requests'), '#4338ca');
        ensureSheetWithHeaders_(ssHC, 'Warning_Letters', getSchemaHeaders_('Warning_Letters'), '#991b1b');
        ensureSheetWithHeaders_(ssHC, 'Talent_Pool', getSchemaHeaders_('Talent_Pool'), '#0f766e');
      }

      if (dbKeuanganId) {
        const ssKeu = SpreadsheetApp.openById(dbKeuanganId);
        ensureSheetWithHeaders_(ssKeu, 'Payroll_Slips', getSchemaHeaders_('Payroll_Slips'), '#0f766e');
        ensureSheetWithHeaders_(ssKeu, 'Client_Invoices', getSchemaHeaders_('Client_Invoices'), '#0f766e');
        ensureSheetWithHeaders_(ssKeu, 'Cash_Ledger', getSchemaHeaders_('Cash_Ledger'), '#334155');
      }

      regRows[i][10] = SCHEMA_VERSION;
      invalidateAllTenantCaches_(compId);
      upgradedCount++;
    }

    regSheet.getRange(2, 1, regRows.length, HEADERS_REGISTRY.length).setValues(regRows);
    PropertiesService.getScriptProperties().setProperty('LAST_MIGRATED_SCHEMA_VERSION', SCHEMA_VERSION);
    invalidateAllTenantCaches_(null, ['registry', 'dev']);

    return {
      success: true,
      schemaVersion: SCHEMA_VERSION,
      upgradedCompanies: upgradedCount
    };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    if (hasLock) {
      try { lock.releaseLock(); } catch (e) {}
    }
  }
}
