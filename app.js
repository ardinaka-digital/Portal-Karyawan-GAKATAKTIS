// ============================================================================
// KONFIGURASI ENDPOINT GOOGLE APPS SCRIPT (ISI DENGAN URL /exec MILIKMU)
// ============================================================================
const GAS_WEBAPP_URL = "TEMPEL_URL_EXEC_APPS_SCRIPT_KAMU_DI_SINI";
const MANAGEMENT_PORTAL_URL = "TEMPEL_URL_EXEC_APPS_SCRIPT_KAMU_DI_SINI";

// ============================================================================
// API BRIDGE: JEMBATAN GITHUB PAGES / APK KE GOOGLE APPS SCRIPT (doPost)
// ============================================================================
(function () {
  if (typeof window.google !== 'undefined' && window.google.script && window.google.script.run) {
    return;
  }
  window.google = window.google || {};
  window.google.script = window.google.script || {};

  function createRunner(successHandler, failureHandler) {
    return new Proxy({}, {
      get: function (_, prop) {
        if (prop === 'withSuccessHandler') {
          return function (fn) { return createRunner(fn, failureHandler); };
        }
        if (prop === 'withFailureHandler') {
          return function (fn) { return createRunner(successHandler, fn); };
        }
        return function (...args) {
          if (!GAS_WEBAPP_URL || GAS_WEBAPP_URL.includes("TEMPEL_URL")) {
            const msg = "Konfigurasi GAS_WEBAPP_URL belum diisi pada app.js.";
            if (typeof failureHandler === 'function') failureHandler(msg);
            return;
          }
          fetch(GAS_WEBAPP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: String(prop),
              args: args
            })
          })
            .then(async (res) => {
              const text = await res.text();
              let json;
              try {
                json = JSON.parse(text);
              } catch (e) {
                throw new Error("Respon server bukan JSON valid. Pastikan doPost(e) sudah di-deploy New Version.");
              }
              if (json && json.error) {
                throw new Error(json.error);
              }
              if (typeof successHandler === 'function') {
                successHandler(json && json.result !== undefined ? json.result : json);
              }
            })
            .catch((err) => {
              if (typeof failureHandler === 'function') {
                failureHandler(err.message || String(err));
              } else {
                console.error("GAS Bridge Error [" + String(prop) + "]:", err);
              }
            });
        };
      }
    });
  }

  Object.defineProperty(window.google.script, 'run', {
    get: function () { return createRunner(null, null); }
  });
})();

// ============================================================================
// CORE STATE & UTILITIES
// ============================================================================
const SESSION_STORAGE_KEY = 'GAKA_EMP_PORTAL_SESSION_V14_7';
const UI_PREF_STORAGE_KEY = 'MYCOMPANY_UI_PREFS_V14_7';
const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

window.DB = {
  isInitialized: false,
  companyId: '',
  companyName: '',
  expiredAt: '',
  isExpired: false,
  links: null,
  currentUser: null,
  shifts: [],
  projects: [],
  users: []
};

function openManagementPortal(e) {
  if (e) e.preventDefault();
  if (!MANAGEMENT_PORTAL_URL || MANAGEMENT_PORTAL_URL.includes("TEMPEL_URL")) {
    AppNotify.toast('Link Belum Diatur', 'URL Portal Manajemen (/exec) belum diisi.', 'warning');
    return;
  }
  window.open(MANAGEMENT_PORTAL_URL, '_blank', 'noopener,noreferrer');
}

