/* ============================================================================
 * CORE CONTROLLER, NOTIFIKASI, TEMA & MODULE LOADER (index.js)
 * ============================================================================ */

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
      success: {
        wrap: 'bg-white dark:bg-slate-900 border-emerald-500 text-slate-800 dark:text-slate-100',
        iconBox: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400',
        icon: 'fa-circle-check'
      },
      error: {
        wrap: 'bg-white dark:bg-slate-900 border-rose-500 text-slate-800 dark:text-slate-100',
        iconBox: 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400',
        icon: 'fa-circle-exclamation'
      },
      warning: {
        wrap: 'bg-white dark:bg-slate-900 border-amber-500 text-slate-800 dark:text-slate-100',
        iconBox: 'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400',
        icon: 'fa-triangle-exclamation'
      },
      info: {
        wrap: 'bg-white dark:bg-slate-900 border-blue-500 text-slate-800 dark:text-slate-100',
        iconBox: 'bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400',
        icon: 'fa-circle-info'
      }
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
    const titleEl = document.getElementById('confirm-modal-title');
    const msgEl = document.getElementById('confirm-modal-message');
    const iconEl = document.getElementById('confirm-modal-icon');
    const okBtn = document.getElementById('confirm-modal-ok');
    const cancelBtn = document.getElementById('confirm-modal-cancel');

    titleEl.innerText = title;
    msgEl.innerText = message;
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

function showToast(msg, type = 'info') {
  AppNotify.toast(msg, type);
}

