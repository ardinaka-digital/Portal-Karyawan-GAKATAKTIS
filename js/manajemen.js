/* ============================================================================
 * LOGIKA TERPADU MODUL MANAJEMEN: SITE, SHIFT, KARYAWAN & INVOICE (js/manajemen.js)
 * ============================================================================ */

let selectedManajemenProjectId = 'PRJ-01';
let modalProjectPointsDraft = [];
let activeMapPointIdx = 0;
let prjLeafletMap = null;
let prjLeafletMarker = null;
let prjLeafletCircle = null;

let manajemenInvoicesList = [];
let invoiceExtraItemsDraft = [];
let currentComputedInvoiceObj = null;

// State khusus Atur Jadwal Pekerja (Shifter Per Tanggal)
let shifterSchedulerSiteId = '';
let selectedShifterUsernames = [];

const ROSTER_DAY_KEYS = ['1', '2', '3', '4', '5', '6', '0'];
const INDONESIAN_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const fallbackDefaultShifts = [
  { id: 'SH-01', name: 'Shift 1 Pagi', start: '07:15', end: '15:15', spareHours: 2 },
  { id: 'SH-02', name: 'Shift 2 Siang', start: '15:15', end: '23:15', spareHours: 2 },
  { id: 'SH-03', name: 'Shift 3 Malam', start: '23:15', end: '07:15', spareHours: 2 }
];

const fallbackDefaultProjects = [
  {
    id: 'PRJ-OFFICE', name: 'Kantor Pusat / Operasional Office', lat: 1.1304, lng: 104.0530, radius: 120,
    billing: 0, mgmtFee: '0%', siteType: 'OFFICE',
    officeStart: '08:00', officeEnd: '17:00', officeSpare: 2,
    defaultBaseSalary: 4000000, defaultAllowance: 250000,
    latePenaltyMin: 2000, noClockInPenalty: 50000, noClockOutPenalty: 50000, alphaPenaltyDay: 150000,
    shifterPeriodStart: '', shifterPeriodEnd: '',
    geofencePoints: [{ id: 'PT-01', label: 'Kantor Pusat (Geofence Utama)', lat: 1.1304, lng: 104.0530, radius: 120 }]
  },
  {
    id: 'PRJ-01', name: 'PT Project A - Mall Grand Batam', lat: 1.1304, lng: 104.0530, radius: 120,
    billing: 4500000, mgmtFee: '10%', siteType: 'PROJECT',
    defaultBaseSalary: 3800000, defaultAllowance: 250000,
    latePenaltyMin: 2000, noClockInPenalty: 50000, noClockOutPenalty: 50000, alphaPenaltyDay: 150000,
    shifterPeriodStart: '', shifterPeriodEnd: '',
    geofencePoints: [
      { id: 'PT-01', label: 'Pos Utama Lobby Selatan', lat: 1.1304, lng: 104.0530, radius: 120 },
      { id: 'PT-02', label: 'Gate Loading Dock Utara', lat: 1.1312, lng: 104.0538, radius: 100 }
    ]
  },
  {
    id: 'PRJ-02', name: 'PT Project B - Menara Industrial', lat: 1.1185, lng: 104.0482, radius: 150,
    billing: 4200000, mgmtFee: '10%', siteType: 'PROJECT',
    defaultBaseSalary: 3500000, defaultAllowance: 150000,
    latePenaltyMin: 2000, noClockInPenalty: 45000, noClockOutPenalty: 45000, alphaPenaltyDay: 130000,
    shifterPeriodStart: '', shifterPeriodEnd: '',
    geofencePoints: [{ id: 'PT-01', label: 'Pos Gerbang Kawasan', lat: 1.1185, lng: 104.0482, radius: 150 }]
  }
];

const fallbackDefaultUsers = [
  { username: 'owner', pass: 'pass123', name: 'Hj. Hendra Wijaya', role: 'OWNER', jabatan: 'Owner Agensi', projectId: 'PRJ-OFFICE', workType: 'REGULER', offDayRule: 'WEEKEND', statusPTKP: 'K/2', baseSalary: 0, allowanceFixed: 0, shiftId: 'SH-01', weeklyRoster: {}, dailyRoster: {}, latePenaltyMin: 0, noClockInPenalty: 0, noClockOutPenalty: 0, alphaPenaltyDay: 0, leaveQuota: 12, status: 'AKTIF' },
  { username: 'hrd_kantor', pass: 'hrd123', name: 'Rina Marlina', role: 'HRD', jabatan: 'HRD & Operasional', projectId: 'PRJ-OFFICE', workType: 'REGULER', offDayRule: 'WEEKEND', statusPTKP: 'K/0', baseSalary: 4500000, allowanceFixed: 250000, shiftId: 'SH-01', weeklyRoster: {}, dailyRoster: {}, latePenaltyMin: 2000, noClockInPenalty: 50000, noClockOutPenalty: 50000, alphaPenaltyDay: 150000, leaveQuota: 12, status: 'AKTIF' },
  { username: 'fin_kantor', pass: 'fin123', name: 'Dewi Sartika', role: 'FINANCE', jabatan: 'Finance & Billing', projectId: 'PRJ-OFFICE', workType: 'REGULER', offDayRule: 'WEEKEND', statusPTKP: 'TK/0', baseSalary: 4500000, allowanceFixed: 250000, shiftId: 'SH-01', weeklyRoster: {}, dailyRoster: {}, latePenaltyMin: 2000, noClockInPenalty: 50000, noClockOutPenalty: 50000, alphaPenaltyDay: 150000, leaveQuota: 12, status: 'AKTIF' },
  { username: 'sec_budi', pass: 'pass123', name: 'Budi Santoso', role: 'KARYAWAN', jabatan: 'Security', projectId: 'PRJ-01', workType: 'SHIFTER', offDayRule: 'NONE', statusPTKP: 'K/1', baseSalary: 3800000, allowanceFixed: 250000, shiftId: 'SH-01', weeklyRoster: { '1': 'SH-01', '2': 'SH-01', '3': 'SH-02', '4': 'SH-02', '5': 'SH-03', '6': 'SH-03', '0': 'OFF' }, dailyRoster: {}, latePenaltyMin: 2000, noClockInPenalty: 50000, noClockOutPenalty: 50000, alphaPenaltyDay: 150000, leaveQuota: 12, status: 'AKTIF' }
];

function initManajemenModule() {
  window.DB = window.DB || {};
  const compId = window.DB.companyId;
  if (typeof AppCore === 'undefined' || !AppCore.isGAS || !compId || compId === 'DEMO-SANDBOX' || compId === 'PREVIEW-01') {
    window.DB.shifts = JSON.parse(JSON.stringify(fallbackDefaultShifts));
    window.DB.projects = JSON.parse(JSON.stringify(fallbackDefaultProjects));
    window.DB.users = JSON.parse(JSON.stringify(fallbackDefaultUsers));
    if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('sandbox');
    refreshAllManajemenUI();
    return;
  }

  AppCore.setSyncIndicator('saving');
  google.script.run
    .withSuccessHandler((res) => {
      if (res && res.success) {
        if (res.companyName) window.DB.companyName = res.companyName;
        window.DB.shifts = res.shifts.length ? res.shifts : JSON.parse(JSON.stringify(fallbackDefaultShifts));
        window.DB.projects = res.projects.length ? res.projects : JSON.parse(JSON.stringify(fallbackDefaultProjects));
        window.DB.users = res.users.length ? res.users : JSON.parse(JSON.stringify(fallbackDefaultUsers));
        manajemenInvoicesList = Array.isArray(res.invoices) ? res.invoices : [];
        AppCore.setSyncIndicator('synced');
      } else {
        window.DB.shifts = JSON.parse(JSON.stringify(fallbackDefaultShifts));
        window.DB.projects = JSON.parse(JSON.stringify(fallbackDefaultProjects));
        window.DB.users = JSON.parse(JSON.stringify(fallbackDefaultUsers));
        AppCore.setSyncIndicator('sandbox');
      }
      refreshAllManajemenUI();
    })
    .withFailureHandler((err) => {
      AppNotify.toast('Gagal Memuat Data', String(err), 'error');
      AppCore.setSyncIndicator('sandbox');
    })
    .loadManajemenData(compId);
}

function persistManajemenToServer() {
  refreshAllManajemenUI();
  if (typeof AppCore !== 'undefined') AppCore.saveSessionState();

  const compId = window.DB.companyId;
  if (typeof AppCore === 'undefined' || !AppCore.isGAS || !compId || compId === 'DEMO-SANDBOX' || compId === 'PREVIEW-01') {
    if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('sandbox');
    return;
  }

  AppCore.setSyncIndicator('saving');
  google.script.run
    .withSuccessHandler(() => {
      AppCore.setSyncIndicator('synced');
    })
    .withFailureHandler((err) => {
      AppCore.setSyncIndicator('sandbox');
      AppNotify.toast('Gagal Sinkronisasi', String(err), 'error');
    })
    .saveManajemenData(compId, {
      shifts: window.DB.shifts,
      projects: window.DB.projects,
      users: window.DB.users
    });
}

function applyRoleVisibilityInManajemen() {
  const role = String(window.DB.currentUser?.role || 'OWNER').toUpperCase();
  const isOwner = role === 'OWNER' || role === 'ADMIN';
  const isHRD = role === 'HRD';
  const isFinance = role === 'FINANCE';

  const secOfficePair = document.getElementById('section-owner-office-pair');
  const secInvoice = document.getElementById('section-invoice-generator');
  const secShifts = document.getElementById('section-master-shifts');
  const secProjects = document.getElementById('section-master-projects');
  const secWorkers = document.getElementById('section-workers-list');
  const secShifter = document.getElementById('section-shifter-matrix');

  if (secOfficePair) secOfficePair.classList.toggle('hidden', !(isOwner || isHRD));
  if (secInvoice) secInvoice.classList.toggle('hidden', !(isOwner || isFinance));
  if (secShifts) secShifts.classList.toggle('hidden', isFinance);
  if (secProjects) secProjects.classList.toggle('hidden', isFinance);
  if (secWorkers) secWorkers.classList.toggle('hidden', isFinance);
  if (secShifter) secShifter.classList.toggle('hidden', isFinance);
}

function refreshAllManajemenUI() {
  applyRoleVisibilityInManajemen();

  if (!window.DB.projects.some(p => p.id === selectedManajemenProjectId)) {
    const firstClientSite = window.DB.projects.find(p => p.siteType !== 'OFFICE');
    selectedManajemenProjectId = firstClientSite ? firstClientSite.id : (window.DB.projects[0]?.id || 'PRJ-OFFICE');
  }

  updateManajemenKPIs();
  renderEmployeeControlTable();
  renderManajemenInvoicesHistory();
  loadOfficeWorkHoursRuleToUI();
  renderMasterShifts();
  renderProjectCards();
  selectManajemenProject(selectedManajemenProjectId);
  populateShifterSchedulerSiteDropdown();
}

function getProjectPoints(prj) {
  if (!prj) return [{ id: 'PT-01', label: 'Titik Utama', lat: 1.1304, lng: 104.0530, radius: 100 }];
  if (Array.isArray(prj.geofencePoints) && prj.geofencePoints.length > 0) return prj.geofencePoints;
  return [{ id: 'PT-01', label: 'Titik Utama Site', lat: prj.lat || 1.1304, lng: prj.lng || 104.0530, radius: prj.radius || 100 }];
}

function parseMgmtFeeAmount(mgmtFeeStr, baseBilling, headcount) {
  const raw = String(mgmtFeeStr || '10%').trim();
  if (raw.includes('%')) {
    const pct = parseFloat(raw.replace('%', '').replace(',', '.')) || 0;
    return Math.round(baseBilling * (pct / 100));
  }
  const flat = parseInt(raw.replace(/\D/g, ''), 10) || 0;
  return flat * headcount;
}