const AppNotify = {
  toast(titleOrMsg, detailOrType = 'info', maybeType = null) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    let title = 'Informasi Sistem';
    let message = titleOrMsg;
    let type = detailOrType;

    if (maybeType !== null) {
      title = titleOrMsg;
      message = detailOrType;
      type = maybeType;
    } else {
      const defaultTitles = {
        success: 'Berhasil',
        error: 'Perhatian / Gagal',
        warning: 'Peringatan Sesi',
        info: 'Informasi'
      };
      title = defaultTitles[type] || 'Informasi';
    }

    const styles = {
      success: { wrap: 'bg-white dark:bg-slate-900 border-emerald-500 text-slate-800 dark:text-slate-100', iconBox: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400', icon: 'fa-circle-check' },
      error: { wrap: 'bg-white dark:bg-slate-900 border-rose-500 text-slate-800 dark:text-slate-100', iconBox: 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400', icon: 'fa-circle-exclamation' },
      warning: { wrap: 'bg-white dark:bg-slate-900 border-amber-500 text-slate-800 dark:text-slate-100', iconBox: 'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400', icon: 'fa-triangle-exclamation' },
      info: { wrap: 'bg-white dark:bg-slate-900 border-blue-500 text-slate-800 dark:text-slate-100', iconBox: 'bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400', icon: 'fa-circle-info' }
    };

    const st = styles[type] || styles.info;
    const el = document.createElement('div');
    el.className = `pointer-events-auto rounded-2xl border-l-4 border ${st.wrap} shadow-xl p-3.5 flex items-start gap-3 transition-all duration-300`;
    el.innerHTML = `
      <div class="w-8 h-8 rounded-xl ${st.iconBox} flex items-center justify-center shrink-0 mt-0.5">
        <i class="fa-solid ${st.icon}"></i>
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-xs font-extrabold tracking-tight">${title}</p>
        <p class="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">${message}</p>
      </div>
      <button type="button" onclick="this.parentElement.remove()" class="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer">
        <i class="fa-solid fa-xmark text-xs"></i>
      </button>
    `;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 300);
    }, 4200);
  },

  confirm({ title = 'Konfirmasi Tindakan', message = 'Apakah Anda yakin?', confirmText = 'Ya, Lanjutkan', cancelText = 'Batal', danger = false, onConfirm }) {
    const modal = document.getElementById('modal-app-confirm');
    document.getElementById('confirm-modal-title').innerText = title;
    document.getElementById('confirm-modal-message').innerText = message;
    const okBtn = document.getElementById('confirm-modal-ok');
    const cancelBtn = document.getElementById('confirm-modal-cancel');
    const iconEl = document.getElementById('confirm-modal-icon');

    okBtn.innerText = confirmText;
    cancelBtn.innerText = cancelText;

    if (danger) {
      iconEl.className = 'w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center text-lg shrink-0';
      iconEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
      okBtn.className = 'px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition cursor-pointer';
    } else {
      iconEl.className = 'w-10 h-10 rounded-xl bg-office-soft text-office-accent flex items-center justify-center text-lg shrink-0';
      iconEl.innerHTML = '<i class="fa-solid fa-circle-question"></i>';
      okBtn.className = 'px-4 py-2 rounded-xl bg-office-primary hover:bg-office-primary text-white text-sm font-bold transition cursor-pointer';
    }

    const closeConfirm = () => modal.classList.add('hidden');
    cancelBtn.onclick = closeConfirm;
    okBtn.onclick = () => {
      closeConfirm();
      if (typeof onConfirm === 'function') onConfirm();
    };
    modal.classList.remove('hidden');
  }
};

function showToast(msg, type = 'info') { AppNotify.toast(msg, type); }

const AppTheme = {
  colorMode: 'light',
  palette: 'sage',

  init() {
    try {
      const saved = JSON.parse(localStorage.getItem(UI_PREF_STORAGE_KEY) || '{}');
      if (saved.colorMode === 'dark' || saved.colorMode === 'light') this.colorMode = saved.colorMode;
      if (['ocean', 'sage', 'indigo', 'petrol'].includes(saved.palette)) this.palette = saved.palette;
    } catch (e) {}
    this.apply();
  },

  save() {
    try {
      localStorage.setItem(UI_PREF_STORAGE_KEY, JSON.stringify({ colorMode: this.colorMode, palette: this.palette }));
    } catch (e) {}
  },

  apply() {
    const html = document.documentElement;
    html.classList.toggle('dark', this.colorMode === 'dark');
    html.setAttribute('data-office-theme', this.palette);

    const iconHtml = this.colorMode === 'dark'
      ? '<i class="fa-solid fa-sun text-base"></i>'
      : '<i class="fa-solid fa-moon text-base"></i>';

    const btnMain = document.getElementById('btn-color-mode');
    if (btnMain) btnMain.innerHTML = iconHtml;

    document.querySelectorAll('.pal-opt').forEach(el => {
      el.classList.remove('border-office-soft', 'bg-office-soft', 'text-office-accent');
    });
    const activePal = document.getElementById(`pal-opt-${this.palette}`);
    if (activePal) activePal.classList.add('border-office-soft', 'bg-office-soft', 'text-office-accent');
  },

  toggleColorMode() {
    this.colorMode = this.colorMode === 'dark' ? 'light' : 'dark';
    this.apply();
    this.save();
    AppNotify.toast('Tampilan Diperbarui', this.colorMode === 'dark' ? 'Mode Gelap aktif.' : 'Mode Terang aktif.', 'info');
  },

  setPalette(pal) {
    this.palette = pal;
    this.apply();
    this.save();
    const pop = document.getElementById('office-theme-popover');
    if (pop) pop.classList.add('hidden');
  },

  togglePopover() {
    const pop = document.getElementById('office-theme-popover');
    if (pop) pop.classList.toggle('hidden');
  }
};

