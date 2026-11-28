/* ================================================================================ */
/* NAMA FILE: js/humancapital.js (LOGIKA FASE 4: CUTI/IZIN, SP & TALENT POOL)       */
/* ================================================================================ */

let hcState = {
  myLeaveQuota: 12,
  usersList: [],
  projectsList: [],
  leaveRequests: [],
  warningLetters: [],
  talentPool: [],
  parsedExcelCandidates: [],
  storageUsage: { usedMB: 0, limitMB: 100, percentUsed: 0, isFull: false },
  activeSubTab: 'cuti'
};

/**
 * Memastikan library SheetJS (XLSX) tersedia saat modul Human Capital dibuka di GitHub SPA
 */
function ensureXlsxAsset() {
  return new Promise((resolve) => {
    if (typeof window.XLSX !== 'undefined') {
      resolve(true);
      return;
    }

    let script = document.getElementById('sheetjs-xlsx-cdn');
    if (!script) {
      script = document.createElement('script');
      script.id = 'sheetjs-xlsx-cdn';
      script.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    } else {
      script.addEventListener('load', () => resolve(true), { once: true });
      setTimeout(() => resolve(typeof window.XLSX !== 'undefined'), 2500);
    }
  });
}

// ==============================================================================
// HELPER NORMALISASI NOMOR WHATSAPP (PULIHKAN ANGKA 0 DI DEPAN JIKA HILANG)
// ==============================================================================
function normalizePhoneWA(rawVal) {
  let digits = String(rawVal || '').trim().replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) {
    digits = '0' + digits.slice(2);
  } else if (digits.startsWith('8')) {
    digits = '0' + digits;
  }
  return digits;
}

function formatWhatsAppLink(rawVal) {
  const norm = normalizePhoneWA(rawVal);
  if (!norm) return '';
  return norm.startsWith('0') ? '62' + norm.slice(1) : norm;
}

function isHrAdminRole() {
  const u = window.DB && window.DB.currentUser;
  return Boolean(u && ['OWNER', 'ADMIN', 'HRD'].includes(String(u.role || '').toUpperCase()));
}

async function initHumanCapitalModule() {
  if (!window.DB || !window.DB.currentUser) return;

  await ensureXlsxAsset();

  const u = window.DB.currentUser;
  const isHr = isHrAdminRole();

  const leaveFormCard = document.getElementById('hc-leave-form-card');
  const leaveListCard = document.getElementById('hc-leave-list-card');
  const spFormCard = document.getElementById('hc-sp-form-card');
  const spListCard = document.getElementById('hc-sp-list-card');
  const wtFilter = document.getElementById('filter-hc-worktype');
  const quotaPill = document.getElementById('hc-quota-pill');
  const storagePill = document.getElementById('hc-storage-pill');
  const talentTabBtn = document.getElementById('tab-hc-talent');

  if (leaveFormCard) leaveFormCard.classList.toggle('hidden', isHr);
  if (leaveListCard) {
    leaveListCard.className = isHr
      ? 'lg:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4'
      : 'lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4';
  }

  if (spFormCard) spFormCard.classList.toggle('hidden', !isHr);
  if (spListCard) {
    spListCard.className = isHr
      ? 'lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4'
      : 'lg:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4';
  }

  if (wtFilter) wtFilter.classList.toggle('hidden', !isHr);
  if (quotaPill) quotaPill.classList.toggle('hidden', isHr);
  if (storagePill) storagePill.classList.toggle('hidden', !isHr);
  if (talentTabBtn) talentTabBtn.classList.toggle('hidden', !isHr);

  if (!isHr && hcState.activeSubTab === 'talent') {
    switchHcSubTab('cuti');
  }

  document.getElementById('hc-mode-badge').innerText = isHr
    ? 'HUMAN CAPITAL • APPROVAL, SP & TALENT POOL'
    : 'PORTAL KARYAWAN • CUTI & KEDISIPLINAN';
  document.getElementById('hc-main-heading').innerText = isHr
    ? 'Persetujuan Cuti, Surat Peringatan (SP) & Talent Pool Rekrutmen'
    : 'Pengajuan Cuti/Izin/Sakit & Catatan Kedisiplinan Pribadi';
  document.getElementById('tab-hc-cuti-label').innerText = isHr ? 'Approval Cuti & Izin' : 'Ajukan Cuti & Izin';

  const todayIso = new Date().toISOString().slice(0, 10);
  const sInp = document.getElementById('hc-leave-start');
  const eInp = document.getElementById('hc-leave-end');
  if (sInp && !sInp.value) sInp.value = todayIso;
  if (eInp && !eInp.value) eInp.value = todayIso;

  if (!AppCore.isGAS) {
    hcState.myLeaveQuota = 12;
    hcState.usersList = window.DB.users || [];
    hcState.projectsList = window.DB.projects || [{ projectId: 'PRJ-01', projectName: 'Kantor Pusat' }];
    renderHcUI();
    return;
  }

  AppCore.setSyncIndicator('saving');
  google.script.run
    .withSuccessHandler((res) => {
      AppCore.setSyncIndicator('synced');
      if (res && res.success) {
        hcState.myLeaveQuota = Number(res.myLeaveQuota ?? 12);
        hcState.usersList = res.usersList || [];
        hcState.projectsList = res.projectsList || [];
        hcState.leaveRequests = res.leaveRequests || [];
        hcState.warningLetters = res.warningLetters || [];
        hcState.talentPool = res.talentPool || [];
        hcState.storageUsage = res.storageUsage || { usedMB: 0, limitMB: 100, percentUsed: 0, isFull: false };
        renderHcUI();
      } else {
        AppNotify.toast('Gagal Memuat HC', res?.message || 'Tidak dapat memuat data Human Capital.', 'error');
      }
    })
    .withFailureHandler((err) => {
      AppCore.setSyncIndicator('sandbox');
      AppNotify.toast('Error Server', String(err), 'error');
    })
    .loadHumanCapitalDashboard(window.DB.companyId, u.username, u.role);
}