function updateManajemenKPIs() {
  const workers = window.DB.users.filter(u => u.role !== 'OWNER');
  const activeWorkers = workers.filter(u => (u.status || 'AKTIF') === 'AKTIF');
  const totalPoints = window.DB.projects.reduce((acc, p) => acc + getProjectPoints(p).length, 0);

  let totalEstBilling = 0;
  let totalNettFee = 0;

  window.DB.projects.forEach(p => {
    if ((p.siteType || '').toUpperCase() === 'OFFICE' || p.id === 'PRJ-OFFICE') return;
    const count = activeWorkers.filter(w => w.projectId === p.id && w.role === 'KARYAWAN').length;
    const base = count * (Number(p.billing) || 0);
    const fee = parseMgmtFeeAmount(p.mgmtFee, base, count);
    totalEstBilling += (base + fee);
    totalNettFee += fee;
  });

  document.getElementById('kpi-total-workers').innerText = `${activeWorkers.length} Orang`;
  document.getElementById('kpi-workers-sub').innerText = `Dari ${workers.length} Total SDM Perusahaan`;
  document.getElementById('kpi-total-projects').innerText = `${window.DB.projects.length} Lokasi`;
  document.getElementById('kpi-total-points').innerText = `${totalPoints} Titik Geofence GPS`;
  document.getElementById('kpi-est-billing').innerText = `Rp ${totalEstBilling.toLocaleString('id-ID')}`;
  document.getElementById('kpi-nett-fee').innerText = `Rp ${totalNettFee.toLocaleString('id-ID')}`;
}

function closeManajemenModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

