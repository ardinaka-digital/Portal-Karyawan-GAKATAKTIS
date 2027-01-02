// ================================================================================
// NAMA FILE: 8.FORM_Recuitment.gs (VERSI: v15.0_UNIFIED_CORE - OPEN RECRUITMENT PUBLIK)
// FUNGSI UTAMA: Link / QR Code Open Recruitment Publik (Support Custom Domain) -> Talent_Pool
// CATATAN: Terintegrasi otomatis ke 6.HumanCapital.gs (Talent_Pool -> Employee_Database)
// ================================================================================

// ================================================================================
// REKRUTMEN PUBLIK (LINK / QR CODE & CUSTOM DOMAIN → TALENT POOL)
// ================================================================================

function getWebAppRecruitmentMeta(companyId) {
  try {
    const defaultDomain = 'https://g-taktis.ardinakadigital.my.id';
    let url = defaultDomain;
    let saved = {};
    const cid = String(companyId || '').trim();
    if (cid) {
      const raw = PropertiesService.getScriptProperties().getProperty('REC_CFG_' + cid);
      if (raw) {
        try { saved = JSON.parse(raw) || {}; } catch (e) { saved = {}; }
      }
    }
    return { success: true, webAppUrl: url, saved: saved };
  } catch (err) {
    return { success: true, webAppUrl: '', saved: {} };
  }
}

function saveRecruitmentLinkSettings(payload) {
  try {
    const cid = String(payload.companyId || '').trim();
    const role = String(payload.role || '').toUpperCase();
    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD'].indexOf(role) === -1) {
      return { success: false, message: 'Akses ditolak.' };
    }
    if (!cid) return { success: false, message: 'Company ID wajib diisi.' };

    const defaultDomain = 'https://g-taktis.ardinakadigital.my.id';
    let baseUrl = String(payload.baseUrl || '').trim().split('?')[0].replace(/\/$/, '');
    if (!baseUrl || baseUrl.indexOf('script.google.com') !== -1 || baseUrl.endsWith('/dev')) {
      baseUrl = defaultDomain;
    }

    const cfg = {
      baseUrl: baseUrl,
      pos: String(payload.pos || '').trim(),
      prj: String(payload.prj || '').trim(),
      waTemplate: String(payload.waTemplate || '').trim(),
      logoDataUrl: String(payload.logoDataUrl || '').slice(0, 8500)
    };

    PropertiesService.getScriptProperties().setProperty('REC_CFG_' + cid, JSON.stringify(cfg));
    return { success: true, message: 'Pengaturan Link, Domain, Pesan WA & Logo QR berhasil disimpan.', saved: cfg };
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan pengaturan: ' + err.toString() };
  }
}