function switchHcSubTab(tab) {
  hcState.activeSubTab = tab;
  ['cuti', 'sp', 'talent'].forEach(k => {
    const panel = document.getElementById(`subtab-hc-${k}`);
    const btn = document.getElementById(`tab-hc-${k}`);
    const active = k === tab;
    if (panel) panel.classList.toggle('hidden', !active);
    if (btn) {
      btn.className = active
        ? 'px-3.5 py-2 rounded-lg font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs transition cursor-pointer'
        : 'px-3.5 py-2 rounded-lg font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer';
    }
  });
}

function renderHcUI() {
  const quotaPill = document.getElementById('hc-quota-pill');
  const formQuota = document.getElementById('hc-form-quota-badge');
  if (quotaPill) quotaPill.innerText = `Sisa Kuota Cuti: ${hcState.myLeaveQuota} Hari`;
  if (formQuota) formQuota.innerText = `Sisa: ${hcState.myLeaveQuota} Hari`;

  const st = hcState.storageUsage || { usedMB: 0, limitMB: 100, percentUsed: 0, isFull: false };
  const storagePill = document.getElementById('hc-storage-pill');
  const tpStorageText = document.getElementById('tp-storage-text');
  const tpStorageBar = document.getElementById('tp-storage-bar');
  const tpStorageWarn = document.getElementById('tp-storage-warning-msg');

  if (storagePill) {
    storagePill.innerText = `Storage: ${st.usedMB} / ${st.limitMB} MB`;
    storagePill.className = st.isFull
      ? 'px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-xs font-mono font-extrabold'
      : 'px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-mono font-bold';
  }
  if (tpStorageText) tpStorageText.innerText = `${st.usedMB} MB / ${st.limitMB} MB (${st.percentUsed}%)`;
  if (tpStorageBar) {
    tpStorageBar.style.width = `${Math.min(100, st.percentUsed)}%`;
    tpStorageBar.className = st.isFull || st.percentUsed >= 90 ? 'h-full bg-rose-600 transition-all' : 'h-full bg-teal-600 transition-all';
  }
  if (tpStorageWarn && st.isFull) {
    tpStorageWarn.innerHTML = `<b class="text-rose-600 dark:text-rose-400">KAPASITAS PENYIMPANAN PENUH!</b> Anda tidak dapat mengunggah foto atau berkas PDF/RAR baru. Silakan hubungi <b>Developer</b> untuk menambah kuota penyimpanan.`;
  }

  const targetSel = document.getElementById('hc-sp-target-user');
  if (targetSel && Array.isArray(hcState.usersList)) {
    const prev = targetSel.value;
    const employees = hcState.usersList.filter(x => x.role !== 'OWNER');
    targetSel.innerHTML = `<option value="">-- Pilih Karyawan (${employees.length}) --</option>` +
      employees.map(emp => `<option value="${emp.username}">${emp.fullName} — ${emp.jabatan || emp.role} (${emp.workType})</option>`).join('');
    if (prev) targetSel.value = prev;
  }

  const prjOptions = (hcState.projectsList && hcState.projectsList.length > 0)
    ? hcState.projectsList.map(p => `<option value="${p.projectId}">${p.projectId} — ${p.projectName}</option>`).join('')
    : `<option value="PRJ-01">PRJ-01 — Kantor Pusat</option>`;
  const tpPrjSel = document.getElementById('tp-target-project');
  const prPrjSel = document.getElementById('tp-pr-project');
  if (tpPrjSel) tpPrjSel.innerHTML = prjOptions;
  if (prPrjSel) prPrjSel.innerHTML = prjOptions;

  renderHcLeaveTable();
  renderHcSpTable();
  renderTalentPoolTable();
}

function readFileAsDataURLPromise(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Gagal membaca file ' + file.name));
    reader.readAsDataURL(file);
  });
}

// ==============================================================================
// LOGIKA TALENT POOL (MANUAL, EXCEL BULK, UPLOAD BERKAS, WA, PROMOTE & HAPUS)
// ==============================================================================

function switchTalentInputMode(mode) {
  const isManual = mode === 'manual';
  document.getElementById('form-tp-manual').classList.toggle('hidden', !isManual);
  document.getElementById('panel-tp-excel').classList.toggle('hidden', isManual);

  document.getElementById('btn-tp-mode-manual').className = isManual
    ? 'px-2.5 py-1 rounded-md font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs cursor-pointer'
    : 'px-2.5 py-1 rounded-md font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer';

  document.getElementById('btn-tp-mode-excel').className = !isManual
    ? 'px-2.5 py-1 rounded-md font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs cursor-pointer'
    : 'px-2.5 py-1 rounded-md font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer';
}

