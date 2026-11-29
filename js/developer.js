/* ============================================================================
   NAMA FILE: js/developer.js (LOGIKA KONSOL SUPER ADMIN: DUMMY & MONITOR)
   ============================================================================ */

(function() {
  var devCompaniesList = [];

  function isBackendReady() {
    return (typeof AppCore !== 'undefined' && AppCore.isGAS) ||
           (typeof google !== 'undefined' && google.script && google.script.run);
  }

  function devEsc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  window.initDeveloperConsole = function() {
    if (window.DB && window.DB.links && window.DB.links.sysFolderUrl) {
      var sysLink = document.getElementById('dev-link-sys-folder');
      if (sysLink) sysLink.href = window.DB.links.sysFolderUrl;
    }

    if (!isBackendReady()) {
      devCompaniesList = [{
        companyId: 'CMP-001',
        companyName: 'PT Batam Karya Utama [DUMMY]',
        ownerUsername: 'demo01',
        ownerName: 'Andi Ramadhan [DUMMY]',
        folderUrl: '#',
        dbManajemenUrl: '#',
        schemaVersion: 'v14.7_TALENT_POOL_STORAGE',
        createdAt: '2026-11-21 10:00:00',
        expiredAt: '2026-12-21',
        isExpired: false,
        lastLoginAt: 'Belum Pernah Login',
        lastLoginUser: '-',
        totalUsers: 62,
        totalProjects: 4,
        totalCandidates: 8,
        storageUsedMB: 0.8,
        storageLimitMB: 100,
        storagePercent: 0.8,
        storageIsFull: false
      }];
      window.renderDeveloperCompaniesTable();
      return;
    }

    if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('saving');
    google.script.run
      .withSuccessHandler(function(res) {
        if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('synced');
        if (res && res.success) {
          devCompaniesList = res.companies || [];
          window.renderDeveloperCompaniesTable();
        } else {
          AppNotify.toast('Gagal Memuat', (res && res.message) || 'Tidak dapat mengambil data perusahaan.', 'error');
        }
      })
      .withFailureHandler(function(err) {
        if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('sandbox');
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .getDeveloperCompaniesSummary();
  };

  window.renderDeveloperCompaniesTable = function() {
    var tbody = document.getElementById('dev-companies-table-body');
    if (!tbody) return;

    var totalCompanies = devCompaniesList.length;
    var totalUsers = devCompaniesList.reduce(function(acc, c) {
      return acc + (Number(c.totalUsers) || 0);
    }, 0);
    var expiredCount = devCompaniesList.filter(function(c) {
      return c.isExpired;
    }).length;

    document.getElementById('dev-kpi-total-companies').innerText = totalCompanies + ' Perusahaan';
    document.getElementById('dev-kpi-total-users').innerText = totalUsers + ' Akun';
    document.getElementById('dev-kpi-expired-count').innerText = expiredCount + ' Perusahaan';

    if (totalCompanies === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-6 text-center text-slate-400">Belum ada perusahaan klien yang terdaftar di sistem. Klik <b>Buat Akun Dummy Simulasi</b> untuk menguji aplikasi.</td></tr>';
      return;
    }

    tbody.innerHTML = devCompaniesList.map(function(c) {
      var safeId = devEsc(c.companyId);
      var safeName = devEsc(c.companyName);
      var safeOwner = devEsc(c.ownerName);
      var safeUser = devEsc(c.ownerUsername);
      var safeExp = devEsc(c.expiredAt);

      var isDummy = String(c.companyName || '').toUpperCase().indexOf('DUMMY') !== -1;
      var dummyBadge = isDummy
        ? '<span class="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-extrabold">SIMULASI</span>'
        : '';

      var expBadge = c.isExpired
        ? '<span class="px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-mono font-bold text-xs">EXPIRED (' + safeExp + ')</span>'
        : '<span class="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-xs">' + safeExp + '</span>';

      var pct = Math.min(100, Number(c.storagePercent) || 0);
      var barColor = c.storageIsFull || pct >= 90 ? 'bg-rose-600' : (pct >= 70 ? 'bg-amber-500' : 'bg-indigo-600');

      return [
        '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">',
          '<td class="p-3.5">',
            '<div class="flex flex-wrap items-center gap-1.5">',
              '<span class="px-2 py-0.5 rounded bg-office-soft text-office-accent font-mono text-xs font-bold">' + safeId + '</span>',
              dummyBadge,
              '<span class="font-extrabold text-slate-900 dark:text-white">' + safeName + '</span>',
            '</div>',
            '<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Owner: <b>' + safeOwner + '</b> (<span class="font-mono">' + safeUser + '</span>)</p>',
            '<div class="flex items-center gap-2 mt-1.5">',
              '<a href="' + devEsc(c.folderUrl) + '" target="_blank" class="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline">',
                '<i class="fa-brands fa-google-drive mr-1"></i>Folder Drive',
              '</a>',
              '<span class="text-slate-300">•</span>',
              '<a href="' + devEsc(c.dbManajemenUrl) + '" target="_blank" class="text-xs font-bold text-office-accent hover:underline">',
                '<i class="fa-solid fa-table mr-1"></i>DB Master',
              '</a>',
            '</div>',
          '</td>',
          '<td class="p-3.5 text-xs">',
            '<span class="block font-bold text-slate-800 dark:text-slate-200"><i class="fa-solid fa-users mr-1 text-office-accent"></i>' + (Number(c.totalUsers) || 0) + ' User Aktif</span>',
            '<span class="block text-slate-500 dark:text-slate-400 mt-1"><i class="fa-solid fa-building-flag mr-1 text-emerald-500"></i>' + (Number(c.totalProjects) || 0) + ' Project Site</span>',
            '<span class="block text-indigo-600 dark:text-indigo-400 font-semibold mt-1"><i class="fa-solid fa-user-tie mr-1"></i>' + (Number(c.totalCandidates) || 0) + ' Kandidat Talent Pool</span>',
          '</td>',
          '<td class="p-3.5 text-xs min-w-[190px]">',
            '<div class="flex items-center justify-between font-mono font-bold text-slate-800 dark:text-slate-200">',
              '<span>' + devEsc(c.storageUsedMB) + ' / ' + devEsc(c.storageLimitMB) + ' MB</span>',
              '<span class="' + (c.storageIsFull ? 'text-rose-600' : 'text-indigo-600') + '">' + pct + '%</span>',
            '</div>',
            '<div class="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mt-1.5">',
              '<div class="h-full dev-storage-bar-fill ' + barColor + '" style="width:' + pct + '%"></div>',
            '</div>',
            '<button type="button" onclick="openDevStorageModal(\'' + safeId + '\')" class="mt-2 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-bold cursor-pointer">',
              '<i class="fa-solid fa-hard-drive mr-1"></i> Atur Kuota Storage',
            '</button>',
          '</td>',
          '<td class="p-3.5 text-xs">',
            '<span class="font-mono font-bold text-slate-800 dark:text-slate-200 block">' + devEsc(c.lastLoginAt) + '</span>',
            '<span class="text-slate-500 dark:text-slate-400 block mb-1.5">' + devEsc(c.lastLoginUser) + '</span>',
            expBadge,
            '<button type="button" onclick="openDevExpiryModal(\'' + safeId + '\')" class="mt-1.5 block px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer">',
              '<i class="fa-solid fa-calendar-plus mr-1"></i> Atur Masa Aktif',
            '</button>',
          '</td>',
          '<td class="p-3.5 text-right">',
            '<div class="flex flex-col items-end gap-1.5">',
              '<button type="button" onclick="confirmDevResetCompany(\'' + safeId + '\')" class="px-3 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer">',
                '<i class="fa-solid fa-broom"></i> Reset Bersih Data',
              '</button>',
              '<button type="button" onclick="confirmDevDeleteCompany(\'' + safeId + '\')" class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">',
                '<i class="fa-solid fa-trash-can"></i> Hapus Permanen Folder',
              '</button>',
            '</div>',
          '</td>',
        '</tr>'
      ].join('');
    }).join('');
  };

  window.openDevCreateDummyModal = function() {
    var randNum = Math.floor(10 + Math.random() * 89);
    document.getElementById('dev-dmy-comp-name').value = 'PT Simulasi Karya ' + randNum + ' [DUMMY]';
    document.getElementById('dev-dmy-owner-name').value = 'Owner Simulasi ' + randNum;
    document.getElementById('dev-dmy-username').value = 'demo' + randNum;
    document.getElementById('dev-dmy-password').value = 'demo' + randNum;
    document.getElementById('dev-dmy-days').value = 30;
    window.updateDummyUsernamePreview();
    document.getElementById('modal-dev-dummy').classList.remove('hidden');
  };

  window.updateDummyUsernamePreview = function() {
    var raw = String(document.getElementById('dev-dmy-username').value || 'demo01')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    var p = devEsc(raw.slice(0, 10) || 'sim');
    var box = document.getElementById('dev-dmy-preview-box');
    if (!box) return;
    box.innerHTML = [
      '<span>• HRD: <b>' + p + '_hrd</b></span>',
      '<span>• Finance: <b>' + p + '_fin</b></span>',
      '<span>• Karyawan Site 1: <b>' + p + '_s1_01..</b></span>',
      '<span>• Karyawan Site 2: <b>' + p + '_s2_..</b></span>',
      '<span>• Karyawan Site 3: <b>' + p + '_s3_..</b></span>',
      '<span>• Karyawan Site 4: <b>' + p + '_s4_..</b></span>'
    ].join('');
  };

  window.handleDevCreateDummy = function(e) {
    e.preventDefault();
    var companyName = document.getElementById('dev-dmy-comp-name').value.trim();
    var ownerName = document.getElementById('dev-dmy-owner-name').value.trim();
    var ownerUsername = document.getElementById('dev-dmy-username').value.trim();
    var ownerPassword = document.getElementById('dev-dmy-password').value.trim();
    var activeDays = Number(document.getElementById('dev-dmy-days').value) || 30;

    var btn = document.getElementById('btn-submit-dev-dummy');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengisi 4 Site & Data Jan–Nov 2026...';

    if (!isBackendReady()) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Generate Simulasi Sekarang';
      document.getElementById('modal-dev-dummy').classList.add('hidden');
      AppNotify.toast('Mode Preview', 'Simulasi dummy siap digunakan pada Google Apps Script.', 'info');
      return;
    }

    if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('saving');
    google.script.run
      .withSuccessHandler(function(res) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Generate Simulasi Sekarang';
        if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('synced');

        if (res && res.success) {
          document.getElementById('modal-dev-dummy').classList.add('hidden');
          AppNotify.toast('Akun Dummy Lengkap Siap!', res.message, 'success');
          window.initDeveloperConsole();
        } else {
          AppNotify.toast('Gagal Membuat Dummy', (res && res.message) || 'Terjadi kendala saat membuat data dummy.', 'error');
        }
      })
      .withFailureHandler(function(err) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Generate Simulasi Sekarang';
        if (typeof AppCore !== 'undefined') AppCore.setSyncIndicator('sandbox');
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .createDummyCompanySimulation({
        companyName: companyName,
        ownerName: ownerName,
        ownerUsername: ownerUsername,
        ownerPassword: ownerPassword,
        activeDays: activeDays
      });
  };

  window.openDevExpiryModal = function(companyId) {
    var comp = devCompaniesList.find(function(c) { return c.companyId === companyId; });
    if (!comp) return;
    document.getElementById('dev-exp-company-id').value = comp.companyId;
    document.getElementById('dev-exp-company-name').innerText = comp.companyId + ' — ' + comp.companyName;
    document.getElementById('dev-exp-date-input').value = /^\d{4}-\d{2}-\d{2}$/.test(comp.expiredAt)
      ? comp.expiredAt
      : new Date().toISOString().slice(0, 10);
    document.getElementById('modal-dev-expiry').classList.remove('hidden');
  };

  window.addDevExpiryDays = function(days) {
    var inp = document.getElementById('dev-exp-date-input');
    var base = inp.value ? new Date(inp.value) : new Date();
    base.setDate(base.getDate() + days);
    inp.value = base.toISOString().slice(0, 10);
  };

  window.handleDevSaveExpiry = function(e) {
    e.preventDefault();
    var companyId = document.getElementById('dev-exp-company-id').value;
    var newDate = document.getElementById('dev-exp-date-input').value;
    document.getElementById('modal-dev-expiry').classList.add('hidden');

    if (!isBackendReady()) return;
    AppNotify.toast('Menyimpan Masa Aktif', 'Memperbarui tanggal kadaluarsa perusahaan...', 'info');
    google.script.run
      .withSuccessHandler(function(res) {
        if (res && res.success) {
          AppNotify.toast('Masa Aktif Diperbarui', res.message, 'success');
          window.initDeveloperConsole();
        } else {
          AppNotify.toast('Gagal', (res && res.message) || 'Tidak dapat menyimpan masa aktif.', 'error');
        }
      })
      .withFailureHandler(function(err) { AppNotify.toast('Error', String(err), 'error'); })
      .updateCompanyExpiryDate(companyId, newDate);
  };

  window.openDevStorageModal = function(companyId) {
    var comp = devCompaniesList.find(function(c) { return c.companyId === companyId; });
    if (!comp) return;
    document.getElementById('dev-str-company-id').value = comp.companyId;
    document.getElementById('dev-str-company-name').innerText = comp.companyId + ' — ' + comp.companyName;
    document.getElementById('dev-str-current-usage').innerText =
      'Terpakai saat ini: ' + comp.storageUsedMB + ' MB dari ' + comp.storageLimitMB + ' MB (' + comp.storagePercent + '%)';
    document.getElementById('dev-str-limit-input').value = comp.storageLimitMB || 100;
    document.getElementById('modal-dev-storage').classList.remove('hidden');
  };

  window.setDevStoragePreset = function(mb) {
    document.getElementById('dev-str-limit-input').value = mb;
  };

  window.handleDevSaveStorage = function(e) {
    e.preventDefault();
    var companyId = document.getElementById('dev-str-company-id').value;
    var limitMB = Number(document.getElementById('dev-str-limit-input').value) || 100;
    document.getElementById('modal-dev-storage').classList.add('hidden');

    if (!isBackendReady()) return;
    AppNotify.toast('Menyimpan Kuota Storage', 'Memperbarui batas penyimpanan perusahaan...', 'info');
    google.script.run
      .withSuccessHandler(function(res) {
        if (res && res.success) {
          AppNotify.toast('Kuota Storage Diperbarui', res.message, 'success');
          window.initDeveloperConsole();
        } else {
          AppNotify.toast('Gagal', (res && res.message) || 'Tidak dapat memperbarui kapasitas penyimpanan.', 'error');
        }
      })
      .withFailureHandler(function(err) { AppNotify.toast('Error', String(err), 'error'); })
      .updateCompanyStorageLimit(companyId, limitMB);
  };

  window.confirmDevResetCompany = function(companyId) {
    var comp = devCompaniesList.find(function(c) { return c.companyId === companyId; });
    if (!comp) return;

    AppNotify.confirm({
      title: 'Reset Bersih Data "' + comp.companyName + '"?',
      message: 'Seluruh data project, roster, karyawan non-Owner, talent pool, log absensi, cuti, dan keuangan perusahaan ini akan dikosongkan ke kondisi awal. Folder Drive & akun login Owner tetap utuh.',
      confirmText: 'Ya, Reset Bersih Data',
      danger: true,
      onConfirm: function() {
        if (!isBackendReady()) return;
        AppNotify.toast('Mereset Database', 'Membersihkan data operasional ' + comp.companyName + '...', 'info');
        google.script.run
          .withSuccessHandler(function(res) {
            if (res && res.success) {
              AppNotify.toast('Reset Berhasil', res.message, 'success');
              window.initDeveloperConsole();
            } else {
              AppNotify.toast('Reset Gagal', (res && res.message) || 'Terjadi kendala saat reset.', 'error');
            }
          })
          .withFailureHandler(function(err) { AppNotify.toast('Error', String(err), 'error'); })
          .resetCompanyDatabaseClean(companyId);
      }
    });
  };

  window.confirmDevDeleteCompany = function(companyId) {
    var comp = devCompaniesList.find(function(c) { return c.companyId === companyId; });
    if (!comp) return;

    AppNotify.confirm({
      title: 'Hapus Permanen "' + comp.companyName + '"?',
      message: 'PERINGATAN KERAS: Seluruh Folder Perusahaan beserta 4 File Database di Google Drive dan akun Owner di pusat akan dihapus utuh tanpa tersisa!',
      confirmText: 'Ya, Hapus Permanen Utuh',
      danger: true,
      onConfirm: function() {
        if (!isBackendReady()) return;
        AppNotify.toast('Menghapus Perusahaan', 'Menghapus folder Drive & registry ' + comp.companyName + '...', 'warning');
        google.script.run
          .withSuccessHandler(function(res) {
            if (res && res.success) {
              AppNotify.toast('Perusahaan Dihapus', res.message, 'success');
              window.initDeveloperConsole();
            } else {
              AppNotify.toast('Gagal Menghapus', (res && res.message) || 'Terjadi kendala saat menghapus.', 'error');
            }
          })
          .withFailureHandler(function(err) { AppNotify.toast('Error', String(err), 'error'); })
          .deleteCompanyPermanently(companyId);
      }
    });
  };
})();
