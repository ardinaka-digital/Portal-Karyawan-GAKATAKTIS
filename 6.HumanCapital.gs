// ================================================================================
// NAMA FILE: 6.HumanCapital.gs (VERSI: v15.0_UNIFIED_CORE - Tahap 5 Upgrade) (FASE 4: CUTI/IZIN/SAKIT, SURAT PERINGATAN & TALENT POOL)
// VERSI OPTIMASI: Cross-Module Cache Reuse, Batch Leave Sync & Atomic LockService
// ================================================================================

const HEADERS_LEAVE_REQUESTS = [
  'LEAVE_ID', 'CREATED_AT', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
  'LEAVE_TYPE', 'START_DATE', 'END_DATE', 'TOTAL_DAYS', 'REASON',
  'PROOF_URL', 'STATUS', 'APPROVED_BY', 'DECISION_NOTE'
];

const HEADERS_WARNING_LETTERS = [
  'SP_ID', 'ISSUED_DATE', 'USERNAME', 'FULL_NAME', 'PROJECT_ID',
  'SP_LEVEL', 'VIOLATION_TITLE', 'DESCRIPTION', 'VALID_UNTIL',
  'DOC_URL', 'ISSUED_BY', 'STATUS'
];

const HEADERS_TALENT_POOL = [
  'CANDIDATE_ID', 'CREATED_AT', 'FULL_NAME', 'APPLIED_POSITION', 'WORK_TYPE',
  'TARGET_PROJECT_ID', 'PHONE_WA', 'EMAIL', 'LAST_EDUCATION', 'EXPERIENCE_YEARS',
  'DOMICILE', 'PHOTO_URL', 'ARCHIVE_DOC_URL', 'STAGE', 'INTERVIEW_DATE',
  'NOTES', 'UPDATED_AT', 'EXTRA_PROFILE_JSON'
];

const HEADERS_EMPLOYEE_DATABASE = [
  'USERNAME', 'FULL_NAME', 'NIK_KTP', 'NPWP', 'BPJS_KES', 'BPJS_TK',
  'PLACE_OF_BIRTH', 'BIRTH_DATE', 'GENDER', 'RELIGION', 'MARITAL_STATUS', 'LAST_EDUCATION',
  'PHONE_WA', 'EMAIL', 'ADDRESS_KTP', 'ADDRESS_DOMICILE',
  'EMERGENCY_NAME', 'EMERGENCY_REL', 'EMERGENCY_PHONE',
  'BANK_NAME', 'BANK_ACCOUNT_NO', 'BANK_ACCOUNT_NAME',
  'JOIN_DATE', 'CONTRACT_TYPE', 'CONTRACT_END_DATE',
  'PHOTO_URL', 'KTP_PHOTO_URL', 'CONTRACT_DOC_URL', 'OTHER_DOC_URL',
  'NOTES', 'UPDATED_AT', 'UPDATED_BY', 'SKCK_DOC_URL', 'EXTRA_DOCS_JSON'
];

function getCompanyGlobalStorageSummary(companyId, role) {
  const upperRole = String(role || '').toUpperCase();
  if (['OWNER', 'OFFICE', 'ADMIN', 'HRD'].indexOf(upperRole) === -1) {
    return { success: false, message: 'Akses ditolak.' };
  }
  const usage = getCompanyStorageUsage_(String(companyId || '').trim());
  return { success: true, storageUsage: usage };
}

function invalidateHumanCapitalCache_(companyId) {
  const cleanId = String(companyId || '').trim();
  if (!cleanId) return;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    const verKey = 'HC_VER_' + cleanId;
    const curVer = Number(cache.get(verKey) || '1');
    cache.put(verKey, String(curVer + 1), 21600);
  } catch (e) {}
}

function getHumanCapitalCacheVersion_(companyId) {
  const cache = getScriptCacheSafe_();
  if (!cache) return '1';
  try {
    return cache.get('HC_VER_' + String(companyId || '').trim()) || '1';
  } catch (e) {
    return '1';
  }
}

function normalizePhoneWA_(rawVal) {
  return sharedNormalizeWhatsapp_(rawVal);
}

function extractDriveFileIdFromUrl_(url) {
  const m = String(url || '').match(/[-\w]{25,}/);
  return m ? m[0] : '';
}

function calculateInclusiveDays_(startYmd, endYmd) {
  try {
    const sParts = String(startYmd).split('-').map(Number);
    const eParts = String(endYmd).split('-').map(Number);
    if (sParts.length !== 3 || eParts.length !== 3) return 1;
    const d1 = new Date(Date.UTC(sParts[0], sParts[1] - 1, sParts[2]));
    const d2 = new Date(Date.UTC(eParts[0], eParts[1] - 1, eParts[2]));
    const diff = Math.round((d2.getTime() - d1.getTime()) / (24 * 60 * 60 * 1000)) + 1;
    return diff >= 1 ? diff : 1;
  } catch (e) {
    return 1;
  }
}

function addDaysYMD_(ymd, daysToAdd) {
  try {
    const parts = String(ymd).split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + Number(daysToAdd || 0)));
    return Utilities.formatDate(dt, 'UTC', 'yyyy-MM-dd');
  } catch (e) {
    return ymd;
  }
}

// ================================================================================
// MUAT DATA DASBOR HUMAN CAPITAL (CUTI, SURAT PERINGATAN, TALENT POOL & KUOTA STORAGE)
// ================================================================================