async function handleAddTalentManual(e) {
  e.preventDefault();
  if (!isHrAdminRole()) return;

  const btn = document.getElementById('btn-submit-tp-manual');
  const photoInput = document.getElementById('tp-photo-file');
  const archiveInput = document.getElementById('tp-archive-file');

  const photoFile = photoInput?.files?.[0] || null;
  const archiveFile = archiveInput?.files?.[0] || null;

  if ((photoFile || archiveFile) && hcState.storageUsage?.isFull) {
    AppNotify.toast('Kapasitas Penyimpanan Penuh', 'Batas penyimpanan perusahaan telah penuh. Hubungi Developer untuk upgrade kuota.', 'error');
    return;
  }

  try {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Mengunggah & Menyimpan...';

    const [photoBase64, archiveBase64] = await Promise.all([
      readFileAsDataURLPromise(photoFile),
      readFileAsDataURLPromise(archiveFile)
    ]);

    const normalizedWa = normalizePhoneWA(document.getElementById('tp-phone-wa').value);

    if (!AppCore.isGAS) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i> Simpan Kandidat & Berkas';
      AppNotify.toast('Simulasi Berhasil', 'Data kandidat dicatat pada mode preview.', 'success');
      return;
    }

    AppCore.setSyncIndicator('saving');
    google.script.run
      .withSuccessHandler((res) => {
        AppCore.setSyncIndicator('synced');
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i> Simpan Kandidat & Berkas';
        if (res && res.success) {
          AppNotify.toast('Kandidat Tersimpan', res.message, 'success');
          document.getElementById('form-tp-manual').reset();
          initHumanCapitalModule();
        } else {
          AppNotify.toast('Gagal Menyimpan', res?.message || 'Tidak dapat menyimpan kandidat.', 'error');
        }
      })
      .withFailureHandler((err) => {
        AppCore.setSyncIndicator('sandbox');
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i> Simpan Kandidat & Berkas';
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .addTalentCandidateManual({
        companyId: window.DB.companyId,
        fullName: document.getElementById('tp-full-name').value.trim(),
        appliedPosition: document.getElementById('tp-position').value.trim(),
        workType: document.getElementById('tp-work-type').value,
        targetProjectId: document.getElementById('tp-target-project').value,
        phoneWa: normalizedWa,
        email: document.getElementById('tp-email').value.trim(),
        lastEducation: document.getElementById('tp-education').value.trim(),
        experienceYears: Number(document.getElementById('tp-exp-years').value) || 0,
        domicile: document.getElementById('tp-domicile').value.trim(),
        notes: document.getElementById('tp-notes').value.trim(),
        photoBase64: photoBase64,
        photoFileName: photoFile ? photoFile.name : '',
        archiveBase64: archiveBase64,
        archiveFileName: archiveFile ? archiveFile.name : ''
      });
  } catch (err) {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk mr-1.5"></i> Simpan Kandidat & Berkas';
    AppNotify.toast('Gagal Membaca Berkas', err.message || String(err), 'error');
  }
}

async function downloadTalentExcelTemplate() {
  await ensureXlsxAsset();
  if (typeof XLSX === 'undefined') {
    AppNotify.toast('Library Excel Belum Siap', 'Pastikan koneksi internet aktif untuk memuat generator Excel.', 'warning');
    return;
  }
  const sampleRows = [
    {
      NAMA_LENGKAP: 'Budi Santoso',
      POSISI_DILAMAR: 'Security Guard',
      KATEGORI_KERJA: 'SHIFTER',
      TARGET_PROJECT_ID: 'PRJ-01',
      NO_WHATSAPP: '081234567890',
      EMAIL: 'budi.santoso@email.com',
      PENDIDIKAN_TERAKHIR: 'SMA',
      PENGALAMAN_TAHUN: 2,
      DOMISILI: 'Batam Centre',
      CATATAN: 'Memiliki sertifikat Gada Pratama'
    },
    {
      NAMA_LENGKAP: 'Siti Rahmawati',
      POSISI_DILAMAR: 'Admin Operasional',
      KATEGORI_KERJA: 'REGULER',
      TARGET_PROJECT_ID: 'PRJ-01',
      NO_WHATSAPP: '082198765432',
      EMAIL: 'siti.rahma@email.com',
      PENDIDIKAN_TERAKHIR: 'S1 Manajemen',
      PENGALAMAN_TAHUN: 3,
      DOMISILI: 'Nagoya Batam',
      CATATAN: 'Menguasai Excel & Administrasi'
    }
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);

  // Paksa format kolom NO_WHATSAPP (kolom E) sebagai Text (@) agar angka 0 di depan tidak hilang di Excel
  for (let r = 1; r <= 200; r++) {
    const cellRef = 'E' + r;
    if (ws[cellRef]) {
      ws[cellRef].t = 's';
      ws[cellRef].z = '@';
    } else if (r > 1) {
      ws[cellRef] = { t: 's', v: '', z: '@' };
    }
  }
  ws['!cols'] = [
    { wch: 24 }, { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 18 },
    { wch: 24 }, { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 30 }
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Kandidat');
  XLSX.writeFile(wb, 'Template_Talent_Pool_MyCompany.xlsx');
  AppNotify.toast('Template Diunduh', 'Kolom NO_WHATSAPP sudah diformat Teks agar angka 0 di depan tetap aman.', 'success');
}

async function handleParseTalentExcelFile(e) {
  const file = e.target.files?.[0];
  const statusEl = document.getElementById('tp-excel-preview-status');
  const previewBox = document.getElementById('tp-excel-preview-box');
  const tbody = document.getElementById('tp-excel-preview-tbody');

  hcState.parsedExcelCandidates = [];
  if (!file) {
    previewBox.classList.add('hidden');
    return;
  }

  await ensureXlsxAsset();
  if (typeof XLSX === 'undefined') {
    AppNotify.toast('Error', 'Parser Excel belum dimuat. Muat ulang halaman.', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '', raw: false });

      const mapped = jsonRows.map(row => {
        const norm = {};
        Object.keys(row).forEach(k => {
          norm[String(k).trim().toUpperCase().replace(/\s+/g, '_')] = row[k];
        });
        const rawPhone = norm.NO_WHATSAPP || norm.WHATSAPP || norm.NO_HP || '';
        return {
          fullName: String(norm.NAMA_LENGKAP || norm.NAMA || '').trim(),
          appliedPosition: String(norm.POSISI_DILAMAR || norm.POSISI || '').trim(),
          workType: String(norm.KATEGORI_KERJA || norm.KATEGORI || 'REGULER').trim().toUpperCase(),
          targetProjectId: String(norm.TARGET_PROJECT_ID || norm.PROJECT_ID || 'PRJ-01').trim(),
          phoneWa: normalizePhoneWA(rawPhone),
          email: String(norm.EMAIL || '').trim(),
          lastEducation: String(norm.PENDIDIKAN_TERAKHIR || norm.PENDIDIKAN || '').trim(),
          experienceYears: Number(norm.PENGALAMAN_TAHUN || norm.PENGALAMAN || 0) || 0,
          domicile: String(norm.DOMISILI || '').trim(),
          notes: String(norm.CATATAN || '').trim()
        };
      }).filter(x => x.fullName && x.appliedPosition);

      hcState.parsedExcelCandidates = mapped;
      statusEl.innerHTML = `<b class="text-teal-700 dark:text-teal-300">${mapped.length} baris kandidat valid</b> siap diimpor.`;

      if (mapped.length > 0) {
        tbody.innerHTML = mapped.slice(0, 30).map(m => `
          <tr>
            <td class="p-2 font-bold">${m.fullName}</td>
            <td class="p-2">${m.appliedPosition}</td>
            <td class="p-2 font-mono text-emerald-700 dark:text-emerald-400 font-bold">${m.phoneWa || '-'}</td>
          </tr>
        `).join('');
        previewBox.classList.remove('hidden');
      } else {
        previewBox.classList.add('hidden');
        AppNotify.toast('Format Tidak Sesuai', 'Pastikan kolom NAMA_LENGKAP dan POSISI_DILAMAR terisi sesuai template.', 'warning');
      }
    } catch (err) {
      statusEl.innerText = 'Gagal membaca file Excel: ' + err.message;
      previewBox.classList.add('hidden');
    }
  };
  reader.readAsArrayBuffer(file);
}

