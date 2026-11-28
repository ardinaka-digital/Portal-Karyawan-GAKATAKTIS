/* ============================================================================
 * KONFIGURASI GLOBAL & STATE DATABASE (GAKA TAKTIS v14.7)
 * ============================================================================ */

const SESSION_STORAGE_KEY = 'MYCOMPANY_ACTIVE_SESSION_V14_7';
const UI_PREF_STORAGE_KEY = 'MYCOMPANY_UI_PREFS_V14_7';
const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 Jam

// Isi URL Web App Google Apps Script di sini nanti jika ingin dihubungkan ke backend live
const APP_CONFIG = {
  GAS_WEBAPP_URL: '',
  MODULES: [
    { slotId: 'slot-login', file: 'modules/login.html' },
    { slotId: 'slot-developer', file: 'modules/developer.html' },
    { slotId: 'slot-manajemen', file: 'modules/manajemen.html' },
    { slotId: 'slot-presensi', file: 'modules/presensi.html' },
    { slotId: 'slot-humancapital', file: 'modules/humancapital.html' },
    { slotId: 'slot-keuangan', file: 'modules/keuangan.html' }
  ]
};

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
