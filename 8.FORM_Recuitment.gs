// ================================================================================
// NAMA FILE: 8.FORM_Recuitment.gs (VERSI: v15.0_UNIFIED_CORE - OPEN RECRUITMENT PUBLIK)
// FUNGSI UTAMA: Link / QR Code Open Recruitment Publik (Support Custom Domain) -> Talent_Pool
// CATATAN: Terintegrasi otomatis ke 6.HumanCapital.gs (Talent_Pool -> Employee_Database)
// ================================================================================

// ================================================================================
// REKRUTMEN PUBLIK (LINK / QR CODE & CUSTOM DOMAIN → TALENT POOL)
// ================================================================================

function readRecCampaigns_(companyId) {
  const cid = String(companyId || '').trim();
  if (!cid) return [];
  const props = PropertiesService.getScriptProperties();
  const rawList = props.getProperty('REC_CAMPAIGNS_' + cid);
  if (rawList) {
    try {
      const arr = JSON.parse(rawList);
      if (Array.isArray(arr)) return arr.slice(0, 3);
    } catch (e) {}
  }
  // Migrasi otomatis dari konfigurasi tunggal lama (REC_CFG_)
  const oldRaw = props.getProperty('REC_CFG_' + cid);
  if (oldRaw) {
    try {
      const o = JSON.parse(oldRaw) || {};
      if (o.baseUrl || o.pos || o.waTemplate) {
        return [{
          campaignId: 'REC-1',
          label: o.pos ? ('Rekrutmen ' + o.pos) : 'Link Utama',
          baseUrl: 'https://g-taktis.ardinakadigital.my.id',
          pos: String(o.pos || '').trim(),
          prj: String(o.prj || '').trim(),
          waTemplate: String(o.waTemplate || '').trim(),
          logoDataUrl: String(o.logoDataUrl || '').slice(0, 8000),
          createdAt: getNowWIB_()
        }];
      }
    } catch (e) {}
  }
  return [];
}

function getCompanyLogoData_(companyId) {
  const cid = String(companyId || '').trim();
  if (!cid) return '';
  try {
    const props = PropertiesService.getScriptProperties();
    const direct = props.getProperty('CO_LOGO_' + cid);
    if (direct) return String(direct).trim();
    const camps = readRecCampaigns_(cid);
    for (let i = 0; i < camps.length; i++) {
      if (camps[i] && camps[i].logoDataUrl) return String(camps[i].logoDataUrl).trim();
    }
  } catch (e) {}
  return '';
}

function getCompanyBrandLogo(companyId) {
  try {
    return { success: true, logoDataUrl: getCompanyLogoData_(companyId) };
  } catch (err) {
    return { success: true, logoDataUrl: '' };
  }
}

function saveCompanyBrandLogo(payload) {
  try {
    const cid = String((payload && payload.companyId) || '').trim();
    const role = String((payload && payload.role) || '').toUpperCase();
    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD'].indexOf(role) === -1) {
      return { success: false, message: 'Hanya OWNER/OFFICE/ADMIN/HRD yang dapat mengubah logo perusahaan.' };
    }
    if (!cid) return { success: false, message: 'Company ID wajib diisi.' };
    const props = PropertiesService.getScriptProperties();
    const dataUrl = String((payload && payload.logoDataUrl) || '').trim();
    if (!dataUrl) {
      props.deleteProperty('CO_LOGO_' + cid);
      return { success: true, logoDataUrl: '', message: 'Logo perusahaan dihapus.' };
    }
    if (dataUrl.length > 8600) {
      return { success: false, message: 'Ukuran logo terlalu besar. Pilih gambar yang lebih kecil.' };
    }
    props.setProperty('CO_LOGO_' + cid, dataUrl);
    return { success: true, logoDataUrl: dataUrl, message: 'Logo perusahaan berhasil diperbarui untuk semua modul.' };
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan logo: ' + err.toString() };
  }
}

function getWebAppRecruitmentMeta(companyId) {
  try {
    const defaultDomain = 'https://g-taktis.ardinakadigital.my.id';
    const campaigns = readRecCampaigns_(companyId);
    return { success: true, webAppUrl: defaultDomain, campaigns: campaigns, saved: campaigns[0] || {}, companyLogo: getCompanyLogoData_(companyId) };
  } catch (err) {
    return { success: true, webAppUrl: 'https://g-taktis.ardinakadigital.my.id', campaigns: [], saved: {} };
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

    const list = readRecCampaigns_(cid);
    const editId = String(payload.campaignId || '').trim();
    const label = String(payload.label || '').trim() || (payload.pos ? ('Rekrutmen ' + payload.pos) : 'Open Recruitment');
    const logoClean = String(payload.logoDataUrl || '').slice(0, 2600);
    const item = {
      campaignId: editId || ('REC-' + Date.now().toString().slice(-5)),
      label: label,
      baseUrl: baseUrl,
      pos: String(payload.pos || '').trim(),
      prj: String(payload.prj || '').trim(),
      waTemplate: String(payload.waTemplate || '').trim(),
      logoDataUrl: logoClean,
      updatedAt: getNowWIB_()
    };

    const idx = list.findIndex(x => String(x.campaignId) === item.campaignId);
    if (idx !== -1) {
      list[idx] = item;
    } else {
      if (list.length >= 3) {
        return { success: false, message: 'Maksimal 3 link kampanye rekrutmen. Hapus atau edit salah satu link terlebih dahulu.' };
      }
      list.push(item);
    }

    PropertiesService.getScriptProperties().setProperty('REC_CAMPAIGNS_' + cid, JSON.stringify(list.slice(0, 3)));
    return {
      success: true,
      message: 'Link kampanye "' + item.label + '" berhasil disimpan (' + list.length + '/3).',
      campaigns: list,
      saved: item
    };
  } catch (err) {
    return { success: false, message: 'Gagal menyimpan link kampanye: ' + err.toString() };
  }
}

function deleteRecruitmentCampaign(companyId, role, campaignId) {
  try {
    const cid = String(companyId || '').trim();
    if (['OWNER', 'OFFICE', 'ADMIN', 'HRD'].indexOf(String(role || '').toUpperCase()) === -1) {
      return { success: false, message: 'Akses ditolak.' };
    }
    const list = readRecCampaigns_(cid).filter(x => String(x.campaignId) !== String(campaignId || '').trim());
    PropertiesService.getScriptProperties().setProperty('REC_CAMPAIGNS_' + cid, JSON.stringify(list));
    return { success: true, message: 'Link kampanye dihapus.', campaigns: list };
  } catch (err) {
    return { success: false, message: 'Gagal menghapus link: ' + err.toString() };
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

    const srcLabel = String(payload.sourceLabel || 'Open Recruitment').trim();
    const extraProfile = {
      sourceLabel: srcLabel,
      cvUrl: cvUrl,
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
      'Sumber: ' + srcLabel + ' (Form Publik)',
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