function loadHumanCapitalDashboard(companyId, username, role, projectId) {
  try {
    const cleanCompId = String(companyId || '').trim();
    const cleanUser = String(username || '').trim();
    const upperRole = String(role || '').toUpperCase();
    const hcVer = getHumanCapitalCacheVersion_(cleanCompId);
    const hcCacheKey = 'HC_DASH_V' + hcVer + '_' + cleanCompId + '_' + cleanUser.toLowerCase() + '_' + upperRole;

    if (typeof getChunkedManajemenCache_ === 'function') {
      const cachedHc = getChunkedManajemenCache_(hcCacheKey);
      if (cachedHc && cachedHc.success) {
        return cachedHc;
      }
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, cleanCompId);
    if (!regFound) {
      return { success: false, message: 'Perusahaan tidak ditemukan di registry.' };
    }

    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shLeaves = ensureSheetWithHeaders_(ssHC, 'Leave_Requests', HEADERS_LEAVE_REQUESTS, '#4338ca');
    const shWarnings = ensureSheetWithHeaders_(ssHC, 'Warning_Letters', HEADERS_WARNING_LETTERS, '#991b1b');
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');

    const projectsMap = {};
    const projectsList = [];
    const usersList = [];
    const usersMetaMap = {};
    let myLeaveQuota = 12;

    // Gunakan cache Manajemen terlebih dahulu bila sudah tersedia agar tidak membuka 1_DB_Manajemen_Master
    const cachedMgt = (typeof getChunkedManajemenCache_ === 'function')
      ? getChunkedManajemenCache_('MGT_DATA_' + cleanCompId)
      : null;

    if (cachedMgt && cachedMgt.success && Array.isArray(cachedMgt.users)) {
      (cachedMgt.projects || []).forEach(p => {
        if (!p || !p.id) return;
        projectsMap[p.id] = p.name;
        projectsList.push({ projectId: p.id, projectName: p.name });
      });

      (cachedMgt.users || []).forEach(u => {
        const uName = String(u.username || '').trim();
        if (!uName) return;
        const uFull = String(u.name || uName).trim();
        const uRole = String(u.role || 'KARYAWAN').trim().toUpperCase();
        const uJab = String(u.jabatan || '').trim();
        const uPrj = String(u.projectId || '').trim();
        const uWorkType = String(u.workType || 'REGULER').trim().toUpperCase();
        const rawQuota = u.leaveQuota !== '' && u.leaveQuota !== undefined ? Number(u.leaveQuota) : 12;
        const safeQuota = isNaN(rawQuota) ? 12 : rawQuota;

        usersMetaMap[uName.toLowerCase()] = {
          workType: uWorkType,
          jabatan: uJab,
          leaveQuota: safeQuota,
          projectId: uPrj
        };

        if (uName.toLowerCase() === cleanUser.toLowerCase()) {
          myLeaveQuota = safeQuota;
        }

        usersList.push({
          username: uName,
          fullName: uFull,
          role: uRole,
          jabatan: uJab,
          projectId: uPrj,
          projectName: projectsMap[uPrj] || uPrj,
          workType: uWorkType,
          leaveQuota: safeQuota,
          pkwtStart: normalizeDateYMD_(u.pkwtStart || ''),
          pkwtEnd: normalizeDateYMD_(u.pkwtEnd || '')
        });
      });
    } else {
      const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
      const shUsers = ssManajemen.getSheetByName('Company_Users');
      const shProjects = ssManajemen.getSheetByName('Master_Projects');

      if (shProjects && shProjects.getLastRow() >= 2) {
        const pRows = shProjects.getRange(2, 1, shProjects.getLastRow() - 1, HEADERS_MASTER_PROJECTS.length).getValues();
        pRows.forEach(r => {
          const pid = String(r[0]).trim();
          const pname = String(r[1]).trim();
          projectsMap[pid] = pname;
          projectsList.push({ projectId: pid, projectName: pname });
        });
      }

      if (shUsers && shUsers.getLastRow() >= 2) {
        const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
        uRows.forEach(r => {
          const uName = String(r[0]).trim();
          const uFull = String(r[2]).trim();
          const uRole = String(r[3]).trim().toUpperCase();
          const uJab = String(r[4]).trim();
          const uPrj = String(r[5]).trim();
          const uWorkType = String(r[6] || 'REGULER').trim().toUpperCase();
          const rawQuota = r[17] !== '' && r[17] !== undefined ? Number(r[17]) : 12;
          const safeQuota = isNaN(rawQuota) ? 12 : rawQuota;

          usersMetaMap[uName.toLowerCase()] = {
            workType: uWorkType,
            jabatan: uJab,
            leaveQuota: safeQuota,
            projectId: uPrj
          };

          if (uName.toLowerCase() === cleanUser.toLowerCase()) {
            myLeaveQuota = safeQuota;
          }

          usersList.push({
            username: uName,
            fullName: uFull,
            role: uRole,
            jabatan: uJab,
            projectId: uPrj,
            projectName: projectsMap[uPrj] || uPrj,
            workType: uWorkType,
            leaveQuota: safeQuota,
            pkwtStart: normalizeDateYMD_(r[20] || ''),
            pkwtEnd: normalizeDateYMD_(r[21] || '')
          });
        });
      }
    }

    const isHrManager = ['OWNER', 'ADMIN', 'HRD'].indexOf(upperRole) !== -1;
    const isSitePic = (upperRole === 'CLIENT_SITE');
    const scopedSiteId = String(projectId || '').trim();

    // 1. Baca Leave_Requests
    const leaveRequests = [];
    if (shLeaves.getLastRow() >= 2) {
      const lRows = shLeaves.getRange(2, 1, shLeaves.getLastRow() - 1, HEADERS_LEAVE_REQUESTS.length).getValues();
      for (let i = lRows.length - 1; i >= 0; i--) {
        const r = lRows[i];
        const reqUser = String(r[2] || '').trim();
        const reqPrjIdCheck = String(r[4] || '').trim();
        const canSeeLeave = isHrManager
          || (isSitePic && scopedSiteId && reqPrjIdCheck === scopedSiteId)
          || (!isSitePic && reqUser.toLowerCase() === cleanUser.toLowerCase());
        if (canSeeLeave) {
          const uMeta = usersMetaMap[reqUser.toLowerCase()] || { workType: 'REGULER', jabatan: '-', leaveQuota: 12 };
          const prjId = String(r[4]).trim();
          leaveRequests.push({
            leaveId: String(r[0]).trim(),
            createdAt: normalizeDateYMD_(r[1]),
            username: reqUser,
            fullName: String(r[3]).trim(),
            workType: uMeta.workType,
            jabatan: uMeta.jabatan,
            remainingQuota: uMeta.leaveQuota,
            projectId: prjId,
            projectName: projectsMap[prjId] || prjId,
            leaveType: String(r[5]).trim(),
            startDate: normalizeDateYMD_(r[6]),
            endDate: normalizeDateYMD_(r[7]),
            totalDays: Number(r[8]) || 1,
            reason: String(r[9]).trim(),
            proofUrl: String(r[10]).trim(),
            status: String(r[11]).trim(),
            approvedBy: String(r[12]).trim(),
            decisionNote: String(r[13]).trim()
          });
          if (leaveRequests.length >= 200) break;
        }
      }
    }

    // 2. Baca Warning_Letters (SP) — PIC Site hanya melihat SP karyawan di site-nya sendiri
    const warningLetters = [];
    if (shWarnings.getLastRow() >= 2) {
      const wRows = shWarnings.getRange(2, 1, shWarnings.getLastRow() - 1, HEADERS_WARNING_LETTERS.length).getValues();
      for (let j = wRows.length - 1; j >= 0; j--) {
        const r = wRows[j];
        const targetUser = String(r[2] || '').trim();
        const spPrjIdCheck = String(r[4] || '').trim();
        const canSeeSp = isHrManager
          || (isSitePic && scopedSiteId && spPrjIdCheck === scopedSiteId)
          || (!isSitePic && targetUser.toLowerCase() === cleanUser.toLowerCase());
        if (canSeeSp) {
          const uMeta = usersMetaMap[targetUser.toLowerCase()] || { workType: 'REGULER', jabatan: '-' };
          const prjId = String(r[4]).trim();
          warningLetters.push({
            spId: String(r[0]).trim(),
            issuedDate: normalizeDateYMD_(r[1]),
            username: targetUser,
            fullName: String(r[3]).trim(),
            workType: uMeta.workType,
            jabatan: uMeta.jabatan,
            projectId: prjId,
            projectName: projectsMap[prjId] || prjId,
            spLevel: String(r[5]).trim(),
            violationTitle: String(r[6]).trim(),
            description: String(r[7]).trim(),
            validUntil: normalizeDateYMD_(r[8]),
            docUrl: String(r[9]).trim(),
            issuedBy: String(r[10]).trim(),
            status: String(r[11]).trim()
          });
          if (warningLetters.length >= 150) break;
        }
      }
    }

    // 3. Baca Talent_Pool (Khusus HRD / Admin / Owner)
    const talentPool = [];
    if (isHrManager && shTalent.getLastRow() >= 2) {
      const tRows = shTalent.getRange(2, 1, shTalent.getLastRow() - 1, HEADERS_TALENT_POOL.length).getValues();
      for (let k = tRows.length - 1; k >= 0; k--) {
        const r = tRows[k];
        const prjId = String(r[5] || '').trim();
        let extraTp = {};
        try { extraTp = JSON.parse(String(r[17] || '{}')) || {}; } catch (tpPe) { extraTp = {}; }
        const noteStr = String(r[15] || '').trim();
        let srcLabel = String(extraTp.sourceLabel || '').trim();
        if (!srcLabel) {
          if (noteStr.toLowerCase().indexOf('excel') !== -1 || noteStr.toLowerCase().indexOf('massal') !== -1) srcLabel = 'Excel Massal';
          else if (noteStr.toLowerCase().indexOf('form publik') !== -1 || noteStr.toLowerCase().indexOf('open recruitment') !== -1) srcLabel = 'Form Publik';
          else srcLabel = 'Input Manual';
        }
        talentPool.push({
          candidateId: String(r[0]).trim(),
          createdAt: normalizeDateYMD_(r[1]),
          fullName: String(r[2]).trim(),
          appliedPosition: String(r[3]).trim(),
          workType: String(r[4] || 'REGULER').trim().toUpperCase(),
          targetProjectId: prjId,
          targetProjectName: projectsMap[prjId] || prjId || '-',
          phoneWa: normalizePhoneWA_(r[6]),
          email: String(r[7]).trim(),
          lastEducation: String(r[8]).trim(),
          experienceYears: Number(r[9]) || 0,
          domicile: String(r[10]).trim(),
          photoUrl: String(r[11]).trim(),
          archiveDocUrl: String(r[12]).trim(),
          stage: String(r[13] || 'NEW').trim().toUpperCase(),
          interviewDate: normalizeDateYMD_(r[14]),
          notes: noteStr,
          updatedAt: String(r[16]).trim(),
          sourceLabel: srcLabel,
          nikKtp: String(extraTp.nikKtp || '').trim(),
          ktpPhotoUrl: String(extraTp.ktpPhotoUrl || '').trim(),
          cvUrl: String(extraTp.cvUrl || '').trim(),
          ijazahUrl: String(extraTp.ijazahUrl || '').trim(),
          kkUrl: String(extraTp.kkUrl || '').trim(),
          skckUrl: String(extraTp.skckUrl || '').trim()
        });
        if (talentPool.length >= 300) break;
      }
    }

    // 4. Baca & Sinkronkan Employee_Database dengan Company_Users (Khusus Akun Induk HRD/Admin/Owner)
    const employeeDatabase = [];
    if (isHrManager) {
      const shEmpDb = ensureSheetWithHeaders_(ssHC, 'Employee_Database', HEADERS_EMPLOYEE_DATABASE, '#1e3a8a');
      const empMap = {};
      if (shEmpDb.getLastRow() >= 2) {
        const eRows = shEmpDb.getRange(2, 1, shEmpDb.getLastRow() - 1, HEADERS_EMPLOYEE_DATABASE.length).getValues();
        eRows.forEach(r => {
          const uk = String(r[0] || '').trim().toLowerCase();
          if (!uk) return;
          empMap[uk] = {
            nikKtp: String(r[2] || '').trim(),
            npwp: String(r[3] || '').trim(),
            bpjsKes: String(r[4] || '').trim(),
            bpjsTk: String(r[5] || '').trim(),
            placeOfBirth: String(r[6] || '').trim(),
            birthDate: normalizeDateYMD_(r[7]),
            gender: String(r[8] || '').trim(),
            religion: String(r[9] || '').trim(),
            maritalStatus: String(r[10] || '').trim(),
            lastEducation: String(r[11] || '').trim(),
            phoneWa: normalizePhoneWA_(r[12]),
            email: String(r[13] || '').trim(),
            addressKtp: String(r[14] || '').trim(),
            addressDomicile: String(r[15] || '').trim(),
            emergencyName: String(r[16] || '').trim(),
            emergencyRel: String(r[17] || '').trim(),
            emergencyPhone: normalizePhoneWA_(r[18]),
            bankName: String(r[19] || '').trim(),
            bankAccountNo: String(r[20] || '').trim(),
            bankAccountName: String(r[21] || '').trim(),
            joinDate: normalizeDateYMD_(r[22]),
            contractType: String(r[23] || '').trim(),
            contractEndDate: normalizeDateYMD_(r[24]),
            photoUrl: String(r[25] || '').trim(),
            ktpPhotoUrl: String(r[26] || '').trim(),
            contractDocUrl: String(r[27] || '').trim(),
            otherDocUrl: String(r[28] || '').trim(),
            notes: String(r[29] || '').trim(),
            updatedAt: String(r[30] || '').trim(),
            updatedBy: String(r[31] || '').trim(),
            skckDocUrl: String(r[32] || '').trim(),
            extraDocs: (function(raw) { try { const a = JSON.parse(String(raw || '[]')); return Array.isArray(a) ? a.slice(0, 3) : []; } catch (e) { return []; } })(r[33])
          };
        });
      }

      usersList.forEach(u => {
        const uk = String(u.username || '').trim().toLowerCase();
        if (!uk) return;
        const d = empMap[uk] || {};
        const hasCore = Boolean(d.nikKtp && d.phoneWa && (d.addressDomicile || d.addressKtp) && d.joinDate);
        const hasDocs = Boolean(d.ktpPhotoUrl && d.contractDocUrl);
        employeeDatabase.push({
          username: u.username,
          fullName: u.fullName,
          role: u.role,
          jabatan: u.jabatan,
          projectId: u.projectId,
          projectName: u.projectName || u.projectId || '-',
          workType: u.workType || 'REGULER',
          status: u.status || 'AKTIF',
          nikKtp: d.nikKtp || '',
          npwp: d.npwp || '',
          bpjsKes: d.bpjsKes || '',
          bpjsTk: d.bpjsTk || '',
          placeOfBirth: d.placeOfBirth || '',
          birthDate: d.birthDate || '',
          gender: d.gender || '',
          religion: d.religion || '',
          maritalStatus: d.maritalStatus || '',
          lastEducation: d.lastEducation || '',
          phoneWa: d.phoneWa || '',
          email: d.email || '',
          addressKtp: d.addressKtp || '',
          addressDomicile: d.addressDomicile || '',
          emergencyName: d.emergencyName || '',
          emergencyRel: d.emergencyRel || '',
          emergencyPhone: d.emergencyPhone || '',
          bankName: d.bankName || '',
          bankAccountNo: d.bankAccountNo || '',
          bankAccountName: d.bankAccountName || '',
          joinDate: d.joinDate || u.pkwtStart || '',
          contractType: d.contractType || ((u.pkwtStart || u.pkwtEnd) ? 'PKWT' : ''),
          contractEndDate: d.contractEndDate || u.pkwtEnd || '',
          photoUrl: d.photoUrl || '',
          ktpPhotoUrl: d.ktpPhotoUrl || '',
          contractDocUrl: d.contractDocUrl || '',
          otherDocUrl: d.otherDocUrl || '',
          skckDocUrl: d.skckDocUrl || '',
          extraDocs: d.extraDocs || [],
          notes: d.notes || '',
          updatedAt: d.updatedAt || '',
          updatedBy: d.updatedBy || '',
          isComplete: Boolean(hasCore && hasDocs),
          hasCoreData: hasCore
        });
      });
    }

    const storageUsage = getCompanyStorageUsage_(cleanCompId);

    const responseObj = {
      success: true,
      myLeaveQuota: myLeaveQuota,
      usersList: isHrManager ? usersList : [],
      projectsList: isHrManager ? projectsList : [],
      leaveRequests: leaveRequests,
      warningLetters: warningLetters,
      talentPool: talentPool,
      employeeDatabase: employeeDatabase,
      storageUsage: storageUsage
    };

    if (typeof putChunkedManajemenCache_ === 'function') {
      putChunkedManajemenCache_(hcCacheKey, responseObj, 60);
    }

    return responseObj;
  } catch (err) {
    return { success: false, message: 'Gagal memuat modul Human Capital: ' + err.toString() };
  }
}