const AppTheme = {
  colorMode: 'light',
  palette: 'ocean',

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
      localStorage.setItem(UI_PREF_STORAGE_KEY, JSON.stringify({
        colorMode: this.colorMode,
        palette: this.palette
      }));
    } catch (e) {}
  },

  apply() {
    const html = document.documentElement;
    html.classList.toggle('dark', this.colorMode === 'dark');
    html.setAttribute('data-office-theme', this.palette);

    const iconHtml = this.colorMode === 'dark'
      ? '<i class="fa-solid fa-sun text-base"></i>'
      : '<i class="fa-solid fa-moon text-base"></i>';

    ['btn-color-mode', 'login-btn-color-mode'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.innerHTML = iconHtml;
    });

    document.querySelectorAll('.pal-opt').forEach(el => {
      el.classList.remove('border-office-soft', 'bg-office-soft', 'text-office-accent');
    });
    const activePal = document.getElementById(`pal-opt-${this.palette}`);
    if (activePal) {
      activePal.classList.add('border-office-soft', 'bg-office-soft', 'text-office-accent');
    }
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
    const names = { ocean: 'Executive Ocean', sage: 'Serene Sage', indigo: 'Nordic Indigo', petrol: 'Warm Petrol' };
    AppNotify.toast('Tema Office Diubah', `Menggunakan palet warna ${names[pal] || pal}.`, 'info');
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
  activeMainSection: 'manajemen',
  idleCheckInterval: null,
  warnedFiveMin: false,
  lastActivityWrite: 0,

  isOfficeManagementRole(role) {
    return ['OWNER', 'ADMIN', 'HRD', 'FINANCE'].includes(String(role || '').toUpperCase());
  },

  getDefaultSectionForRole(role) {
    const r = String(role || '').toUpperCase();
    if (r === 'DEVELOPER') return 'developer';
    if (r === 'FINANCE') return 'keuangan';
    if (r === 'KARYAWAN') return 'presensi';
    return 'manajemen';
  },

  getWorkZoneMeta(user) {
    if (!user) return { badge: 'GUEST', sidebarTitle: 'Navigasi Sistem' };
    const role = String(user.role || '').toUpperCase();
    const workType = String(user.workType || 'REGULER').toUpperCase();

    if (role === 'DEVELOPER') return { badge: 'DEV CONSOLE', sidebarTitle: 'Super Admin Console' };
    if (role === 'FINANCE') return { badge: 'OFFICE • FINANCE', sidebarTitle: 'Zona Keuangan Kantor' };
    if (role === 'HRD') return { badge: 'OFFICE • HRD', sidebarTitle: 'Zona SDM & Operasional' };
    if (role === 'OWNER' || role === 'ADMIN') return { badge: 'OFFICE • EXECUTIVE', sidebarTitle: 'Zona Manajemen Kantor' };
    if (workType === 'SHIFTER') return { badge: 'LAPANGAN • SHIFTER', sidebarTitle: 'Portal Karyawan Lapangan' };
    return { badge: 'OFFICE • REGULER', sidebarTitle: 'Portal Karyawan Office' };
  },

  async loadHtmlModules() {
    const tasks = APP_CONFIG.MODULES.map(async (mod) => {
      const slot = document.getElementById(mod.slotId);
      if (!slot) return;
      try {
        const res = await fetch(mod.file);
        if (res.ok) {
          slot.innerHTML = await res.text();
        } else if (mod.slotId === 'slot-login') {
          slot.innerHTML = `
            <div id="screen-auth" class="min-h-screen flex items-center justify-center p-4">
              <div class="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-3 shadow-lg">
                <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">Shell GaKa Taktis Siap</h2>
                <p class="text-xs text-slate-600 dark:text-slate-400">Menunggu file <code>modules/login.html</code> ditambahkan ke repository.</p>
                <div id="auth-status-box" class="p-3 rounded-xl border text-xs font-semibold">Memeriksa modul...</div>
              </div>
            </div>`;
        }
      } catch (e) {}
    });
    await Promise.all(tasks);
  },

  async init() {
    AppTheme.init();
    await this.loadHtmlModules();
    AppTheme.apply();
    this.bindActivityListeners();

    if (typeof initLoginModule === 'function') initLoginModule();

    const restored = this.restoreSessionIfValid();

    this.updateAuthStatus('Memeriksa koneksi database & skema v14.7...', 'info');
    if (!this.isGAS) {
      this.setSyncIndicator('sandbox');
      this.updateAuthStatus('Mode Prototype GitHub Pages Aktif.', 'warn');
      return;
    }

    google.script.run
      .withSuccessHandler((res) => {
        window.DB.isInitialized = !!(res && res.isInitialized);
        if (!window.DB.companyName && res && res.companyName) {
          window.DB.companyName = res.companyName;
        }
        if (res && res.isInitialized) {
          this.updateAuthStatus('Portal GaKa Taktis Aktif & Siap Digunakan.', 'ok');
          if (!restored && typeof switchAuthTab === 'function') switchAuthTab('login');
        } else {
          this.updateAuthStatus('Portal Siap. Silakan daftarkan perusahaan baru pada tab Daftar PT Baru.', 'warn');
          if (!restored && typeof switchAuthTab === 'function') switchAuthTab('register');
        }
      })
      .withFailureHandler((err) => {
        this.updateAuthStatus('Gagal terhubung ke server: ' + err, 'err');
      })
      .getSystemBootstrap();
  },

  setSyncIndicator(state) {
    const pill = document.getElementById('sync-status-pill');
    if (!pill) return;
    if (state === 'saving') {
      pill.className = 'hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold';
      pill.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
    } else if (state === 'sandbox') {
      pill.className = 'hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-semibold';
      pill.innerHTML = '<i class="fa-solid fa-flask"></i> Mode Sandbox';
    } else {
      pill.className = 'hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold';
      pill.innerHTML = '<i class="fa-solid fa-circle-check"></i> DB Tersinkron';
    }
  },

  saveSessionState() {
    if (!window.DB.currentUser) return;
    try {
      const payload = {
        user: window.DB.currentUser,
        companyId: window.DB.companyId,
        companyName: window.DB.companyName,
        expiredAt: window.DB.expiredAt,
        isExpired: window.DB.isExpired,
        links: window.DB.links,
        lastActiveAt: Date.now(),
        lastSection: this.activeMainSection,
        selectedProjectId: typeof selectedManajemenProjectId !== 'undefined' ? selectedManajemenProjectId : 'PRJ-01'
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
  },

  restoreSessionIfValid() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return false;
      const session = JSON.parse(raw);
      if (!session || !session.user || !session.lastActiveAt) return false;

      const elapsed = Date.now() - Number(session.lastActiveAt);
      if (elapsed >= IDLE_TIMEOUT_MS) {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        AppNotify.toast('Sesi Berakhir Otomatis', 'Anda telah keluar otomatis karena tidak ada aktivitas selama 1 jam.', 'warning');
        return false;
      }

      window.DB.currentUser = session.user;
      window.DB.companyId = session.companyId || '';
      window.DB.companyName = session.companyName || 'MyCompany Enterprise';
      window.DB.expiredAt = session.expiredAt || '';
      window.DB.isExpired = Boolean(session.isExpired);
      window.DB.links = session.links || null;

      if (window.DB.isExpired && session.user.role !== 'DEVELOPER') {
        this.activeMainSection = 'maintenance';
      } else {
        this.activeMainSection = session.lastSection || this.getDefaultSectionForRole(session.user.role);
      }

      if (session.selectedProjectId && typeof selectedManajemenProjectId !== 'undefined') {
        selectedManajemenProjectId = session.selectedProjectId;
      }

      const authEl = document.getElementById('screen-auth');
      const mainEl = document.getElementById('screen-main');
      if (authEl) authEl.classList.add('hidden');
      if (mainEl) mainEl.classList.remove('hidden');

      this.saveSessionState();
      this.startIdleWatchdog();
      this.renderWorkspace();

      if (session.user.role === 'DEVELOPER' && typeof initDeveloperConsole === 'function') {
        initDeveloperConsole();
      } else {
        if (typeof initManajemenModule === 'function') initManajemenModule();
        this.recheckSubscriptionLive(true);
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  recheckSubscriptionLive(silent = false) {
    if (!this.isGAS || !window.DB.companyId || window.DB.currentUser?.role === 'DEVELOPER') return;
    google.script.run
      .withSuccessHandler((res) => {
        if (res && res.success) {
          window.DB.expiredAt = res.expiredAt || window.DB.expiredAt;
          window.DB.isExpired = Boolean(res.isExpired);
          if (window.DB.isExpired) {
            this.activeMainSection = 'maintenance';
          } else if (this.activeMainSection === 'maintenance') {
            this.activeMainSection = this.getDefaultSectionForRole(window.DB.currentUser.role);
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
    const bannerText = document.getElementById('expired-banner-text');
    const bannerCta = document.getElementById('expired-banner-cta');

    if (!u || u.role === 'DEVELOPER' || !window.DB.isExpired) {
      if (wmEl) wmEl.classList.add('hidden');
      if (bannerEl) bannerEl.classList.add('hidden');
      return;
    }

    const isOfficeMgmt = this.isOfficeManagementRole(u.role);
    const stampLabel = isOfficeMgmt
      ? 'MASA AKTIF HABIS • WAJIB PEMELIHARAAN KE PENGEMBANG / DEVELOPER APLIKASI'
      : 'PEMELIHARAAN SISTEM • HUBUNGI HRD UNTUK UPGRADE PEMELIHARAAN APLIKASI';

    if (wmEl) {
      wmEl.innerHTML = Array.from({ length: 24 }).map(() => `<div class="watermark-stamp">${stampLabel}</div>`).join('');
      wmEl.classList.remove('hidden');
    }

    if (bannerEl) {
      bannerText.innerText = isOfficeMgmt
        ? `Masa aktif perusahaan berakhir (${window.DB.expiredAt}). Wajib pemeliharaan & perpanjangan ke Pengembang / Developer Aplikasi.`
        : `Aplikasi sedang dalam pemeliharaan (${window.DB.expiredAt}). Hubungi HRD untuk upgrade pemeliharaan aplikasi.`;
      bannerCta.innerText = isOfficeMgmt ? 'Buka Menu Upgrade →' : 'Lihat Info HRD →';
      bannerEl.classList.remove('hidden');
    }
  },

  handleExpiredBannerClick() {
    const u = window.DB.currentUser;
    if (!u) return;
    this.switchSection('maintenance');
    if (this.isOfficeManagementRole(u.role)) {
      AppNotify.toast('Menu Pemeliharaan & Upgrade', 'Silakan ajukan perpanjangan masa aktif ke Pengembang / Developer Aplikasi.', 'warning');
    } else {
      AppNotify.toast('Hubungi HRD Perusahaan', 'Silakan hubungi bagian HRD untuk upgrade pemeliharaan aplikasi.', 'warning');
    }
  },

  copyCompanyTicket() {
    const text = `Permohonan Perpanjangan Masa Aktif MyCompany Enterprise\nID Perusahaan: ${window.DB.companyId}\nNama Perusahaan: ${window.DB.companyName}\nMasa Aktif Terakhir: ${window.DB.expiredAt}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      AppNotify.toast('Tiket Disalin', 'Detail ID Perusahaan disalin ke clipboard. Silakan kirim ke Developer.', 'success');
    } else {
      AppNotify.toast('ID Perusahaan', `${window.DB.companyId} — ${window.DB.companyName}`, 'info');
    }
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
        const remainingMin = Math.ceil(remainingMs / 60000);

        const badge = document.getElementById('session-idle-badge');
        if (badge) badge.innerText = `${remainingMin}m`;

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
    window.DB.companyName = authRes.companyName || 'MyCompany Enterprise';
    window.DB.expiredAt = authRes.expiredAt || '';
    window.DB.isExpired = Boolean(authRes.isExpired);
    window.DB.links = authRes.links || null;

    if (window.DB.isExpired && authRes.user.role !== 'DEVELOPER') {
      this.activeMainSection = 'maintenance';
    } else {
      this.activeMainSection = this.getDefaultSectionForRole(authRes.user.role);
    }
    this.warnedFiveMin = false;

    const authEl = document.getElementById('screen-auth');
    const mainEl = document.getElementById('screen-main');
    if (authEl) authEl.classList.add('hidden');
    if (mainEl) mainEl.classList.remove('hidden');

    this.saveSessionState();
    this.startIdleWatchdog();
    this.renderWorkspace();

    if (authRes.user.role === 'DEVELOPER' && typeof initDeveloperConsole === 'function') {
      initDeveloperConsole();
    } else if (typeof initManajemenModule === 'function') {
      initManajemenModule();
    }
  },

  getAllowedSectionsForUser(user) {
    if (!user) return [];
    const role = String(user.role || '').toUpperCase();
    if (role === 'DEVELOPER') return ['developer'];
    if (window.DB.isExpired) return ['maintenance'];

    if (role === 'OWNER' || role === 'ADMIN') {
      return ['manajemen', 'presensi', 'hc', 'keuangan', 'infra', 'maintenance'];
    }
    if (role === 'HRD') {
      return ['manajemen', 'presensi', 'hc', 'maintenance'];
    }
    if (role === 'FINANCE') {
      return ['keuangan', 'presensi', 'maintenance'];
    }
    return ['presensi', 'hc', 'keuangan', 'maintenance'];
  },

  switchSection(sectionKey) {
    const u = window.DB.currentUser;
    if (u && u.role !== 'DEVELOPER' && window.DB.isExpired && sectionKey !== 'maintenance') {
      sectionKey = 'maintenance';
      const msg = this.isOfficeManagementRole(u.role)
        ? 'Fitur terkunci karena masa aktif habis. Silakan ajukan pemeliharaan ke Pengembang / Developer Aplikasi.'
        : 'Fitur terkunci sementara. Hubungi HRD untuk upgrade pemeliharaan aplikasi.';
      AppNotify.toast('Akses Pemeliharaan', msg, 'warning');
    }

    const allowed = this.getAllowedSectionsForUser(u);
    if (allowed.length > 0 && !allowed.includes(sectionKey)) {
      sectionKey = allowed[0];
    }

    this.activeMainSection = sectionKey;
    const panelMaint = document.getElementById('panel-maintenance-upgrade');
    const panelDev = document.getElementById('panel-developer-console');
    const panelManajemen = document.getElementById('panel-fase2-manajemen');
    const panelPresensi = document.getElementById('panel-fase3-presensi');
    const panelHC = document.getElementById('panel-fase4-hc');
    const panelKeuangan = document.getElementById('panel-fase5-keuangan');
    const panelInfra = document.getElementById('panel-fase1-infra');

    if (panelMaint) panelMaint.classList.toggle('hidden', sectionKey !== 'maintenance');
    if (panelDev) panelDev.classList.toggle('hidden', sectionKey !== 'developer');
    if (panelManajemen) panelManajemen.classList.toggle('hidden', sectionKey !== 'manajemen');
    if (panelPresensi) panelPresensi.classList.toggle('hidden', sectionKey !== 'presensi');
    if (panelHC) panelHC.classList.toggle('hidden', sectionKey !== 'hc');
    if (panelKeuangan) panelKeuangan.classList.toggle('hidden', sectionKey !== 'keuangan');
    if (panelInfra) panelInfra.classList.toggle('hidden', sectionKey !== 'infra');

    if (sectionKey === 'presensi' && typeof initPresensiModule === 'function') {
      initPresensiModule();
    }
    if (sectionKey === 'hc' && typeof initHumanCapitalModule === 'function') {
      initHumanCapitalModule();
    }
    if (sectionKey === 'keuangan' && typeof initKeuanganModule === 'function') {
      initKeuanganModule();
    }

    if (window.innerWidth < 1024 && this.sidebarOpen) this.toggleSidebar(false);
    this.saveSessionState();
    this.renderSidebarMenu();
  },

  renderSidebarMenu() {
    const menuList = document.getElementById('sidebar-menu-list');
    if (!menuList || !window.DB.currentUser) return;

    const role = String(window.DB.currentUser.role || '').toUpperCase();
    let items = [];

    if (role === 'DEVELOPER') {
      items = [{ id: 'developer', label: 'Developer Console & Monitoring', icon: 'fa-terminal' }];
    } else if (window.DB.isExpired) {
      items = [{ id: 'maintenance', label: 'Upgrade & Pemeliharaan', icon: 'fa-screwdriver-wrench' }];
    } else if (role === 'OWNER' || role === 'ADMIN') {
      items = [
        { id: 'manajemen', label: 'Master Project, Shift & User', icon: 'fa-building-user' },
        { id: 'presensi', label: 'Rekap Presensi & Lembur', icon: 'fa-clipboard-check' },
        { id: 'hc', label: 'Human Capital (Cuti & SP)', icon: 'fa-user-doctor' },
        { id: 'keuangan', label: 'Keuangan, Payroll & Invoice', icon: 'fa-sack-dollar' },
        { id: 'infra', label: 'Infrastruktur Drive & DB', icon: 'fa-folder-tree' },
        { id: 'maintenance', label: 'Status Masa Aktif & Upgrade', icon: 'fa-shield-halved' }
      ];
    } else if (role === 'HRD') {
      items = [
        { id: 'manajemen', label: 'Master Project, Shift & User', icon: 'fa-building-user' },
        { id: 'presensi', label: 'Rekap Presensi & Lembur', icon: 'fa-clipboard-check' },
        { id: 'hc', label: 'Human Capital (Cuti & SP)', icon: 'fa-user-doctor' },
        { id: 'maintenance', label: 'Status Masa Aktif & Upgrade', icon: 'fa-shield-halved' }
      ];
    } else if (role === 'FINANCE') {
      items = [
        { id: 'keuangan', label: 'Dasbor Keuangan & Payroll', icon: 'fa-sack-dollar' },
        { id: 'presensi', label: 'Rekap Jam Kerja & Lembur', icon: 'fa-clipboard-check' },
        { id: 'maintenance', label: 'Status Masa Aktif & Upgrade', icon: 'fa-shield-halved' }
      ];
    } else {
      items = [
        { id: 'presensi', label: 'Absensi GPS & Lembur', icon: 'fa-location-dot' },
        { id: 'hc', label: 'Pengajuan Cuti & Izin', icon: 'fa-calendar-plus' },
        { id: 'keuangan', label: 'Slip Gaji & Klaim Saya', icon: 'fa-file-invoice-dollar' },
        { id: 'maintenance', label: 'Info Status Aplikasi', icon: 'fa-shield-halved' }
      ];
    }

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
        <span class="truncate">Ubah Nama & Password</span>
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
      if (u.role === 'DEVELOPER') {
        expEl.className = 'text-xs text-emerald-300 font-mono pt-1 border-t border-white/10';
        expEl.innerText = 'Aktif s/d: UNLIMITED';
      } else if (window.DB.isExpired) {
        expEl.className = 'text-xs text-rose-300 font-mono font-bold pt-1 border-t border-white/10';
        expEl.innerText = `EXPIRED: ${window.DB.expiredAt}`;
      } else {
        expEl.className = 'text-xs text-emerald-300 font-mono pt-1 border-t border-white/10';
        expEl.innerText = `Aktif s/d: ${window.DB.expiredAt || '-'}`;
      }
    }

    if (u.role !== 'DEVELOPER') {
      const isOfficeMgmt = this.isOfficeManagementRole(u.role);
      document.getElementById('maint-comp-info').innerText = `${window.DB.companyId} — ${window.DB.companyName}`;
      document.getElementById('maint-exp-date').innerText = window.DB.expiredAt || '-';
      document.getElementById('maint-owner-instruction').classList.toggle('hidden', !isOfficeMgmt);
      document.getElementById('maint-employee-instruction').classList.toggle('hidden', isOfficeMgmt);

      if (window.DB.isExpired) {
        document.getElementById('maint-badge-status').innerText = 'MASA AKTIF HABIS • WAJIB PEMELIHARAAN';
        document.getElementById('maint-heading-title').innerText = isOfficeMgmt
          ? 'Wajib Pemeliharaan Sistem ke Pengembang / Developer Aplikasi'
          : 'Hubungi HRD untuk Upgrade Pemeliharaan Aplikasi';
        document.getElementById('maint-sub-desc').innerText = isOfficeMgmt
          ? 'Akses operasional perusahaan ditangguhkan sementara hingga masa aktif diperpanjang oleh Developer.'
          : 'Aplikasi sedang dalam tahap pemeliharaan lisensi perusahaan.';
      } else {
        document.getElementById('maint-badge-status').innerText = 'LISENSI PERUSAHAAN AKTIF';
        document.getElementById('maint-heading-title').innerText = 'Status Masa Aktif & Pemeliharaan Sistem';
        document.getElementById('maint-sub-desc').innerText = `Layanan aplikasi perusahaan Anda aktif hingga ${window.DB.expiredAt}.`;
      }

      document.getElementById('card-company-folder-title').innerText = `📁 ${window.DB.companyName}`;
      const links = window.DB.links;
      const hasLinks = Boolean(links && links.companyFolderUrl);
      document.getElementById('fase1-sandbox-alert').classList.toggle('hidden', hasLinks);
      document.getElementById('infra-hierarchy-cards').classList.toggle('hidden', !hasLinks);

      if (hasLinks) {
        document.getElementById('link-sys-folder').href = links.sysFolderUrl;
        document.getElementById('link-master-users').href = links.masterUsersUrl;
        document.getElementById('link-company-folder').href = links.companyFolderUrl;
        document.getElementById('link-storage-folder').href = links.storageFolderUrl;
        document.getElementById('link-db-manajemen').href = links.dbManajemenUrl;
        document.getElementById('link-db-presensi').href = links.dbPresensiUrl;
        document.getElementById('link-db-hc').href = links.dbHCUrl;
        document.getElementById('link-db-keuangan').href = links.dbKeuanganUrl;
      }
    }

    this.applySubscriptionWatermarkState();
    this.switchSection(this.activeMainSection || this.getDefaultSectionForRole(u.role));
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

    if (!this.isGAS) {
      u.name = newName;
      this.saveSessionState();
      this.renderWorkspace();
      this.closeProfileModal();
      AppNotify.toast('Profil Diperbarui', 'Nama tampilan diperbarui pada mode preview lokal.', 'success');
      return;
    }

    btn.disabled = true;
    btn.innerText = 'Menyimpan...';

    google.script.run
      .withSuccessHandler((res) => {
        btn.disabled = false;
        btn.innerText = 'Simpan Perubahan';
        if (res && res.success) {
          u.name = res.updatedName || newName;
          const inList = window.DB.users.find(x => x.username === u.username);
          if (inList) inList.name = u.name;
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

  runManualDatabaseUpgrade() {
    if (!this.isGAS) {
      AppNotify.toast('Mode Preview', 'Upgrade skema database berjalan otomatis pada Google Apps Script.', 'info');
      return;
    }
    AppNotify.toast('Memperbarui Skema', 'Menyinkronkan kolom dan isolasi user perusahaan...', 'info');
    google.script.run
      .withSuccessHandler((res) => {
        if (res && res.success) {
          AppNotify.toast('Database Diperbarui', `Seluruh database telah mengikuti skema ${res.schemaVersion}.`, 'success');
          if (typeof initManajemenModule === 'function') initManajemenModule();
        } else {
          AppNotify.toast('Info', res?.message || 'Tidak ada database yang perlu diperbarui.', 'warning');
        }
      })
      .withFailureHandler((err) => {
        AppNotify.toast('Gagal Upgrade DB', String(err), 'error');
      })
      .upgradeExistingDatabases();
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

    const mainEl = document.getElementById('screen-main');
    const authEl = document.getElementById('screen-auth');
    if (mainEl) mainEl.classList.add('hidden');
    if (authEl) authEl.classList.remove('hidden');
    AppNotify.toast('Sesi Ditutup', reasonMsg, toastType);
  }
};

window.addEventListener('DOMContentLoaded', () => AppCore.init());
