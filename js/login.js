/* ============================================================================
 * LOGIKA HALAMAN LOGIN, REGISTRASI, SPLASH SCREEN & CAROUSEL (js/login.js)
 * ============================================================================ */

// 1. PENGENDALI SPLASH SCREEN AKTIVITAS TIM (SAAT LOGIN / REGISTRASI)
const GakaLoginSplash = (function () {
  let shownAt = 0;
  let stepTimer = null;
  let progressTimer = null;
  let currentPct = 15;

  const MODE_CONFIG = {
    login: {
      subtitle: 'Memverifikasi autentikasi 3-lapis & menghubungkan modul operasional...',
      steps: [
        '1. Verifikasi Kredensial',
        '2. Isolasi Tenant & Kuota',
        '3. Sinkronisasi Shift & GPS',
        '4. Membuka Workspace'
      ]
    },
    register: {
      subtitle: 'Membangun folder Drive terisolasi, 4 database PSAK & mengirim info akun Owner...',
      steps: [
        '1. Folder Drive & Arsip',
        '2. Buat 4 Database PT',
        '3. Master Shift & Site',
        '4. Kirim Email Owner'
      ]
    }
  };

  function renderSteps(steps, activeIndex) {
    const container = document.getElementById('gaka-splash-steps');
    if (!container) return;
    container.innerHTML = steps.map((label, idx) => {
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

      return `
        <div class="px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all ${cls}">
          ${icon}
          <span class="truncate">${label}</span>
        </div>
      `;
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
    if (stepTimer) {
      clearInterval(stepTimer);
      stepTimer = null;
    }
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  }

  return {
    show: function (mode) {
      clearTimers();
      const cfg = MODE_CONFIG[mode] || MODE_CONFIG.login;
      const overlay = document.getElementById('gaka-login-splash-overlay');
      const subtitleEl = document.getElementById('gaka-splash-subtitle');
      if (!overlay) return;

      if (subtitleEl) subtitleEl.textContent = cfg.subtitle;
      let activeStep = 0;
      renderSteps(cfg.steps, activeStep);
      setProgress(16);

      overlay.classList.remove('hidden');
      overlay.classList.add('flex');
      requestAnimationFrame(() => {
        overlay.classList.remove('opacity-0');
        overlay.classList.add('opacity-100');
      });

      shownAt = Date.now();

      stepTimer = setInterval(() => {
        if (activeStep < cfg.steps.length - 1) {
          activeStep++;
          renderSteps(cfg.steps, activeStep);
        }
      }, 550);

      progressTimer = setInterval(() => {
        if (currentPct < 92) {
          setProgress(currentPct + (currentPct < 60 ? 7 : 3));
        }
      }, 220);
    },

    completeAndProceed: function (callback) {
      const minDurationMs = 2150;
      const elapsed = Date.now() - shownAt;
      const remaining = Math.max(0, minDurationMs - elapsed);

      setTimeout(() => {
        clearTimers();
        const container = document.getElementById('gaka-splash-steps');
        if (container) {
          container.querySelectorAll('div').forEach((el) => {
            el.className = 'px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-semibold';
            const ico = el.querySelector('i');
            if (ico) ico.className = 'fa-solid fa-circle-check text-emerald-600 dark:text-emerald-400';
          });
        }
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
            }, 260);
          } else if (typeof callback === 'function') {
            callback();
          }
        }, 320);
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
      }, 220);
    }
  };
})();

// 2. SINKRONISASI MODE GELAP / TERANG (LIGHT & DARK MODE)
function syncGakaThemeButtonUI() {
  const isDark = document.documentElement.classList.contains('dark');
  const icon = document.getElementById('login-theme-icon');
  const label = document.getElementById('login-theme-label');
  if (icon) {
    icon.className = isDark ? 'fa-solid fa-sun text-sm text-amber-400' : 'fa-solid fa-moon text-sm text-slate-700';
  }
  if (label) {
    label.textContent = isDark ? 'Mode Terang' : 'Mode Gelap';
  }
}