document.addEventListener('click', (e) => {
  const wrap = document.getElementById('office-theme-wrapper');
  const pop = document.getElementById('office-theme-popover');
  if (wrap && pop && !wrap.contains(e.target)) pop.classList.add('hidden');
});

const AppCore = {
  isGAS: typeof google !== 'undefined' && google.script && google.script.run,
  sidebarOpen: window.innerWidth >= 1024,
  activeMainSection: 'presensi',
  idleCheckInterval: null,
  warnedFiveMin: false,
  lastActivityWrite: 0,

  getWorkZoneMeta(user) {
    if (!user) return { badge: 'GUEST', sidebarTitle: 'Navigasi' };
    const workType = String(user.workType || 'REGULER').toUpperCase();
    return workType === 'SHIFTER'
      ? { badge: 'LAPANGAN • SHIFTER', sidebarTitle: 'Portal Karyawan Lapangan' }
      : { badge: 'OFFICE • REGULER', sidebarTitle: 'Portal Karyawan Office' };
  },

  init() {
    AppTheme.init();
    this.bindActivityListeners();
    this.restoreSessionIfValid();

    this.updateAuthStatus('Menghubungkan ke server GaKa Taktis...', 'info');
    google.script.run
      .withSuccessHandler((res) => {
        window.DB.isInitialized = !!(res && res.isInitialized);
        if (!window.DB.companyName && res && res.companyName) {
          window.DB.companyName = res.companyName;
        }
        this.updateAuthStatus('Portal Karyawan Siap • GPS Direct Aktif.', 'ok');
      })
      .withFailureHandler((err) => {
        this.updateAuthStatus('Koneksi Server: ' + err, 'err');
      })
      .getSystemBootstrap();
  },

  setSyncIndicator(state) {
    const pill = document.getElementById('sync-status-pill');
    if (!pill) return;
    if (state === 'saving') {
      pill.className = 'hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold';
      pill.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
    } else {
      pill.className = 'hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold';
      pill.innerHTML = '<i class="fa-solid fa-circle-check"></i> API Terhubung';
    }
  },

  saveSessionState() {
    if (!window.DB.currentUser) return;
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        user: window.DB.currentUser,
        companyId: window.DB.companyId,
        companyName: window.DB.companyName,
        expiredAt: window.DB.expiredAt,
        isExpired: window.DB.isExpired,
        links: window.DB.links,
        lastActiveAt: Date.now(),
        lastSection: this.activeMainSection
      }));
    } catch (e) {}
  },

  restoreSessionIfValid() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return false;
      const session = JSON.parse(raw);
      if (!session || !session.user || !session.lastActiveAt) return false;

      if (Date.now() - Number(session.lastActiveAt) >= IDLE_TIMEOUT_MS) {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        return false;
      }

      window.DB.currentUser = session.user;
      window.DB.companyId = session.companyId || '';
      window.DB.companyName = session.companyName || 'GaKa Taktis';
      window.DB.expiredAt = session.expiredAt || '';
      window.DB.isExpired = Boolean(session.isExpired);
      window.DB.links = session.links || null;

      this.activeMainSection = window.DB.isExpired ? 'maintenance' : (session.lastSection || 'presensi');

      document.getElementById('screen-auth').classList.add('hidden');
      document.getElementById('screen-main').classList.remove('hidden');

      this.saveSessionState();
      this.startIdleWatchdog();
      this.renderWorkspace();
      this.recheckSubscriptionLive(true);
      return true;
    } catch (e) {
      return false;
    }
  },

  recheckSubscriptionLive(silent = false) {
    if (!window.DB.companyId) return;
    google.script.run
      .withSuccessHandler((res) => {
        if (res && res.success) {
          window.DB.expiredAt = res.expiredAt || window.DB.expiredAt;
          window.DB.isExpired = Boolean(res.isExpired);
          if (window.DB.isExpired) {
            this.activeMainSection = 'maintenance';
          } else if (this.activeMainSection === 'maintenance') {
            this.activeMainSection = 'presensi';
            if (!silent) AppNotify.toast('Masa Aktif Diperpanjang', 'Sistem kembali aktif penuh!', 'success');
          }
          this.saveSessionState();
          this.renderWorkspace();
        }
      })
      .checkCompanySubscriptionStatus(window.DB.companyId);
  },

  applySubscriptionWatermarkState() {
    const u = window.DB.currentUser;
    const wmEl = document.getElementById('global-expired-watermark');
    const bannerEl = document.getElementById('expired-action-banner');

    if (!u || !window.DB.isExpired) {
      if (wmEl) wmEl.classList.add('hidden');
      if (bannerEl) bannerEl.classList.add('hidden');
      return;
    }

    const stampLabel = 'PEMELIHARAAN SISTEM • HUBUNGI HRD UNTUK UPGRADE PEMELIHARAAN APLIKASI';
    if (wmEl) {
      wmEl.innerHTML = Array.from({ length: 24 }).map(() => `<div class="watermark-stamp">${stampLabel}</div>`).join('');
      wmEl.classList.remove('hidden');
    }
    if (bannerEl) {
      document.getElementById('expired-banner-text').innerText = `Aplikasi sedang dalam pemeliharaan (${window.DB.expiredAt}). Hubungi HRD untuk upgrade pemeliharaan aplikasi.`;
      bannerEl.classList.remove('hidden');
    }
  },

  handleExpiredBannerClick() {
    this.switchSection('maintenance');
  },

  bindActivityListeners() {
    const recordActivity = () => {
      if (!window.DB.currentUser) return;
      const now = Date.now();
      if (now - this.lastActivityWrite > 10000) {
        this.lastActivityWrite = now;
        this.warnedFiveMin = false;
        this.saveSessionState();
      }
    };
    ['click', 'keydown', 'scroll', 'touchstart'].forEach(evt => {
      window.addEventListener(evt, recordActivity, { passive: true });
    });
  },

  startIdleWatchdog() {
    if (this.idleCheckInterval) clearInterval(this.idleCheckInterval);
    this.idleCheckInterval = setInterval(() => {
      if (!window.DB.currentUser) return;
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return;
        const session = JSON.parse(raw);
        const elapsed = Date.now() - Number(session.lastActiveAt || Date.now());
        const remainingMs = Math.max(0, IDLE_TIMEOUT_MS - elapsed);
        const badge = document.getElementById('session-idle-badge');
        if (badge) badge.innerText = `${Math.ceil(remainingMs / 60000)}m`;

        if (remainingMs <= 5 * 60 * 1000 && remainingMs > 0 && !this.warnedFiveMin) {
          this.warnedFiveMin = true;
          AppNotify.toast('Peringatan Sesi 1 Jam', 'Sesi Anda akan logout otomatis dalam 5 menit jika tidak ada aktivitas.', 'warning');
        }
        if (elapsed >= IDLE_TIMEOUT_MS) {
          this.logout('Sesi berakhir otomatis karena tidak ada aktivitas selama 1 jam.', 'warning');
        }
      } catch (e) {}
    }, 15000);
  },

  updateAuthStatus(msg, type) {
    const el = document.getElementById('auth-status-box');
    if (!el) return;
    const map = {
      info: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
      ok: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      warn: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      err: 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
    };
    el.className = `p-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${map[type] || map.info}`;
    el.innerHTML = `<i class="fa-solid fa-server shrink-0"></i><span>${msg}</span>`;
  },

  enterMainApp(authRes) {
    window.DB.currentUser = authRes.user;
    window.DB.companyId = authRes.companyId || '';
    window.DB.companyName = authRes.companyName || 'GaKa Taktis';
    window.DB.expiredAt = authRes.expiredAt || '';
    window.DB.isExpired = Boolean(authRes.isExpired);
    window.DB.links = authRes.links || null;

    this.activeMainSection = window.DB.isExpired ? 'maintenance' : 'presensi';
    this.warnedFiveMin = false;

    document.getElementById('screen-auth').classList.add('hidden');
    document.getElementById('screen-main').classList.remove('hidden');

    this.saveSessionState();
    this.startIdleWatchdog();
    this.renderWorkspace();
  },

  switchSection(sectionKey) {
    if (window.DB.isExpired && sectionKey !== 'maintenance') {
      sectionKey = 'maintenance';
      AppNotify.toast('Akses Pemeliharaan', 'Fitur terkunci sementara. Hubungi HRD untuk upgrade pemeliharaan aplikasi.', 'warning');
    }

    this.activeMainSection = sectionKey;
    const panelMaint = document.getElementById('panel-maintenance-upgrade');
    const panelPresensi = document.getElementById('panel-fase3-presensi');
    const panelHC = document.getElementById('panel-fase4-hc');

    if (panelMaint) panelMaint.classList.toggle('hidden', sectionKey !== 'maintenance');
    if (panelPresensi) panelPresensi.classList.toggle('hidden', sectionKey !== 'presensi');
    if (panelHC) panelHC.classList.toggle('hidden', sectionKey !== 'hc');

    if (sectionKey === 'presensi' && typeof initPresensiModule === 'function') {
      initPresensiModule();
    }
    if (sectionKey === 'hc' && typeof initHumanCapitalModule === 'function') {
      initHumanCapitalModule();
    }

    if (window.innerWidth < 1024 && this.sidebarOpen) this.toggleSidebar(false);
    this.saveSessionState();
    this.renderSidebarMenu();
  },

  renderSidebarMenu() {
    const menuList = document.getElementById('sidebar-menu-list');
    if (!menuList || !window.DB.currentUser) return;

    const items = window.DB.isExpired
      ? [{ id: 'maintenance', label: 'Info Status Aplikasi', icon: 'fa-shield-halved' }]
      : [
          { id: 'presensi', label: 'Absensi GPS & Lembur', icon: 'fa-location-dot' },
          { id: 'hc', label: 'Pengajuan Cuti & Izin', icon: 'fa-calendar-plus' },
          { id: 'maintenance', label: 'Info Status Aplikasi', icon: 'fa-shield-halved' }
        ];

    menuList.innerHTML = items.map(item => {
      const active = this.activeMainSection === item.id;
      return `
        <button type="button" onclick="AppCore.switchSection('${item.id}')" class="w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-3 text-left transition cursor-pointer ${active ? 'bg-office-primary text-white shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}">
          <i class="fa-solid ${item.icon} w-4 text-center text-sm"></i>
          <span class="truncate">${item.label}</span>
        </button>
      `;
    }).join('') + `
      <button type="button" onclick="AppCore.openProfileModal()" class="w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-3 text-left transition cursor-pointer text-slate-300 hover:bg-white/10 hover:text-white mt-2 border-t border-white/10 pt-3">
        <i class="fa-solid fa-user-gear w-4 text-center text-sm text-amber-300"></i>
        <span class="truncate">Ubah Nama &amp; Password</span>
      </button>
    `;
  },

  renderWorkspace() {
    const u = window.DB.currentUser;
    if (!u) return;

    const zoneMeta = this.getWorkZoneMeta(u);
    document.getElementById('nav-company-name').innerText = window.DB.companyName;
    document.getElementById('nav-workspace-badge').innerText = zoneMeta.badge;
    document.getElementById('nav-user-name').innerText = u.name;
    document.getElementById('nav-user-role').innerText = `${u.role} • ${u.jabatan || ''}`;
    document.getElementById('side-user-name').innerText = u.name;
    document.getElementById('side-user-jabatan').innerText = `${u.role} (${u.jabatan || '-'})`;

    const zonePill = document.getElementById('side-workzone-pill');
    if (zonePill) zonePill.innerText = zoneMeta.badge;
    const sideHeading = document.getElementById('sidebar-zone-heading');
    if (sideHeading) sideHeading.innerText = zoneMeta.sidebarTitle;

    const expEl = document.getElementById('side-company-expiry');
    if (expEl) {
      expEl.className = window.DB.isExpired
        ? 'text-xs text-rose-300 font-mono font-bold pt-1 border-t border-white/10'
        : 'text-xs text-emerald-300 font-mono pt-1 border-t border-white/10';
      expEl.innerText = window.DB.isExpired ? `EXPIRED: ${window.DB.expiredAt}` : `Aktif s/d: ${window.DB.expiredAt || '-'}`;
    }

    document.getElementById('maint-comp-info').innerText = `${window.DB.companyId} — ${window.DB.companyName}`;
    document.getElementById('maint-exp-date').innerText = window.DB.expiredAt || '-';
    document.getElementById('maint-sub-desc').innerText = window.DB.isExpired
      ? 'Aplikasi sedang dalam tahap pemeliharaan lisensi perusahaan.'
      : `Layanan aplikasi perusahaan Anda aktif hingga ${window.DB.expiredAt}.`;

    this.applySubscriptionWatermarkState();
    this.switchSection(this.activeMainSection || 'presensi');
  },

  openProfileModal() {
    const u = window.DB.currentUser;
    if (!u) return;
    document.getElementById('prof-username').innerText = u.username;
    document.getElementById('prof-role').innerText = u.role;
    document.getElementById('prof-fullname').value = u.name;
    document.getElementById('prof-current-pass').value = '';
    document.getElementById('prof-new-pass').value = '';
    document.getElementById('modal-account-profile').classList.remove('hidden');
  },

  closeProfileModal() {
    document.getElementById('modal-account-profile').classList.add('hidden');
  },

  handleUpdateProfile(e) {
    e.preventDefault();
    const u = window.DB.currentUser;
    if (!u) return;

    const newName = document.getElementById('prof-fullname').value.trim();
    const currentPassword = document.getElementById('prof-current-pass').value.trim();
    const newPassword = document.getElementById('prof-new-pass').value.trim();
    const btn = document.getElementById('btn-save-profile');

    btn.disabled = true;
    btn.innerText = 'Menyimpan...';

    google.script.run
      .withSuccessHandler((res) => {
        btn.disabled = false;
        btn.innerText = 'Simpan Perubahan';
        if (res && res.success) {
          u.name = res.updatedName || newName;
          this.saveSessionState();
          this.renderWorkspace();
          this.closeProfileModal();
          AppNotify.toast('Profil Diperbarui', res.message || 'Nama & keamanan akun diperbarui.', 'success');
        } else {
          AppNotify.toast('Gagal Memperbarui', res?.message || 'Periksa kembali password lama Anda.', 'error');
        }
      })
      .withFailureHandler((err) => {
        btn.disabled = false;
        btn.innerText = 'Simpan Perubahan';
        AppNotify.toast('Error Server', String(err), 'error');
      })
      .updateUserAccountProfile({
        username: u.username,
        role: u.role,
        companyId: window.DB.companyId,
        newName: newName,
        currentPassword: currentPassword,
        newPassword: newPassword
      });
  },

  toggleSidebar(forceState = null) {
    this.sidebarOpen = typeof forceState === 'boolean' ? forceState : !this.sidebarOpen;
    const side = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-mobile-backdrop');
    if (!side) return;

    if (this.sidebarOpen) {
      side.classList.remove('-translate-x-full', 'lg:hidden');
      side.classList.add('translate-x-0');
      if (window.innerWidth < 1024 && backdrop) backdrop.classList.remove('hidden');
    } else {
      side.classList.add('-translate-x-full', 'lg:hidden');
      side.classList.remove('translate-x-0');
      if (backdrop) backdrop.classList.add('hidden');
    }
  },

  confirmLogout() {
    AppNotify.confirm({
      title: 'Keluar dari Sistem?',
      message: 'Sesi aktif Anda akan ditutup dan Anda harus memasukkan username & password kembali.',
      confirmText: 'Ya, Keluar',
      cancelText: 'Tetap Masuk',
      danger: true,
      onConfirm: () => this.logout('Anda telah keluar dari sistem.', 'info')
    });
  },

  logout(reasonMsg = 'Berhasil keluar dari sistem.', toastType = 'info') {
    window.DB.currentUser = null;
    window.DB.isExpired = false;
    if (this.idleCheckInterval) {
      clearInterval(this.idleCheckInterval);
      this.idleCheckInterval = null;
    }
    try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (e) {}

    const wmEl = document.getElementById('global-expired-watermark');
    const bannerEl = document.getElementById('expired-action-banner');
    if (wmEl) wmEl.classList.add('hidden');
    if (bannerEl) bannerEl.classList.add('hidden');

    document.getElementById('screen-main').classList.add('hidden');
    document.getElementById('screen-auth').classList.remove('hidden');
    AppNotify.toast('Sesi Ditutup', reasonMsg, toastType);
  }
};