function handleSubmitTalentBulk() {
  if (!hcState.parsedExcelCandidates || hcState.parsedExcelCandidates.length === 0) return;
  if (!AppCore.isGAS) return;

  const btn = document.getElementById('btn-submit-tp-bulk');
  btn.disabled = true;
  btn.innerText = 'Mengimpor Data...';
  AppCore.setSyncIndicator('saving');

  google.script.run
    .withSuccessHandler((res) => {
      AppCore.setSyncIndicator('synced');
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up mr-1.5"></i> Impor Semua Kandidat ke Database';
      if (res && res.success) {
        AppNotify.toast('Impor Massal Selesai', res.message, 'success');
        hcState.parsedExcelCandidates = [];
        document.getElementById('tp-excel-file-input').value = '';
        document.getElementById('tp-excel-preview-box').classList.add('hidden');
        document.getElementById('tp-excel-preview-status').innerText = 'Belum ada file Excel dipilih.';
        initHumanCapitalModule();
      } else {
        AppNotify.toast('Gagal Impor', res?.message || 'Tidak dapat mengimpor data.', 'error');
      }
    })
    .withFailureHandler((err) => {
      AppCore.setSyncIndicator('sandbox');
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up mr-1.5"></i> Impor Semua Kandidat ke Database';
      AppNotify.toast('Error Server', String(err), 'error');
    })
    .bulkImportTalentCandidates({
      companyId: window.DB.companyId,
      candidates: hcState.parsedExcelCandidates
    });
}