function toggleGakaColorMode() {
  if (typeof AppTheme !== 'undefined' && typeof AppTheme.toggleColorMode === 'function') {
    AppTheme.toggleColorMode();
  } else {
    const htmlEl = document.documentElement;
    const nextDark = !htmlEl.classList.contains('dark');
    htmlEl.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('gaka_color_mode', nextDark ? 'dark' : 'light');
    } catch (e) {}
  }
  syncGakaThemeButtonUI();
}

// 3. KONTROL AUTENTIKASI & REGISTRASI (TERHUBUNG PENUH DENGAN AppCore & Login.gs)
function switchAuthTab(tabName) {
  const isLogin = tabName === 'login';
  document.getElementById('form-login-box').classList.toggle('hidden', !isLogin);
  document.getElementById('form-register-box').classList.toggle('hidden', isLogin);

  document.getElementById('btn-auth-tab-login').className = isLogin
    ? 'py-2.5 rounded-lg font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs transition cursor-pointer'
    : 'py-2.5 rounded-lg font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer';
  document.getElementById('btn-auth-tab-register').className = !isLogin
    ? 'py-2.5 rounded-lg font-bold bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs transition cursor-pointer'
    : 'py-2.5 rounded-lg font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer';
}

function toggleGakaPasswordVisibility() {
  const input = document.getElementById('login-password');
  const icon = document.getElementById('gaka-eye-icon');
  if (!input || !icon) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  icon.className = isHidden ? 'fa-solid fa-eye-slash text-teal-600 dark:text-teal-400' : 'fa-solid fa-eye';
}

function handleAuthRegister(event) {
  event.preventDefault();
  const btn = document.getElementById('btn-register-submit');
  const payload = {
    companyName: document.getElementById('reg-company-name').value.trim(),
    ownerName: document.getElementById('reg-owner-name').value.trim(),
    ownerEmail: document.getElementById('reg-owner-email').value.trim(),
    ownerWhatsapp: document.getElementById('reg-owner-whatsapp').value.trim(),
    ownerUsername: document.getElementById('reg-owner-username').value.trim(),
    ownerPassword: document.getElementById('reg-owner-password').value.trim()
  };

  GakaLoginSplash.show('register');

  if (typeof AppCore === 'undefined' || !AppCore.isGAS) {
    GakaLoginSplash.completeAndProceed(() => {
      if (typeof AppNotify !== 'undefined') {
        AppNotify.toast('Registrasi Berhasil', `Workspace '${payload.companyName}' aktif.`, 'success');
      }
      if (typeof AppCore !== 'undefined') {
        AppCore.enterMainApp({
          companyId: 'CMP-001-7K4M9X',
          companyName: payload.companyName,
          expiredAt: '2026-12-31',
          links: null,
          user: { username: payload.ownerUsername, name: payload.ownerName, role: 'OWNER', jabatan: 'Owner Agensi' }
        });
      }
    });
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Mengaktifkan Workspace &amp; Mengirim Info...</span>`;

  google.script.run
    .withSuccessHandler((res) => {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-rocket"></i><span>Daftar &amp; Aktifkan Workspace</span>`;
      if (res && res.success) {
        GakaLoginSplash.completeAndProceed(() => {
          const emailInfo = res.emailSent
            ? ` Informasi akun telah dikirim ke ${payload.ownerEmail}.`
            : ` Workspace aktif (email tidak terkirim: ${res.emailNote || 'cek kuota email'}).`;
          AppNotify.toast('Terima Kasih, Registrasi Berhasil', `Workspace '${res.companyName}' (${res.companyId}) aktif.${emailInfo}`, 'success');
          AppCore.enterMainApp(res);
        });
      } else {
        GakaLoginSplash.hideImmediate();
        AppNotify.toast('Pendaftaran Gagal', res?.message || 'Terjadi kendala saat pendaftaran.', 'error');
      }
    })
    .withFailureHandler((err) => {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-rocket"></i><span>Daftar &amp; Aktifkan Workspace</span>`;
      GakaLoginSplash.hideImmediate();
      AppNotify.toast('Error Server', String(err), 'error');
    })
    .registerCompanyInfrastructure(payload);
}