// ============================================================================
// SPLASH SCREEN, THEME TOGGLE & CAROUSEL CONTROLLER
// ============================================================================
const GakaLoginSplash = (function () {
  let shownAt = 0;
  let stepTimer = null;
  let progressTimer = null;
  let currentPct = 15;

  const STEPS = [
    '1. Verifikasi Akun',
    '2. Sinkronisasi Site',
    '3. Kalibrasi GPS Pos',
    '4. Membuka Portal'
  ];

  function renderSteps(activeIndex) {
    const container = document.getElementById('gaka-splash-steps');
    if (!container) return;
    container.innerHTML = STEPS.map((label, idx) => {
      const isDone = idx < activeIndex;
      const isCurrent = idx === activeIndex;
      let cls = 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400';
      let icon = '<i class="fa-regular fa-circle text-[10px]"></i>';
      if (isDone) {
        cls = 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-semibold';
        icon = '<i class="fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400"></i>';
      } else if (isCurrent) {
        cls = 'bg-teal-50 dark:bg-teal-950/80 border-teal-400 dark:border-teal-600 text-teal-800 dark:text-teal-200 font-bold shadow-xs';
        icon = '<i class="fa-solid fa-spinner fa-spin text-teal-600 dark:text-teal-400"></i>';
      }
      return `<div class="px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${cls}">${icon}<span class="truncate">${label}</span></div>`;
    }).join('');
  }

  function setProgress(pct) {
    currentPct = Math.min(100, Math.max(0, Math.round(pct)));
    const bar = document.getElementById('gaka-splash-progress-bar');
    const lbl = document.getElementById('gaka-splash-percent');
    if (bar) bar.style.width = currentPct + '%';
    if (lbl) lbl.textContent = currentPct + '%';
  }

  function clearTimers() {
    if (stepTimer) { clearInterval(stepTimer); stepTimer = null; }
    if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
  }

  return {
    show: function () {
      clearTimers();
      const overlay = document.getElementById('gaka-login-splash-overlay');
      if (!overlay) return;
      let activeStep = 0;
      renderSteps(activeStep);
      setProgress(16);

      overlay.classList.remove('hidden');
      overlay.classList.add('flex');
      requestAnimationFrame(() => {
        overlay.classList.remove('opacity-0');
        overlay.classList.add('opacity-100');
      });
      shownAt = Date.now();

      stepTimer = setInterval(() => {
        if (activeStep < STEPS.length - 1) {
          activeStep++;
          renderSteps(activeStep);
        }
      }, 500);

      progressTimer = setInterval(() => {
        if (currentPct < 92) setProgress(currentPct + (currentPct < 60 ? 8 : 3));
      }, 200);
    },

    completeAndProceed: function (callback) {
      const remaining = Math.max(0, 1800 - (Date.now() - shownAt));
      setTimeout(() => {
        clearTimers();
        renderSteps(STEPS.length);
        setProgress(100);
        setTimeout(() => {
          const overlay = document.getElementById('gaka-login-splash-overlay');
          if (overlay) {
            overlay.classList.remove('opacity-100');
            overlay.classList.add('opacity-0');
            setTimeout(() => {
              overlay.classList.add('hidden');
              overlay.classList.remove('flex');
              if (typeof callback === 'function') callback();
            }, 240);
          } else if (typeof callback === 'function') {
            callback();
          }
        }, 280);
      }, remaining);
    },

    hideImmediate: function () {
      clearTimers();
      const overlay = document.getElementById('gaka-login-splash-overlay');
      if (!overlay) return;
      overlay.classList.remove('opacity-100');
      overlay.classList.add('opacity-0');
      setTimeout(() => {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
      }, 200);
    }
  };
})();