// ==========================================================================
// 1. KONTROL SEMUA PEGAWAI & AKUN TERPUSAT (TABEL SCROLLABLE + HAPUS PERMANEN)
// ==========================================================================
function renderEmployeeControlTable() {
  const tbody = document.getElementById('employee-control-table-body');
  if (!tbody) return;

  const kw = (document.getElementById('ctrl-emp-search')?.value || '').trim().toLowerCase();
  const roleFilter = document.getElementById('ctrl-emp-role-filter')?.value || 'ALL';

  const filtered = window.DB.users.filter(u => {
    if (roleFilter !== 'ALL' && String(u.role || '').toUpperCase() !== roleFilter) return false;
    if (!kw) return true;
    return (
      String(u.username || '').toLowerCase().includes(kw) ||
      String(u.name || '').toLowerCase().includes(kw) ||
      String(u.jabatan || '').toLowerCase().includes(kw) ||
      String(u.projectId || '').toLowerCase().includes(kw)
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-400">Tidak ada akun atau pegawai yang sesuai filter pencarian.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(u => {
    const uRole = String(u.role || 'KARYAWAN').toUpperCase();
    const isAktif = (u.status || 'AKTIF') === 'AKTIF';
    const isOwnerAccount = uRole === 'OWNER';
    const prj = window.DB.projects.find(p => p.id === u.projectId);
    const siteLabel = prj ? `${prj.id} (${prj.name})` : (u.projectId || 'PRJ-OFFICE');

    let roleBadge = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
    if (uRole === 'OWNER') roleBadge = 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300';
    else if (uRole === 'HRD') roleBadge = 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300';
    else if (uRole === 'FINANCE') roleBadge = 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300';

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3 font-mono text-xs">
          <span class="font-bold text-slate-900 dark:text-white">${u.username}</span>
          <span class="block text-slate-400">Pass: ${u.pass || '••••'}</span>
        </td>
        <td class="p-3 font-bold text-slate-900 dark:text-white">${u.name}</td>
        <td class="p-3">
          <span class="px-2 py-0.5 rounded text-xs font-extrabold ${roleBadge}">${uRole}</span>
          <span class="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">${u.jabatan || '-'}</span>
        </td>
        <td class="p-3 text-xs font-mono text-office-accent">${siteLabel}</td>
        <td class="p-3 text-xs">
          <span class="px-2 py-0.5 rounded font-bold ${(u.workType || 'SHIFTER') === 'SHIFTER' ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300'}">
            ${u.workType || 'SHIFTER'}
          </span>
        </td>
        <td class="p-3 text-center">
          <span class="px-2.5 py-0.5 rounded font-bold text-xs ${isAktif ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'}">
            ${u.status || 'AKTIF'}
          </span>
        </td>
        <td class="p-3 text-right">
          <div class="inline-flex items-center gap-1.5">
            <button type="button" onclick="openModalEditUser('${u.username}')" class="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer" title="Edit Akun &amp; Data">
              <i class="fa-solid fa-pen mr-1"></i> Edit
            </button>
            ${!isOwnerAccount ? `
              <button type="button" onclick="confirmDeleteUserPermanent('${u.username}')" class="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer" title="Hapus Data &amp; Akun Permanen">
                <i class="fa-solid fa-trash"></i>
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function confirmDeleteUserPermanent(username) {
  const target = window.DB.users.find(u => u.username === username);
  if (!target) return;
  if (String(target.role).toUpperCase() === 'OWNER') {
    AppNotify.toast('Akses Ditolak', 'Akun utama OWNER tidak dapat dihapus.', 'error');
    return;
  }

  AppNotify.confirm({
    title: 'Hapus Akun & Data Pegawai Permanen?',
    message: `Akun '${target.name}' (${target.username} • ${target.jabatan}) akan dihapus permanen dari database perusahaan dan tidak dapat login kembali.`,
    confirmText: 'Hapus Permanen',
    danger: true,
    onConfirm: () => {
      window.DB.users = window.DB.users.filter(u => u.username !== username);
      selectedShifterUsernames = selectedShifterUsernames.filter(u => u !== username);
      refreshAllManajemenUI();
      if (typeof AppCore !== 'undefined') AppCore.saveSessionState();

      const compId = window.DB.companyId;
      const actor = window.DB.currentUser?.username || 'owner';
      if (typeof AppCore === 'undefined' || !AppCore.isGAS || !compId || compId === 'DEMO-SANDBOX' || compId === 'PREVIEW-01') {
        AppNotify.toast('Akun Dihapus (Preview)', `Data '${target.name}' dihapus dari sesi lokal.`, 'info');
        return;
      }

      AppCore.setSyncIndicator('saving');
      google.script.run
        .withSuccessHandler((res) => {
          if (res && res.success) {
            AppCore.setSyncIndicator('synced');
            AppNotify.toast('Akun Dihapus Permanen', `Data dan akun '${target.name}' telah dihapus dari database.`, 'info');
          } else {
            AppCore.setSyncIndicator('sandbox');
            AppNotify.toast('Gagal Hapus di Server', res?.message || 'Terjadi kesalahan.', 'error');
          }
        })
        .withFailureHandler((err) => {
          AppCore.setSyncIndicator('sandbox');
          AppNotify.toast('Error Server', String(err), 'error');
        })
        .deleteManajemenUserPermanent(compId, username, actor);
    }
  });
}

function getOfficeAccountPair() {
  const hrdUser = window.DB.users.find(u => String(u.role).toUpperCase() === 'HRD') || null;
  const finUser = window.DB.users.find(u => String(u.role).toUpperCase() === 'FINANCE') || null;
  return { hrdUser, finUser };
}

function openModalOfficePair() {
  const { hrdUser, finUser } = getOfficeAccountPair();
  document.getElementById('pair-hrd-orig-username').value = hrdUser ? hrdUser.username : '';
  document.getElementById('pair-hrd-name').value = hrdUser ? hrdUser.name : '';
  document.getElementById('pair-hrd-username').value = hrdUser ? hrdUser.username : 'hrd_kantor';
  document.getElementById('pair-hrd-pass').value = hrdUser ? hrdUser.pass : 'hrd123';
  document.getElementById('pair-hrd-jabatan').value = hrdUser ? hrdUser.jabatan : 'HRD & Operasional';
  document.getElementById('pair-hrd-salary').value = hrdUser ? (hrdUser.baseSalary || 4500000) : 4500000;
  document.getElementById('pair-hrd-status').value = hrdUser ? (hrdUser.status || 'AKTIF') : 'AKTIF';

  document.getElementById('pair-fin-orig-username').value = finUser ? finUser.username : '';
  document.getElementById('pair-fin-name').value = finUser ? finUser.name : '';
  document.getElementById('pair-fin-username').value = finUser ? finUser.username : 'fin_kantor';
  document.getElementById('pair-fin-pass').value = finUser ? finUser.pass : 'fin123';
  document.getElementById('pair-fin-jabatan').value = finUser ? finUser.jabatan : 'Finance & Billing';
  document.getElementById('pair-fin-salary').value = finUser ? (finUser.baseSalary || 4500000) : 4500000;
  document.getElementById('pair-fin-status').value = finUser ? (finUser.status || 'AKTIF') : 'AKTIF';

  document.getElementById('modal-office-pair').classList.remove('hidden');
}

function handleSaveOfficePair(e) {
  e.preventDefault();
  const officePrj = window.DB.projects.find(p => p.id === 'PRJ-OFFICE' || p.siteType === 'OFFICE') || window.DB.projects[0];
  const officeId = officePrj ? officePrj.id : 'PRJ-OFFICE';
  const defShift = window.DB.shifts[0]?.id || 'SH-01';

  const pairDefs = [
    {
      role: 'HRD',
      orig: document.getElementById('pair-hrd-orig-username').value.trim(),
      username: document.getElementById('pair-hrd-username').value.trim().toLowerCase(),
      pass: document.getElementById('pair-hrd-pass').value.trim(),
      name: document.getElementById('pair-hrd-name').value.trim(),
      jabatan: document.getElementById('pair-hrd-jabatan').value.trim() || 'HRD & Operasional',
      baseSalary: parseInt(document.getElementById('pair-hrd-salary').value) || 0,
      status: document.getElementById('pair-hrd-status').value
    },
    {
      role: 'FINANCE',
      orig: document.getElementById('pair-fin-orig-username').value.trim(),
      username: document.getElementById('pair-fin-username').value.trim().toLowerCase(),
      pass: document.getElementById('pair-fin-pass').value.trim(),
      name: document.getElementById('pair-fin-name').value.trim(),
      jabatan: document.getElementById('pair-fin-jabatan').value.trim() || 'Finance & Billing',
      baseSalary: parseInt(document.getElementById('pair-fin-salary').value) || 0,
      status: document.getElementById('pair-fin-status').value
    }
  ];

  if (pairDefs[0].username === pairDefs[1].username) {
    AppNotify.toast('Username Kembar', 'Username HRD dan Finance tidak boleh sama.', 'error');
    return;
  }

  pairDefs.forEach(item => {
    const existing = item.orig
      ? window.DB.users.find(u => u.username === item.orig)
      : window.DB.users.find(u => u.role === item.role);

    if (existing) {
      Object.assign(existing, {
        username: item.username,
        pass: item.pass,
        name: item.name,
        role: item.role,
        jabatan: item.jabatan,
        projectId: officeId,
        workType: 'REGULER',
        offDayRule: 'WEEKEND',
        baseSalary: item.baseSalary,
        status: item.status
      });
    } else {
      window.DB.users.push({
        username: item.username,
        pass: item.pass,
        name: item.name,
        role: item.role,
        jabatan: item.jabatan,
        projectId: officeId,
        workType: 'REGULER',
        offDayRule: 'WEEKEND',
        statusPTKP: 'TK/0',
        baseSalary: item.baseSalary,
        allowanceFixed: officePrj ? (officePrj.defaultAllowance || 0) : 0,
        shiftId: defShift,
        weeklyRoster: {},
        dailyRoster: {},
        latePenaltyMin: officePrj ? (officePrj.latePenaltyMin || 2000) : 2000,
        noClockInPenalty: officePrj ? (officePrj.noClockInPenalty || 50000) : 50000,
        noClockOutPenalty: officePrj ? (officePrj.noClockOutPenalty || 50000) : 50000,
        alphaPenaltyDay: officePrj ? (officePrj.alphaPenaltyDay || 150000) : 150000,
        leaveQuota: 12,
        status: item.status
      });
    }
  });

  closeManajemenModal('modal-office-pair');
  persistManajemenToServer();
  AppNotify.toast('User Kantor Disimpan', 'Pasangan akun HRD & Finance berhasil diperbarui dan terhubung ke PRJ-OFFICE.', 'success');
}

// ==========================================================================
// 3. ATURAN JAM KERJA OFFICE & CRUD MASTER SHIFT (FORMAT JAM MURNI HH:mm)
// ==========================================================================
function loadOfficeWorkHoursRuleToUI() {
  const officePrj = window.DB.projects.find(p => p.id === 'PRJ-OFFICE' || (p.siteType || '').toUpperCase() === 'OFFICE');
  const startEl = document.getElementById('office-work-start');
  const endEl = document.getElementById('office-work-end');
  const spareEl = document.getElementById('office-work-spare');
  if (!officePrj || !startEl || !endEl || !spareEl) return;

  startEl.value = officePrj.officeStart || '08:00';
  endEl.value = officePrj.officeEnd || '17:00';
  spareEl.value = String(officePrj.officeSpare || 2);
}

function saveOfficeWorkHoursRule() {
  let officePrj = window.DB.projects.find(p => p.id === 'PRJ-OFFICE' || (p.siteType || '').toUpperCase() === 'OFFICE');
  if (!officePrj) return;

  const startVal = document.getElementById('office-work-start').value || '08:00';
  const endVal = document.getElementById('office-work-end').value || '17:00';
  const spareVal = parseInt(document.getElementById('office-work-spare').value) || 2;

  officePrj.officeStart = startVal;
  officePrj.officeEnd = endVal;
  officePrj.officeSpare = spareVal;

  persistManajemenToServer();
  AppNotify.toast('Jam Kerja Office Disimpan', `Aturan presensi Office ditetapkan ${startVal} - ${endVal} WIB (Spare ±${spareVal} Jam).`, 'success');
}

function isCrossDayShift(startStr, endStr) {
  const [sh, sm] = String(startStr || '07:00').split(':').map(Number);
  const [eh, em] = String(endStr || '15:00').split(':').map(Number);
  return (eh * 60 + em) <= (sh * 60 + sm);
}

function renderMasterShifts() {
  const container = document.getElementById('master-shifts-container');
  if (!container) return;

  container.innerHTML = window.DB.shifts.map(s => {
    const cross = isCrossDayShift(s.start, s.end);
    return `
      <div class="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-2.5">
        <div>
          <div class="flex items-center gap-1.5">
            <span class="px-2 py-0.5 bg-office-soft text-office-accent rounded text-xs font-mono font-bold">${s.id}</span>
            <h4 class="font-extrabold text-sm text-slate-900 dark:text-white">${s.name}</h4>
          </div>
          <p class="text-xs sm:text-sm font-mono font-bold text-office-accent mt-1.5">
            <i class="fa-regular fa-clock mr-1"></i>${s.start} - ${s.end} WIB
            ${cross ? '<span class="ml-1 px-2 py-0.5 bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 rounded text-xs font-sans font-bold">Lintas Hari</span>' : ''}
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Toleransi Spare: <b>±${s.spareHours} Jam</b></p>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="openModalShift('${s.id}')" class="p-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-700 dark:text-slate-200 text-xs cursor-pointer" title="Edit Shift">
            <i class="fa-solid fa-pen"></i>
          </button>
          <button type="button" onclick="confirmDeleteShift('${s.id}')" class="p-2 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-slate-300 dark:border-slate-600 hover:border-rose-300 rounded-lg text-rose-600 dark:text-rose-400 text-xs cursor-pointer" title="Hapus Shift">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function openModalShift(shiftId = null) {
  const titleEl = document.getElementById('modal-shift-title');
  if (shiftId) {
    const s = window.DB.shifts.find(item => item.id === shiftId);
    if (!s) return;
    titleEl.innerText = `Edit Tipe Shift (${s.id})`;
    document.getElementById('shift-edit-id').value = s.id;
    document.getElementById('shift-name').value = s.name;
    document.getElementById('shift-start').value = s.start;
    document.getElementById('shift-end').value = s.end;
    document.getElementById('shift-spare').value = s.spareHours;
  } else {
    titleEl.innerText = 'Tambah Tipe Shift Baru';
    document.getElementById('shift-edit-id').value = '';
    document.getElementById('shift-name').value = `Shift ${window.DB.shifts.length + 1}`;
    document.getElementById('shift-start').value = '08:00';
    document.getElementById('shift-end').value = '16:00';
    document.getElementById('shift-spare').value = '2';
  }
  document.getElementById('modal-shift').classList.remove('hidden');
}

function handleSaveShift(e) {
  e.preventDefault();
  const editId = document.getElementById('shift-edit-id').value;
  const name = document.getElementById('shift-name').value.trim();
  const start = document.getElementById('shift-start').value;
  const end = document.getElementById('shift-end').value;
  const spareHours = parseInt(document.getElementById('shift-spare').value) || 2;

  if (editId) {
    const existing = window.DB.shifts.find(s => s.id === editId);
    if (existing) {
      existing.name = name;
      existing.start = start;
      existing.end = end;
      existing.spareHours = spareHours;
    }
    AppNotify.toast('Shift Diperbarui', `Pengaturan '${name}' berhasil disimpan.`, 'success');
  } else {
    const newId = `SH-0${window.DB.shifts.length + 1}`;
    window.DB.shifts.push({ id: newId, name, start, end, spareHours });
    AppNotify.toast('Shift Ditambahkan', `Tipe shift baru '${name}' siap digunakan.`, 'success');
  }

  closeManajemenModal('modal-shift');
  persistManajemenToServer();
}

function confirmDeleteShift(shiftId) {
  if (window.DB.shifts.length <= 1) {
    AppNotify.toast('Tidak Dapat Dihapus', 'Minimal harus tersisa 1 tipe shift aktif di dalam sistem.', 'error');
    return;
  }
  const target = window.DB.shifts.find(s => s.id === shiftId);
  AppNotify.confirm({
    title: 'Hapus Tipe Shift?',
    message: `Tipe shift '${target ? target.name : shiftId}' akan dihapus dan pekerja terkait dialihkan ke shift utama.`,
    confirmText: 'Hapus Shift',
    danger: true,
    onConfirm: () => {
      window.DB.shifts = window.DB.shifts.filter(s => s.id !== shiftId);
      const fallbackId = window.DB.shifts[0].id;
      window.DB.users.forEach(u => {
        if (u.shiftId === shiftId) u.shiftId = fallbackId;
        if (u.weeklyRoster) {
          Object.keys(u.weeklyRoster).forEach(k => {
            if (u.weeklyRoster[k] === shiftId) u.weeklyRoster[k] = fallbackId;
          });
        }
        if (u.dailyRoster) {
          Object.keys(u.dailyRoster).forEach(dt => {
            if (u.dailyRoster[dt] === shiftId) u.dailyRoster[dt] = fallbackId;
          });
        }
      });
      persistManajemenToServer();
      AppNotify.toast('Shift Dihapus', `Tipe shift '${target ? target.name : shiftId}' telah dihapus.`, 'info');
    }
  });
}

// ==========================================================================
// 4. CRUD MASTER PROJECT SITE, ATURAN LEVEL SITE & PETA KLIK-PIN GPS LEAFLET
// ==========================================================================
function renderProjectCards() {
  const container = document.getElementById('project-cards-container');
  if (!container) return;

  container.innerHTML = window.DB.projects.map(p => {
    const count = window.DB.users.filter(u => u.projectId === p.id).length;
    const pts = getProjectPoints(p);
    const isSelected = p.id === selectedManajemenProjectId;
    const isOffice = (p.siteType || '').toUpperCase() === 'OFFICE' || p.id === 'PRJ-OFFICE';

    return `
      <div onclick="selectManajemenProject('${p.id}')" class="project-card ${isSelected ? 'active' : ''} cursor-pointer bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100/80 dark:hover:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 transition space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="px-2 py-0.5 rounded text-xs font-bold ${isOffice ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300' : 'bg-office-soft text-office-accent'} font-mono">${p.id}</span>
            <span class="px-2 py-0.5 rounded text-xs font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              <i class="fa-solid fa-map-pin mr-1"></i>${pts.length} Titik
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">${count} Org</span>
            <button type="button" onclick="event.stopPropagation(); openModalEditProject('${p.id}')" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer">
              <i class="fa-solid fa-pen"></i> Edit
            </button>
          </div>
        </div>
        <div>
          <h4 class="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">${p.name}</h4>
          <p class="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">${pts.map((pt, i) => `T${i + 1}: ${pt.label} (${pt.radius}m)`).join(' • ')}</p>
        </div>
        <div class="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-700">
          ${isOffice
            ? `<span class="text-indigo-600 dark:text-indigo-400 font-bold"><i class="fa-solid fa-building mr-1"></i>Jam: ${p.officeStart || '08:00'}-${p.officeEnd || '17:00'}</span><span class="text-slate-500 font-mono">Gaji Std: Rp ${Number(p.defaultBaseSalary || 0).toLocaleString('id-ID')}</span>`
            : `<span class="text-slate-500 dark:text-slate-400">Rate: <b class="text-slate-800 dark:text-slate-200 font-mono">Rp ${Number(p.billing).toLocaleString('id-ID')}</b></span><span class="text-slate-500 dark:text-slate-400">Fee: <b class="text-office-accent">${p.mgmtFee}</b></span>`
          }
        </div>
      </div>
    `;
  }).join('');
}

function selectManajemenProject(projectId) {
  selectedManajemenProjectId = projectId;
  const prj = window.DB.projects.find(p => p.id === projectId) || window.DB.projects[0];
  if (!prj) return;
  const pts = getProjectPoints(prj);
  const isOffice = (prj.siteType || '').toUpperCase() === 'OFFICE' || prj.id === 'PRJ-OFFICE';

  renderProjectCards();
  if (typeof AppCore !== 'undefined') AppCore.saveSessionState();

  document.getElementById('active-prj-id').innerText = prj.id;
  const typeBadge = document.getElementById('active-prj-type-badge');
  if (typeBadge) {
    typeBadge.innerText = isOffice ? 'OFFICE (KANTOR PUSAT)' : 'SITE KLIEN';
  }
  document.getElementById('active-prj-name').innerText = prj.name;
  document.getElementById('active-prj-coords').innerHTML = `<i class="fa-solid fa-location-dot mr-1.5 text-rose-400"></i>${pts.length} Titik Geofence Aktif (Utama: ${pts[0].lat.toFixed(4)}, ${pts[0].lng.toFixed(4)})`;

  const rulesSummary = document.getElementById('active-prj-site-rules-summary');
  if (rulesSummary) {
    rulesSummary.innerText = `Standar Site: Gaji Rp ${Number(prj.defaultBaseSalary || 0).toLocaleString('id-ID')} • Tunj Rp ${Number(prj.defaultAllowance || 0).toLocaleString('id-ID')} • Telat Rp ${Number(prj.latePenaltyMin || 0).toLocaleString('id-ID')}/mnt • Mangkir Rp ${Number(prj.alphaPenaltyDay || 0).toLocaleString('id-ID')}/hr`;
  }

  document.getElementById('active-prj-fee').innerText = isOffice ? 'Internal' : prj.mgmtFee;

  const badgesWrap = document.getElementById('active-prj-points-badges');
  if (badgesWrap) {
    badgesWrap.innerHTML = pts.map((pt, idx) => `
      <span class="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-xs font-mono text-sky-200">
        <b>Titik ${idx + 1}:</b> ${pt.label} (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)} • R:${pt.radius}m)
      </span>
    `).join('');
  }

  const assignedWorkers = window.DB.users.filter(u => u.projectId === projectId);
  document.getElementById('active-prj-headcount').innerText = `${assignedWorkers.length} Orang`;

  if (isOffice) {
    document.getElementById('active-prj-total-billing').innerText = 'Non-Billable';
  } else {
    const billableCount = assignedWorkers.filter(w => w.role === 'KARYAWAN').length;
    const baseBilling = billableCount * (Number(prj.billing) || 0);
    const feeAmt = parseMgmtFeeAmount(prj.mgmtFee, baseBilling, billableCount);
    document.getElementById('active-prj-total-billing').innerText = `Rp ${(baseBilling + feeAmt).toLocaleString('id-ID')}`;
  }

  renderProjectWorkersTable();
}

function handleProjectSiteTypeChange() {
  const type = document.getElementById('prj-site-type').value;
  const billingRow = document.getElementById('prj-billing-fields-row');
  if (billingRow) billingRow.classList.toggle('hidden', type === 'OFFICE');
}

function openModalAddProject() {
  document.getElementById('modal-project-title').innerText = 'Tambah Master Project Site Baru';
  document.getElementById('prj-edit-id').value = '';
  document.getElementById('prj-site-type').value = 'PROJECT';
  document.getElementById('prj-site-type').disabled = false;
  document.getElementById('prj-name').value = '';
  document.getElementById('prj-billing').value = 4500000;
  document.getElementById('prj-mgmt-fee').value = '10%';
  document.getElementById('prj-def-salary').value = 3800000;
  document.getElementById('prj-def-allowance').value = 0;
  document.getElementById('prj-def-late').value = 2000;
  document.getElementById('prj-def-noclockin').value = 50000;
  document.getElementById('prj-def-noclockout').value = 50000;
  document.getElementById('prj-def-alpha').value = 150000;
  document.getElementById('prj-sync-rules-to-workers').checked = false;
  handleProjectSiteTypeChange();

  modalProjectPointsDraft = [
    { id: 'PT-01', label: 'Titik Utama Site', lat: 1.1304, lng: 104.0530, radius: 120 }
  ];
  activeMapPointIdx = 0;
  renderModalProjectPointsList();
  document.getElementById('modal-project').classList.remove('hidden');
  initOrUpdateProjectLeafletMap();
}

function openModalEditProject(projectId) {
  const prj = window.DB.projects.find(p => p.id === projectId);
  if (!prj) return;

  const isOffice = (prj.siteType || '').toUpperCase() === 'OFFICE' || prj.id === 'PRJ-OFFICE';
  document.getElementById('modal-project-title').innerText = `Edit Lokasi & Aturan Site (${prj.id})`;
  document.getElementById('prj-edit-id').value = prj.id;
  document.getElementById('prj-site-type').value = isOffice ? 'OFFICE' : 'PROJECT';
  document.getElementById('prj-site-type').disabled = prj.id === 'PRJ-OFFICE';
  document.getElementById('prj-name').value = prj.name;
  document.getElementById('prj-billing').value = prj.billing || 4500000;
  document.getElementById('prj-mgmt-fee').value = prj.mgmtFee || '10%';
  document.getElementById('prj-def-salary').value = prj.defaultBaseSalary ?? 3800000;
  document.getElementById('prj-def-allowance').value = prj.defaultAllowance ?? 0;
  document.getElementById('prj-def-late').value = prj.latePenaltyMin ?? 2000;
  document.getElementById('prj-def-noclockin').value = prj.noClockInPenalty ?? 50000;
  document.getElementById('prj-def-noclockout').value = prj.noClockOutPenalty ?? 50000;
  document.getElementById('prj-def-alpha').value = prj.alphaPenaltyDay ?? 150000;
  document.getElementById('prj-sync-rules-to-workers').checked = false;
  handleProjectSiteTypeChange();

  modalProjectPointsDraft = JSON.parse(JSON.stringify(getProjectPoints(prj)));
  activeMapPointIdx = 0;
  renderModalProjectPointsList();
  document.getElementById('modal-project').classList.remove('hidden');
  initOrUpdateProjectLeafletMap();
}

function selectMapActivePoint(idx) {
  activeMapPointIdx = Math.max(0, Math.min(idx, modalProjectPointsDraft.length - 1));
  initOrUpdateProjectLeafletMap();
}

function initOrUpdateProjectLeafletMap() {
  setTimeout(() => {
    const mapEl = document.getElementById('prj-leaflet-map');
    if (!mapEl || typeof L === 'undefined') return;

    const pt = modalProjectPointsDraft[activeMapPointIdx] || modalProjectPointsDraft[0];
    if (!pt) return;

    const lat = Number(pt.lat) || 1.1304;
    const lng = Number(pt.lng) || 104.0530;
    const rad = Number(pt.radius) || 120;

    const readout = document.getElementById('prj-map-active-coords-readout');
    if (readout) readout.innerText = `Titik ${activeMapPointIdx + 1}: ${lat.toFixed(6)}, ${lng.toFixed(6)} (${rad}m)`;

    // Reset instance peta jika container DOM telah diganti saat navigasi modul SPA
    if (prjLeafletMap && prjLeafletMap.getContainer() !== mapEl) {
      try { prjLeafletMap.remove(); } catch (e) {}
      prjLeafletMap = null;
      prjLeafletMarker = null;
      prjLeafletCircle = null;
    }

    if (!prjLeafletMap) {
      prjLeafletMap = L.map('prj-leaflet-map').setView([lat, lng], 16);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(prjLeafletMap);

      prjLeafletMarker = L.marker([lat, lng], { draggable: true }).addTo(prjLeafletMap);
      prjLeafletCircle = L.circle([lat, lng], {
        color: '#e11d48',
        fillColor: '#fb7185',
        fillOpacity: 0.22,
        radius: rad
      }).addTo(prjLeafletMap);

      prjLeafletMap.on('click', (e) => {
        updatePointCoordsFromMap(e.latlng.lat, e.latlng.lng);
      });

      prjLeafletMarker.on('dragend', () => {
        const pos = prjLeafletMarker.getLatLng();
        updatePointCoordsFromMap(pos.lat, pos.lng);
      });
    } else {
      prjLeafletMap.invalidateSize();
      prjLeafletMap.setView([lat, lng], prjLeafletMap.getZoom() || 16);
      prjLeafletMarker.setLatLng([lat, lng]);
      prjLeafletCircle.setLatLng([lat, lng]);
      prjLeafletCircle.setRadius(rad);
    }
  }, 120);
}

function updatePointCoordsFromMap(newLat, newLng) {
  if (!modalProjectPointsDraft[activeMapPointIdx]) return;
  modalProjectPointsDraft[activeMapPointIdx].lat = Number(newLat.toFixed(6));
  modalProjectPointsDraft[activeMapPointIdx].lng = Number(newLng.toFixed(6));
  renderModalProjectPointsList();
  initOrUpdateProjectLeafletMap();
}

function renderModalProjectPointsList() {
  const container = document.getElementById('prj-points-editor-list');
  const countBadge = document.getElementById('prj-points-count-badge');
  const pointSel = document.getElementById('prj-map-active-point-select');

  if (countBadge) countBadge.innerText = `${modalProjectPointsDraft.length} Titik`;
  if (pointSel) {
    pointSel.innerHTML = modalProjectPointsDraft.map((pt, i) =>
      `<option value="${i}" ${i === activeMapPointIdx ? 'selected' : ''}>Pin Aktif: Titik ${i + 1} (${pt.label || 'Lokasi'})</option>`
    ).join('');
  }
  if (!container) return;

  container.innerHTML = modalProjectPointsDraft.map((pt, idx) => `
    <div onclick="selectMapActivePoint(${idx})" class="p-3.5 rounded-xl border transition cursor-pointer ${idx === activeMapPointIdx ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-400' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'} space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="px-2.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 font-extrabold text-xs">TITIK ${idx + 1} ${idx === activeMapPointIdx ? '(AKTIF DI PETA)' : ''}</span>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="event.stopPropagation(); captureGPSForProjectPoint(${idx})" class="px-2.5 py-1 rounded-lg bg-office-primary hover:bg-office-primary text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
            <i class="fa-solid fa-location-crosshairs"></i> GPS Saya
          </button>
          ${modalProjectPointsDraft.length > 1 ? `
            <button type="button" onclick="event.stopPropagation(); removeProjectPointRow(${idx})" class="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer">
              <i class="fa-solid fa-trash"></i>
            </button>
          ` : ''}
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Nama / Label Titik</label>
          <input type="text" value="${pt.label}" oninput="modalProjectPointsDraft[${idx}].label = this.value" required class="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm">
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Latitude</label>
          <input type="number" step="any" value="${pt.lat}" oninput="modalProjectPointsDraft[${idx}].lat = parseFloat(this.value); initOrUpdateProjectLeafletMap();" required class="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm font-mono">
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Longitude</label>
          <input type="number" step="any" value="${pt.lng}" oninput="modalProjectPointsDraft[${idx}].lng = parseFloat(this.value); initOrUpdateProjectLeafletMap();" required class="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm font-mono">
        </div>
      </div>
      <div class="flex items-center gap-2.5">
        <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">Radius Geofence (Meter):</label>
        <input type="number" min="10" max="5000" value="${pt.radius}" oninput="modalProjectPointsDraft[${idx}].radius = parseInt(this.value) || 100; initOrUpdateProjectLeafletMap();" required class="w-28 p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs sm:text-sm font-mono font-bold">
      </div>
    </div>
  `).join('');
}

function addProjectPointRow() {
  const nextNum = modalProjectPointsDraft.length + 1;
  const base = modalProjectPointsDraft[modalProjectPointsDraft.length - 1] || { lat: 1.1304, lng: 104.0530, radius: 120 };
  modalProjectPointsDraft.push({
    id: `PT-0${nextNum}`,
    label: `Pos / Titik Lokasi ${nextNum}`,
    lat: Number((base.lat + 0.0007).toFixed(6)),
    lng: Number((base.lng + 0.0007).toFixed(6)),
    radius: base.radius || 120
  });
  activeMapPointIdx = modalProjectPointsDraft.length - 1;
  renderModalProjectPointsList();
  initOrUpdateProjectLeafletMap();
}

function removeProjectPointRow(idx) {
  if (modalProjectPointsDraft.length <= 1) return;
  modalProjectPointsDraft.splice(idx, 1);
  activeMapPointIdx = Math.max(0, activeMapPointIdx - 1);
  renderModalProjectPointsList();
  initOrUpdateProjectLeafletMap();
}

function captureGPSForProjectPoint(idx) {
  if (!navigator.geolocation) {
    AppNotify.toast('GPS Tidak Didukung', 'Perangkat atau browser ini tidak mendukung geolocation.', 'error');
    return;
  }
  AppNotify.toast('Mengambil Koordinat GPS', 'Menentukan posisi akurat perangkat Anda...', 'info');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (!modalProjectPointsDraft[idx]) return;
      activeMapPointIdx = idx;
      modalProjectPointsDraft[idx].lat = Number(pos.coords.latitude.toFixed(6));
      modalProjectPointsDraft[idx].lng = Number(pos.coords.longitude.toFixed(6));
      renderModalProjectPointsList();
      initOrUpdateProjectLeafletMap();
      AppNotify.toast('Koordinat Diperbarui', `Titik ${idx + 1} berhasil diisi dari GPS perangkat.`, 'success');
    },
    () => AppNotify.toast('Gagal Mengambil GPS', 'Pastikan izin lokasi pada browser sudah diaktifkan.', 'error'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function handleSaveProject(e) {
  e.preventDefault();
  const editId = document.getElementById('prj-edit-id').value;
  const siteType = document.getElementById('prj-site-type').value;
  const isOffice = siteType === 'OFFICE' || editId === 'PRJ-OFFICE';
  const name = document.getElementById('prj-name').value.trim();
  const billing = isOffice ? 0 : (parseInt(document.getElementById('prj-billing').value) || 4500000);
  const mgmtFee = isOffice ? '0%' : (document.getElementById('prj-mgmt-fee').value.trim() || '10%');

  const defaultBaseSalary = parseInt(document.getElementById('prj-def-salary').value) || 0;
  const defaultAllowance = parseInt(document.getElementById('prj-def-allowance').value) || 0;
  const latePenaltyMin = parseInt(document.getElementById('prj-def-late').value) || 0;
  const noClockInPenalty = parseInt(document.getElementById('prj-def-noclockin').value) || 0;
  const noClockOutPenalty = parseInt(document.getElementById('prj-def-noclockout').value) || 0;
  const alphaPenaltyDay = parseInt(document.getElementById('prj-def-alpha').value) || 0;
  const syncToWorkers = document.getElementById('prj-sync-rules-to-workers').checked;

  const cleanedPoints = modalProjectPointsDraft.map((pt, idx) => ({
    id: `PT-0${idx + 1}`,
    label: (pt.label || `Titik ${idx + 1}`).trim(),
    lat: Number(pt.lat) || 1.1304,
    lng: Number(pt.lng) || 104.0530,
    radius: Number(pt.radius) || 120
  }));

  let targetPrjId = editId;
  if (editId) {
    const existing = window.DB.projects.find(p => p.id === editId);
    if (existing) {
      Object.assign(existing, {
        name, billing, mgmtFee,
        siteType: isOffice ? 'OFFICE' : 'PROJECT',
        defaultBaseSalary, defaultAllowance,
        latePenaltyMin, noClockInPenalty, noClockOutPenalty, alphaPenaltyDay,
        geofencePoints: cleanedPoints,
        lat: cleanedPoints[0].lat,
        lng: cleanedPoints[0].lng,
        radius: cleanedPoints[0].radius
      });
    }
  } else {
    const clientSitesCount = window.DB.projects.filter(p => p.id !== 'PRJ-OFFICE').length;
    targetPrjId = isOffice ? 'PRJ-OFFICE' : `PRJ-0${clientSitesCount + 1}`;
    window.DB.projects.push({
      id: targetPrjId,
      name,
      lat: cleanedPoints[0].lat,
      lng: cleanedPoints[0].lng,
      radius: cleanedPoints[0].radius,
      billing,
      mgmtFee,
      siteType: isOffice ? 'OFFICE' : 'PROJECT',
      officeStart: isOffice ? '08:00' : '',
      officeEnd: isOffice ? '17:00' : '',
      officeSpare: isOffice ? 2 : 0,
      defaultBaseSalary,
      defaultAllowance,
      latePenaltyMin,
      noClockInPenalty,
      noClockOutPenalty,
      alphaPenaltyDay,
      shifterPeriodStart: '',
      shifterPeriodEnd: '',
      geofencePoints: cleanedPoints
    });
    selectedManajemenProjectId = targetPrjId;
  }

  if (syncToWorkers && targetPrjId) {
    window.DB.users.forEach(u => {
      if (u.projectId === targetPrjId && u.role !== 'OWNER') {
        u.baseSalary = defaultBaseSalary;
        u.allowanceFixed = defaultAllowance;
        u.latePenaltyMin = latePenaltyMin;
        u.noClockInPenalty = noClockInPenalty;
        u.noClockOutPenalty = noClockOutPenalty;
        u.alphaPenaltyDay = alphaPenaltyDay;
      }
    });
  }

  closeManajemenModal('modal-project');
  persistManajemenToServer();
  AppNotify.toast('Site Disimpan', `Konfigurasi '${name}', aturan site, & titik GPS berhasil diperbarui.`, 'success');
}

// ==========================================================================
// 5. CRUD PEKERJA + PEWARISAN STANDAR GAJI & DENDA LEVEL SITE
// ==========================================================================
function renderProjectWorkersTable() {
  const tbody = document.getElementById('project-workers-table-body');
  if (!tbody) return;

  const showAll = document.getElementById('chk-show-all-workers')?.checked;
  const list = showAll
    ? window.DB.users
    : window.DB.users.filter(u => u.projectId === selectedManajemenProjectId);

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="p-6 text-center text-slate-400">Belum ada pekerja ditugaskan di lokasi ini. Klik <b>Tambah Pekerja Baru</b>.</td></tr>`;
    return;
  }

  const officePrj = window.DB.projects.find(p => p.id === 'PRJ-OFFICE' || (p.siteType || '').toUpperCase() === 'OFFICE');
  const officeStart = officePrj?.officeStart || '08:00';
  const officeEnd = officePrj?.officeEnd || '17:00';

  tbody.innerHTML = list.map(w => {
    const isShifter = (w.workType || 'SHIFTER') === 'SHIFTER';
    const isAktif = (w.status || 'AKTIF') === 'AKTIF';
    const scheduleDesc = isShifter
      ? `Sesuai Jadwal Shifter`
      : `Office (${officeStart}-${officeEnd})`;

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-3 font-mono font-bold text-slate-800 dark:text-slate-200">${w.username}</td>
        <td class="p-3">
          <span class="font-bold text-slate-900 dark:text-white">${w.name}</span>
          <span class="block text-xs text-slate-400">Role: ${w.role}</span>
        </td>
        <td class="p-3">
          <span class="font-semibold text-slate-800 dark:text-slate-200">${w.jabatan}</span>
          <span class="block text-xs text-office-accent font-mono">${w.projectId || 'PRJ-OFFICE'}</span>
        </td>
        <td class="p-3"><span class="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-xs">${w.statusPTKP || 'TK/0'}</span></td>
        <td class="p-3 font-mono">
          <span class="font-bold text-slate-800 dark:text-slate-200">Rp ${Number(w.baseSalary || 0).toLocaleString('id-ID')}</span>
          ${Number(w.allowanceFixed) > 0 ? `<span class="block text-xs text-emerald-600 dark:text-emerald-400">+Tunj: Rp ${Number(w.allowanceFixed).toLocaleString('id-ID')}</span>` : ''}
        </td>
        <td class="p-3 text-xs">
          <span class="px-2 py-0.5 rounded text-xs font-extrabold ${isShifter ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' : 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300'}">${w.workType || 'SHIFTER'}</span>
          <span class="block text-slate-600 dark:text-slate-400 mt-1">${scheduleDesc}</span>
        </td>
        <td class="p-3">
          <span class="px-2.5 py-0.5 rounded font-bold text-xs ${isAktif ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'}">${w.status || 'AKTIF'}</span>
        </td>
        <td class="p-3 text-right">
          <button type="button" onclick="openModalEditUser('${w.username}')" class="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-bold transition cursor-pointer">
            <i class="fa-solid fa-pen mr-1"></i> Edit
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function populateUserModalDropdowns(selectedPrj, selectedShf) {
  const prjSel = document.getElementById('usr-project');
  if (prjSel) {
    prjSel.innerHTML = window.DB.projects.map(p =>
      `<option value="${p.id}" ${p.id === selectedPrj ? 'selected' : ''}>${p.id} - ${p.name}</option>`
    ).join('');
  }
  const shfSel = document.getElementById('usr-shift');
  if (shfSel) {
    shfSel.innerHTML = window.DB.shifts.map(s =>
      `<option value="${s.id}" ${s.id === selectedShf ? 'selected' : ''}>${s.name} (${s.start} - ${s.end})</option>`
    ).join('');
  }
}

function applySelectedSiteDefaultsToUserForm(projectId, showToastMsg = false) {
  const prj = window.DB.projects.find(p => p.id === projectId);
  if (!prj) return;
  document.getElementById('usr-salary').value = prj.defaultBaseSalary ?? 3800000;
  document.getElementById('usr-allowance').value = prj.defaultAllowance ?? 0;
  document.getElementById('usr-late-penalty').value = prj.latePenaltyMin ?? 2000;
  document.getElementById('usr-noclockin-penalty').value = prj.noClockInPenalty ?? 50000;
  document.getElementById('usr-noclockout-penalty').value = prj.noClockOutPenalty ?? 50000;
  document.getElementById('usr-alpha-penalty').value = prj.alphaPenaltyDay ?? 150000;

  if ((prj.siteType || '').toUpperCase() === 'OFFICE' || prj.id === 'PRJ-OFFICE') {
    document.getElementById('usr-worktype').value = 'REGULER';
    document.getElementById('usr-offday').value = 'WEEKEND';
  }
  if (showToastMsg) {
    AppNotify.toast('Standar Site Diterapkan', `Gaji & denda mengikuti standar '${prj.name}'.`, 'info');
  }
}

function openModalAddUser() {
  document.getElementById('modal-user-title').innerText = 'Tambah Pekerja / Staff Perusahaan Baru';
  document.getElementById('usr-edit-original-username').value = '';
  document.getElementById('usr-username').value = '';
  document.getElementById('usr-username').disabled = false;
  document.getElementById('usr-password').value = 'pass123';
  document.getElementById('usr-role').value = 'KARYAWAN';
  document.getElementById('usr-nama').value = '';
  document.getElementById('usr-ptkp').value = 'TK/0';
  document.getElementById('usr-jabatan').value = 'Security';
  document.getElementById('usr-worktype').value = 'SHIFTER';
  document.getElementById('usr-offday').value = 'NONE';
  document.getElementById('usr-status').value = 'AKTIF';

  populateUserModalDropdowns(selectedManajemenProjectId, window.DB.shifts[0]?.id || 'SH-01');
  applySelectedSiteDefaultsToUserForm(selectedManajemenProjectId, false);
  document.getElementById('modal-user').classList.remove('hidden');
}

function openModalEditUser(username) {
  const user = window.DB.users.find(u => u.username === username);
  if (!user) return;

  document.getElementById('modal-user-title').innerText = `Edit Data Pekerja (${user.name})`;
  document.getElementById('usr-edit-original-username').value = user.username;
  document.getElementById('usr-username').value = user.username;
  document.getElementById('usr-username').disabled = true;
  document.getElementById('usr-password').value = user.pass || 'pass123';
  document.getElementById('usr-role').value = user.role || 'KARYAWAN';
  document.getElementById('usr-nama').value = user.name;
  document.getElementById('usr-ptkp').value = user.statusPTKP || 'TK/0';
  document.getElementById('usr-jabatan').value = user.jabatan;
  document.getElementById('usr-salary').value = user.baseSalary || 0;
  document.getElementById('usr-allowance').value = user.allowanceFixed || 0;
  document.getElementById('usr-worktype').value = user.workType || 'SHIFTER';
  document.getElementById('usr-offday').value = user.offDayRule || 'NONE';
  document.getElementById('usr-late-penalty').value = user.latePenaltyMin ?? 2000;
  document.getElementById('usr-noclockin-penalty').value = user.noClockInPenalty ?? 50000;
  document.getElementById('usr-noclockout-penalty').value = user.noClockOutPenalty ?? 50000;
  document.getElementById('usr-alpha-penalty').value = user.alphaPenaltyDay ?? 150000;
  document.getElementById('usr-status').value = user.status || 'AKTIF';

  populateUserModalDropdowns(user.projectId || 'PRJ-OFFICE', user.shiftId);
  document.getElementById('modal-user').classList.remove('hidden');
}

function handleSaveUser(e) {
  e.preventDefault();
  const editOrig = document.getElementById('usr-edit-original-username').value;
  const username = document.getElementById('usr-username').value.trim().toLowerCase();
  const pass = document.getElementById('usr-password').value.trim();
  const role = document.getElementById('usr-role').value;
  const name = document.getElementById('usr-nama').value.trim();
  const statusPTKP = document.getElementById('usr-ptkp').value;
  const jabatan = document.getElementById('usr-jabatan').value.trim();
  const projectId = document.getElementById('usr-project').value || 'PRJ-OFFICE';
  const baseSalary = parseInt(document.getElementById('usr-salary').value) || 0;
  const allowanceFixed = parseInt(document.getElementById('usr-allowance').value) || 0;
  const workType = document.getElementById('usr-worktype').value;
  const shiftId = document.getElementById('usr-shift').value;
  const offDayRule = document.getElementById('usr-offday').value;
  const latePenaltyMin = parseInt(document.getElementById('usr-late-penalty').value) || 0;
  const noClockInPenalty = parseInt(document.getElementById('usr-noclockin-penalty').value) || 0;
  const noClockOutPenalty = parseInt(document.getElementById('usr-noclockout-penalty').value) || 0;
  const alphaPenaltyDay = parseInt(document.getElementById('usr-alpha-penalty').value) || 0;
  const status = document.getElementById('usr-status').value;

  if (editOrig) {
    const existing = window.DB.users.find(u => u.username === editOrig);
    if (existing) {
      Object.assign(existing, {
        pass, role, name, statusPTKP, jabatan, projectId, baseSalary, allowanceFixed,
        workType, shiftId, offDayRule, latePenaltyMin, noClockInPenalty,
        noClockOutPenalty, alphaPenaltyDay, status
      });
    }
    AppNotify.toast('Data Pekerja Diperbarui', `Data '${name}' tersimpan di Company_Users perusahaan.`, 'success');
  } else {
    if (window.DB.users.some(u => u.username.toLowerCase() === username)) {
      AppNotify.toast('Username Terpakai', 'Gunakan username lain yang belum dipakai di perusahaan ini.', 'error');
      return;
    }
    window.DB.users.push({
      username, pass, role, name, statusPTKP, jabatan, projectId, baseSalary, allowanceFixed,
      workType, shiftId, offDayRule,
      weeklyRoster: { '1': shiftId, '2': shiftId, '3': shiftId, '4': shiftId, '5': shiftId, '6': shiftId, '0': 'OFF' },
      dailyRoster: {},
      latePenaltyMin, noClockInPenalty, noClockOutPenalty, alphaPenaltyDay,
      leaveQuota: 12, status
    });
    AppNotify.toast('Pekerja Ditambahkan', `Akun '${name}' tersimpan di DB perusahaan dan siap digunakan login.`, 'success');
  }

  if (projectId) selectedManajemenProjectId = projectId;
  closeManajemenModal('modal-user');
  persistManajemenToServer();
}

// ==========================================================================
// 6. ATUR JADWAL PEKERJA (SHIFTER PER TANGGAL KALENDER — KOSONG DEFAULT)
// ==========================================================================
function populateShifterSchedulerSiteDropdown() {
  const sel = document.getElementById('shifter-scheduler-site-select');
  if (!sel) return;

  const currentVal = shifterSchedulerSiteId;
  sel.innerHTML = `<option value="">-- Pilih Site / Kantor Terlebih Dahulu --</option>` +
    window.DB.projects.map(p => {
      const shifterCount = window.DB.users.filter(u => u.projectId === p.id && (u.workType || 'SHIFTER') === 'SHIFTER' && (u.status || 'AKTIF') === 'AKTIF').length;
      return `<option value="${p.id}" ${p.id === currentVal ? 'selected' : ''}>${p.id} - ${p.name} (${shifterCount} Shifter)</option>`;
    }).join('');

  renderShifterLegendBadges();
  renderShifterWorkersSelector();
  renderShifterWeeklyTemplateTable();
  renderShifterDailyScheduleTable();
}

function renderShifterLegendBadges() {
  const wrap = document.getElementById('shifter-legend-badges');
  if (!wrap) return;
  wrap.innerHTML = window.DB.shifts.map(s => `
    <span class="px-2 py-0.5 rounded bg-office-soft text-office-accent font-mono font-bold">
      ${s.name}: ${s.start}-${s.end}
    </span>
  `).join('');
}

function handleShifterSchedulerSiteChange() {
  const sel = document.getElementById('shifter-scheduler-site-select');
  shifterSchedulerSiteId = sel ? sel.value : '';
  selectedShifterUsernames = [];

  const prj = window.DB.projects.find(p => p.id === shifterSchedulerSiteId);
  const startInp = document.getElementById('shifter-period-start');
  const endInp = document.getElementById('shifter-period-end');

  if (prj && startInp && endInp) {
    if (prj.shifterPeriodStart && prj.shifterPeriodEnd) {
      startInp.value = prj.shifterPeriodStart;
      endInp.value = prj.shifterPeriodEnd;
    } else {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const lastDay = new Date(yyyy, now.getMonth() + 1, 0).getDate();
      startInp.value = `${yyyy}-${mm}-01`;
      endInp.value = `${yyyy}-${mm}-${String(lastDay).padStart(2, '0')}`;
    }
  }

  renderShifterWorkersSelector();
  renderShifterWeeklyTemplateTable();
  renderShifterDailyScheduleTable();
}

function renderShifterWorkersSelector() {
  const box = document.getElementById('shifter-workers-selector-box');
  if (!box) return;

  if (!shifterSchedulerSiteId) {
    box.innerHTML = `<span class="text-xs text-slate-400 italic">Silakan pilih Site / Kantor terlebih dahulu untuk menampilkan daftar pekerja Shifter.</span>`;
    return;
  }

  const siteShifters = window.DB.users.filter(
    u => u.projectId === shifterSchedulerSiteId && (u.workType || 'SHIFTER') === 'SHIFTER' && (u.status || 'AKTIF') === 'AKTIF'
  );

  if (siteShifters.length === 0) {
    box.innerHTML = `<span class="text-xs text-rose-500 font-semibold">Tidak ada pekerja aktif bertipe SHIFTER pada site ini. Karyawan tipe REGULER otomatis mengikuti jam kerja Office.</span>`;
    return;
  }

  box.innerHTML = siteShifters.map(w => {
    const checked = selectedShifterUsernames.includes(w.username);
    return `
      <label class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${checked ? 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-950 dark:text-amber-200' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'}">
        <input type="checkbox" value="${w.username}" ${checked ? 'checked' : ''} onchange="toggleSingleShifterWorkerSelection('${w.username}', this.checked)" class="accent-amber-600 w-3.5 h-3.5">
        <span>${w.name} <span class="font-normal text-slate-400">(${w.jabatan})</span></span>
      </label>
    `;
  }).join('');
}

function toggleSingleShifterWorkerSelection(username, isChecked) {
  if (isChecked) {
    if (!selectedShifterUsernames.includes(username)) selectedShifterUsernames.push(username);
  } else {
    selectedShifterUsernames = selectedShifterUsernames.filter(u => u !== username);
  }
  renderShifterWorkersSelector();
  renderShifterWeeklyTemplateTable();
  renderShifterDailyScheduleTable();
}

function toggleAllShifterWorkersSelection(selectAll) {
  if (!shifterSchedulerSiteId) return;
  if (!selectAll) {
    selectedShifterUsernames = [];
  } else {
    selectedShifterUsernames = window.DB.users
      .filter(u => u.projectId === shifterSchedulerSiteId && (u.workType || 'SHIFTER') === 'SHIFTER' && (u.status || 'AKTIF') === 'AKTIF')
      .map(u => u.username);
  }
  renderShifterWorkersSelector();
  renderShifterWeeklyTemplateTable();
  renderShifterDailyScheduleTable();
}

function ensureWorkerRoster(worker) {
  if (!worker.weeklyRoster || Object.keys(worker.weeklyRoster).length === 0) {
    const def = worker.shiftId || (window.DB.shifts[0]?.id || 'SH-01');
    worker.weeklyRoster = { '1': def, '2': def, '3': def, '4': def, '5': def, '6': def, '0': 'OFF' };
  }
  if (!worker.dailyRoster || typeof worker.dailyRoster !== 'object') {
    worker.dailyRoster = {};
  }
  return worker.weeklyRoster;
}

function renderShifterWeeklyTemplateTable() {
  const wrap = document.getElementById('shifter-quick-pattern-wrap');
  const tbody = document.getElementById('shifter-roster-matrix-body');
  if (!wrap || !tbody) return;

  const chosenWorkers = window.DB.users.filter(u => selectedShifterUsernames.includes(u.username));
  if (!shifterSchedulerSiteId || chosenWorkers.length === 0) {
    wrap.classList.add('hidden');
    tbody.innerHTML = '';
    return;
  }

  wrap.classList.remove('hidden');
  tbody.innerHTML = chosenWorkers.map(w => {
    const roster = ensureWorkerRoster(w);
    const cells = ROSTER_DAY_KEYS.map(dayKey => {
      const val = roster[dayKey] || 'OFF';
      const isOff = val === 'OFF';
      const opts = `<option value="OFF" ${isOff ? 'selected' : ''}>OFF / Libur</option>` +
        window.DB.shifts.map(s => `<option value="${s.id}" ${val === s.id ? 'selected' : ''}>${s.name}</option>`).join('');
      return `
        <td class="p-1.5 text-center">
          <select onchange="updateWorkerWeeklyTemplateDay('${w.username}', '${dayKey}', this.value)" class="w-full p-1.5 rounded-lg border text-xs font-bold cursor-pointer ${isOff ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700' : 'bg-office-soft text-office-accent border-office-soft'}">
            ${opts}
          </select>
        </td>
      `;
    }).join('');

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <td class="p-2.5 font-extrabold text-slate-900 dark:text-white">${w.name}</td>
        ${cells}
      </tr>
    `;
  }).join('');
}

function updateWorkerWeeklyTemplateDay(username, dayKey, shiftVal) {
  const worker = window.DB.users.find(u => u.username === username);
  if (!worker) return;
  const roster = ensureWorkerRoster(worker);
  roster[dayKey] = shiftVal;
  renderShifterWeeklyTemplateTable();
}

function generateDateRangeArray(startStr, endStr) {
  if (!startStr || !endStr || endStr < startStr) return [];
  const list = [];
  const cur = new Date(startStr + 'T00:00:00');
  const end = new Date(endStr + 'T00:00:00');
  let guard = 0;
  while (cur <= end && guard < 62) {
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    list.push({
      iso: `${yyyy}-${mm}-${dd}`,
      display: `${dd}/${mm}/${yyyy}`,
      dayIdx: cur.getDay(),
      dayName: INDONESIAN_DAYS[cur.getDay()]
    });
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return list;
}

function applyWeeklyTemplateToDateTable() {
  const startVal = document.getElementById('shifter-period-start')?.value;
  const endVal = document.getElementById('shifter-period-end')?.value;
  const dates = generateDateRangeArray(startVal, endVal);
  if (dates.length === 0) {
    AppNotify.toast('Rentang Tanggal Kosong', 'Isi tanggal mulai dan tanggal akhir terlebih dahulu.', 'warning');
    return;
  }

  const chosenWorkers = window.DB.users.filter(u => selectedShifterUsernames.includes(u.username));
  chosenWorkers.forEach(w => {
    const weekly = ensureWorkerRoster(w);
    dates.forEach(d => {
      w.dailyRoster[d.iso] = weekly[String(d.dayIdx)] || 'OFF';
    });
  });

  renderShifterDailyScheduleTable();
  AppNotify.toast('Pola Diterapkan', `Jadwal tanggal ${startVal} s/d ${endVal} terisi otomatis. Klik Simpan Jadwal Shifter untuk menyimpan.`, 'info');
}

function renderShifterDailyScheduleTable() {
  const thead = document.getElementById('shifter-daily-table-head');
  const tbody = document.getElementById('shifter-daily-table-body');
  if (!thead || !tbody) return;

  const chosenWorkers = window.DB.users.filter(u => selectedShifterUsernames.includes(u.username));
  if (!shifterSchedulerSiteId || chosenWorkers.length === 0) {
    thead.innerHTML = `
      <tr>
        <th class="p-3 min-w-[140px]">Tanggal</th>
        <th class="p-3 min-w-[100px]">Hari</th>
        <th class="p-3">Jadwal Shift Pekerja Terpilih</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td colspan="3" class="p-8 text-center text-slate-400">
          <i class="fa-solid fa-calendar-plus text-2xl mb-2 block text-slate-300"></i>
          Pilih <b>Site / Kantor</b> dan centang <b>Pekerja Shifter</b> di atas untuk mulai menyusun jadwal harian.
        </td>
      </tr>
    `;
    return;
  }

  const startVal = document.getElementById('shifter-period-start')?.value;
  const endVal = document.getElementById('shifter-period-end')?.value;
  const dates = generateDateRangeArray(startVal, endVal);

  thead.innerHTML = `
    <tr>
      <th class="p-3 min-w-[120px]">Tanggal</th>
      <th class="p-3 min-w-[95px]">Hari</th>
      ${chosenWorkers.map(w => `
        <th class="p-3 min-w-[165px]">
          <span class="block text-slate-900 dark:text-white">${w.name}</span>
          <span class="block text-[11px] font-normal text-slate-400">${w.jabatan}</span>
        </th>
      `).join('')}
    </tr>
  `;

  if (dates.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${chosenWorkers.length + 2}" class="p-6 text-center text-slate-400">Tentukan rentang <b>Dari Tanggal</b> dan <b>Sampai Tanggal</b> yang valid.</td></tr>`;
    return;
  }

  tbody.innerHTML = dates.map(d => {
    const isWeekend = d.dayIdx === 0 || d.dayIdx === 6;
    const workerCols = chosenWorkers.map(w => {
      ensureWorkerRoster(w);
      const currentShiftId = w.dailyRoster[d.iso] !== undefined
        ? w.dailyRoster[d.iso]
        : (w.weeklyRoster[String(d.dayIdx)] || 'OFF');
      const isOff = currentShiftId === 'OFF';

      const opts = `<option value="OFF" ${isOff ? 'selected' : ''}>OFF / Libur</option>` +
        window.DB.shifts.map(s => `<option value="${s.id}" ${currentShiftId === s.id ? 'selected' : ''}>${s.name} (${s.start}-${s.end})</option>`).join('');

      return `
        <td class="p-2">
          <select onchange="updateWorkerDailyDateShift('${w.username}', '${d.iso}', this.value)" class="w-full p-2 rounded-lg border text-xs font-bold cursor-pointer ${isOff ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700' : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'}">
            ${opts}
          </select>
        </td>
      `;
    }).join('');

    return `
      <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 ${isWeekend ? 'bg-amber-50/30 dark:bg-amber-950/10' : ''}">
        <td class="p-2.5 font-mono font-bold text-slate-800 dark:text-slate-200">${d.display}</td>
        <td class="p-2.5 text-xs font-bold ${isWeekend ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}">${d.dayName}</td>
        ${workerCols}
      </tr>
    `;
  }).join('');
}

function updateWorkerDailyDateShift(username, isoDate, shiftVal) {
  const worker = window.DB.users.find(u => u.username === username);
  if (!worker) return;
  ensureWorkerRoster(worker);
  worker.dailyRoster[isoDate] = shiftVal;
  renderShifterDailyScheduleTable();
}

function saveShifterDailySchedules() {
  if (!shifterSchedulerSiteId) {
    AppNotify.toast('Site Belum Dipilih', 'Pilih Site / Kantor terlebih dahulu sebelum menyimpan jadwal shifter.', 'warning');
    return;
  }
  const prj = window.DB.projects.find(p => p.id === shifterSchedulerSiteId);
  const startVal = document.getElementById('shifter-period-start')?.value;
  const endVal = document.getElementById('shifter-period-end')?.value;
  const dates = generateDateRangeArray(startVal, endVal);

  if (dates.length === 0) {
    AppNotify.toast('Rentang Tanggal Tidak Valid', 'Pastikan tanggal mulai dan tanggal akhir sudah diisi dengan benar.', 'error');
    return;
  }

  const chosenWorkers = window.DB.users.filter(u => selectedShifterUsernames.includes(u.username));
  if (chosenWorkers.length === 0) {
    AppNotify.toast('Pekerja Belum Dipilih', 'Centang minimal 1 pekerja shifter untuk disimpan jadwalnya.', 'warning');
    return;
  }

  chosenWorkers.forEach(w => {
    ensureWorkerRoster(w);
    dates.forEach(d => {
      if (w.dailyRoster[d.iso] === undefined) {
        w.dailyRoster[d.iso] = w.weeklyRoster[String(d.dayIdx)] || 'OFF';
      }
    });
  });

  if (prj) {
    prj.shifterPeriodStart = startVal;
    prj.shifterPeriodEnd = endVal;
  }

  persistManajemenToServer();
  AppNotify.toast('Jadwal Shifter Disimpan', `Jadwal harian ${chosenWorkers.length} pekerja shifter (${startVal} s/d ${endVal}) tersimpan sebagai patokan presensi.`, 'success');
}

// ==========================================================================
// 7. GENERATOR INVOICE (PER SITE / GLOBAL + LAIN-LAIN + PDF/XLS/DOC)
// ==========================================================================
function renderManajemenInvoicesHistory() {
  const tbody = document.getElementById('manajemen-invoice-history-body');
  if (!tbody) return;

  if (!manajemenInvoicesList || manajemenInvoicesList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-5 text-center text-slate-400">Belum ada riwayat invoice dibuat. Klik <b>Buat Invoice Per Site</b> atau <b>Invoice Global</b>.</td></tr>`;
    return;
  }

  tbody.innerHTML = manajemenInvoicesList.map((inv, idx) => `
    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
      <td class="p-3 font-mono font-bold text-slate-900 dark:text-white">
        ${inv.invoiceNo}
        <span class="block text-xs font-normal text-slate-400">${inv.tanggal}</span>
      </td>
      <td class="p-3">
        <span class="font-bold text-slate-800 dark:text-slate-200">${inv.klienNama}</span>
        <span class="block text-xs text-office-accent">${inv.scopeType === 'GLOBAL' ? 'Global Semua Site' : inv.projectId} (${inv.headcount} Org)</span>
      </td>
      <td class="p-3 text-xs text-slate-600 dark:text-slate-300">${inv.periode}</td>
      <td class="p-3 text-right font-mono font-extrabold text-emerald-700 dark:text-emerald-400">Rp ${Number(inv.grandTotal || 0).toLocaleString('id-ID')}</td>
      <td class="p-3 text-center"><span class="px-2.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-xs font-bold">${inv.status || 'TERBIT'}</span></td>
      <td class="p-3 text-right">
        <div class="inline-flex items-center gap-1">
          <button type="button" onclick="exportSavedInvoiceByIndex(${idx}, 'PDF')" class="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer" title="PDF">PDF</button>
          <button type="button" onclick="exportSavedInvoiceByIndex(${idx}, 'EXCEL')" class="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold cursor-pointer" title="Excel">XLS</button>
          <button type="button" onclick="exportSavedInvoiceByIndex(${idx}, 'WORD')" class="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer" title="Word">DOC</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function openModalInvoiceGenerator(scopeType = 'PER_SITE') {
  const clientSites = window.DB.projects.filter(p => (p.siteType || '').toUpperCase() !== 'OFFICE' && p.id !== 'PRJ-OFFICE');
  const siteSel = document.getElementById('inv-project-id');
  if (siteSel) {
    siteSel.innerHTML = clientSites.map(p =>
      `<option value="${p.id}" ${p.id === selectedManajemenProjectId ? 'selected' : ''}>${p.id} - ${p.name}</option>`
    ).join('');
  }

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const due = new Date(now.getTime() + 14 * 86400000);
  const dueStr = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
  const seq = String((manajemenInvoicesList?.length || 0) + 1).padStart(3, '0');

  document.getElementById('inv-scope-type').value = scopeType;
  document.getElementById('inv-number').value = `INV/${yyyy}/${mm}/${seq}`;
  document.getElementById('inv-date').value = `${yyyy}-${mm}-${dd}`;
  document.getElementById('inv-due-date').value = dueStr;
  document.getElementById('inv-period-label').value = `Periode Bulan ${now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}`;
  document.getElementById('inv-chk-ppn').checked = false;
  document.getElementById('inv-chk-pph23').checked = false;

  invoiceExtraItemsDraft = [];
  renderInvoiceExtraItems();
  handleInvoiceScopeChange();
  document.getElementById('modal-invoice-generator').classList.remove('hidden');
}

function handleInvoiceScopeChange() {
  const scope = document.getElementById('inv-scope-type').value;
  const siteWrap = document.getElementById('inv-site-select-wrap');
  if (siteWrap) siteWrap.classList.toggle('hidden', scope === 'GLOBAL');

  if (scope === 'GLOBAL') {
    document.getElementById('inv-client-name').value = 'Seluruh Klien Project Aktif (Tagihan Konsolidasi)';
  } else {
    const pid = document.getElementById('inv-project-id').value;
    const prj = window.DB.projects.find(p => p.id === pid);
    document.getElementById('inv-client-name').value = prj ? prj.name : '';
  }
  recalculateInvoiceDraft();
}

function addInvoiceExtraItemRow() {
  invoiceExtraItemsDraft.push({ label: 'Tagihan Lembur / Perlengkapan', qty: 1, price: 0 });
  renderInvoiceExtraItems();
  recalculateInvoiceDraft();
}

function removeInvoiceExtraItemRow(idx) {
  invoiceExtraItemsDraft.splice(idx, 1);
  renderInvoiceExtraItems();
  recalculateInvoiceDraft();
}

function renderInvoiceExtraItems() {
  const wrap = document.getElementById('inv-extra-items-list');
  if (!wrap) return;
  if (invoiceExtraItemsDraft.length === 0) {
    wrap.innerHTML = `<p class="text-xs text-slate-400 italic">Belum ada aspek tagihan tambahan. Klik <b>Tambah Aspek Tagihan</b> bila ada lembur, seragam, BPJS, dll.</p>`;
    return;
  }

  wrap.innerHTML = invoiceExtraItemsDraft.map((it, idx) => `
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
      <div class="sm:col-span-6">
        <input type="text" value="${it.label}" oninput="invoiceExtraItemsDraft[${idx}].label = this.value; recalculateInvoiceDraft();" placeholder="Keterangan biaya tambahan" class="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-xs">
      </div>
      <div class="sm:col-span-2">
        <input type="number" min="1" value="${it.qty}" oninput="invoiceExtraItemsDraft[${idx}].qty = parseFloat(this.value) || 0; recalculateInvoiceDraft();" placeholder="Qty" class="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-xs font-mono">
      </div>
      <div class="sm:col-span-3">
        <input type="number" value="${it.price}" oninput="invoiceExtraItemsDraft[${idx}].price = parseFloat(this.value) || 0; recalculateInvoiceDraft();" placeholder="Nominal (Rp)" class="w-full p-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-xs font-mono">
      </div>
      <div class="sm:col-span-1 text-right">
        <button type="button" onclick="removeInvoiceExtraItemRow(${idx})" class="p-2 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"><i class="fa-solid fa-trash"></i></button>
      </div>
    </div>
  `).join('');
}

function recalculateInvoiceDraft() {
  const scope = document.getElementById('inv-scope-type').value;
  const selectedPid = document.getElementById('inv-project-id').value;
  if (scope === 'PER_SITE') {
    const pObj = window.DB.projects.find(p => p.id === selectedPid);
    if (pObj) document.getElementById('inv-client-name').value = pObj.name;
  }

  const clientSites = window.DB.projects.filter(p => (p.siteType || '').toUpperCase() !== 'OFFICE' && p.id !== 'PRJ-OFFICE');
  const targetSites = scope === 'GLOBAL' ? clientSites : clientSites.filter(p => p.id === selectedPid);

  let totalHeadcount = 0;
  let subtotalDasar = 0;
  let mgmtFeeAmt = 0;
  const baseLines = [];

  targetSites.forEach(p => {
    const count = window.DB.users.filter(u => u.projectId === p.id && u.role === 'KARYAWAN' && (u.status || 'AKTIF') === 'AKTIF').length;
    const rate = Number(p.billing) || 0;
    const lineBase = count * rate;
    const lineFee = parseMgmtFeeAmount(p.mgmtFee, lineBase, count);
    totalHeadcount += count;
    subtotalDasar += lineBase;
    mgmtFeeAmt += lineFee;

    baseLines.push({
      desc: `Jasa Tenaga Kerja Outsourcing — ${p.name} (${p.id})`,
      qty: count,
      rate: rate,
      fee: lineFee,
      total: lineBase + lineFee
    });
  });

  const tbody = document.getElementById('inv-base-lines-body');
  if (tbody) {
    tbody.innerHTML = baseLines.length === 0
      ? `<tr><td colspan="5" class="p-4 text-center text-slate-400">Tidak ada site klien aktif terpilih.</td></tr>`
      : baseLines.map(l => `
        <tr>
          <td class="p-2.5 font-semibold">${l.desc}</td>
          <td class="p-2.5 text-center font-mono">${l.qty}</td>
          <td class="p-2.5 text-right font-mono">Rp ${l.rate.toLocaleString('id-ID')}</td>
          <td class="p-2.5 text-right font-mono text-amber-600">Rp ${l.fee.toLocaleString('id-ID')}</td>
          <td class="p-2.5 text-right font-mono font-bold">Rp ${l.total.toLocaleString('id-ID')}</td>
        </tr>
      `).join('');
  }

  let lainLainAmt = 0;
  const extraLines = invoiceExtraItemsDraft.map(it => {
    const sub = (Number(it.qty) || 0) * (Number(it.price) || 0);
    lainLainAmt += sub;
    return { desc: it.label || 'Biaya Tambahan', qty: Number(it.qty) || 0, rate: Number(it.price) || 0, fee: 0, total: sub };
  });

  const usePPN = document.getElementById('inv-chk-ppn').checked;
  const usePPh23 = document.getElementById('inv-chk-pph23').checked;
  const ppnAmt = usePPN ? Math.round((mgmtFeeAmt + lainLainAmt) * 0.11) : 0;
  const pph23Amt = usePPh23 ? Math.round(mgmtFeeAmt * 0.02) : 0;
  const grandTotal = subtotalDasar + mgmtFeeAmt + lainLainAmt + ppnAmt - pph23Amt;

  document.getElementById('inv-sum-base').innerText = `Rp ${subtotalDasar.toLocaleString('id-ID')}`;
  document.getElementById('inv-sum-fee').innerText = `Rp ${mgmtFeeAmt.toLocaleString('id-ID')}`;
  document.getElementById('inv-sum-extra').innerText = `Rp ${lainLainAmt.toLocaleString('id-ID')}`;
  document.getElementById('inv-sum-ppn').innerText = `Rp ${ppnAmt.toLocaleString('id-ID')}`;
  document.getElementById('inv-sum-pph23').innerText = `- Rp ${pph23Amt.toLocaleString('id-ID')}`;
  document.getElementById('inv-sum-grand').innerText = `Rp ${grandTotal.toLocaleString('id-ID')}`;

  currentComputedInvoiceObj = {
    invoiceNo: document.getElementById('inv-number').value.trim(),
    tanggal: document.getElementById('inv-date').value,
    jatuhTempo: document.getElementById('inv-due-date').value,
    scopeType: scope,
    projectId: scope === 'GLOBAL' ? 'GLOBAL' : selectedPid,
    klienNama: document.getElementById('inv-client-name').value.trim(),
    periode: document.getElementById('inv-period-label').value.trim(),
    headcount: totalHeadcount,
    subtotalDasar,
    mgmtFeeAmt,
    lainLainAmt,
    ppnAmt,
    pph23Amt,
    grandTotal,
    items: [...baseLines, ...extraLines],
    status: 'TERBIT',
    createdBy: window.DB.currentUser?.name || 'ADMIN'
  };
}

function saveCurrentInvoiceToDatabase() {
  recalculateInvoiceDraft();
  if (!currentComputedInvoiceObj) return;

  const compId = window.DB.companyId;
  if (typeof AppCore === 'undefined' || !AppCore.isGAS || !compId || compId === 'DEMO-SANDBOX' || compId === 'PREVIEW-01') {
    manajemenInvoicesList.unshift(currentComputedInvoiceObj);
    renderManajemenInvoicesHistory();
    closeManajemenModal('modal-invoice-generator');
    AppNotify.toast('Invoice Tersimpan (Preview)', `Invoice ${currentComputedInvoiceObj.invoiceNo} dicatat pada sesi lokal.`, 'success');
    return;
  }

  const btn = document.getElementById('btn-save-invoice-db');
  btn.disabled = true;
  btn.innerText = 'Menyimpan...';

  google.script.run
    .withSuccessHandler((res) => {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan ke Database Keuangan';
      if (res && res.success) {
        manajemenInvoicesList = res.invoices || manajemenInvoicesList;
        renderManajemenInvoicesHistory();
        closeManajemenModal('modal-invoice-generator');
        AppNotify.toast('Invoice Disimpan', `Invoice ${currentComputedInvoiceObj.invoiceNo} masuk ke Client_Invoices.`, 'success');
      } else {
        AppNotify.toast('Gagal Menyimpan Invoice', res?.message || 'Terjadi kesalahan server.', 'error');
      }
    })
    .withFailureHandler((err) => {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan ke Database Keuangan';
      AppNotify.toast('Error Server', String(err), 'error');
    })
    .saveManajemenInvoice(compId, currentComputedInvoiceObj);
}

function buildInvoicePrintableHtml(inv) {
  const agencyName = window.DB.companyName || 'PT Agensi Outsourcing Indonesia';
  const rowsHtml = (inv.items || []).map((it, i) => `
    <tr>
      <td style="border:1px solid #cbd5e1;padding:8px;text-align:center;">${i + 1}</td>
      <td style="border:1px solid #cbd5e1;padding:8px;">${it.desc}</td>
      <td style="border:1px solid #cbd5e1;padding:8px;text-align:center;">${it.qty}</td>
      <td style="border:1px solid #cbd5e1;padding:8px;text-align:right;">Rp ${Number(it.rate || 0).toLocaleString('id-ID')}</td>
      <td style="border:1px solid #cbd5e1;padding:8px;text-align:right;">Rp ${Number(it.fee || 0).toLocaleString('id-ID')}</td>
      <td style="border:1px solid #cbd5e1;padding:8px;text-align:right;font-weight:bold;">Rp ${Number(it.total || 0).toLocaleString('id-ID')}</td>
    </tr>
  `).join('');

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Invoice ${inv.invoiceNo}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #0f172a; padding: 28px; font-size: 13px; }
        .header { display: flex; justify-content: space-between; border-bottom: 3px solid #1d4ed8; padding-bottom: 14px; margin-bottom: 20px; }
        .title { font-size: 24px; font-weight: 800; color: #1d4ed8; margin: 0; }
        table { width: 100%; border-collapse: collapse; margin-top: 14px; }
        th { background: #1e293b; color: #ffffff; padding: 9px; border: 1px solid #1e293b; font-size: 12px; }
        .summary-box { width: 340px; margin-left: auto; margin-top: 18px; border: 1px solid #cbd5e1; padding: 12px; background: #f8fafc; }
        .summary-row { display: flex; justify-content: space-between; padding: 4px 0; }
        .grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 8px; font-size: 15px; font-weight: 800; color: #047857; }
        @media print { body { padding: 0; } }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <h1 class="title">INVOICE TAGIHAN</h1>
          <p style="margin:4px 0 0;font-weight:bold;font-size:15px;">${agencyName}</p>
          <p style="margin:2px 0 0;color:#475569;">Divisi Billing &amp; Penagihan Layanan Outsourcing</p>
        </div>
        <div style="text-align:right;">
          <p style="margin:0;"><b>No. Invoice:</b> ${inv.invoiceNo}</p>
          <p style="margin:4px 0;"><b>Tanggal Terbit:</b> ${inv.tanggal}</p>
          <p style="margin:0;"><b>Jatuh Tempo:</b> ${inv.jatuhTempo}</p>
        </div>
      </div>
      <div style="margin-bottom:14px;">
        <p style="margin:0;color:#64748b;font-size:11px;text-transform:uppercase;font-weight:bold;">Kepada Yth:</p>
        <p style="margin:3px 0;font-size:16px;font-weight:bold;">${inv.klienNama}</p>
        <p style="margin:2px 0;color:#334155;"><b>Periode Tagihan:</b> ${inv.periode}</p>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:40px;">No</th>
            <th>Deskripsi Layanan / Item Tagihan</th>
            <th style="width:70px;">Qty</th>
            <th style="width:130px;">Harga Satuan</th>
            <th style="width:120px;">Mgmt Fee</th>
            <th style="width:140px;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="summary-box">
        <div class="summary-row"><span>Subtotal Tenaga Kerja:</span><b>Rp ${Number(inv.subtotalDasar || 0).toLocaleString('id-ID')}</b></div>
        <div class="summary-row"><span>Management Fee:</span><b>Rp ${Number(inv.mgmtFeeAmt || 0).toLocaleString('id-ID')}</b></div>
        <div class="summary-row"><span>Aspek Tagihan Lain-Lain:</span><b>Rp ${Number(inv.lainLainAmt || 0).toLocaleString('id-ID')}</b></div>
        <div class="summary-row"><span>PPN (11%):</span><b>Rp ${Number(inv.ppnAmt || 0).toLocaleString('id-ID')}</b></div>
        <div class="summary-row"><span>Potongan PPh 23 (2%):</span><b>- Rp ${Number(inv.pph23Amt || 0).toLocaleString('id-ID')}</b></div>
        <div class="summary-row grand"><span>GRAND TOTAL:</span><span>Rp ${Number(inv.grandTotal || 0).toLocaleString('id-ID')}</span></div>
      </div>
      <div style="margin-top:42px;display:flex;justify-content:space-between;">
        <div style="color:#64748b;font-size:11px;max-width:360px;">
          Pembayaran mohon ditransfer ke rekening resmi <b>${agencyName}</b> dengan mencantumkan nomor invoice <b>${inv.invoiceNo}</b>.
        </div>
        <div style="text-align:center;width:220px;">
          <p style="margin:0;">Hormat Kami,</p>
          <p style="margin:56px 0 0;font-weight:bold;border-top:1px solid #0f172a;padding-top:4px;">${inv.createdBy || 'Finance &amp; Billing'}</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

function triggerDownloadBlob(htmlContent, filename, mimeType) {
  const blob = new Blob(['\ufeff', htmlContent], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

function runInvoiceExport(inv, format) {
  if (!inv) return;
  const safeNo = String(inv.invoiceNo || 'INVOICE').replace(/[^a-zA-Z0-9_-]/g, '_');
  const htmlDoc = buildInvoicePrintableHtml(inv);

  if (format === 'PDF') {
    const win = window.open('', '_blank', 'width=900,height=750');
    if (!win) {
      AppNotify.toast('Pop-up Diblokir', 'Izinkan pop-up pada browser untuk mencetak/simpan PDF A4.', 'warning');
      return;
    }
    win.document.open();
    win.document.write(htmlDoc);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 350);
  } else if (format === 'EXCEL') {
    triggerDownloadBlob(htmlDoc, `${safeNo}.xls`, 'application/vnd.ms-excel;charset=utf-8');
    AppNotify.toast('Export Excel Berhasil', `File ${safeNo}.xls telah diunduh.`, 'success');
  } else if (format === 'WORD') {
    triggerDownloadBlob(htmlDoc, `${safeNo}.doc`, 'application/msword;charset=utf-8');
    AppNotify.toast('Export Word Berhasil', `File ${safeNo}.doc telah diunduh.`, 'success');
  }
}

function exportCurrentInvoiceDraft(format) {
  recalculateInvoiceDraft();
  runInvoiceExport(currentComputedInvoiceObj, format);
}

function exportSavedInvoiceByIndex(idx, format) {
  const inv = manajemenInvoicesList[idx];
  if (inv) runInvoiceExport(inv, format);
}