function submitPublicRecruitmentForm(payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    const companyId = String(payload.companyId || '').trim();
    const fullName = String(payload.fullName || '').trim();
    const appliedPosition = String(payload.appliedPosition || '').trim();
    const phoneWa = normalizePhoneWA_(payload.phoneWa);
    const targetProjectId = String(payload.targetProjectId || 'PRJ-OFFICE').trim() || 'PRJ-OFFICE';

    if (!companyId || !fullName || !appliedPosition || !phoneWa) {
      return { success: false, message: 'Nama lengkap, posisi dilamar, dan No. HP/WA wajib diisi.' };
    }

    const MAX_BYTES = 5 * 1024 * 1024;
    const estBytes = function(b64) {
      if (!b64) return 0;
      const clean = String(b64).split(',').pop().replace(/\s/g, '');
      return Math.floor((clean.length * 3) / 4);
    };
    const checks = [
      ['photoBase64', 'Pas Foto'],
      ['ktpPhotoBase64', 'Foto KTP'],
      ['cvBase64', 'CV / Lamaran'],
      ['ijazahBase64', 'Ijazah'],
      ['kkBase64', 'Kartu Keluarga (KK)'],
      ['skckBase64', 'SKCK']
    ];
    for (let i = 0; i < checks.length; i++) {
      if (payload[checks[i][0]] && estBytes(payload[checks[i][0]]) > MAX_BYTES) {
        return { success: false, message: checks[i][1] + ' melebihi batas maksimal 5 MB.' };
      }
    }

    const infra = getOrCreateMasterInfra_();
    const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
    if (!regFound) return { success: false, message: 'Link rekrutmen tidak valid (perusahaan tidak ditemukan).' };

    const storageFolderId = String(regFound.data[5] || '').trim();
    const dbHCId = String(regFound.data[8] || '').trim();
    const ssHC = SpreadsheetApp.openById(dbHCId);
    const shTalent = ensureSheetWithHeaders_(ssHC, 'Talent_Pool', HEADERS_TALENT_POOL, '#0f766e');

    const nowStr = getNowWIB_();
    const todayYmd = nowStr.slice(0, 10);
    const candId = 'TP-' + todayYmd.replace(/-/g, '') + '-' + String(shTalent.getLastRow()).padStart(3, '0');
    const safePrj = targetProjectId.replace(/[^a-zA-Z0-9_-]/g, '') || 'PRJ-OFFICE';
    const baseFolder = 'Sites/' + safePrj + '/Talent_Pool/' + candId;

    const photoUrl = payload.photoBase64 ? saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'FOTO_' + candId, payload.photoBase64, companyId) : '';
    const ktpPhotoUrl = payload.ktpPhotoBase64 ? saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'KTP_' + candId, payload.ktpPhotoBase64, companyId) : '';
    const cvUrl = payload.cvBase64 ? saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'CV_' + candId, payload.cvBase64, companyId) : '';
    const ijazahUrl = payload.ijazahBase64 ? saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'IJAZAH_' + candId, payload.ijazahBase64, companyId) : '';
    const kkUrl = payload.kkBase64 ? saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'KK_' + candId, payload.kkBase64, companyId) : '';
    const skckUrl = payload.skckBase64 ? saveBase64ToCompanyStorage_(storageFolderId, baseFolder, 'SKCK_' + candId, payload.skckBase64, companyId) : '';

    const extraProfile = {
      nikKtp: String(payload.nikKtp || '').trim(),
      placeOfBirth: String(payload.placeOfBirth || '').trim(),
      birthDate: String(payload.birthDate || '').trim(),
      gender: String(payload.gender || '').trim(),
      religion: String(payload.religion || '').trim(),
      maritalStatus: String(payload.maritalStatus || '').trim(),
      bpjsKes: String(payload.bpjsKes || '').trim(),
      bpjsTk: String(payload.bpjsTk || '').trim(),
      addressKtp: String(payload.addressKtp || '').trim(),
      addressDomicile: String(payload.addressDomicile || '').trim(),
      emergencyName: String(payload.emergencyName || '').trim(),
      emergencyRel: String(payload.emergencyRel || '').trim(),
      emergencyPhone: normalizePhoneWA_(payload.emergencyPhone),
      ktpPhotoUrl: ktpPhotoUrl,
      ijazahUrl: ijazahUrl,
      kkUrl: kkUrl,
      skckUrl: skckUrl
    };

    shTalent.appendRow([
      candId,
      todayYmd,
      fullName,
      appliedPosition,
      'REGULER',
      targetProjectId,
      phoneWa,
      String(payload.email || '').trim(),
      String(payload.lastEducation || '').trim(),
      Number(payload.experienceYears) || 0,
      String(payload.addressDomicile || payload.addressKtp || '').trim(),
      photoUrl,
      cvUrl || ijazahUrl || kkUrl || skckUrl,
      'NEW',
      '',
      'Masuk lewat Formulir Open Recruitment Publik.',
      nowStr,
      JSON.stringify(extraProfile)
    ]);

    const rIdx = shTalent.getLastRow();
    shTalent.getRange(rIdx, 2).setNumberFormat('@STRING@').setValue(todayYmd);
    shTalent.getRange(rIdx, 7).setNumberFormat('@STRING@').setValue(phoneWa);

    invalidateHumanCapitalCache_(companyId);

    return {
      success: true,
      candidateId: candId,
      message: 'Lamaran berhasil terkirim.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal mengirim lamaran: ' + err.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