function syncGakaThemeButtonUI() {
  const isDark = document.documentElement.classList.contains('dark');
  const icon = document.getElementById('login-theme-icon');
  const label = document.getElementById('login-theme-label');
  if (icon) icon.className = isDark ? 'fa-solid fa-sun text-sm text-amber-400' : 'fa-solid fa-moon text-sm text-slate-700';
  if (label) label.textContent = isDark ? 'Mode Terang' : 'Mode Gelap';
}

function toggleGakaColorMode() {
  AppTheme.toggleColorMode();
  syncGakaThemeButtonUI();
}

function toggleGakaPasswordVisibility() {
  const input = document.getElementById('login-password');
  const icon = document.getElementById('gaka-eye-icon');
  if (!input || !icon) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  icon.className = isHidden ? 'fa-solid fa-eye-slash text-teal-600 dark:text-teal-400' : 'fa-solid fa-eye';
}

function handleAuthLogin(event) {
  if (event) event.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value.trim();
  const btn = document.getElementById('btn-login-submit');

  GakaLoginSplash.show();
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Memverifikasi Akun...</span>`;

  google.script.run
    .withSuccessHandler((res) => {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-arrow-right-to-bracket"></i><span>Masuk Portal Karyawan</span>`;
      if (res && res.success) {
        GakaLoginSplash.completeAndProceed(() => {
          AppNotify.toast('Login Berhasil', `Selamat bertugas, ${res.user.name}.`, 'success');
          AppCore.enterMainApp(res);
        });
      } else {
        GakaLoginSplash.hideImmediate();
        AppNotify.toast('Akses Ditolak', res?.message || 'Username atau password salah.', 'error');
      }
    })
    .withFailureHandler((err) => {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-arrow-right-to-bracket"></i><span>Masuk Portal Karyawan</span>`;
      GakaLoginSplash.hideImmediate();
      AppNotify.toast('Error Login', String(err), 'error');
    })
    .authenticateUser(username, password);
}