// ================================================================================
// TALENT POOL: TAMBAH KANDIDAT MANUAL (DENGAN FOTO & BERKAS PDF/RAR/ZIP)
// ================================================================================

function addTalentCandidateManual(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const fullName = String(payload.fullName || '').trim();
    const appliedPosition = String(payload.appliedPosition || '').trim();
    const workType = String(payload.workType || 'REGULER').trim().toUpperCase();
    const targetProjectId = String(payload.targetProjectId || 'PRJ-01').trim();
    const phoneWa = normalizePhoneWA_(payload.phoneWa);
    const email = String(payload.email || '').trim();
    const lastEducation = String(payload.lastEducation || '').trim();
    const experienceYears = Number(payload.experienceYears) || 0;
    const domicile = String(payload.domicile || '').trim();
    const notes = String(payload.notes || '').trim();

    const photoBase64 = String(payload.photoBase64 || '');
    const photoFileName = String(payload.photoFileName || 'foto.jpg');
    const archiveBase64 = String(payload.archiveBase64 || '');
    const archiveFileName = String(payload.archiveFileName || 'berkas.pdf');

    if (!companyId || !fullName || !appliedPosition) {
      return { success: false, message: 'Nama lengkap kandidat dan posisi yang dilamar wajib diisi.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    const safeSlug = fullName.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 25);

    const photoUrl = photoBase64
      ? saveBase64FileWithQuota_(companyId, storageFolderId, 'Talent_Pool_Files', 'FOTO_' + safeSlug, photoBase64, photoFileName)
      : '';

    const archiveDocUrl = archiveBase64
      ? saveBase64FileWithQuota_(companyId, storageFolderId, 'Talent_Pool_Files', 'BERKAS_' + safeSlug, archiveBase64, archiveFileName)
      : '';

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');

    const todayStr = getTodayYMDWIB_();
    const nowStr = getNowWIB_();
    const nextRow = shTalent.getLastRow() + 1;
    const candId = 'TP-' + todayStr.replace(/-/g, '') + '-' + String(nextRow - 1).padStart(3, '0');

    // Kunci format kolom PHONE_WA (kolom 7) sebagai Text (@STRING@) sebelum setValues
    shTalent.getRange(nextRow, 7).setNumberFormat('@STRING@');
    shTalent.getRange(nextRow, 1, 1, HEADERS_TALENT_POOL.length).setValues([[
      candId, todayStr, fullName, appliedPosition, workType,
      targetProjectId, phoneWa, email, lastEducation, experienceYears,
      domicile, photoUrl, archiveDocUrl, 'NEW', '',
      notes, nowStr
    ]]);

    invalidateAllTenantCaches_(companyId, ['hc', 'dev']);

    return {
      success: true,
      message: 'Kandidat "' + fullName + '" berhasil ditambahkan ke Talent Pool.'
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// TALENT POOL: IMPORT MASSAL DARI EXCEL (BULK INSERT)
// ================================================================================

function bulkImportTalentCandidates(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const rows = Array.isArray(payload.candidates) ? payload.candidates : [];

    if (!companyId || rows.length === 0) {
      return { success: false, message: 'Data kandidat dari file Excel kosong atau tidak terbaca.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const dbHCId = String(regFound.data[8] || '').trim();
    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');

    const todayStr = getTodayYMDWIB_();
    const nowStr = getNowWIB_();
    let baseCounter = shTalent.getLastRow();
    const preparedRows = [];

    rows.forEach(item => {
      const fName = String(item.fullName || '').trim();
      const pos = String(item.appliedPosition || '').trim();
      if (!fName || !pos) return;

      const wType = String(item.workType || 'REGULER').trim().toUpperCase() === 'SHIFTER' ? 'SHIFTER' : 'REGULER';
      const prjId = String(item.targetProjectId || 'PRJ-01').trim() || 'PRJ-01';
      const wa = normalizePhoneWA_(item.phoneWa);
      const mail = String(item.email || '').trim();
      const edu = String(item.lastEducation || '').trim();
      const exp = Number(item.experienceYears) || 0;
      const dom = String(item.domicile || '').trim();
      const note = String(item.notes || '').trim();

      const candId = 'TP-' + todayStr.replace(/-/g, '') + '-' + String(baseCounter).padStart(3, '0');
      baseCounter++;

      preparedRows.push([
        candId, todayStr, fName, pos, wType,
        prjId, wa, mail, edu, exp,
        dom, '', '', 'NEW', '',
        note, nowStr
      ]);
    });

    if (preparedRows.length === 0) {
      return { success: false, message: 'Tidak ada baris valid (kolom Nama Lengkap & Posisi Dilamar wajib terisi).' };
    }

    const startRow = shTalent.getLastRow() + 1;
    // Set format teks (@STRING@) pada kolom PHONE_WA sebelum menulis agar nol di depan tidak hilang
    shTalent.getRange(startRow, 7, preparedRows.length, 1).setNumberFormat('@STRING@');
    shTalent.getRange(startRow, 1, preparedRows.length, HEADERS_TALENT_POOL.length).setValues(preparedRows);

    invalidateAllTenantCaches_(companyId, ['hc', 'dev']);

    return {
      success: true,
      importedCount: preparedRows.length,
      message: 'Berhasil mengimpor ' + preparedRows.length + ' kandidat dari Excel ke Talent Pool.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal impor massal kandidat: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// TALENT POOL: HAPUS DATA KANDIDAT BESERTA FILE LAMPIRAN DI DRIVE
// ================================================================================

function deleteTalentCandidate(companyId, candidateId) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const ssHC = SpreadsheetApp.openById(String(regFound.data[8]).trim());
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');
    const lastRow = shTalent.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data kandidat kosong.' };

    const rows = shTalent.getRange(2, 1, lastRow - 1, HEADERS_TALENT_POOL.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(candidateId).trim()) {
        const candName = String(rows[i][2]).trim();
        const photoUrl = String(rows[i][11] || '').trim();
        const archiveUrl = String(rows[i][12] || '').trim();

        let trashedAny = false;
        [photoUrl, archiveUrl].forEach(u => {
          const fid = extractDriveFileIdFromUrl_(u);
          if (fid) {
            try {
              DriveApp.getFileById(fid).setTrashed(true);
              trashedAny = true;
            } catch (driveErr) {}
          }
        });

        shTalent.deleteRow(i + 2);

        if (trashedAny && typeof invalidateCompanyStorageCache_ === 'function') {
          invalidateCompanyStorageCache_(companyId);
        }
        invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);
        if (typeof invalidateDevSummaryCache_ === 'function') invalidateDevSummaryCache_();

        return {
          success: true,
          message: 'Kandidat "' + candName + '" beserta berkas lampirannya berhasil dihapus.'
        };
      }
    }

    return { success: false, message: 'ID Kandidat tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Gagal menghapus kandidat: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// TALENT POOL: UNGGAH / PERBARUI FOTO & BERKAS PDF/RAR KANDIDAT (CEK KUOTA STORAGE)
// ================================================================================

function uploadTalentCandidateFiles(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const candidateId = String(payload.candidateId || '').trim();
    const photoBase64 = String(payload.photoBase64 || '');
    const photoFileName = String(payload.photoFileName || 'foto.jpg');
    const archiveBase64 = String(payload.archiveBase64 || '');
    const archiveFileName = String(payload.archiveFileName || 'berkas.pdf');

    if (!photoBase64 && !archiveBase64) {
      return { success: false, message: 'Pilih minimal satu file (Foto Diri atau Berkas PDF/RAR) untuk diunggah.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');
    const lastRow = shTalent.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data kandidat kosong.' };

    const rows = shTalent.getRange(2, 1, lastRow - 1, HEADERS_TALENT_POOL.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === candidateId) {
        const fullName = String(rows[i][2]).trim();
        const safeSlug = fullName.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 25);

        let newPhotoUrl = String(rows[i][11] || '').trim();
        let newArchiveUrl = String(rows[i][12] || '').trim();

        if (photoBase64) {
          newPhotoUrl = saveBase64FileWithQuota_(companyId, storageFolderId, 'Talent_Pool_Files', 'FOTO_' + safeSlug, photoBase64, photoFileName);
        }
        if (archiveBase64) {
          newArchiveUrl = saveBase64FileWithQuota_(companyId, storageFolderId, 'Talent_Pool_Files', 'BERKAS_' + safeSlug, archiveBase64, archiveFileName);
        }

        shTalent.getRange(i + 2, 12, 1, 2).setValues([[newPhotoUrl, newArchiveUrl]]);
        shTalent.getRange(i + 2, 17).setValue(getNowWIB_());

        invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);

        return {
          success: true,
          message: 'Berkas kandidat "' + fullName + '" berhasil disimpan ke Drive perusahaan.'
        };
      }
    }

    return { success: false, message: 'ID Kandidat tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// TALENT POOL: UPDATE TAHAP SELEKSI & JADWAL INTERVIEW
// ================================================================================

function updateTalentCandidateStage(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const companyId = String(payload.companyId || '').trim();
    const candidateId = String(payload.candidateId || '').trim();
    const stage = String(payload.stage || 'SCREENING').trim().toUpperCase();
    const interviewDate = normalizeDateYMD_(payload.interviewDate);
    const notes = String(payload.notes || '').trim();

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const ssHC = SpreadsheetApp.openById(String(regFound.data[8]).trim());
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');
    const lastRow = shTalent.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data kandidat kosong.' };

    const rows = shTalent.getRange(2, 1, lastRow - 1, HEADERS_TALENT_POOL.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === candidateId) {
        shTalent.getRange(i + 2, 14, 1, 4).setValues([[stage, interviewDate, notes, getNowWIB_()]]);
        invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);
        return {
          success: true,
          message: 'Status kandidat ' + rows[i][2] + ' diperbarui ke tahap ' + stage + '.'
        };
      }
    }

    return { success: false, message: 'Kandidat tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// TALENT POOL: KONVERSI KANDIDAT HIRED MENJADI KARYAWAN AKTIF (Company_Users)
// ================================================================================

function promoteCandidateToEmployee(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const candidateId = String(payload.candidateId || '').trim();
    const newUsername = String(payload.username || '').trim().toLowerCase().replace(/\s+/g, '');
    const newPassword = String(payload.password || 'karyawan123').trim();
    const jabatan = String(payload.jabatan || '').trim();
    const projectId = String(payload.projectId || 'PRJ-01').trim();
    const workType = String(payload.workType || 'REGULER').trim().toUpperCase();
    const baseSalary = Number(payload.baseSalary) || 3800000;

    if (!companyId || !candidateId || !newUsername) {
      return { success: false, message: 'Username login karyawan baru wajib diisi.' };
    }
    if (newUsername === DEV_USERNAME) {
      return { success: false, message: 'Username "' + DEV_USERNAME + '" dicadangkan khusus untuk sistem.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    // Cek juga di DB_Master_Users pusat agar tidak bentrok dengan akun Owner
    if (infra.userSheet.getLastRow() >= 2) {
      const centralUsers = infra.userSheet.getRange(2, 1, infra.userSheet.getLastRow() - 1, 1).getValues();
      if (centralUsers.some(r => String(r[0]).trim().toLowerCase() === newUsername)) {
        return { success: false, message: 'Username "' + newUsername + '" sudah terdaftar di sistem pusat.' };
      }
    }

    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');
    const tLast = shTalent.getLastRow();
    if (tLast < 2) return { success: false, message: 'Data kandidat kosong.' };

    const tRows = shTalent.getRange(2, 1, tLast - 1, HEADERS_TALENT_POOL.length).getValues();
    let candRowIdx = -1;
    let candData = null;

    for (let i = 0; i < tRows.length; i++) {
      if (String(tRows[i][0]).trim() === candidateId) {
        candRowIdx = i + 2;
        candData = tRows[i];
        break;
      }
    }

    if (!candData) return { success: false, message: 'Kandidat tidak ditemukan.' };

    const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
    const shUsers = ensureSheetWithHeaders_(ssManajemen, 'Company_Users', HEADERS_COMPANY_USERS, '#0f766e');

    if (shUsers.getLastRow() >= 2) {
      const existingUsers = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, 1).getValues().map(x => String(x[0]).trim().toLowerCase());
      if (existingUsers.indexOf(newUsername) !== -1) {
        return { success: false, message: 'Username "' + newUsername + '" sudah digunakan karyawan lain.' };
      }
    }

    const fullName = String(candData[2]).trim();
    const finalJabatan = jabatan || String(candData[3]).trim() || 'Staff';
    const nowStr = getNowWIB_();
    const offRule = workType === 'REGULER' ? 'WEEKEND' : 'NONE';
    const defaultRoster = workType === 'SHIFTER'
      ? '{"1":"SH-01","2":"SH-01","3":"SH-01","4":"SH-01","5":"SH-01","6":"SH-01","0":"OFF"}'
      : '{}';

    shUsers.appendRow([
      newUsername, newPassword, fullName, 'KARYAWAN', finalJabatan, projectId,
      workType, offRule, 'TK/0', baseSalary, 0,
      'SH-01', defaultRoster, 2000, 50000,
      50000, 150000, 12, 'AKTIF', nowStr
    ]);

    // Otomatis salin seluruh identitas, pas foto, KTP & berkas kandidat ke Employee_Database (1 sumber terintegrasi)
    try {
      const shEmpDb = ensureSheetWithHeaders_(ssHC, 'Employee_Database', HEADERS_EMPLOYEE_DATABASE, '#1e3a8a');
      const todayYmd = nowStr.slice(0, 10);
      let extra = {};
      try { extra = JSON.parse(String(candData[17] || '{}')) || {}; } catch (pe) { extra = {}; }
      const extraDocsInit = [];
      if (extra.ijazahUrl) extraDocsInit.push({ label: 'Ijazah Terakhir', url: String(extra.ijazahUrl) });
      if (extra.kkUrl) extraDocsInit.push({ label: 'Kartu Keluarga (KK)', url: String(extra.kkUrl) });
      const empRowData = [
        newUsername,
        fullName,
        String(extra.nikKtp || '').trim(),
        '',
        String(extra.bpjsKes || '').trim(),
        String(extra.bpjsTk || '').trim(),
        String(extra.placeOfBirth || '').trim(),
        String(extra.birthDate || '').trim(),
        String(extra.gender || '').trim(),
        String(extra.religion || '').trim(),
        String(extra.maritalStatus || '').trim(),
        String(candData[8] || '').trim(),
        normalizePhoneWA_(candData[6]),
        String(candData[7] || '').trim(),
        String(extra.addressKtp || '').trim(),
        String(extra.addressDomicile || candData[10] || '').trim(),
        String(extra.emergencyName || '').trim(),
        String(extra.emergencyRel || '').trim(),
        normalizePhoneWA_(extra.emergencyPhone),
        '', '', '',
        todayYmd,
        'PKWT',
        '',
        String(candData[11] || '').trim(),
        String(extra.ktpPhotoUrl || '').trim(),
        '',
        String(candData[12] || '').trim(),
        'Dimigrasikan otomatis dari Talent Pool (' + candidateId + ').',
        nowStr,
        String(payload.promotedBy || 'HRD').trim(),
        String(extra.skckUrl || '').trim(),
        JSON.stringify(extraDocsInit.slice(0, 3))
      ];
      shEmpDb.appendRow(empRowData);
      const insertedEmpRow = shEmpDb.getLastRow();
      shEmpDb.getRange(insertedEmpRow, 3, 1, 4).setNumberFormat('@STRING@').setValues([[empRowData[2], '', empRowData[4], empRowData[5]]]);
      shEmpDb.getRange(insertedEmpRow, 8).setNumberFormat('@STRING@').setValue(empRowData[7]);
      shEmpDb.getRange(insertedEmpRow, 13).setNumberFormat('@STRING@').setValue(empRowData[12]);
      shEmpDb.getRange(insertedEmpRow, 19).setNumberFormat('@STRING@').setValue(empRowData[18]);
      shEmpDb.getRange(insertedEmpRow, 23).setNumberFormat('@STRING@').setValue(todayYmd);
    } catch (empSyncErr) {
      Logger.log('Employee_Database auto-sync warning: ' + empSyncErr);
    }

    shTalent.getRange(candRowIdx, 14).setValue('HIRED');
    shTalent.getRange(candRowIdx, 17).setValue(nowStr);

    // Simpan hint companyId agar karyawan baru dapat login instan tanpa pencarian lintas perusahaan
    const cache = getScriptCacheSafe_();
    if (cache) {
      try { cache.put('USER_COMP_HINT_' + newUsername, companyId, 21600); } catch (e) {}
    }

    invalidateAllTenantCaches_(companyId, ['hc', 'manajemen', 'presensi', 'keuangan', 'dev']);

    return {
      success: true,
      message: 'Kandidat "' + fullName + '" resmi diangkat menjadi Karyawan Aktif (Username: ' + newUsername + ').'
    };
  } catch (err) {
    return { success: false, message: 'Gagal memproses pengangkatan karyawan: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// PENGAJUAN CUTI / IZIN / SAKIT OLEH KARYAWAN (DENGAN VALIDASI KUOTA STORAGE)
// ================================================================================

function submitLeaveRequest(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const companyId = String(payload.companyId || '').trim();
    const username = String(payload.username || '').trim();
    const fullName = String(payload.fullName || username).trim();
    const projectId = String(payload.projectId || 'PRJ-01').trim();
    const leaveType = String(payload.leaveType || 'CUTI_TAHUNAN').trim().toUpperCase();
    const startDate = normalizeDateYMD_(payload.startDate);
    const endDate = normalizeDateYMD_(payload.endDate) || startDate;
    const reason = String(payload.reason || '').trim();
    const proofBase64 = String(payload.proofBase64 || '');

    if (!companyId || !username || !startDate || !reason) {
      return { success: false, message: 'Tanggal mulai dan alasan pengajuan wajib diisi.' };
    }
    if (endDate < startDate) {
      return { success: false, message: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.' };
    }

    const totalDays = calculateInclusiveDays_(startDate, endDate);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    if (leaveType === 'CUTI_TAHUNAN') {
      const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
      const shUsers = ssManajemen.getSheetByName('Company_Users');
      if (shUsers && shUsers.getLastRow() >= 2) {
        const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
        for (let i = 0; i < uRows.length; i++) {
          if (String(uRows[i][0]).trim().toLowerCase() === username.toLowerCase()) {
            const currentQuota = Number(uRows[i][17]) || 0;
            if (totalDays > currentQuota) {
              return {
                success: false,
                message: 'Sisa kuota cuti tahunan Anda tidak mencukupi (Sisa: ' + currentQuota + ' hari, Pengajuan: ' + totalDays + ' hari).'
              };
            }
            break;
          }
        }
      }
    }

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shLeaves = ensureSheetWithHeaders_(ssHC, 'Leave_Requests', HEADERS_LEAVE_REQUESTS, '#4338ca');

    const proofUrl = proofBase64
      ? saveBase64FileWithQuota_(companyId, storageFolderId, 'Storage_Dokumen_HR', 'CUTI_' + username + '_' + startDate, proofBase64, '')
      : '';

    const todayStr = getTodayYMDWIB_();
    const leaveId = 'LV-' + todayStr.replace(/-/g, '') + '-' + String(shLeaves.getLastRow()).padStart(3, '0');

    shLeaves.appendRow([
      leaveId, todayStr, username, fullName, projectId,
      leaveType, startDate, endDate, totalDays, reason,
      proofUrl, 'PENDING', '', ''
    ]);

    invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);

    return {
      success: true,
      message: 'Pengajuan ' + leaveType.replace('_', ' ') + ' (' + totalDays + ' hari) berhasil dikirim ke HRD/Owner.'
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// PERSETUJUAN / PENOLAKAN CUTI + PEMOTONGAN KUOTA OTOMATIS + SINKRON PRESENSI
// ================================================================================

function processLeaveDecision(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const leaveId = String(payload.leaveId || '').trim();
    const decision = String(payload.decision || '').trim().toUpperCase();
    const approverName = String(payload.approverName || 'HRD').trim();
    const decisionNote = String(payload.decisionNote || '').trim();
    const approverRole = String(payload.approverRole || '').trim().toUpperCase();
    const approverProjectId = String(payload.approverProjectId || '').trim();

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbPresensiId = String(regFound.data[7] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shLeaves = ensureSheetWithHeaders_(ssHC, 'Leave_Requests', HEADERS_LEAVE_REQUESTS, '#4338ca');
    const lastRow = shLeaves.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data pengajuan kosong.' };

    const rows = shLeaves.getRange(2, 1, lastRow - 1, HEADERS_LEAVE_REQUESTS.length).getValues();
    let targetRowIdx = -1;
    let reqRow = null;

    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === leaveId) {
        targetRowIdx = i + 2;
        reqRow = rows[i];
        break;
      }
    }

    if (targetRowIdx === -1 || !reqRow) {
      return { success: false, message: 'ID Pengajuan tidak ditemukan.' };
    }

    const currentStatus = String(reqRow[11]).trim().toUpperCase();
    if (currentStatus !== 'PENDING') {
      return { success: false, message: 'Pengajuan ini sudah diproses sebelumnya (' + currentStatus + ').' };
    }

    const reqUsername = String(reqRow[2]).trim();
    const reqFullName = String(reqRow[3]).trim();
    const reqProjectId = String(reqRow[4]).trim();
    if (approverRole === 'CLIENT_SITE' && (!approverProjectId || reqProjectId !== approverProjectId)) {
      return { success: false, message: 'Akses ditolak: Anda hanya berwenang memproses pengajuan cuti untuk site Anda sendiri.' };
    }
    const leaveType = String(reqRow[5]).trim().toUpperCase();
    const startDate = normalizeDateYMD_(reqRow[6]);
    const totalDays = Number(reqRow[8]) || 1;
    const reasonText = String(reqRow[9]).trim();

    shLeaves.getRange(targetRowIdx, 12, 1, 3).setValues([[decision, approverName, decisionNote]]);

    let quotaInfo = '';
    if (decision === 'APPROVED') {
      if (leaveType === 'CUTI_TAHUNAN') {
        const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
        const shUsers = ssManajemen.getSheetByName('Company_Users');
        if (shUsers && shUsers.getLastRow() >= 2) {
          const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
          for (let j = 0; j < uRows.length; j++) {
            if (String(uRows[j][0]).trim().toLowerCase() === reqUsername.toLowerCase()) {
              const oldQuota = Number(uRows[j][17]) || 0;
              const newQuota = Math.max(0, oldQuota - totalDays);
              shUsers.getRange(j + 2, 18).setValue(newQuota);
              quotaInfo = ' Kuota cuti tersisa: ' + newQuota + ' hari.';
              break;
            }
          }
        }
        if (typeof invalidateManajemenCache_ === 'function') {
          invalidateManajemenCache_(companyId);
        }
      }

      const ssPresensi = SpreadsheetApp.openById(dbPresensiId);
      const shAtt = ensureSheetWithHeaders_(ssPresensi, 'Attendance_Logs', HEADERS_ATTENDANCE_LOGS, '#0369a1');
      const shortStatus = leaveType === 'SAKIT' ? 'SAKIT' : (leaveType === 'IZIN_KHUSUS' ? 'IZIN' : 'CUTI');
      const baseAttLast = shAtt.getLastRow();
      const attBatchRows = [];

      for (let d = 0; d < totalDays; d++) {
        const dateItem = addDaysYMD_(startDate, d);
        const attId = 'ATT-HC-' + dateItem.replace(/-/g, '') + '-' + String(baseAttLast + d).padStart(3, '0');
        attBatchRows.push([
          attId, dateItem, reqUsername, reqFullName, reqProjectId, 'HC-LEAVE',
          '-', 0, 0, 0, '',
          '-', 0, 0, 0, '',
          0, 0, shortStatus,
          'Disetujui oleh ' + approverName + ': ' + reasonText
        ]);
      }

      if (attBatchRows.length > 0) {
        shAtt.getRange(baseAttLast + 1, 1, attBatchRows.length, HEADERS_ATTENDANCE_LOGS.length).setValues(attBatchRows);
      }
      if (typeof invalidatePresensiCache_ === 'function') {
        invalidatePresensiCache_(companyId);
      }
    }

    invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);

    return {
      success: true,
      message: 'Pengajuan ' + leaveId + ' telah ' + (decision === 'APPROVED' ? 'DISETUJUI' : 'DITOLAK') + '.' + quotaInfo
    };
  } catch (err) {
    return { success: false, message: 'Gagal memproses keputusan cuti: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// PENERBITAN & PENCABUTAN SURAT PERINGATAN (SP1 / SP2 / SP3)
// ================================================================================

function issueWarningLetter(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const companyId = String(payload.companyId || '').trim();
    const targetUsername = String(payload.targetUsername || '').trim();
    const spLevel = String(payload.spLevel || 'SP-1').trim().toUpperCase();
    const violationTitle = String(payload.violationTitle || '').trim();
    const description = String(payload.description || '').trim();
    const validMonths = Number(payload.validMonths) || 6;
    const issuedBy = String(payload.issuedBy || 'HRD').trim();
    const proofBase64 = String(payload.proofBase64 || '');

    if (!companyId || !targetUsername || !violationTitle || !description) {
      return { success: false, message: 'Karyawan tujuan, jenis pelanggaran, dan uraian wajib diisi.' };
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbManajemenId = String(regFound.data[6] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();

    let targetFullName = targetUsername;
    let targetProjectId = 'PRJ-01';

    const cachedMgt = (typeof getChunkedManajemenCache_ === 'function')
      ? getChunkedManajemenCache_('MGT_DATA_' + companyId)
      : null;

    if (cachedMgt && cachedMgt.success && Array.isArray(cachedMgt.users)) {
      const foundU = cachedMgt.users.find(u => String(u.username || '').trim().toLowerCase() === targetUsername.toLowerCase());
      if (foundU) {
        targetFullName = String(foundU.name || targetUsername).trim();
        targetProjectId = String(foundU.projectId || 'PRJ-01').trim() || 'PRJ-01';
      }
    } else {
      const ssManajemen = SpreadsheetApp.openById(dbManajemenId);
      const shUsers = ssManajemen.getSheetByName('Company_Users');
      if (shUsers && shUsers.getLastRow() >= 2) {
        const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, HEADERS_COMPANY_USERS.length).getValues();
        for (let i = 0; i < uRows.length; i++) {
          if (String(uRows[i][0]).trim().toLowerCase() === targetUsername.toLowerCase()) {
            targetFullName = String(uRows[i][2]).trim();
            targetProjectId = String(uRows[i][5]).trim() || 'PRJ-01';
            break;
          }
        }
      }
    }

    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shWarnings = ensureSheetWithHeaders_(ssHC, 'Warning_Letters', HEADERS_WARNING_LETTERS, '#991b1b');

    const todayStr = getTodayYMDWIB_();
    const validUntil = addDaysYMD_(todayStr, validMonths * 30);

    const docUrl = proofBase64
      ? saveBase64FileWithQuota_(companyId, storageFolderId, 'Storage_Dokumen_HR', spLevel + '_' + targetUsername + '_' + todayStr, proofBase64, '')
      : '';

    const spId = 'SP-' + todayStr.replace(/-/g, '') + '-' + String(shWarnings.getLastRow()).padStart(3, '0');
    shWarnings.appendRow([
      spId, todayStr, targetUsername, targetFullName, targetProjectId,
      spLevel, violationTitle, description, validUntil,
      docUrl, issuedBy, 'AKTIF'
    ]);

    invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);

    return {
      success: true,
      message: spLevel + ' berhasil diterbitkan untuk ' + targetFullName + ' (Berlaku s/d ' + validUntil + ').'
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function revokeWarningLetter(companyId, spId) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const ssHC = SpreadsheetApp.openById(String(regFound.data[8]).trim());
    const shWarnings = ensureSheetWithHeaders_(ssHC, 'Warning_Letters', HEADERS_WARNING_LETTERS, '#991b1b');
    const lastRow = shWarnings.getLastRow();
    if (lastRow < 2) return { success: false, message: 'Data SP kosong.' };

    const rows = shWarnings.getRange(2, 1, lastRow - 1, HEADERS_WARNING_LETTERS.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(spId).trim()) {
        shWarnings.getRange(i + 2, 12).setValue('DICABUT / SELESAI');
        invalidateAllTenantCaches_(companyId, ['hc', 'keuangan']);
        return { success: true, message: 'Status ' + spId + ' telah dicabut / diselesaikan.' };
      }
    }
    return { success: false, message: 'ID Surat Peringatan tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ================================================================================
// DATABASE KARYAWAN (KHUSUS AKUN INDUK) — SIMPAN IDENTITAS, KONTAK, BANK & DOKUMEN (MAKS 5 MB)
// ================================================================================

function saveEmployeeDatabaseProfile(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const role = String(payload.role || '').toUpperCase();
    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD'].indexOf(role) === -1) {
      return { success: false, message: 'Akses ditolak: Database Karyawan hanya untuk akun induk.' };
    }

    const username = String(payload.username || '').trim();
    const fullName = String(payload.fullName || username).trim();
    const projectId = String(payload.projectId || 'PRJ-OFFICE').trim();
    const updatedBy = String(payload.updatedBy || 'HRD').trim();

    if (!companyId || !username) {
      return { success: false, message: 'Company ID dan Username karyawan wajib diisi.' };
    }

    // Validasi ukuran base64 maksimal 5 MB per berkas (≈ 6.99 MB string base64)
    const MAX_BYTES = 5 * 1024 * 1024;
    const estimateBase64Bytes = function(b64) {
      if (!b64) return 0;
      const clean = String(b64).split(',').pop().replace(/\s/g, '');
      return Math.floor((clean.length * 3) / 4);
    };

    const fileChecks = [
      { key: 'photoBase64', label: 'Pas Foto / Foto Diri' },
      { key: 'ktpPhotoBase64', label: 'Foto KTP' },
      { key: 'contractDocBase64', label: 'Dokumen Kontrak / PKWT' },
      { key: 'otherDocBase64', label: 'Dokumen Pendukung' },
      { key: 'skckDocBase64', label: 'SKCK' }
    ];
    for (let c = 0; c < fileChecks.length; c++) {
      const fc = fileChecks[c];
      const raw = payload[fc.key];
      if (raw && estimateBase64Bytes(raw) > MAX_BYTES) {
        return { success: false, message: fc.label + ' melebihi batas maksimal 5 MB. Silakan kompres terlebih dahulu.' };
      }
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Perusahaan tidak ditemukan.' };

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();
    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shEmpDb = ensureSheetWithHeaders_(ssHC, 'Employee_Database', HEADERS_EMPLOYEE_DATABASE, '#1e3a8a');

    // Cari baris existing berdasarkan USERNAME
    let existingRowIdx = -1;
    let existing = [];
    const lastRow = shEmpDb.getLastRow();
    if (lastRow >= 2) {
      const allRows = shEmpDb.getRange(2, 1, lastRow - 1, HEADERS_EMPLOYEE_DATABASE.length).getValues();
      for (let i = 0; i < allRows.length; i++) {
        if (String(allRows[i][0] || '').trim().toLowerCase() === username.toLowerCase()) {
          existingRowIdx = i + 2;
          existing = allRows[i];
          break;
        }
      }
    }

    const safePrj = projectId.replace(/[^a-zA-Z0-9_-]/g, '') || 'PRJ-OFFICE';
    const safeUser = username.replace(/[^a-zA-Z0-9_-]/g, '') || 'emp';
    const baseFolder = 'Sites/' + safePrj + '/Database_Karyawan/' + safeUser;

    let photoUrl = String(existing[25] || '').trim();
    let ktpPhotoUrl = String(existing[26] || '').trim();
    let contractDocUrl = String(existing[27] || '').trim();
    let otherDocUrl = String(existing[28] || '').trim();
    let skckDocUrl = String(existing[32] || '').trim();
    let existingExtraDocs = [];
    try { existingExtraDocs = JSON.parse(String(existing[33] || '[]')); } catch (exErr) { existingExtraDocs = []; }
    if (!Array.isArray(existingExtraDocs)) existingExtraDocs = [];

    if (payload.photoBase64) {
      const up = saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'FOTO_' + safeUser, payload.photoBase64, companyId);
      if (up) photoUrl = up;
    }
    if (payload.ktpPhotoBase64) {
      const up = saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'KTP_' + safeUser, payload.ktpPhotoBase64, companyId);
      if (up) ktpPhotoUrl = up;
    }
    if (payload.contractDocBase64) {
      const up = saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'KONTRAK_' + safeUser, payload.contractDocBase64, companyId);
      if (up) contractDocUrl = up;
    }
    if (payload.otherDocBase64) {
      const up = saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'DOKUMEN_' + safeUser, payload.otherDocBase64, companyId);
      if (up) otherDocUrl = up;
    }
    if (payload.skckDocBase64) {
      const up = saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'SKCK_' + safeUser, payload.skckDocBase64, companyId);
      if (up) skckDocUrl = up;
    }

    // Simpan maks. 3 dokumen tambahan dinamis (judul diketik sendiri oleh HR)
    const incomingExtra = Array.isArray(payload.extraDocsInput) ? payload.extraDocsInput.slice(0, 3) : [];
    const finalExtraDocs = [];
    for (let xi = 0; xi < incomingExtra.length; xi++) {
      const item = incomingExtra[xi] || {};
      const lbl = String(item.label || '').trim();
      let docUrl = String(item.existingUrl || '').trim();
      if (item.base64) {
        if (estimateBase64Bytes(item.base64) > MAX_BYTES) {
          return { success: false, message: 'Dokumen tambahan "' + (lbl || ('#' + (xi + 1))) + '" melebihi batas maksimal 5 MB.' };
        }
        const safeLbl = (lbl || ('EXTRA' + (xi + 1))).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
        const up = saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'EXT_' + safeLbl + '_' + safeUser, item.base64, companyId);
        if (up) docUrl = up;
      }
      if (lbl || docUrl) {
        finalExtraDocs.push({ label: lbl || ('Dokumen Tambahan ' + (xi + 1)), url: docUrl });
      }
    }

    const nowStr = getNowWIB_();
    const rowData = [
      username,
      fullName,
      String(payload.nikKtp || '').trim(),
      String(payload.npwp || '').trim(),
      String(payload.bpjsKes || '').trim(),
      String(payload.bpjsTk || '').trim(),
      String(payload.placeOfBirth || '').trim(),
      String(payload.birthDate || '').trim(),
      String(payload.gender || '').trim(),
      String(payload.religion || '').trim(),
      String(payload.maritalStatus || '').trim(),
      String(payload.lastEducation || '').trim(),
      normalizePhoneWA_(payload.phoneWa),
      String(payload.email || '').trim(),
      String(payload.addressKtp || '').trim(),
      String(payload.addressDomicile || '').trim(),
      String(payload.emergencyName || '').trim(),
      String(payload.emergencyRel || '').trim(),
      normalizePhoneWA_(payload.emergencyPhone),
      String(payload.bankName || '').trim(),
      String(payload.bankAccountNo || '').trim(),
      String(payload.bankAccountName || '').trim(),
      String(payload.joinDate || '').trim(),
      String(payload.contractType || '').trim(),
      String(payload.contractEndDate || '').trim(),
      photoUrl,
      ktpPhotoUrl,
      contractDocUrl,
      otherDocUrl,
      String(payload.notes || '').trim(),
      nowStr,
      updatedBy,
      skckDocUrl,
      JSON.stringify(finalExtraDocs.slice(0, 3))
    ];

    let targetRow = existingRowIdx;
    if (existingRowIdx >= 2) {
      shEmpDb.getRange(existingRowIdx, 1, 1, HEADERS_EMPLOYEE_DATABASE.length).setValues([rowData]);
    } else {
      shEmpDb.appendRow(rowData);
      targetRow = shEmpDb.getLastRow();
    }

    // Pastikan kolom angka-panjang & tanggal diformat teks agar tidak jadi notasi ilmiah
    shEmpDb.getRange(targetRow, 3, 1, 4).setNumberFormat('@STRING@').setValues([[rowData[2], rowData[3], rowData[4], rowData[5]]]);
    shEmpDb.getRange(targetRow, 8).setNumberFormat('@STRING@').setValue(rowData[7]);
    shEmpDb.getRange(targetRow, 13).setNumberFormat('@STRING@').setValue(rowData[12]);
    shEmpDb.getRange(targetRow, 19).setNumberFormat('@STRING@').setValue(rowData[18]);
    shEmpDb.getRange(targetRow, 21).setNumberFormat('@STRING@').setValue(rowData[20]);
    shEmpDb.getRange(targetRow, 23).setNumberFormat('@STRING@').setValue(rowData[22]);
    shEmpDb.getRange(targetRow, 25).setNumberFormat('@STRING@').setValue(rowData[24]);

    // Sinkronisasi dua arah: update Nama, Mulai PKWT (joinDate), & Berakhir PKWT (contractEndDate) di Company_Users (Master Manajemen)
    let syncedToMaster = false;
    try {
      const dbManajemenId = String(regFound.data[6] || '').trim();
      if (dbManajemenId) {
        const ssMgmt = SpreadsheetApp.openById(dbManajemenId);
        const shUsers = ssMgmt.getSheetByName('Company_Users');
        if (shUsers && shUsers.getLastRow() >= 2) {
          const uLast = shUsers.getLastRow();
          const uNames = shUsers.getRange(2, 1, uLast - 1, 1).getValues();
          for (let ui = 0; ui < uNames.length; ui++) {
            if (String(uNames[ui][0] || '').trim().toLowerCase() === username.toLowerCase()) {
              const uRow = ui + 2;
              if (fullName) shUsers.getRange(uRow, 3).setValue(fullName);
              shUsers.getRange(uRow, 20).setValue(nowStr);
              shUsers.getRange(uRow, 21).setNumberFormat('@STRING@').setValue(String(payload.joinDate || '').trim());
              shUsers.getRange(uRow, 22).setNumberFormat('@STRING@').setValue(String(payload.contractEndDate || '').trim());
              syncedToMaster = true;
              break;
            }
          }
        }
      }
    } catch (syncErr) {
      Logger.log('Sync Company_Users PKWT warning: ' + syncErr);
    }

    invalidateHumanCapitalCache_(companyId);
    if (typeof invalidateManajemenCache_ === 'function') {
      try { invalidateManajemenCache_(companyId); } catch (ce) {}
    }

    return {
      success: true,
      syncedToMaster: syncedToMaster,
      message: 'Database karyawan "' + fullName + '" berhasil disimpan' + (syncedToMaster ? ' & disinkronkan ke Data Karyawan Manajemen (PKWT).' : '.'),
      storageUsage: getCompanyStorageUsage_(companyId)
    };
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan Database Karyawan: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