function renderTalentPoolTable() {
  const tbody = document.getElementById('tp-table-body');
  const badge = document.getElementById('tp-count-badge');
  if (!tbody) return;

  const q = (document.getElementById('filter-tp-search')?.value || '').toLowerCase().trim();
  const stFilter = document.getElementById('filter-tp-stage')?.value || 'ALL';

  const rows = (hcState.talentPool || []).filter(c => {
    if (stFilter !== 'ALL' && c.stage !== stFilter) return false;
    if (q && !(c.fullName.toLowerCase().includes(q) || c.appliedPosition.toLowerCase().includes(q) || c.domicile.toLowerCase().includes(q))) {
      return false;
    }
    return true;
  });

  if (badge) badge.innerText = `${rows.length} Kandidat`;

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-400">Belum ada data kandidat pada Talent Pool.</td></tr>`;
    return;
  }

  const stageColors = {
    NEW: 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300',
    SCREENING: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300',
    INTERVIEW: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
    OFFERING: 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300',
    TALENT_RESERVE: 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200',
    HIRED: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
    REJECTED: 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
  };

  tbody.innerHTML = rows.map(c => {
    const displayPhone = normalizePhoneWA(c.phoneWa);
    const waTarget = formatWhatsAppLink(c.phoneWa);
    const waText = encodeURIComponent(`Halo ${c.fullName}, kami dari tim HRD mengundang Anda untuk mengikuti tahap seleksi/interview untuk posisi ${c.appliedPosition}${c.interviewDate ? ' pada tanggal ' + c.interviewDate : ''}. Mohon konfirmasinya.`);
    const waBtn = waTarget
      ? `<a href="https://wa.me/${waTarget}?text=${waText}" target="_blank" class="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1"><i class="fa-brands fa-whatsapp"></i> Chat WA</a>`
      : '';

    const photoLink = c.photoUrl
      ? `<a href="${c.photoUrl}" target="_blank" class="text-sky-600 dark:text-sky-400 hover:underline font-bold block"><i class="fa-solid fa-image mr-1"></i>Lihat Foto</a>`
      : `<span class="text-slate-400 block">Belum ada foto</span>`;

    const archiveLink = c.archiveDocUrl
      ? `<a href="${c.archiveDocUrl}" target="_blank" class="text-amber-600 dark:text-amber-400 hover:underline font-bold block mt-0.5"><i class="fa-solid fa-file-zipper mr-1"></i>Berkas PDF/RAR</a>`
      : `<span class="text-slate-400 block mt-0.5">Belum ada berkas</span>`;

    const promoteBtn = c.stage === 'HIRED'
      ? `<button type="button" onclick="openPromoteCandidateModal('${c.candidateId}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"><i class="fa-solid fa-user-check mr-1"></i>Jadikan Karyawan</button>`
      : '';

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
        <td class="p-3">
          <span class="font-extrabold text-slate-900 dark:text-white block">${c.fullName}</span>
          <span class="text-[11px] font-mono text-slate-600 dark:text-slate-300 font-semibold block">${displayPhone || '-'}</span>
          <span class="text-[11px] text-slate-400 block">${c.domicile || ''}</span>
          <div class="mt-1">${waBtn}</div>
        </td>
        <td class="p-3 text-xs">
          <span class="font-bold text-teal-700 dark:text-teal-300 block">${c.appliedPosition}</span>
          <span class="text-slate-600 dark:text-slate-300 block">${c.lastEducation || '-'} • Pengalaman ${c.experienceYears} Thn</span>
          <span class="text-[11px] text-slate-400 block">Target: ${c.targetProjectName} (${c.workType})</span>
        </td>
        <td class="p-3 text-xs">
          ${photoLink}
          ${archiveLink}
          <button type="button" onclick="openTalentUploadModal('${c.candidateId}')" class="mt-1.5 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer">
            <i class="fa-solid fa-upload mr-1"></i>Upload Berkas
          </button>
        </td>
        <td class="p-3">
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${stageColors[c.stage] || stageColors.NEW}">${c.stage}</span>
          ${c.interviewDate ? `<span class="block font-mono text-[11px] text-amber-600 dark:text-amber-400 mt-1">Intv: ${c.interviewDate}</span>` : ''}
          ${c.notes ? `<span class="block text-[11px] text-slate-500 mt-0.5 line-clamp-2">${c.notes}</span>` : ''}
        </td>
        <td class="p-3 text-right">
          <div class="flex flex-col items-end gap-1.5">
            <button type="button" onclick="openTalentStageModal('${c.candidateId}')" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer">
              Update Tahap
            </button>
            ${promoteBtn}
            <button type="button" onclick="confirmDeleteTalentCandidate('${c.candidateId}')" class="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-[11px] font-bold cursor-pointer" title="Hapus Kandidat & Berkasnya">
              <i class="fa-solid fa-trash-can mr-1"></i>Hapus
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function confirmDeleteTalentCandidate(candidateId) {
  const cand = (hcState.talentPool || []).find(x => x.candidateId === candidateId);
  if (!cand) return;

  AppNotify.confirm({
    title: `Hapus Kandidat "${cand.fullName}"?`,
    message: 'Data kandidat beserta file Pas Foto & Berkas PDF/RAR yang terlampir di Google Drive akan dihapus.',
    confirmText: 'Ya, Hapus Kandidat',
    danger: true,
    onConfirm: () => {
      if (!AppCore.isGAS) return;
      AppCore.setSyncIndicator('saving');
      google.script.run
        .withSuccessHandler((res) => {
          AppCore.setSyncIndicator('synced');
          if (res && res.success) {
            AppNotify.toast('Kandidat Dihapus', res.message, 'success');
            initHumanCapitalModule();
          } else {
            AppNotify.toast('Gagal Menghapus', res?.message || 'Tidak dapat menghapus data kandidat.', 'error');
          }
        })
        .withFailureHandler((err) => {
          AppCore.setSyncIndicator('sandbox');
          AppNotify.toast('Error Server', String(err), 'error');
        })
        .deleteTalentCandidate(window.DB.companyId, candidateId);
    }
  });
}

function openTalentUploadModal(candidateId) {
  const cand = (hcState.talentPool || []).find(x => x.candidateId === candidateId);
  if (!cand) return;
  if (hcState.storageUsage?.isFull) {
    AppNotify.toast('Kapasitas Penyimpanan Penuh', 'Kuota penyimpanan perusahaan telah habis. Hubungi Developer untuk menambah kapasitas.', 'error');
    return;
  }
  document.getElementById('tp-up-cand-id').value = cand.candidateId;
  document.getElementById('tp-up-cand-name').innerText = `${cand.fullName} — ${cand.appliedPosition}`;
  document.getElementById('tp-up-photo').value = '';
  document.getElementById('tp-up-archive').value = '';
  document.getElementById('modal-tp-upload-files').classList.remove('hidden');
}

async function handleSubmitTalentUploadFiles(e) {
  e.preventDefault();
  const candId = document.getElementById('tp-up-cand-id').value;
  const photoFile = document.getElementById('tp-up-photo')?.files?.[0] || null;
  const archiveFile = document.getElementById('tp-up-archive')?.files?.[0] || null;

  if (!photoFile && !archiveFile) {
    AppNotify.toast('Pilih Berkas', 'Pilih minimal Foto atau Berkas PDF/RAR untuk diunggah.', 'warning');
    return;
  }

  const btn = document.getElementById('btn-tp-up-submit');
  try {
    btn.disabled = true;
    btn.innerText = 'Mengunggah...';
    const [photoBase64, archiveBase64] = await Promise.all([
      readFileAsDataURLPromise(photoFile),
      readFileAsDataURLPromise(archiveFile)
    ]);

    document.getElementById('modal-tp-upload-files').classList.add('hidden');
    if (!AppCore.isGAS) return;

    AppCore.setSyncIndicator('saving');
    google.script.run
      .withSuccessHandler((res) => {
        AppCore.setSyncIndicator('synced');
        btn.disabled = false;
        btn.innerText = 'Simpan ke Drive';
        if (res && res.success) {
          AppNotify.toast('Berkas Tersimpan', res.message, 'success');
          initHumanCapitalModule();
        } else {
          AppNotify.toast('Upload Ditolak', res?.message || 'Gagal mengunggah berkas.', 'error');
        }
      })
      .withFailureHandler((err) => {
        AppCore.setSyncIndicator('sandbox');
        btn.disabled = false;
        btn.innerText = 'Simpan ke Drive';
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .uploadTalentCandidateFiles({
        companyId: window.DB.companyId,
        candidateId: candId,
        photoBase64: photoBase64,
        photoFileName: photoFile ? photoFile.name : '',
        archiveBase64: archiveBase64,
        archiveFileName: archiveFile ? archiveFile.name : ''
      });
  } catch (err) {
    btn.disabled = false;
    btn.innerText = 'Simpan ke Drive';
    AppNotify.toast('Error File', err.message || String(err), 'error');
  }
}

function openTalentStageModal(candidateId) {
  const cand = (hcState.talentPool || []).find(x => x.candidateId === candidateId);
  if (!cand) return;
  document.getElementById('tp-st-cand-id').value = cand.candidateId;
  document.getElementById('tp-st-cand-name').innerText = `${cand.fullName} — ${cand.appliedPosition}`;
  document.getElementById('tp-st-select').value = cand.stage || 'SCREENING';
  document.getElementById('tp-st-interview-date').value = cand.interviewDate || '';
  document.getElementById('tp-st-notes').value = cand.notes || '';
  document.getElementById('modal-tp-stage').classList.remove('hidden');
}

function handleSaveTalentStage(e) {
  e.preventDefault();
  const candId = document.getElementById('tp-st-cand-id').value;
  document.getElementById('modal-tp-stage').classList.add('hidden');
  if (!AppCore.isGAS) return;

  AppCore.setSyncIndicator('saving');
  google.script.run
    .withSuccessHandler((res) => {
      AppCore.setSyncIndicator('synced');
      if (res && res.success) {
        AppNotify.toast('Status Diperbarui', res.message, 'success');
        initHumanCapitalModule();
      } else {
        AppNotify.toast('Gagal', res?.message || 'Tidak dapat memperbarui status.', 'error');
      }
    })
    .withFailureHandler((err) => {
      AppCore.setSyncIndicator('sandbox');
      AppNotify.toast('Error', String(err), 'error');
    })
    .updateTalentCandidateStage({
      companyId: window.DB.companyId,
      candidateId: candId,
      stage: document.getElementById('tp-st-select').value,
      interviewDate: document.getElementById('tp-st-interview-date').value,
      notes: document.getElementById('tp-st-notes').value.trim()
    });
}

function openPromoteCandidateModal(candidateId) {
  const cand = (hcState.talentPool || []).find(x => x.candidateId === candidateId);
  if (!cand) return;
  document.getElementById('tp-pr-cand-id').value = cand.candidateId;
  document.getElementById('tp-pr-full-name').innerText = cand.fullName;
  document.getElementById('tp-pr-username').value = cand.fullName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14);
  document.getElementById('tp-pr-jabatan').value = cand.appliedPosition;
  document.getElementById('tp-pr-worktype').value = cand.workType || 'REGULER';
  if (cand.targetProjectId) document.getElementById('tp-pr-project').value = cand.targetProjectId;
  document.getElementById('modal-tp-promote').classList.remove('hidden');
}

function handlePromoteCandidateSubmit(e) {
  e.preventDefault();
  const candId = document.getElementById('tp-pr-cand-id').value;
  document.getElementById('modal-tp-promote').classList.add('hidden');
  if (!AppCore.isGAS) return;

  AppCore.setSyncIndicator('saving');
  google.script.run
    .withSuccessHandler((res) => {
      AppCore.setSyncIndicator('synced');
      if (res && res.success) {
        AppNotify.toast('Karyawan Baru Aktif', res.message, 'success');
        initHumanCapitalModule();
      } else {
        AppNotify.toast('Gagal Mengangkat', res?.message || 'Tidak dapat memproses pengangkatan.', 'error');
      }
    })
    .withFailureHandler((err) => {
      AppCore.setSyncIndicator('sandbox');
      AppNotify.toast('Error', String(err), 'error');
    })
    .promoteCandidateToEmployee({
      companyId: window.DB.companyId,
      candidateId: candId,
      username: document.getElementById('tp-pr-username').value.trim(),
      password: document.getElementById('tp-pr-password').value.trim(),
      jabatan: document.getElementById('tp-pr-jabatan').value.trim(),
      workType: document.getElementById('tp-pr-worktype').value,
      projectId: document.getElementById('tp-pr-project').value,
      baseSalary: Number(document.getElementById('tp-pr-salary').value) || 3800000
    });
}

// ==============================================================================
// LOGIKA CUTI, IZIN, SAKIT & SURAT PERINGATAN
// ==============================================================================

function handleSubmitLeaveForm(e) {
  e.preventDefault();
  if (isHrAdminRole()) return;

  const btn = document.getElementById('btn-submit-leave');
  const fileInput = document.getElementById('hc-leave-proof');
  const u = window.DB.currentUser;

  const sendPayload = (base64Proof) => {
    if (!AppCore.isGAS) {
      AppNotify.toast('Simulasi Pengajuan', 'Pengajuan cuti dicatat pada mode preview lokal.', 'success');
      return;
    }
    btn.disabled = true;
    btn.innerText = 'Mengirim Pengajuan...';
    AppCore.setSyncIndicator('saving');

    google.script.run
      .withSuccessHandler((res) => {
        AppCore.setSyncIndicator('synced');
        btn.disabled = false;
        btn.innerText = 'Kirim Pengajuan';
        if (res && res.success) {
          AppNotify.toast('Pengajuan Terkirim', res.message, 'success');
          document.getElementById('hc-leave-reason').value = '';
          if (fileInput) fileInput.value = '';
          initHumanCapitalModule();
        } else {
          AppNotify.toast('Pengajuan Ditolak', res?.message || 'Gagal mengirim pengajuan.', 'error');
        }
      })
      .withFailureHandler((err) => {
        AppCore.setSyncIndicator('sandbox');
        btn.disabled = false;
        btn.innerText = 'Kirim Pengajuan';
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .submitLeaveRequest({
        companyId: window.DB.companyId,
        username: u.username,
        fullName: u.name,
        projectId: u.projectId || 'PRJ-01',
        leaveType: document.getElementById('hc-leave-type').value,
        startDate: document.getElementById('hc-leave-start').value,
        endDate: document.getElementById('hc-leave-end').value,
        reason: document.getElementById('hc-leave-reason').value.trim(),
        proofBase64: base64Proof
      });
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = () => sendPayload(reader.result);
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    sendPayload('');
  }
}

function renderHcLeaveTable() {
  const tbody = document.getElementById('hc-leave-table-body');
  const badge = document.getElementById('hc-leave-count-badge');
  if (!tbody) return;

  const stFilter = document.getElementById('filter-hc-leave-status')?.value || 'ALL';
  const wtFilter = document.getElementById('filter-hc-worktype')?.value || 'ALL';
  const isHr = isHrAdminRole();

  const rows = (hcState.leaveRequests || []).filter(r => {
    if (stFilter !== 'ALL' && r.status !== stFilter) return false;
    if (isHr && wtFilter !== 'ALL' && r.workType !== wtFilter) return false;
    return true;
  });

  if (badge) badge.innerText = `${rows.length} Data`;

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-400">Belum ada data pengajuan cuti/izin pada filter ini.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(r => {
    const typeLabelMap = {
      CUTI_TAHUNAN: '<span class="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-xs">CUTI TAHUNAN</span>',
      SAKIT: '<span class="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold text-xs">SAKIT</span>',
      IZIN_KHUSUS: '<span class="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold text-xs">IZIN KHUSUS</span>'
    };
    const stColors = {
      APPROVED: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
      REJECTED: 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300',
      PENDING: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
    };

    const catBadge = r.workType === 'SHIFTER'
      ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-bold">LAPANGAN</span>`
      : `<span class="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-[10px] font-bold">OFFICE</span>`;

    const proofHtml = r.proofUrl
      ? `<a href="${r.proofUrl}" target="_blank" class="text-office-accent hover:underline font-bold block mt-1"><i class="fa-solid fa-file-medical mr-1"></i>Lihat Lampiran</a>`
      : '';

    const actionHtml = isHr && r.status === 'PENDING'
      ? `<div class="flex justify-end gap-1.5">
          <button type="button" onclick="handleDecideLeave('${r.leaveId}', 'APPROVED')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">Setujui</button>
          <button type="button" onclick="handleDecideLeave('${r.leaveId}', 'REJECTED')" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">Tolak</button>
         </div>`
      : `<span class="text-xs text-slate-400">${r.approvedBy ? 'Oleh: ' + r.approvedBy : '-'}</span>`;

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3">
          <span class="font-bold text-slate-900 dark:text-white block">${r.fullName}</span>
          <div class="flex items-center gap-1.5 mt-0.5">
            ${catBadge}
            <span class="text-[11px] text-slate-400">${r.projectName}</span>
          </div>
          ${isHr ? `<span class="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 block mt-0.5">Sisa Kuota: ${r.remainingQuota} hr</span>` : ''}
        </td>
        <td class="p-3 text-xs space-y-1">
          <div>${typeLabelMap[r.leaveType] || r.leaveType}</div>
          <span class="font-mono font-bold text-slate-800 dark:text-slate-200 block">${r.startDate} s/d ${r.endDate}</span>
          <span class="text-office-accent font-extrabold block">Durasi: ${r.totalDays} Hari</span>
        </td>
        <td class="p-3 text-xs">
          <span class="text-slate-700 dark:text-slate-200">${r.reason}</span>
          ${proofHtml}
        </td>
        <td class="p-3">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold ${stColors[r.status] || stColors.PENDING}">${r.status}</span>
        </td>
        <td class="p-3 text-right">${actionHtml}</td>
      </tr>
    `;
  }).join('');
}

function handleDecideLeave(leaveId, decision) {
  if (!AppCore.isGAS) return;
  AppNotify.confirm({
    title: decision === 'APPROVED' ? 'Setujui Pengajuan Cuti/Izin?' : 'Tolak Pengajuan Cuti/Izin?',
    message: decision === 'APPROVED'
      ? 'Kuota cuti tahunan karyawan akan otomatis terpotong dan tanggal tersebut dicatat pada rekap presensi.'
      : 'Pengajuan akan ditandai sebagai ditolak.',
    confirmText: decision === 'APPROVED' ? 'Ya, Setujui' : 'Ya, Tolak',
    danger: decision !== 'APPROVED',
    onConfirm: () => {
      AppCore.setSyncIndicator('saving');
      google.script.run
        .withSuccessHandler((res) => {
          AppCore.setSyncIndicator('synced');
          if (res && res.success) {
            AppNotify.toast('Keputusan Disimpan', res.message, 'success');
            initHumanCapitalModule();
          } else {
            AppNotify.toast('Gagal', res?.message || 'Tidak dapat memproses keputusan.', 'error');
          }
        })
        .withFailureHandler((err) => {
          AppCore.setSyncIndicator('sandbox');
          AppNotify.toast('Error', String(err), 'error');
        })
        .processLeaveDecision({
          companyId: window.DB.companyId,
          leaveId: leaveId,
          decision: decision,
          approverName: window.DB.currentUser.name,
          decisionNote: ''
        });
    }
  });
}

function handleIssueSpForm(e) {
  e.preventDefault();
  if (!isHrAdminRole()) return;

  const btn = document.getElementById('btn-submit-sp');
  const fileInput = document.getElementById('hc-sp-proof');
  const targetUsername = document.getElementById('hc-sp-target-user').value;
  if (!targetUsername) {
    AppNotify.toast('Pilih Karyawan', 'Silakan pilih karyawan yang akan diberikan Surat Peringatan.', 'warning');
    return;
  }

  const sendSp = (base64Proof) => {
    if (!AppCore.isGAS) {
      AppNotify.toast('Simulasi SP', 'Surat Peringatan dicatat pada mode preview lokal.', 'success');
      return;
    }
    btn.disabled = true;
    btn.innerText = 'Menerbitkan SP...';
    AppCore.setSyncIndicator('saving');

    google.script.run
      .withSuccessHandler((res) => {
        AppCore.setSyncIndicator('synced');
        btn.disabled = false;
        btn.innerText = 'Terbitkan Surat Peringatan';
        if (res && res.success) {
          AppNotify.toast('Surat Peringatan Terbit', res.message, 'success');
          document.getElementById('hc-sp-title').value = '';
          document.getElementById('hc-sp-desc').value = '';
          if (fileInput) fileInput.value = '';
          initHumanCapitalModule();
        } else {
          AppNotify.toast('Gagal', res?.message || 'Tidak dapat menerbitkan SP.', 'error');
        }
      })
      .withFailureHandler((err) => {
        AppCore.setSyncIndicator('sandbox');
        btn.disabled = false;
        btn.innerText = 'Terbitkan Surat Peringatan';
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .issueWarningLetter({
        companyId: window.DB.companyId,
        targetUsername: targetUsername,
        spLevel: document.getElementById('hc-sp-level').value,
        validMonths: Number(document.getElementById('hc-sp-months').value) || 6,
        violationTitle: document.getElementById('hc-sp-title').value.trim(),
        description: document.getElementById('hc-sp-desc').value.trim(),
        issuedBy: window.DB.currentUser.name,
        proofBase64: base64Proof
      });
  };

  if (fileInput && fileInput.files && fileInput.files[0]) {
    const reader = new FileReader();
    reader.onload = () => sendSp(reader.result);
    reader.readAsDataURL(fileInput.files[0]);
  } else {
    sendSp('');
  }
}

function renderHcSpTable() {
  const tbody = document.getElementById('hc-sp-table-body');
  const badge = document.getElementById('hc-sp-count-badge');
  if (!tbody) return;

  const list = hcState.warningLetters || [];
  if (badge) badge.innerText = `${list.length} SP`;
  const isHr = isHrAdminRole();

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-slate-400">Tidak ada catatan Surat Peringatan (SP).</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(sp => {
    const isAktif = sp.status === 'AKTIF';
    const stBadge = isAktif
      ? `<span class="px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-extrabold text-xs">AKTIF</span>`
      : `<span class="px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs">${sp.status}</span>`;

    const docLink = sp.docUrl
      ? `<a href="${sp.docUrl}" target="_blank" class="text-office-accent hover:underline font-bold block mt-1"><i class="fa-solid fa-file-pdf mr-1"></i>Lihat Dokumen SP</a>`
      : '';

    const actionHtml = isHr && isAktif
      ? `<button type="button" onclick="handleRevokeSp('${sp.spId}')" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer">Cabut SP</button>`
      : `<span class="text-xs text-slate-400">Oleh: ${sp.issuedBy}</span>`;

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3">
          <span class="font-mono font-bold text-slate-900 dark:text-white block">${sp.issuedDate}</span>
          <span class="text-xs font-bold text-slate-800 dark:text-slate-200 block">${sp.fullName}</span>
          <span class="text-[11px] text-slate-400">${sp.jabatan || sp.username}</span>
        </td>
        <td class="p-3 text-xs">
          <span class="px-2 py-0.5 rounded bg-rose-600 text-white font-extrabold">${sp.spLevel}</span>
          <span class="block font-mono text-slate-500 mt-1">s/d ${sp.validUntil}</span>
        </td>
        <td class="p-3 text-xs">
          <b class="text-slate-900 dark:text-white block">${sp.violationTitle}</b>
          <span class="text-slate-600 dark:text-slate-300">${sp.description}</span>
          ${docLink}
        </td>
        <td class="p-3">${stBadge}</td>
        <td class="p-3 text-right">${actionHtml}</td>
      </tr>
    `;
  }).join('');
}

function handleRevokeSp(spId) {
  if (!AppCore.isGAS) return;
  AppNotify.confirm({
    title: 'Cabut / Selesaikan Surat Peringatan?',
    message: `Status ${spId} akan diubah menjadi dicabut/selesai.`,
    confirmText: 'Ya, Cabut SP',
    onConfirm: () => {
      google.script.run
        .withSuccessHandler((res) => {
          if (res && res.success) {
            AppNotify.toast('SP Dicabut', res.message, 'success');
            initHumanCapitalModule();
          } else {
            AppNotify.toast('Gagal', res?.message || 'Tidak dapat mencabut SP.', 'error');
          }
        })
        .withFailureHandler((err) => AppNotify.toast('Error', String(err), 'error'))
        .revokeWarningLetter(window.DB.companyId, spId);
    }
  });
}
