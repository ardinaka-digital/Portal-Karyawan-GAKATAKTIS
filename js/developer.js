/* ============================================================================
   NAMA FILE: js/developer.js (LOGIKA KONSOL SUPER ADMIN: LIVE & MONITOR)
   ============================================================================ */

(function() {
  var devCompaniesList = [];

  function isBackendReady() {
    return typeof google !== 'undefined' && google.script && google.script.run;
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
      AppNotify.toast('Koneksi Bridge Belum Siap', 'Pastikan js/gas-bridge.js telah dimuat sebelum developer.js.', 'error');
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