(function initGakaHeroCarousel() {
  const SLIDE_LABELS = [
    '01 / 04 • Ekosistem Tenaga Alih Daya',
    '02 / 04 • Presensi GPS Multi-Titik',
    '03 / 04 • Lembur Operasional',
    '04 / 04 • Pengajuan Cuti & Izin'
  ];
  const DURATION_MS = 8500;
  const TICK_MS = 100;
  let currentIndex = 0;
  let isAutoplay = true;
  let isHovered = false;
  let elapsedMs = 0;
  let touchStartX = 0;

  function renderSlide(idx) {
    const slides = document.querySelectorAll('.gaka-hero-slide');
    const dots = document.querySelectorAll('.gaka-dot');
    const badge = document.getElementById('gaka-slide-badge');
    const progress = document.getElementById('gaka-slide-progress');
    if (!slides.length) return;

    currentIndex = (idx + slides.length) % slides.length;
    elapsedMs = 0;

    slides.forEach((el, i) => el.classList.toggle('hidden', i !== currentIndex));
    dots.forEach((dot, i) => {
      dot.className = i === currentIndex
        ? 'gaka-dot h-2 w-7 rounded-full bg-teal-600 dark:bg-teal-400 transition-all cursor-pointer'
        : 'gaka-dot h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-700 hover:bg-slate-400 transition-all cursor-pointer';
    });
    if (badge) badge.textContent = SLIDE_LABELS[currentIndex] || '';
    if (progress) progress.style.width = '0%';
  }

  window.nextHeroSlide = function () { renderSlide(currentIndex + 1); };
  window.prevHeroSlide = function () { renderSlide(currentIndex - 1); };
  window.goToHeroSlide = function (idx) { renderSlide(idx); };
  window.setHeroHover = function (hovered) { isHovered = Boolean(hovered); };

  window.toggleHeroAutoplay = function () {
    isAutoplay = !isAutoplay;
    const icon = document.getElementById('gaka-autoplay-icon');
    const text = document.getElementById('gaka-autoplay-text');
    if (icon) icon.className = isAutoplay ? 'fa-solid fa-pause text-amber-500 dark:text-amber-400' : 'fa-solid fa-play text-emerald-500 dark:text-emerald-400';
    if (text) text.textContent = isAutoplay ? 'Auto' : 'Jeda';
  };

  window.handleHeroTouchStart = function (e) {
    if (e.touches && e.touches.length) { touchStartX = e.touches[0].clientX; isHovered = true; }
  };
  window.handleHeroTouchEnd = function (e) {
    isHovered = false;
    if (!e.changedTouches || !e.changedTouches.length) return;
    const diffX = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(diffX) > 45) diffX < 0 ? window.nextHeroSlide() : window.prevHeroSlide();
  };

  window.filterSilhouetteRole = function (group) {
    const chars = document.querySelectorAll('.gaka-char-group');
    const btns = document.querySelectorAll('.gaka-filter-btn');
    const caption = document.getElementById('gaka-active-role-caption');

    chars.forEach((el) => {
      const charGroup = el.getAttribute('data-group');
      if (group === 'all') {
        el.classList.remove('dimmed', 'active-pop');
      } else if (charGroup === group) {
        el.classList.remove('dimmed');
        el.classList.add('active-pop');
      } else {
        el.classList.remove('active-pop');
        el.classList.add('dimmed');
      }
    });

    if (caption) {
      if (group === 'field') caption.textContent = 'TIM LAPANGAN: SECURITY, PAMONG, DRIVER & TEKNISI';
      else if (group === 'office') caption.textContent = 'TIM OFFICE: ADMIN HR & TENAGA MARKETING';
      else caption.textContent = '6 PROFESI ALIH DAYA TERKONEKSI';
    }

    btns.forEach((b) => {
      const active = b.getAttribute('data-role-filter') === group;
      b.className = active
        ? 'gaka-filter-btn px-3 py-1 rounded-full font-bold bg-teal-600 dark:bg-teal-500 text-white dark:text-slate-950 transition cursor-pointer'
        : 'gaka-filter-btn px-3 py-1 rounded-full font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition cursor-pointer';
    });
  };

  window.highlightSingleRole = function (descText) {
    const caption = document.getElementById('gaka-active-role-caption');
    if (caption && descText) caption.textContent = descText.toUpperCase();
  };

  setInterval(() => {
    const authScreen = document.getElementById('screen-auth');
    if (!authScreen || authScreen.classList.contains('hidden')) return;
    if (!isAutoplay || isHovered) return;
    elapsedMs += TICK_MS;
    const progress = document.getElementById('gaka-slide-progress');
    if (progress) progress.style.width = Math.min((elapsedMs / DURATION_MS) * 100, 100) + '%';
    if (elapsedMs >= DURATION_MS) renderSlide(currentIndex + 1);
  }, TICK_MS);
})();

// ============================================================================
// SLOT SCRIPT MODUL PRESENSI & HUMAN CAPITAL (AKAN DITAMBAHKAN DI SINI)
// ============================================================================

window.addEventListener('DOMContentLoaded', () => {
  AppCore.init();
  syncGakaThemeButtonUI();
});