function handleAuthLogin(event) {
  if (event) event.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value.trim();
  const btn = document.getElementById('btn-login-submit');

  GakaLoginSplash.show('login');

  if (typeof AppCore === 'undefined' || !AppCore.isGAS) {
    const isDev = username.toLowerCase() === 'kaikai';
    GakaLoginSplash.completeAndProceed(() => {
      if (typeof AppCore !== 'undefined') {
        AppCore.enterMainApp({
          companyId: isDev ? 'DEV-MASTER' : 'CMP-001-7K4M9X',
          companyName: isDev ? 'GaKa Taktis Developer Console' : 'PT Batam Karya Utama',
          expiredAt: isDev ? 'UNLIMITED' : '2026-12-31',
          links: null,
          user: isDev
            ? { username: 'kaikai', name: 'Andi Ramadhan (Developer)', role: 'DEVELOPER', jabatan: 'System Architect' }
            : { username: username || 'owner', name: 'Andi Ramadhan', role: 'OWNER', jabatan: 'Owner Agensi' }
        });
      }
    });
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>Memverifikasi Akun...</span>`;

  google.script.run
    .withSuccessHandler((res) => {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-arrow-right-to-bracket"></i><span>Masuk ke Workspace</span>`;
      if (res && res.success) {
        GakaLoginSplash.completeAndProceed(() => {
          AppNotify.toast('Login Berhasil', `Selamat datang kembali, ${res.user.name}.`, 'success');
          AppCore.enterMainApp(res);
        });
      } else {
        GakaLoginSplash.hideImmediate();
        AppNotify.toast('Akses Ditolak', res?.message || 'Username atau password salah.', 'error');
      }
    })
    .withFailureHandler((err) => {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-arrow-right-to-bracket"></i><span>Masuk ke Workspace</span>`;
      GakaLoginSplash.hideImmediate();
      AppNotify.toast('Error Login', String(err), 'error');
    })
    .authenticateUser(username, password);
}

// 4. INISIALISASI MODUL LOGIN (DIPANGGIL OTOMATIS OLEH AppCore SETELAH HTML DIMUAT)
let gakaHeroCarouselInitialized = false;

function initLoginModule() {
  try {
    const saved = localStorage.getItem('gaka_color_mode');
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
  syncGakaThemeButtonUI();

  if (gakaHeroCarouselInitialized) return;
  gakaHeroCarouselInitialized = true;

  const observer = new MutationObserver(() => syncGakaThemeButtonUI());
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  const SLIDE_LABELS = [
    '01 / 07 • Ekosistem Tenaga Alih Daya',
    '02 / 07 • Pilar 1: Multi-Tenant & Keamanan',
    '03 / 07 • Pilar 2: Multi-Site & Invoice Client',
    '04 / 07 • Pilar 3: Time-Tracking GPS Multi-Titik',
    '05 / 07 • Pilar 4: Human Capital & Talent Pool',
    '06 / 07 • Pilar 5: Akuntansi PSAK & Payroll',
    '07 / 07 • Pilar 6: Kendali Multi-Tasking'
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

    slides.forEach((el, i) => {
      el.classList.toggle('hidden', i !== currentIndex);
    });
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
    if (e.touches && e.touches.length) {
      touchStartX = e.touches[0].clientX;
      isHovered = true;
    }
  };

  window.handleHeroTouchEnd = function (e) {
    isHovered = false;
    if (!e.changedTouches || !e.changedTouches.length) return;
    const diffX = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(diffX) > 45) {
      if (diffX < 0) window.nextHeroSlide();
      else window.prevHeroSlide();
    }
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
    if (caption && descText) {
      caption.textContent = descText.toUpperCase();
    }
  };

  setInterval(() => {
    const authScreen = document.getElementById('screen-auth');
    if (!authScreen || authScreen.classList.contains('hidden')) return;
    if (!isAutoplay || isHovered) return;

    elapsedMs += TICK_MS;
    const progress = document.getElementById('gaka-slide-progress');
    if (progress) {
      progress.style.width = Math.min((elapsedMs / DURATION_MS) * 100, 100) + '%';
    }
    if (elapsedMs >= DURATION_MS) {
      renderSlide(currentIndex + 1);
    }
  }, TICK_MS);
}
