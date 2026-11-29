/**
 * ============================================================================
 * FILE: js/gas-bridge.js
 * Polyfill otomatis google.script.run untuk GitHub Pages Hybrid SPA
 * ============================================================================
 */
(function() {
  // GANTI DENGAN URL /exec WEB APP GOOGLE APPS SCRIPT ANDA
  var GAS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycby6VIv6g0bDonAWCkpHBF-MaSGOXNgTx6UCviewvbX4cOFuDs0NYHnBqoCwOaaJMXSz/exec';

  // Jika sudah berjalan di dalam iframe Google Apps Script asli, jangan timpa apa pun
  if (window.google && window.google.script && window.google.script.run) {
    window.IS_HYBRID_GITHUB = false;
    return;
  }

  window.IS_HYBRID_GITHUB = true;
  window.google = window.google || {};
  window.google.script = window.google.script || {};

  function executeRemoteGas(actionName, args, state) {
    if (!GAS_WEBAPP_URL || GAS_WEBAPP_URL.indexOf('PASTE_DEPLOYMENT_ID') !== -1) {
      var cfgErr = new Error('GAS_WEBAPP_URL di js/gas-bridge.js belum diisi dengan URL /exec.');
      if (typeof state.onFailure === 'function') state.onFailure(cfgErr, state.userObject);
      return;
    }

    // Gunakan text/plain agar tidak memicu CORS preflight OPTIONS di server Google
    fetch(GAS_WEBAPP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        action: actionName,
        args: args
      })
    })
    .then(function(response) {
      if (!response.ok) {
        throw new Error('HTTP Error ' + response.status + ' saat menghubungi server GAS.');
      }
      return response.text();
    })
    .then(function(rawText) {
      var parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (e) {
        throw new Error('Respon server bukan JSON valid (pastikan akses Web App diset ke "Anyone").');
      }

      if (parsed && parsed.__gasError) {
        var serverErr = new Error(parsed.message || 'Terjadi kesalahan di server GAS.');
        if (typeof state.onFailure === 'function') {
          state.onFailure(serverErr, state.userObject);
        } else {
          console.error('[GAS Bridge Error]', serverErr);
        }
        return;
      }

      if (typeof state.onSuccess === 'function') {
        state.onSuccess(parsed, state.userObject);
      }
    })
    .catch(function(err) {
      if (typeof state.onFailure === 'function') {
        state.onFailure(err, state.userObject);
      } else {
        console.error('[GAS Bridge Network Error]', err);
      }
    });
  }

  function createRunnerProxy(state) {
    return new Proxy(function() {}, {
      get: function(target, prop) {
        if (prop === 'withSuccessHandler') {
          return function(fn) {
            return createRunnerProxy(Object.assign({}, state, { onSuccess: fn }));
          };
        }
        if (prop === 'withFailureHandler') {
          return function(fn) {
            return createRunnerProxy(Object.assign({}, state, { onFailure: fn }));
          };
        }
        if (prop === 'withUserObject') {
          return function(obj) {
            return createRunnerProxy(Object.assign({}, state, { userObject: obj }));
          };
        }
        return function() {
          var args = Array.prototype.slice.call(arguments);
          executeRemoteGas(String(prop), args, state);
        };
      }
    });
  }

  // Inisialisasi proxy google.script.run
  Object.defineProperty(window.google.script, 'run', {
    get: function() {
      return createRunnerProxy({
        onSuccess: null,
        onFailure: null,
        userObject: null
      });
    }
  });
})();
