/* ============================================================================
   NAMA FILE: js/keuangan.js (LOGIKA FINOUTSOURCE ERP & ROUTER KARYAWAN SPA)
   ============================================================================ */

(function() {
  try {
    // ============================================================================
    // STATE MODUL KEUANGAN MANAJEMEN (MODE PRODUKSI — HYBRID SPA SAFE)
    // ============================================================================
    var KEU_STATE = {
      companyId: '',
      companyName: '',
      userRole: '',
      projects: [],
      banks: [],
      coaList: [],
      riwayatList: [],
      empPendingReqs: [],
      pendingSelectEl: null,
      activeSyncBagian: 'COGS',
      syncItemsCache: [],
      activeSubReport: 'jurnal',
      currentDataset: null,
      currentTitle: ''
    };

    var KEU_CATEGORIES = {
      COGS: [
        'Gaji Pokok & Tunjangan Site',
        'Upah Lembur Tenaga Kerja Site',
        'Iuran BPJS Kesehatan & TK (Perusahaan)'
      ],
      AKRUAL: [
        'Cadangan THR Karyawan (1/12)',
        'Cadangan Kompensasi Akhir PKWT',
        'Potongan BPJS Karyawan',
        'Potongan PPh Pasal 21 Karyawan',
        'Potongan Kasbon Karyawan',
        'Potongan Seragam Karyawan',
        'Potongan Denda Keterlambatan / Absensi'
      ],
      PENDAPATAN: [
        'Reimburse Gaji & Tunjangan Klien',
        'Management Fee / Jasa Pengelolaan',
        'Pelunasan Tagihan Kasgro Klien',
        'Pelunasan Piutang Usaha Bulan Lalu'
      ],
      OPERASIONAL: [
        'Beban Operasional & Supervisi Site',
        'Beban Rekrutmen, Pelatihan & MCU',
        'Pemakaian Seragam Site (Non-Kas)',
        'Pengadaan Stok Seragam & APD',
        'Pencairan Kasbon Karyawan',
        'Pencairan Kasgro / Dana Talangan Klien',
        'Pembayaran Utang Usaha / Vendor',
        'Beban Overhead & Administrasi HO',
        'Penyusutan Aset Tetap (Non-Kas)'
      ]
    };

    function notifyUser(msg, type) {
      if (typeof AppNotify !== 'undefined' && AppNotify && typeof AppNotify.toast === 'function') {
        AppNotify.toast(msg, type || 'info');
      } else {
        console.log('[Keuangan]', msg);
      }
    }

    function formatRp(num) {
      var val = Math.round(Number(num) || 0);
      var sign = val < 0 ? '-' : '';
      return sign + 'Rp ' + Math.abs(val).toLocaleString('id-ID');
    }

    function esc(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function setStatus(msg, isLoading, isError) {
      var msgEl = document.getElementById('keu-status-msg');
      var spinEl = document.getElementById('keu-status-spinner');
      if (msgEl) {
        msgEl.textContent = msg;
        msgEl.className = isError ? 'text-rose-600 font-bold' : 'text-slate-600 dark:text-slate-400';
      }
      if (spinEl) {
        if (isLoading) spinEl.classList.remove('hidden');
        else spinEl.classList.add('hidden');
      }
    }

    function resolveJournalDate(rawDate, idPeriode) {
      if (rawDate && String(rawDate).trim() !== '') return String(rawDate).trim();
      var p = String(idPeriode || '').trim();
      if (/^\d{4}-\d{2}$/.test(p)) return p + '-28';
      var m = p.match(/^(\d{4}-\d{2})/);
      return m ? (m[1] + '-28') : '';
    }

    /**
     * Lazy-loader Portal Keuangan Karyawan (modules/keuangan2.html + css + js)
     * Menggantikan <?!= include('Keuangan2'); ?> saat berjalan di GitHub Pages SPA
     */
    function loadKeuanganKaryawanPortal(callback) {
      if (document.getElementById('keu-restricted-screen')) {
        if (typeof callback === 'function') callback();
        return;
      }

      var slot = document.getElementById('keu-karyawan-portal-slot');
      if (!slot) return;

      if (!document.getElementById('css-keuangan2')) {
        var link = document.createElement('link');
        link.id = 'css-keuangan2';
        link.rel = 'stylesheet';
        link.href = 'css/keuangan2.css';
        document.head.appendChild(link);
      }

      fetch('modules/keuangan2.html')
        .then(function(res) {
          if (!res.ok) throw new Error('Gagal memuat modules/keuangan2.html');
          return res.text();
        })
        .then(function(html) {
          slot.innerHTML = html;
          if (typeof window.initKeuanganKaryawanModule === 'function') {
            if (typeof callback === 'function') callback();
            return;
          }
          var script = document.getElementById('js-keuangan2');
          if (!script) {
            script = document.createElement('script');
            script.id = 'js-keuangan2';
            script.src = 'js/keuangan2.js';
            script.onload = function() {
              if (typeof callback === 'function') callback();
            };
            document.body.appendChild(script);
          }
        })
        .catch(function(err) {
          console.error('[Keuangan Router]', err);
          notifyUser('Gagal memuat portal keuangan karyawan.', 'error');
        });
    }

    // ============================================================================
    // AUTO-MAPPING COA DOUBLE-ENTRY REAL-TIME
    // ============================================================================
    window.keuGetCoaMapping = function(bagian, kategori, bankCoa) {
      var bCoa = bankCoa || '1-101';
      var kat = String(kategori || '');

      if (bagian === 'COGS') {
        if (kat.indexOf('BPJS') !== -1) {
          return { debit: '5-102', kredit: '2-104', label: 'D: 5-102 | K: 2-104', isNonKas: false };
        }
        return { debit: '5-101', kredit: '2-107', label: 'D: 5-101 | K: 2-107', isNonKas: false };
      }

      if (bagian === 'AKRUAL') {
        if (kat.indexOf('THR') !== -1) return { debit: '5-103', kredit: '2-105', label: 'D: 5-103 | K: 2-105', isNonKas: false };
        if (kat.indexOf('PKWT') !== -1) return { debit: '5-104', kredit: '2-106', label: 'D: 5-104 | K: 2-106', isNonKas: false };
        if (kat.indexOf('BPJS') !== -1) return { debit: '2-107', kredit: '2-104', label: 'D: 2-107 | K: 2-104', isNonKas: false };
        if (kat.indexOf('PPh 21') !== -1) return { debit: '2-107', kredit: '2-103', label: 'D: 2-107 | K: 2-103', isNonKas: false };
        if (kat.indexOf('Kasbon') !== -1) return { debit: '2-107', kredit: '1-106', label: 'D: 2-107 | K: 1-106', isNonKas: false };
        if (kat.indexOf('Seragam') !== -1) return { debit: '2-107', kredit: '1-107', label: 'D: 2-107 | K: 1-107', isNonKas: false };
        return { debit: '2-107', kredit: '4-201', label: 'D: 2-107 | K: 4-201', isNonKas: false };
      }

      if (bagian === 'PENDAPATAN') {
        if (kat.indexOf('Piutang Usaha') !== -1) {
          return { debit: bCoa, kredit: '1-104', label: 'D: ' + bCoa + ' | K: 1-104', isNonKas: false };
        }
        if (kat.indexOf('Kasgro') !== -1) {
          return { debit: bCoa + ' / 1-104', kredit: '1-105', label: 'D: ' + bCoa + ' | K: 1-105', isNonKas: false };
        }
        if (kat.indexOf('Management Fee') !== -1) {
          return { debit: bCoa + ' / 1-104', kredit: '4-102', label: 'D: ' + bCoa + ' | K: 4-102', isNonKas: false };
        }
        return { debit: bCoa + ' / 1-104', kredit: '4-101', label: 'D: ' + bCoa + ' | K: 4-101', isNonKas: false };
      }

      if (bagian === 'OPERASIONAL') {
        if (kat.indexOf('Pemakaian Seragam') !== -1) {
          return { debit: '5-107', kredit: '1-107', label: 'D: 5-107 | K: 1-107 (NON-KAS)', isNonKas: true };
        }
        if (kat.indexOf('Penyusutan') !== -1) {
          return { debit: '6-102', kredit: '1-202', label: 'D: 6-102 | K: 1-202 (NON-KAS)', isNonKas: true };
        }
        if (kat.indexOf('Pembayaran Utang') !== -1) {
          return { debit: '2-101', kredit: bCoa, label: 'D: 2-101 | K: ' + bCoa, isNonKas: false };
        }
        if (kat.indexOf('Rekrutmen') !== -1 || kat.indexOf('MCU') !== -1) {
          return { debit: '5-106', kredit: bCoa, label: 'D: 5-106 | K: ' + bCoa, isNonKas: false };
        }
        if (kat.indexOf('Stok Seragam') !== -1) {
          return { debit: '1-107', kredit: bCoa, label: 'D: 1-107 | K: ' + bCoa, isNonKas: false };
        }
        if (kat.indexOf('Kasbon') !== -1) {
          return { debit: '1-106', kredit: bCoa, label: 'D: 1-106 | K: ' + bCoa, isNonKas: false };
        }
        if (kat.indexOf('Kasgro') !== -1) {
          return { debit: '1-105', kredit: bCoa, label: 'D: 1-105 | K: ' + bCoa, isNonKas: false };
        }
        if (kat.indexOf('Overhead') !== -1) {
          return { debit: '6-101', kredit: bCoa, label: 'D: 6-101 | K: ' + bCoa, isNonKas: false };
        }
        return { debit: '5-105', kredit: bCoa, label: 'D: 5-105 | K: ' + bCoa, isNonKas: false };
      }

      return { debit: '', kredit: '', label: '-', isNonKas: false };
    };

    // ============================================================================
    // 1. AUTO-INIT & ROUTER ROLE (MANAJEMEN vs KARYAWAN di keuangan2.html)
    // ============================================================================
    window.initKeuanganModule = function(forceReload) {
      var sessionObj = {};
      try {
        sessionObj = JSON.parse(localStorage.getItem('MYCOMPANY_ACTIVE_SESSION_V14_7') || '{}');
      } catch (e) {}

      var companyId = (window.DB && window.DB.companyId) ? window.DB.companyId : (sessionObj.companyId || '');
      var companyName = (window.DB && window.DB.companyName) ? window.DB.companyName : (sessionObj.companyName || companyId);
      var userRole = (window.DB && window.DB.currentUser && window.DB.currentUser.role)
        ? String(window.DB.currentUser.role).toUpperCase().trim()
        : String((sessionObj.currentUser && sessionObj.currentUser.role) || '').toUpperCase().trim();

      KEU_STATE.companyId = companyId;
      KEU_STATE.companyName = companyName;
      KEU_STATE.userRole = userRole;

      var workspaceEl = document.getElementById('keu-main-workspace');

      if (userRole === 'KARYAWAN') {
        if (workspaceEl) workspaceEl.classList.add('hidden');
        loadKeuanganKaryawanPortal(function() {
          var restrictedEl = document.getElementById('keu-restricted-screen');
          if (restrictedEl) restrictedEl.classList.remove('hidden');
          if (typeof window.initKeuanganKaryawanModule === 'function') {
            window.initKeuanganKaryawanModule(forceReload);
          }
        });
        return;
      } else {
        var restrictedEl = document.getElementById('keu-restricted-screen');
        if (restrictedEl) restrictedEl.classList.add('hidden');
        if (workspaceEl) workspaceEl.classList.remove('hidden');
      }

      var badgeComp = document.getElementById('keu-badge-company');
      if (badgeComp) {
        badgeComp.textContent = (companyName || 'Perusahaan') + (companyId ? ' (' + companyId + ')' : '');
      }

      var inpPeriode = document.getElementById('keu-inp-periode');
      if (inpPeriode && !inpPeriode.value) {
        var now = new Date();
        inpPeriode.value = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      }
      var activePeriode = inpPeriode ? inpPeriode.value : '';

      if (!companyId) {
        setStatus('Menunggu sesi perusahaan aktif...', false, false);
        return;
      }

      setStatus('Memuat Master Bank, Daftar Proyek & Arsip Keuangan dari Google Sheets...', true, false);

      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) {
            setStatus(res ? res.message : 'Gagal memuat database keuangan.', false, true);
            notifyUser(res ? res.message : 'Gagal memuat modul keuangan.', 'error');
            return;
          }

          KEU_STATE.companyName = res.companyName || KEU_STATE.companyName;
          KEU_STATE.projects = res.projects || [];
          KEU_STATE.banks = res.banks || [];
          KEU_STATE.coaList = res.coaList || [];
          KEU_STATE.riwayatList = res.riwayatList || [];
          KEU_STATE.empPendingReqs = res.pendingRequests || [];

          if (badgeComp) {
            badgeComp.textContent = KEU_STATE.companyName + ' (' + KEU_STATE.companyId + ')';
          }
          document.getElementById('keu-hdr-bank-count').textContent = KEU_STATE.banks.length;
          document.getElementById('keu-hdr-periode-count').textContent = KEU_STATE.riwayatList.length;
          document.getElementById('keu-emp-queue-count').textContent = KEU_STATE.empPendingReqs.length;

          renderBankSaldoCards();
          renderPayrollBpjsBankSelectors();
          renderRiwayatTable();
          populateKonsolidasiFilters();

          loadPeriodeOrCarryForward(activePeriode);
          keuFetchEmpPendingRequests(true);
          setStatus('Terhubung ke Database Produksi (' + KEU_STATE.companyName + ')', false, false);
        })
        .withFailureHandler(function(err) {
          setStatus('Gagal terhubung ke server: ' + err.message, false, true);
          notifyUser('Error server: ' + err.message, 'error');
        })
        .bootstrapKeuanganCompany(companyId, activePeriode);
    };

    // ============================================================================
    // LOGIKA LOAD PERIODE TERSIMPAN ATAU AUTO CARRY-FORWARD BULAN SEBELUMNYA
    // ============================================================================
    function loadPeriodeOrCarryForward(targetPeriode) {
      var cfBadge = document.getElementById('keu-carryforward-badge');
      if (cfBadge) cfBadge.classList.add('hidden');

      var existing = null;
      for (var i = 0; i < KEU_STATE.riwayatList.length; i++) {
        if (KEU_STATE.riwayatList[i].id_periode === targetPeriode) {
          existing = KEU_STATE.riwayatList[i];
          break;
        }
      }
      if (existing) {
        applySavedPeriodeToForm(existing, false);
        return;
      }

      ['COGS', 'AKRUAL', 'PENDAPATAN', 'OPERASIONAL'].forEach(function(bag) {
        var tbody = document.getElementById('keu-tbody-' + bag);
        if (tbody) tbody.innerHTML = '';
      });

      var prevCandidates = KEU_STATE.riwayatList
        .filter(function(p) { return p.id_periode < targetPeriode; })
        .sort(function(a, b) { return b.id_periode.localeCompare(a.id_periode); });

      if (prevCandidates.length > 0) {
        var prevP = prevCandidates[0];
        var prevEngine = computeAccountingEngine(prevP, prevP.details || [], KEU_STATE.banks, KEU_STATE.coaList);

        var endingBankMap = {};
        prevEngine.neraca.bankDetail.forEach(function(b) {
          endingBankMap[b.kode] = Math.max(0, Math.round(b.akhir));
        });

        renderBankSaldoCards(endingBankMap);
        document.getElementById('keu-awal-piutang').value = Math.max(0, Math.round(prevEngine.neraca.piutangUsaha));
        document.getElementById('keu-awal-kasgro').value = Math.max(0, Math.round(prevEngine.neraca.piutangKasgro));
        document.getElementById('keu-awal-kasbon').value = Math.max(0, Math.round(prevEngine.neraca.piutangKasbon));
        document.getElementById('keu-awal-seragam').value = Math.max(0, Math.round(prevEngine.neraca.persediaanSeragam));
        document.getElementById('keu-awal-aset-tetap').value = Math.max(0, Math.round(prevEngine.neraca.asetTetap));
        document.getElementById('keu-awal-akum-susut').value = Math.max(0, Math.round(prevEngine.neraca.akumPenyusutan));
        document.getElementById('keu-awal-utang').value = Math.max(0, Math.round(prevEngine.neraca.utangUsaha));
        document.getElementById('keu-awal-modal').value = Math.max(0, Math.round(prevEngine.neraca.modalDisetor));

        if (cfBadge) {
          cfBadge.innerHTML = '<i class="fas fa-history mr-1"></i>Saldo Awal ditarik otomatis dari Saldo Akhir ' + esc(prevP.id_periode);
          cfBadge.classList.remove('hidden');
        }
      } else {
        renderBankSaldoCards({});
        ['keu-awal-piutang', 'keu-awal-kasgro', 'keu-awal-kasbon', 'keu-awal-seragam',
         'keu-awal-aset-tetap', 'keu-awal-akum-susut', 'keu-awal-utang', 'keu-awal-modal'
        ].forEach(function(id) { document.getElementById(id).value = 0; });
      }

      ['keu-kpi-hc-diminta', 'keu-kpi-hc-terisi', 'keu-kpi-turnover', 'keu-kpi-billable', 'keu-kpi-overdue'].forEach(function(id) {
        document.getElementById(id).value = 0;
      });
      document.getElementById('keu-inp-cakupan').value = 'Konsolidasi All Site';

      keuRecalcAll();
    }

    window.keuOnPeriodeSelectorChange = function() {
      var periode = document.getElementById('keu-inp-periode').value;
      if (!periode) return;
      loadPeriodeOrCarryForward(periode);
      notifyUser('Periode aktif diubah ke ' + periode, 'info');
    };

    function applySavedPeriodeToForm(p, switchTab) {
      document.getElementById('keu-inp-periode').value = p.id_periode;
      document.getElementById('keu-inp-cakupan').value = p.cakupan_site || 'Konsolidasi All Site';
      renderBankSaldoCards(p.saldo_bank_map || {});

      document.getElementById('keu-awal-piutang').value = p.saldo_piutang_usaha || 0;
      document.getElementById('keu-awal-kasgro').value = p.saldo_kasgro || 0;
      document.getElementById('keu-awal-kasbon').value = p.saldo_kasbon || 0;
      document.getElementById('keu-awal-seragam').value = p.saldo_seragam || 0;
      document.getElementById('keu-awal-aset-tetap').value = p.aset_tetap || 0;
      document.getElementById('keu-awal-akum-susut').value = p.akum_penyusutan || 0;
      document.getElementById('keu-awal-utang').value = p.utang_usaha_awal || 0;
      document.getElementById('keu-awal-modal').value = p.modal_disetor || 0;

      document.getElementById('keu-kpi-hc-diminta').value = p.hc_diminta || 0;
      document.getElementById('keu-kpi-hc-terisi').value = p.hc_terisi || 0;
      document.getElementById('keu-kpi-turnover').value = p.hc_turnover || 0;
      document.getElementById('keu-kpi-billable').value = p.billable_rate || 0;
      document.getElementById('keu-kpi-overdue').value = p.ar_overdue || 0;

      if (p.rekening_payroll_coa) {
        var selPay = document.getElementById('keu-rek-payroll');
        if (selPay) selPay.value = p.rekening_payroll_coa;
      }
      if (p.rekening_bpjs_coa) {
        var selBpjs = document.getElementById('keu-rek-bpjs');
        if (selBpjs) selBpjs.value = p.rekening_bpjs_coa;
      }

      ['COGS', 'AKRUAL', 'PENDAPATAN', 'OPERASIONAL'].forEach(function(bag) {
        document.getElementById('keu-tbody-' + bag).innerHTML = '';
      });

      (p.details || []).forEach(function(d) {
        keuAddRow(d.tipe_bagian, d);
      });

      keuRecalcAll();
      if (switchTab) keuSwitchMainTab('input');
    }

    // ============================================================================
    // MULTI-BANK DINAMIS (SALDO AWAL & DROPDOWN BARIS)
    // ============================================================================
    function renderBankSaldoCards(overrideMap) {
      var container = document.getElementById('keu-bank-saldo-cards');
      if (!container) return;

      var currentVals = overrideMap || {};
      if (!overrideMap) {
        container.querySelectorAll('input[data-bank-coa]').forEach(function(inp) {
          currentVals[inp.getAttribute('data-bank-coa')] = Number(inp.value) || 0;
        });
      }

      container.innerHTML = KEU_STATE.banks.map(function(b) {
        var val = currentVals[b.kode_coa] !== undefined ? currentVals[b.kode_coa] : 0;
        return [
          '<div class="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3">',
            '<div class="flex items-center justify-between gap-1 mb-1">',
              '<span class="text-xs font-extrabold text-slate-800 dark:text-white truncate">' + esc(b.nama_bank) + '</span>',
              '<span class="keu-coa-pill px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-bold">' + esc(b.kode_coa) + '</span>',
            '</div>',
            '<div class="text-[11px] text-slate-500 mb-2">No. Rek: <span class="font-mono">' + esc(b.no_rekening || '-') + '</span></div>',
            '<input type="number" data-bank-coa="' + esc(b.kode_coa) + '" value="' + val + '" min="0" oninput="keuRecalcAll()" ',
              'class="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-right font-mono font-bold focus:ring-2 focus:ring-indigo-500" />',
          '</div>'
        ].join('');
      }).join('');
    }

    function renderPayrollBpjsBankSelectors() {
      var selPay = document.getElementById('keu-rek-payroll');
      var selBpjs = document.getElementById('keu-rek-bpjs');
      var selApprove = document.getElementById('keu-emp-approve-bank');
      if (!selPay || !selBpjs) return;

      var prevPay = selPay.value || '1-102';
      var prevBpjs = selBpjs.value || '1-101';
      var prevApp = selApprove ? (selApprove.value || '1-101') : '1-101';

      var opts = KEU_STATE.banks.map(function(b) {
        return '<option value="' + esc(b.kode_coa) + '">' + esc(b.kode_coa) + ' — ' + esc(b.nama_bank) + '</option>';
      }).join('');

      selPay.innerHTML = opts;
      selBpjs.innerHTML = opts;
      if (selApprove) selApprove.innerHTML = opts;

      if (KEU_STATE.banks.some(function(b) { return b.kode_coa === prevPay; })) selPay.value = prevPay;
      if (KEU_STATE.banks.some(function(b) { return b.kode_coa === prevBpjs; })) selBpjs.value = prevBpjs;
      if (selApprove && KEU_STATE.banks.some(function(b) { return b.kode_coa === prevApp; })) selApprove.value = prevApp;
    }

    function buildBankOptionsHtml(selectedCoa) {
      var target = selectedCoa || (KEU_STATE.banks[0] ? KEU_STATE.banks[0].kode_coa : '1-101');
      var html = KEU_STATE.banks.map(function(b) {
        var sel = b.kode_coa === target ? 'selected' : '';
        return '<option value="' + esc(b.kode_coa) + '" ' + sel + '>' + esc(b.kode_coa) + ' • ' + esc(b.nama_bank) + '</option>';
      }).join('');
      html += '<option value="__ADD_NEW_BANK__" class="font-bold text-indigo-700 bg-indigo-50">+ Ketik Bank Baru...</option>';
      return html;
    }

    function buildSiteOptionsHtml(selectedSite) {
      var list = KEU_STATE.projects.length > 0
        ? KEU_STATE.projects.map(function(p) { return p.project_name; })
        : ['Kantor Pusat (HO)'];

      if (selectedSite && list.indexOf(selectedSite) === -1) {
        list.unshift(selectedSite);
      }

      return list.map(function(name) {
        var sel = name === selectedSite ? 'selected' : '';
        return '<option value="' + esc(name) + '" ' + sel + '>' + esc(name) + '</option>';
      }).join('');
    }

    window.keuOnRowBankChange = function(selEl) {
      if (selEl.value === '__ADD_NEW_BANK__') {
        var prev = selEl.getAttribute('data-prev-coa') || '1-101';
        selEl.value = prev;
        keuOpenAddBankModal(selEl);
        return;
      }
      selEl.setAttribute('data-prev-coa', selEl.value);
      var tr = selEl.closest('tr');
      if (tr) keuUpdateRowCoaBadge(tr);
      keuRecalcAll();
    };

    window.keuOpenAddBankModal = function(triggerSelectEl) {
      KEU_STATE.pendingSelectEl = triggerSelectEl || null;
      document.getElementById('keu-new-bank-name').value = '';
      document.getElementById('keu-new-bank-norek').value = '';
      document.getElementById('keu-modal-add-bank').classList.remove('hidden');
      setTimeout(function() { document.getElementById('keu-new-bank-name').focus(); }, 80);
    };

    window.keuCloseAddBankModal = function() {
      document.getElementById('keu-modal-add-bank').classList.add('hidden');
      KEU_STATE.pendingSelectEl = null;
    };

    window.keuSubmitNewBank = function() {
      var namaBank = document.getElementById('keu-new-bank-name').value.trim();
      var noRek = document.getElementById('keu-new-bank-norek').value.trim() || '-';
      if (!namaBank) {
        notifyUser('Nama bank wajib diisi.', 'warning');
        return;
      }

      var btn = document.getElementById('keu-btn-save-bank');
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';

      google.script.run
        .withSuccessHandler(function(res) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-save"></i> Simpan Bank';

          if (!res || !res.success) {
            notifyUser(res ? res.message : 'Gagal menambah bank.', 'error');
            return;
          }

          var newB = res.bank;
          if (!KEU_STATE.banks.some(function(b) { return b.kode_coa === newB.kode_coa; })) {
            KEU_STATE.banks.push(newB);
            KEU_STATE.coaList.push({
              kode_akun: newB.kode_coa,
              nama_akun: newB.nama_bank + (newB.no_rekening !== '-' ? ' (' + newB.no_rekening + ')' : ''),
              kategori: 'Aset Lancar',
              saldo_normal: 'DEBIT'
            });
          }

          document.getElementById('keu-hdr-bank-count').textContent = KEU_STATE.banks.length;
          renderBankSaldoCards();
          renderPayrollBpjsBankSelectors();

          document.querySelectorAll('select.keu-row-bank').forEach(function(sel) {
            var prev = sel.getAttribute('data-prev-coa') || sel.value || '1-101';
            sel.innerHTML = buildBankOptionsHtml(prev);
          });

          if (KEU_STATE.pendingSelectEl) {
            KEU_STATE.pendingSelectEl.value = newB.kode_coa;
            KEU_STATE.pendingSelectEl.setAttribute('data-prev-coa', newB.kode_coa);
            var tr = KEU_STATE.pendingSelectEl.closest('tr');
            if (tr) keuUpdateRowCoaBadge(tr);
          }

          keuCloseAddBankModal();
          keuRecalcAll();
          notifyUser(res.message, 'success');
        })
        .withFailureHandler(function(err) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-save"></i> Simpan Bank';
          notifyUser('Error: ' + err.message, 'error');
        })
        .addCustomBank(KEU_STATE.companyId, { nama_bank: namaBank, no_rekening: noRek });
    };

    // ============================================================================
    // ANTREAN APPROVAL KASBON & REIMBURSE KARYAWAN (SINKRON keuangan2.html)
    // ============================================================================
    window.keuOpenEmpApprovalModal = function() {
      document.getElementById('keu-modal-emp-approval').classList.remove('hidden');
      keuFetchEmpPendingRequests(false);
    };

    window.keuCloseEmpApprovalModal = function() {
      document.getElementById('keu-modal-emp-approval').classList.add('hidden');
    };

    window.keuFetchEmpPendingRequests = function(silent) {
      var bodyEl = document.getElementById('keu-emp-approval-body');
      if (!silent && bodyEl) {
        bodyEl.innerHTML = '<div class="p-8 text-center text-xs text-slate-500"><i class="fas fa-spinner fa-spin text-amber-600 text-xl mb-2 block"></i>Memuat pengajuan kasbon &amp; reimburse karyawan...</div>';
      }

      if (typeof google === 'undefined' || !google.script || !google.script.run || typeof google.script.run.getPendingEmpFinanceRequests !== 'function') {
        if (!silent && bodyEl) renderEmpApprovalTable();
        return;
      }

      google.script.run
        .withSuccessHandler(function(res) {
          if (res && res.success) {
            KEU_STATE.empPendingReqs = res.items || [];
            document.getElementById('keu-emp-queue-count').textContent = KEU_STATE.empPendingReqs.length;
          }
          if (!silent && bodyEl) renderEmpApprovalTable();
        })
        .withFailureHandler(function() {
          if (!silent && bodyEl) renderEmpApprovalTable();
        })
        .getPendingEmpFinanceRequests(KEU_STATE.companyId);
    };

    function renderEmpApprovalTable() {
      var bodyEl = document.getElementById('keu-emp-approval-body');
      if (!bodyEl) return;

      if (!KEU_STATE.empPendingReqs || KEU_STATE.empPendingReqs.length === 0) {
        bodyEl.innerHTML = '<div class="p-8 text-center text-xs text-slate-500"><i class="fas fa-check-circle text-emerald-500 text-xl mb-2 block"></i>Tidak ada pengajuan Kasbon / Reimburse karyawan yang menunggu persetujuan.</div>';
        return;
      }

      var rows = KEU_STATE.empPendingReqs.map(function(item, idx) {
        var isKasbon = String(item.jenis || '').toUpperCase() === 'KASBON';
        var badgeJenis = isKasbon
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">KASBON (' + (item.tenor || 1) + ' Bln)</span>'
          : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">REIMBURSE</span>';
        var buktiLink = item.bukti_url
          ? '<a href="' + esc(item.bukti_url) + '" target="_blank" class="text-indigo-600 underline text-[11px] font-bold ml-1"><i class="fas fa-paperclip"></i> Struk</a>'
          : '';

        return [
          '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">',
            '<td class="p-2.5 text-[11px] font-mono">' + esc(item.tanggal || '-') + '</td>',
            '<td class="p-2.5"><div class="font-bold text-slate-900 dark:text-white">' + esc(item.nama_karyawan || item.nik || '-') + '</div><div class="text-[11px] text-slate-500">' + esc(item.site_unit || 'Kantor Pusat (HO)') + '</div></td>',
            '<td class="p-2.5">' + badgeJenis + '</td>',
            '<td class="p-2.5 text-xs">' + esc(item.keterangan || '-') + buktiLink + '</td>',
            '<td class="p-2.5 text-right font-mono font-extrabold text-slate-900 dark:text-white">' + formatRp(item.nominal) + '</td>',
            '<td class="p-2.5 text-center whitespace-nowrap space-x-1">',
              '<button type="button" onclick="keuApproveEmpReq(' + idx + ')" class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold"><i class="fas fa-check mr-1"></i>Setujui &amp; Masuk Form</button>',
              '<button type="button" onclick="keuRejectEmpReq(' + idx + ')" class="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-bold" title="Tolak"><i class="fas fa-times"></i></button>',
            '</td>',
          '</tr>'
        ].join('');
      }).join('');

      bodyEl.innerHTML = [
        '<table class="w-full text-xs text-left">',
          '<thead class="bg-slate-100 dark:bg-slate-800 font-bold border-b border-slate-200 dark:border-slate-700">',
            '<tr><th class="p-2.5">Tanggal</th><th class="p-2.5">Karyawan &amp; Site</th><th class="p-2.5">Jenis</th><th class="p-2.5">Keterangan &amp; Bukti</th><th class="p-2.5 text-right">Nominal</th><th class="p-2.5 text-center">Tindakan</th></tr>',
          '</thead>',
          '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">' + rows + '</tbody>',
        '</table>'
      ].join('');
    }

    window.keuApproveEmpReq = function(idx) {
      var item = KEU_STATE.empPendingReqs[idx];
      if (!item) return;

      var periodeVal = document.getElementById('keu-inp-periode').value || '';
      var tglVal = periodeVal ? (periodeVal + '-28') : (item.tanggal || '');
      var bankCoa = document.getElementById('keu-emp-approve-bank').value || '1-101';
      var isKasbon = String(item.jenis || '').toUpperCase() === 'KASBON';
      var namaEmp = item.nama_karyawan || item.nik || 'Karyawan';
      var nom = Number(item.nominal) || 0;
      var tenor = Math.max(1, parseInt(item.tenor, 10) || 1);

      // 1. Masukkan pencairan ke Bagian D (OPERASIONAL)
      keuAddRow('OPERASIONAL', {
        tanggal: tglVal,
        site_unit: item.site_unit || 'Kantor Pusat (HO)',
        kategori_transaksi: isKasbon ? 'Pencairan Kasbon Karyawan' : 'Beban Operasional & Supervisi Site',
        keterangan: (isKasbon ? 'Kasbon ' : 'Reimburse ') + namaEmp + ': ' + (item.keterangan || '') + (item.bukti_url ? ' [Bukti Terlampir]' : ''),
        kode_bank_coa: bankCoa,
        nominal: nom
      });

      // 2. Jika Kasbon, otomatis jadwalkan potongan cicilan bulan ini di Bagian B (AKRUAL)
      if (isKasbon) {
        var cicilanBulanIni = Math.round(nom / tenor);
        keuAddRow('AKRUAL', {
          tanggal: tglVal,
          site_unit: item.site_unit || 'Kantor Pusat (HO)',
          kategori_transaksi: 'Potongan Kasbon Karyawan',
          keterangan: 'Cicilan 1/' + tenor + ' Kasbon ' + namaEmp,
          nominal: cicilanBulanIni
        });
      }

      if (item.id_pengajuan && typeof google !== 'undefined' && google.script && google.script.run && typeof google.script.run.processEmpFinanceRequest === 'function') {
        google.script.run.processEmpFinanceRequest(KEU_STATE.companyId, item.id_pengajuan, 'APPROVED', bankCoa);
      }

      KEU_STATE.empPendingReqs.splice(idx, 1);
      document.getElementById('keu-emp-queue-count').textContent = KEU_STATE.empPendingReqs.length;
      renderEmpApprovalTable();
      notifyUser('Pengajuan ' + namaEmp + ' disetujui & ditambahkan ke form akuntansi.', 'success');
    };

    window.keuRejectEmpReq = function(idx) {
      var item = KEU_STATE.empPendingReqs[idx];
      if (!item) return;
      if (!confirm('Tolak pengajuan dari ' + (item.nama_karyawan || item.nik || 'karyawan') + '?')) return;

      if (item.id_pengajuan && typeof google !== 'undefined' && google.script && google.script.run && typeof google.script.run.processEmpFinanceRequest === 'function') {
        google.script.run.processEmpFinanceRequest(KEU_STATE.companyId, item.id_pengajuan, 'REJECTED', '');
      }

      KEU_STATE.empPendingReqs.splice(idx, 1);
      document.getElementById('keu-emp-queue-count').textContent = KEU_STATE.empPendingReqs.length;
      renderEmpApprovalTable();
      notifyUser('Pengajuan karyawan ditolak.', 'info');
    };

    // ============================================================================
    // MANAJEMEN BARIS TRANSAKSI PER BAGIAN (A, B, C, D)
    // ============================================================================
    window.keuAddRow = function(bagian, data) {
      var tbody = document.getElementById('keu-tbody-' + bagian);
      if (!tbody) return;

      var periodeVal = document.getElementById('keu-inp-periode').value || '';
      var tglVal = (data && data.tanggal) ? data.tanggal : (periodeVal ? periodeVal + '-28' : '');
      var siteVal = (data && data.site_unit) ? data.site_unit : (KEU_STATE.projects[0] ? KEU_STATE.projects[0].project_name : 'Kantor Pusat (HO)');
      var katList = KEU_CATEGORIES[bagian] || [];
      var katVal = (data && data.kategori_transaksi) ? data.kategori_transaksi : katList[0];
      var ketVal = (data && data.keterangan) ? data.keterangan : '';
      var bankCoaVal = (data && data.kode_bank_coa) ? data.kode_bank_coa : '1-101';
      var nomVal = (data && data.nominal !== undefined) ? data.nominal : 0;
      var ppnVal = (data && data.ppn !== undefined) ? data.ppn : 0;
      var pph23Val = (data && data.pph23 !== undefined) ? data.pph23 : 0;
      var pctVal = (data && data.persen_lunas !== undefined) ? data.persen_lunas : 100;

      var katOptions = katList.map(function(k) {
        var sel = k === katVal ? 'selected' : '';
        return '<option value="' + esc(k) + '" ' + sel + '>' + esc(k) + '</option>';
      }).join('');

      var tr = document.createElement('tr');
      tr.className = 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors';
      tr.setAttribute('data-bagian', bagian);

      if (bagian === 'COGS' || bagian === 'AKRUAL') {
        tr.innerHTML = [
          '<td class="p-2"><input type="date" class="keu-f-tgl w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" value="' + esc(tglVal) + '" /></td>',
          '<td class="p-2"><select class="keu-f-site w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold" onchange="keuRecalcAll()">' + buildSiteOptionsHtml(siteVal) + '</select></td>',
          '<td class="p-2"><select class="keu-f-kat w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" onchange="keuOnRowCatChange(this)">' + katOptions + '</select></td>',
          '<td class="p-2"><input type="text" class="keu-f-ket w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" placeholder="Uraian transaksi..." value="' + esc(ketVal) + '" /></td>',
          '<td class="p-2"><input type="number" class="keu-f-nom w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-right font-mono font-bold" value="' + nomVal + '" min="0" oninput="keuRecalcAll()" /></td>',
          '<td class="p-2"><span class="keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold"></span></td>',
          '<td class="p-2 text-center"><button type="button" onclick="keuRemoveRow(this)" class="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-50"><i class="fas fa-trash-alt"></i></button></td>'
        ].join('');
      } else if (bagian === 'PENDAPATAN') {
        tr.innerHTML = [
          '<td class="p-2"><input type="date" class="keu-f-tgl w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" value="' + esc(tglVal) + '" /></td>',
          '<td class="p-2"><select class="keu-f-site w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold" onchange="keuRecalcAll()">' + buildSiteOptionsHtml(siteVal) + '</select></td>',
          '<td class="p-2"><select class="keu-f-kat w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" onchange="keuOnRowCatChange(this)">' + katOptions + '</select></td>',
          '<td class="p-2"><input type="text" class="keu-f-ket w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" placeholder="No. Invoice / Ket..." value="' + esc(ketVal) + '" /></td>',
          '<td class="p-2"><select class="keu-row-bank w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold" data-prev-coa="' + esc(bankCoaVal) + '" onchange="keuOnRowBankChange(this)">' + buildBankOptionsHtml(bankCoaVal) + '</select></td>',
          '<td class="p-2"><input type="number" class="keu-f-nom w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-right font-mono font-bold" value="' + nomVal + '" min="0" oninput="keuOnDppInput(this)" /></td>',
          '<td class="p-2"><input type="number" class="keu-f-ppn w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-right font-mono" value="' + ppnVal + '" min="0" oninput="keuRecalcAll()" /></td>',
          '<td class="p-2"><input type="number" class="keu-f-pph23 w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-right font-mono" value="' + pph23Val + '" min="0" oninput="keuRecalcAll()" /></td>',
          '<td class="p-2"><input type="number" class="keu-f-pct w-full px-1.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-center font-mono font-bold" value="' + pctVal + '" min="0" max="100" oninput="keuRecalcAll()" /></td>',
          '<td class="p-2"><span class="keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold"></span></td>',
          '<td class="p-2 text-center"><button type="button" onclick="keuRemoveRow(this)" class="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-50"><i class="fas fa-trash-alt"></i></button></td>'
        ].join('');
      } else if (bagian === 'OPERASIONAL') {
        tr.innerHTML = [
          '<td class="p-2"><input type="date" class="keu-f-tgl w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" value="' + esc(tglVal) + '" /></td>',
          '<td class="p-2"><select class="keu-f-site w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold" onchange="keuRecalcAll()">' + buildSiteOptionsHtml(siteVal) + '</select></td>',
          '<td class="p-2"><select class="keu-f-kat w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" onchange="keuOnRowCatChange(this)">' + katOptions + '</select></td>',
          '<td class="p-2"><div class="flex items-center gap-1.5">',
            '<input type="text" class="keu-f-ket w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs" placeholder="Uraian pengeluaran..." value="' + esc(ketVal) + '" />',
            '<label title="Upload Bukti Transaksi ke Drive" class="cursor-pointer px-2 py-1.5 bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 rounded-lg border border-slate-300 shrink-0">',
              '<i class="fas fa-paperclip text-xs"></i>',
              '<input type="file" class="hidden" accept="image/*,.pdf" onchange="keuUploadRowProof(this)" />',
            '</label>',
          '</div></td>',
          '<td class="p-2"><select class="keu-row-bank w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold" data-prev-coa="' + esc(bankCoaVal) + '" onchange="keuOnRowBankChange(this)">' + buildBankOptionsHtml(bankCoaVal) + '</select></td>',
          '<td class="p-2"><input type="number" class="keu-f-nom w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-right font-mono font-bold" value="' + nomVal + '" min="0" oninput="keuRecalcAll()" /></td>',
          '<td class="p-2"><span class="keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold"></span></td>',
          '<td class="p-2 text-center"><button type="button" onclick="keuRemoveRow(this)" class="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-50"><i class="fas fa-trash-alt"></i></button></td>'
        ].join('');
      }

      tbody.appendChild(tr);
      keuUpdateRowCoaBadge(tr);
      keuRecalcAll();
    };

    window.keuRemoveRow = function(btn) {
      var tr = btn.closest('tr');
      if (tr) tr.remove();
      keuRecalcAll();
    };

    window.keuOnRowCatChange = function(sel) {
      var tr = sel.closest('tr');
      if (!tr) return;
      keuUpdateRowCoaBadge(tr);
      if (tr.getAttribute('data-bagian') === 'PENDAPATAN' && (sel.value.indexOf('Kasgro') !== -1 || sel.value.indexOf('Piutang Usaha') !== -1)) {
        tr.querySelector('.keu-f-ppn').value = 0;
        tr.querySelector('.keu-f-pph23').value = 0;
        tr.querySelector('.keu-f-pct').value = 100;
      }
      keuRecalcAll();
    };

    window.keuOnDppInput = function(inp) {
      var tr = inp.closest('tr');
      if (!tr) return;
      var kat = tr.querySelector('.keu-f-kat').value;
      var dpp = Number(inp.value) || 0;
      if (kat.indexOf('Management Fee') !== -1) {
        tr.querySelector('.keu-f-ppn').value = Math.round(dpp * 0.11);
        tr.querySelector('.keu-f-pph23').value = Math.round(dpp * 0.02);
      }
      keuRecalcAll();
    };

    function keuUpdateRowCoaBadge(tr) {
      var bagian = tr.getAttribute('data-bagian');
      var kat = tr.querySelector('.keu-f-kat').value;
      var bankSel = tr.querySelector('.keu-row-bank');
      var bankCoa = bankSel ? bankSel.value : '1-101';
      var map = keuGetCoaMapping(bagian, kat, bankCoa);
      var badge = tr.querySelector('.keu-coa-badge');

      if (badge) {
        badge.textContent = map.label;
        if (map.isNonKas) {
          badge.className = 'keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold bg-amber-100 text-amber-900 border border-amber-300';
        } else if (bagian === 'COGS') {
          badge.className = 'keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold bg-indigo-50 text-indigo-800 border border-indigo-200';
        } else if (bagian === 'AKRUAL') {
          badge.className = 'keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold bg-amber-50 text-amber-800 border border-amber-200';
        } else if (bagian === 'PENDAPATAN') {
          badge.className = 'keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold bg-emerald-50 text-emerald-800 border border-emerald-200';
        } else {
          badge.className = 'keu-coa-badge keu-coa-pill inline-block px-2 py-1 rounded-lg font-bold bg-rose-50 text-rose-800 border border-rose-200';
        }
      }

      if (bankSel && bagian === 'OPERASIONAL') {
        bankSel.disabled = map.isNonKas;
        if (map.isNonKas) bankSel.classList.add('opacity-40');
        else bankSel.classList.remove('opacity-40');
      }
    }

    window.keuUploadRowProof = function(fileInput) {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var tr = fileInput.closest('tr');
      var ketInp = tr ? tr.querySelector('.keu-f-ket') : null;

      notifyUser('Mengunggah bukti "' + file.name + '" ke Google Drive...', 'info');
      var reader = new FileReader();
      reader.onload = function(e) {
        var base64Data = e.target.result.split(',')[1];
        google.script.run
          .withSuccessHandler(function(res) {
            if (!res || !res.success) {
              notifyUser(res ? res.message : 'Gagal upload bukti.', 'error');
              return;
            }
            if (ketInp) {
              var cur = ketInp.value.trim();
              ketInp.value = (cur ? cur + ' ' : '') + '[Bukti: ' + file.name + ']';
            }
            notifyUser('Bukti transaksi tersimpan di folder Storage_Bukti_Keuangan.', 'success');
          })
          .withFailureHandler(function(err) {
            notifyUser('Error upload: ' + err.message, 'error');
          })
          .uploadBuktiKeuangan(KEU_STATE.companyId, file.name, file.type, base64Data);
      };
      reader.readAsDataURL(file);
    };

    // ============================================================================
    // MODAL CHECKLIST TARIK DATA PER-BAGIAN (COGS, AKRUAL, PENDAPATAN)
    // ============================================================================
    window.keuOpenSyncBagianModal = function(tipeBagian) {
      var periode = document.getElementById('keu-inp-periode').value;
      if (!periode) {
        notifyUser('Pilih periode (YYYY-MM) terlebih dahulu.', 'warning');
        return;
      }

      KEU_STATE.activeSyncBagian = tipeBagian;
      var headerEl = document.getElementById('keu-sync-modal-header');
      var titleEl = document.getElementById('keu-sync-modal-title');
      var lblEl = document.getElementById('keu-sync-modal-bagian-lbl');

      document.getElementById('keu-sync-modal-periode').textContent = periode;

      if (tipeBagian === 'COGS') {
        headerEl.className = 'px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between';
        titleEl.innerHTML = '<i class="fas fa-users-cog"></i> Tarik Data Bagian A (Gaji Aktif &amp; Lembur Approved)';
        lblEl.textContent = 'Bagian A — COGS Payroll';
      } else if (tipeBagian === 'AKRUAL') {
        headerEl.className = 'px-5 py-3.5 bg-amber-600 text-white flex items-center justify-between';
        titleEl.innerHTML = '<i class="fas fa-user-clock"></i> Tarik Data Bagian B (Denda Keterlambatan &amp; Absensi)';
        lblEl.textContent = 'Bagian B — Potongan Absensi';
      } else {
        headerEl.className = 'px-5 py-3.5 bg-emerald-600 text-white flex items-center justify-between';
        titleEl.innerHTML = '<i class="fas fa-file-invoice-dollar"></i> Tarik Data Bagian C (Tagihan Reimburse &amp; Management Fee)';
        lblEl.textContent = 'Bagian C — Penagihan Klien';
      }

      document.getElementById('keu-modal-sync-bagian').classList.remove('hidden');
      keuFetchSyncBagianItems();
    };

    window.keuCloseSyncBagianModal = function() {
      document.getElementById('keu-modal-sync-bagian').classList.add('hidden');
    };

    window.keuToggleAllSyncChk = function(masterChk) {
      document.querySelectorAll('.keu-sync-item-chk').forEach(function(c) {
        c.checked = masterChk.checked;
      });
    };

    window.keuFetchSyncBagianItems = function() {
      var periode = document.getElementById('keu-inp-periode').value;
      var bagian = KEU_STATE.activeSyncBagian;
      var bodyEl = document.getElementById('keu-sync-modal-body');

      bodyEl.innerHTML = '<div class="p-8 text-center text-xs text-slate-500"><i class="fas fa-spinner fa-spin text-indigo-600 text-xl mb-2 block"></i>Menarik data riil dari Database Manajemen &amp; Presensi untuk periode <strong>' + esc(periode) + '</strong>...</div>';

      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) {
            bodyEl.innerHTML = '<div class="p-6 text-center text-xs text-rose-600 font-bold">' + esc(res ? res.message : 'Gagal menarik data server.') + '</div>';
            return;
          }

          KEU_STATE.syncItemsCache = res.items || [];
          if (KEU_STATE.syncItemsCache.length === 0) {
            bodyEl.innerHTML = '<div class="p-8 text-center text-xs text-slate-500">' + esc(res.message) + '</div>';
            return;
          }

          var rowsHtml = KEU_STATE.syncItemsCache.map(function(it, idx) {
            return [
              '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">',
                '<td class="p-2.5 text-center"><input type="checkbox" class="keu-sync-item-chk rounded text-indigo-600" value="' + idx + '" checked /></td>',
                '<td class="p-2.5 font-bold text-slate-800 dark:text-slate-200">' + esc(it.site_unit) + '</td>',
                '<td class="p-2.5 text-slate-600 dark:text-slate-300">' + esc(it.kategori_transaksi) + '</td>',
                '<td class="p-2.5 text-[11px] text-slate-500">' + esc(it.keterangan) + '</td>',
                '<td class="p-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">' + formatRp(it.nominal) + '</td>',
              '</tr>'
            ].join('');
          }).join('');

          bodyEl.innerHTML = [
            '<table class="w-full text-xs text-left">',
              '<thead class="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">',
                '<tr>',
                  '<th class="p-2.5 w-10 text-center"><input type="checkbox" checked onchange="keuToggleAllSyncChk(this)" /></th>',
                  '<th class="p-2.5">Site / Proyek</th>',
                  '<th class="p-2.5">Kategori</th>',
                  '<th class="p-2.5">Rincian</th>',
                  '<th class="p-2.5 text-right">Nominal (Rp)</th>',
                '</tr>',
              '</thead>',
              '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">' + rowsHtml + '</tbody>',
            '</table>'
          ].join('');
        })
        .withFailureHandler(function(err) {
          bodyEl.innerHTML = '<div class="p-6 text-center text-xs text-rose-600 font-bold">Error: ' + esc(err.message) + '</div>';
        })
        .syncDataPerBagian(KEU_STATE.companyId, periode, bagian, 'ALL');
    };

    window.keuApplySyncBagianItems = function() {
      var checkedIdx = Array.from(document.querySelectorAll('.keu-sync-item-chk:checked')).map(function(c) { return parseInt(c.value, 10); });
      if (checkedIdx.length === 0) {
        notifyUser('Pilih minimal satu item untuk dimasukkan ke form.', 'warning');
        return;
      }

      var bagian = KEU_STATE.activeSyncBagian;
      var replaceMode = document.getElementById('keu-sync-replace-mode').checked;
      if (replaceMode) {
        var tbody = document.getElementById('keu-tbody-' + bagian);
        if (tbody) tbody.innerHTML = '';
      }

      var maxHc = 0;
      var totalBillable = 0;

      checkedIdx.forEach(function(idx) {
        var item = KEU_STATE.syncItemsCache[idx];
        if (!item) return;
        keuAddRow(bagian, item);
        if (item.hc_count && item.hc_count > maxHc) maxHc = item.hc_count;
        if (bagian === 'PENDAPATAN') totalBillable += Number(item.nominal) || 0;
      });

      if (bagian === 'COGS' && maxHc > 0 && Number(document.getElementById('keu-kpi-hc-terisi').value) === 0) {
        document.getElementById('keu-kpi-hc-terisi').value = maxHc;
        document.getElementById('keu-kpi-hc-diminta').value = maxHc;
      }
      if (bagian === 'PENDAPATAN' && totalBillable > 0) {
        document.getElementById('keu-kpi-billable').value = totalBillable;
      }

      keuCloseSyncBagianModal();
      keuRecalcAll();
      notifyUser('Berhasil memasukkan ' + checkedIdx.length + ' item ke Bagian ' + bagian + '.', 'success');
    };

    // ============================================================================
    // PENGUMPULAN PAYLOAD FORM
    // ============================================================================
    function collectFormPayload() {
      var idPeriode = document.getElementById('keu-inp-periode').value.trim();
      var cakupanSite = document.getElementById('keu-inp-cakupan').value.trim() || 'Konsolidasi All Site';

      var saldoBankMap = {};
      document.querySelectorAll('#keu-bank-saldo-cards input[data-bank-coa]').forEach(function(inp) {
        saldoBankMap[inp.getAttribute('data-bank-coa')] = Number(inp.value) || 0;
      });

      var rekPayrollCoa = document.getElementById('keu-rek-payroll').value || '1-102';
      var rekPayrollObj = KEU_STATE.banks.find(function(b) { return b.kode_coa === rekPayrollCoa; });
      var rekBpjsCoa = document.getElementById('keu-rek-bpjs').value || '1-101';
      var rekBpjsObj = KEU_STATE.banks.find(function(b) { return b.kode_coa === rekBpjsCoa; });

      var details = [];
      ['COGS', 'AKRUAL', 'PENDAPATAN', 'OPERASIONAL'].forEach(function(bag) {
        var tbody = document.getElementById('keu-tbody-' + bag);
        if (!tbody) return;
        tbody.querySelectorAll('tr').forEach(function(tr) {
          var tgl = tr.querySelector('.keu-f-tgl').value;
          var site = tr.querySelector('.keu-f-site').value || 'Kantor Pusat (HO)';
          var kat = tr.querySelector('.keu-f-kat').value;
          var ket = tr.querySelector('.keu-f-ket').value.trim();
          var nom = Number(tr.querySelector('.keu-f-nom').value) || 0;
          var ppn = tr.querySelector('.keu-f-ppn') ? (Number(tr.querySelector('.keu-f-ppn').value) || 0) : 0;
          var pph23 = tr.querySelector('.keu-f-pph23') ? (Number(tr.querySelector('.keu-f-pph23').value) || 0) : 0;
          var pct = tr.querySelector('.keu-f-pct') ? (Number(tr.querySelector('.keu-f-pct').value) || 0) : 100;

          var bankSel = tr.querySelector('.keu-row-bank');
          var bankCoa = bankSel ? bankSel.value : '1-101';
          var bankObj = KEU_STATE.banks.find(function(b) { return b.kode_coa === bankCoa; });
          var coaMap = keuGetCoaMapping(bag, kat, bankCoa);

          if (nom > 0 || ket !== '') {
            details.push({
              tipe_bagian: bag,
              tanggal: tgl,
              site_unit: site,
              kategori_transaksi: kat,
              keterangan: ket || kat,
              kode_bank_coa: bankCoa,
              nama_bank: bankObj ? bankObj.nama_bank : bankCoa,
              nominal: nom,
              ppn: ppn,
              pph23: pph23,
              persen_lunas: pct,
              coa_debit: coaMap.debit,
              coa_kredit: coaMap.kredit
            });
          }
        });
      });

      return {
        id_periode: idPeriode,
        cakupan_site: cakupanSite,
        saldo_bank_map: saldoBankMap,
        saldo_piutang_usaha: Number(document.getElementById('keu-awal-piutang').value) || 0,
        saldo_kasgro: Number(document.getElementById('keu-awal-kasgro').value) || 0,
        saldo_kasbon: Number(document.getElementById('keu-awal-kasbon').value) || 0,
        saldo_seragam: Number(document.getElementById('keu-awal-seragam').value) || 0,
        aset_tetap: Number(document.getElementById('keu-awal-aset-tetap').value) || 0,
        akum_penyusutan: Number(document.getElementById('keu-awal-akum-susut').value) || 0,
        utang_usaha_awal: Number(document.getElementById('keu-awal-utang').value) || 0,
        modal_disetor: Number(document.getElementById('keu-awal-modal').value) || 0,
        hc_diminta: Number(document.getElementById('keu-kpi-hc-diminta').value) || 0,
        hc_terisi: Number(document.getElementById('keu-kpi-hc-terisi').value) || 0,
        hc_turnover: Number(document.getElementById('keu-kpi-turnover').value) || 0,
        billable_rate: Number(document.getElementById('keu-kpi-billable').value) || 0,
        ar_overdue: Number(document.getElementById('keu-kpi-overdue').value) || 0,
        rekening_payroll_coa: rekPayrollCoa,
        rekening_payroll_nama: rekPayrollObj ? rekPayrollObj.nama_bank : rekPayrollCoa,
        rekening_bpjs_coa: rekBpjsCoa,
        rekening_bpjs_nama: rekBpjsObj ? rekBpjsObj.nama_bank : rekBpjsCoa,
        details: details
      };
    }

    // ============================================================================
    // MESIN AKUNTANSI DOUBLE-ENTRY PSAK
    // ============================================================================
    function computeAccountingEngine(masterData, detailsList, banksMaster, coaMaster) {
      var coaNameMap = {};
      (coaMaster || []).forEach(function(c) { coaNameMap[c.kode_akun] = c.nama_akun; });
      (banksMaster || []).forEach(function(b) {
        if (!coaNameMap[b.kode_coa]) coaNameMap[b.kode_coa] = b.nama_bank;
      });
      var getAccName = function(code) { return coaNameMap[code] || ('Akun ' + code); };

      var bankAwalMap = masterData.saldo_bank_map || {};
      var totalBankAwal = 0;
      Object.keys(bankAwalMap).forEach(function(k) { totalBankAwal += Number(bankAwalMap[k]) || 0; });

      var piutangAwal = Number(masterData.saldo_piutang_usaha) || 0;
      var kasgroAwal = Number(masterData.saldo_kasgro) || 0;
      var kasbonAwal = Number(masterData.saldo_kasbon) || 0;
      var seragamAwal = Number(masterData.saldo_seragam) || 0;
      var asetTetapAwal = Number(masterData.aset_tetap) || 0;
      var akumSusutAwal = Number(masterData.akum_penyusutan) || 0;
      var utangAwal = Number(masterData.utang_usaha_awal) || 0;
      var modalAwal = Number(masterData.modal_disetor) || 0;

      var totalAsetAwal = totalBankAwal + piutangAwal + kasgroAwal + kasbonAwal + seragamAwal + (asetTetapAwal - akumSusutAwal);
      var labaDitahanAwal = totalAsetAwal - utangAwal - modalAwal;

      var journals = [];
      var pushJournal = function(tgl, ref, site, desc, lines) {
        journals.push({ tanggal: tgl, ref: ref, site: site, keterangan: desc, lines: lines });
      };

      var gajiBrutoTotal = 0;
      var bpjsPerusahaanTotal = 0;
      var bpjsKaryawanTotal = 0;
      var pph21Total = 0;
      var potKasbonTotal = 0;
      var potSeragamTotal = 0;
      var dendaAbsenTotal = 0;
      var akrualBebanTotal = 0;
      var akrualPotonganTotal = 0;

      var sitePnlMap = {};
      var ensureSitePnl = function(sName) {
        if (!sitePnlMap[sName]) {
          sitePnlMap[sName] = {
            site: sName,
            revReimburse: 0,
            revMgmtFee: 0,
            revDenda: 0,
            cogsGaji: 0,
            cogsBpjs: 0,
            cogsThrPkwt: 0,
            cogsOpsSite: 0,
            opexHoSusut: 0,
            pph21: 0,
            ppn: 0,
            pph23: 0
          };
        }
        return sitePnlMap[sName];
      };

      var cfInPelanggan = 0;
      var cfOutPayroll = 0;
      var cfOutBpjs = 0;
      var cfOutOpsVendor = 0;
      var cfOutKasbonKasgro = 0;

      (detailsList || []).forEach(function(d, idx) {
        var bag = d.tipe_bagian;
        var kat = d.kategori_transaksi;
        var site = d.site_unit || 'Kantor Pusat (HO)';
        var tgl = resolveJournalDate(d.tanggal, masterData.id_periode);
        var nom = Number(d.nominal) || 0;
        var ppn = Number(d.ppn) || 0;
        var pph23 = Number(d.pph23) || 0;
        var pct = Number(d.persen_lunas) !== undefined ? Number(d.persen_lunas) : 100;
        var bankCoa = d.kode_bank_coa || '1-101';
        var ref = 'JRN-' + String(idx + 1).padStart(3, '0');
        var sp = ensureSitePnl(site);

        if (nom <= 0) return;

        if (bag === 'COGS') {
          if (kat.indexOf('BPJS') !== -1) {
            bpjsPerusahaanTotal += nom;
            sp.cogsBpjs += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '5-102', nama: getAccName('5-102'), debit: nom, kredit: 0 },
              { akun: '2-104', nama: getAccName('2-104'), debit: 0, kredit: nom }
            ]);
          } else {
            gajiBrutoTotal += nom;
            sp.cogsGaji += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '5-101', nama: getAccName('5-101'), debit: nom, kredit: 0 },
              { akun: '2-107', nama: getAccName('2-107'), debit: 0, kredit: nom }
            ]);
          }
        } else if (bag === 'AKRUAL') {
          if (kat.indexOf('THR') !== -1) {
            akrualBebanTotal += nom;
            sp.cogsThrPkwt += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '5-103', nama: getAccName('5-103'), debit: nom, kredit: 0 },
              { akun: '2-105', nama: getAccName('2-105'), debit: 0, kredit: nom }
            ]);
          } else if (kat.indexOf('PKWT') !== -1) {
            akrualBebanTotal += nom;
            sp.cogsThrPkwt += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '5-104', nama: getAccName('5-104'), debit: nom, kredit: 0 },
              { akun: '2-106', nama: getAccName('2-106'), debit: 0, kredit: nom }
            ]);
          } else if (kat.indexOf('BPJS') !== -1) {
            akrualPotonganTotal += nom;
            bpjsKaryawanTotal += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '2-107', nama: getAccName('2-107'), debit: nom, kredit: 0 },
              { akun: '2-104', nama: getAccName('2-104'), debit: 0, kredit: nom }
            ]);
          } else if (kat.indexOf('PPh 21') !== -1) {
            akrualPotonganTotal += nom;
            pph21Total += nom;
            sp.pph21 += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '2-107', nama: getAccName('2-107'), debit: nom, kredit: 0 },
              { akun: '2-103', nama: getAccName('2-103'), debit: 0, kredit: nom }
            ]);
          } else if (kat.indexOf('Kasbon') !== -1) {
            akrualPotonganTotal += nom;
            potKasbonTotal += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '2-107', nama: getAccName('2-107'), debit: nom, kredit: 0 },
              { akun: '1-106', nama: getAccName('1-106'), debit: 0, kredit: nom }
            ]);
          } else if (kat.indexOf('Seragam') !== -1) {
            akrualPotonganTotal += nom;
            potSeragamTotal += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '2-107', nama: getAccName('2-107'), debit: nom, kredit: 0 },
              { akun: '1-107', nama: getAccName('1-107'), debit: 0, kredit: nom }
            ]);
          } else {
            akrualPotonganTotal += nom;
            dendaAbsenTotal += nom;
            sp.revDenda += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: '2-107', nama: getAccName('2-107'), debit: nom, kredit: 0 },
              { akun: '4-201', nama: getAccName('4-201'), debit: 0, kredit: nom }
            ]);
          }
        } else if (bag === 'PENDAPATAN') {
          var isPelunasanPiutang = kat.indexOf('Piutang Usaha') !== -1;
          var isKasgro = kat.indexOf('Kasgro') !== -1;

          if (isPelunasanPiutang) {
            cfInPelanggan += nom;
            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: bankCoa, nama: getAccName(bankCoa), debit: nom, kredit: 0 },
              { akun: '1-104', nama: getAccName('1-104'), debit: 0, kredit: nom }
            ]);
          } else {
            var kreditAkun = isKasgro ? '1-105' : (kat.indexOf('Management Fee') !== -1 ? '4-102' : '4-101');
            if (!isKasgro) {
              if (kreditAkun === '4-102') sp.revMgmtFee += nom;
              else sp.revReimburse += nom;
            }
            sp.ppn += ppn;
            sp.pph23 += pph23;

            var netReceivable = nom + ppn - pph23;
            var kasMasuk = Math.round(netReceivable * (pct / 100));
            var piutangSisa = Math.max(0, netReceivable - kasMasuk);
            cfInPelanggan += kasMasuk;

            var jLines = [];
            if (kasMasuk > 0) jLines.push({ akun: bankCoa, nama: getAccName(bankCoa), debit: kasMasuk, kredit: 0 });
            if (piutangSisa > 0) jLines.push({ akun: '1-104', nama: getAccName('1-104'), debit: piutangSisa, kredit: 0 });
            if (pph23 > 0) jLines.push({ akun: '1-108', nama: getAccName('1-108'), debit: pph23, kredit: 0 });
            jLines.push({ akun: kreditAkun, nama: getAccName(kreditAkun), debit: 0, kredit: nom });
            if (ppn > 0) jLines.push({ akun: '2-102', nama: getAccName('2-102'), debit: 0, kredit: ppn });

            pushJournal(tgl, ref, site, d.keterangan + ' (' + pct + '% Lunas)', jLines);
          }
        } else if (bag === 'OPERASIONAL') {
          var map = keuGetCoaMapping('OPERASIONAL', kat, bankCoa);
          if (map.isNonKas) {
            if (map.debit === '5-107') sp.cogsOpsSite += nom;
            else sp.opexHoSusut += nom;

            pushJournal(tgl, ref, site, d.keterangan + ' [NON-KAS]', [
              { akun: map.debit, nama: getAccName(map.debit), debit: nom, kredit: 0 },
              { akun: map.kredit, nama: getAccName(map.kredit), debit: 0, kredit: nom }
            ]);
          } else {
            if (map.debit === '5-105' || map.debit === '5-106') sp.cogsOpsSite += nom;
            else if (map.debit === '6-101') sp.opexHoSusut += nom;

            if (map.debit === '1-105' || map.debit === '1-106') cfOutKasbonKasgro += nom;
            else cfOutOpsVendor += nom;

            pushJournal(tgl, ref, site, d.keterangan, [
              { akun: map.debit, nama: getAccName(map.debit), debit: nom, kredit: 0 },
              { akun: bankCoa, nama: getAccName(bankCoa), debit: 0, kredit: nom }
            ]);
          }
        }
      });

      var closingTgl = resolveJournalDate('', masterData.id_periode);
      var thpDibayar = Math.max(0, gajiBrutoTotal - bpjsKaryawanTotal - pph21Total - potKasbonTotal - potSeragamTotal - dendaAbsenTotal);
      var rekPayrollCoa = masterData.rekening_payroll_coa || '1-102';
      if (thpDibayar > 0) {
        cfOutPayroll += thpDibayar;
        pushJournal(closingTgl, 'JRN-PAY', 'All Site', 'Pembayaran Gaji Bersih (THP) Karyawan', [
          { akun: '2-107', nama: getAccName('2-107'), debit: thpDibayar, kredit: 0 },
          { akun: rekPayrollCoa, nama: getAccName(rekPayrollCoa), debit: 0, kredit: thpDibayar }
        ]);
      }

      var totalSetoranBpjs = bpjsPerusahaanTotal + bpjsKaryawanTotal;
      var rekBpjsCoa = masterData.rekening_bpjs_coa || '1-101';
      if (totalSetoranBpjs > 0) {
        cfOutBpjs += totalSetoranBpjs;
        pushJournal(closingTgl, 'JRN-BPJS', 'All Site', 'Setoran Iuran BPJS Perusahaan & Karyawan', [
          { akun: '2-104', nama: getAccName('2-104'), debit: totalSetoranBpjs, kredit: 0 },
          { akun: rekBpjsCoa, nama: getAccName(rekBpjsCoa), debit: 0, kredit: totalSetoranBpjs }
        ]);
      }

      var ledgerMap = {};
      var ensureLedger = function(code, catHint) {
        if (!ledgerMap[code]) {
          var meta = (coaMaster || []).find(function(c) { return c.kode_akun === code; });
          ledgerMap[code] = {
            kode: code,
            nama: getAccName(code),
            kategori: meta ? meta.kategori : (catHint || 'Lainnya'),
            saldoAwal: 0,
            mutasiDebit: 0,
            mutasiKredit: 0,
            saldoAkhirDebit: 0,
            saldoAkhirKredit: 0
          };
        }
        return ledgerMap[code];
      };

      (banksMaster || []).forEach(function(b) {
        var l = ensureLedger(b.kode_coa, 'Aset Lancar');
        l.saldoAwal = Number(bankAwalMap[b.kode_coa]) || 0;
      });
      Object.keys(bankAwalMap).forEach(function(code) {
        var l = ensureLedger(code, 'Aset Lancar');
        l.saldoAwal = Number(bankAwalMap[code]) || 0;
      });
      if (piutangAwal) ensureLedger('1-104', 'Aset Lancar').saldoAwal = piutangAwal;
      if (kasgroAwal) ensureLedger('1-105', 'Aset Lancar').saldoAwal = kasgroAwal;
      if (kasbonAwal) ensureLedger('1-106', 'Aset Lancar').saldoAwal = kasbonAwal;
      if (seragamAwal) ensureLedger('1-107', 'Aset Lancar').saldoAwal = seragamAwal;
      if (asetTetapAwal) ensureLedger('1-201', 'Aset Tidak Lancar').saldoAwal = asetTetapAwal;
      if (akumSusutAwal) ensureLedger('1-202', 'Aset Tidak Lancar').saldoAwal = -akumSusutAwal;
      if (utangAwal) ensureLedger('2-101', 'Liabilitas Jangka Pendek').saldoAwal = -utangAwal;
      if (modalAwal) ensureLedger('3-101', 'Ekuitas').saldoAwal = -modalAwal;
      if (labaDitahanAwal !== 0) ensureLedger('3-102', 'Ekuitas').saldoAwal = -labaDitahanAwal;

      journals.forEach(function(j) {
        j.lines.forEach(function(line) {
          var l = ensureLedger(line.akun);
          l.mutasiDebit += Number(line.debit) || 0;
          l.mutasiKredit += Number(line.kredit) || 0;
        });
      });

      var ledgerArray = Object.keys(ledgerMap).map(function(k) { return ledgerMap[k]; }).sort(function(a, b) { return a.kode.localeCompare(b.kode); });
      var tbDebitTotal = 0;
      var tbKreditTotal = 0;

      ledgerArray.forEach(function(l) {
        var net = l.saldoAwal + l.mutasiDebit - l.mutasiKredit;
        if (net >= 0) {
          l.saldoAkhirDebit = net;
          l.saldoAkhirKredit = 0;
        } else {
          l.saldoAkhirDebit = 0;
          l.saldoAkhirKredit = Math.abs(net);
        }
        tbDebitTotal += l.saldoAkhirDebit;
        tbKreditTotal += l.saldoAkhirKredit;
      });

      var sitesPnl = Object.keys(sitePnlMap).map(function(k) { return sitePnlMap[k]; });
      var totRevReimburse = 0, totRevMgmt = 0, totRevDenda = 0;
      var totCogsGaji = 0, totCogsBpjs = 0, totCogsThr = 0, totCogsOps = 0;
      var totOpex = 0;

      sitesPnl.forEach(function(s) {
        s.totalPendapatan = s.revReimburse + s.revMgmtFee + s.revDenda;
        s.totalCogs = s.cogsGaji + s.cogsBpjs + s.cogsThrPkwt + s.cogsOpsSite;
        s.grossProfit = s.totalPendapatan - s.totalCogs;
        s.netProfit = s.grossProfit - s.opexHoSusut;

        totRevReimburse += s.revReimburse;
        totRevMgmt += s.revMgmtFee;
        totRevDenda += s.revDenda;
        totCogsGaji += s.cogsGaji;
        totCogsBpjs += s.cogsBpjs;
        totCogsThr += s.cogsThrPkwt;
        totCogsOps += s.cogsOpsSite;
        totOpex += s.opexHoSusut;
      });

      var totalPendapatan = totRevReimburse + totRevMgmt + totRevDenda;
      var totalCogs = totCogsGaji + totCogsBpjs + totCogsThr + totCogsOps;
      var totalBebanAll = totalCogs + totOpex;
      var labaKotor = totalPendapatan - totalCogs;
      var labaBersih = labaKotor - totOpex;

      var bankBalancesDetail = [];
      var totalKasBankAkhir = 0;
      ledgerArray.forEach(function(l) {
        if (l.kode === '1-100' || l.kode === '1-101' || l.kode === '1-102' || l.kode === '1-103' || /^1-1[1-9]\d$/.test(l.kode)) {
          var endVal = l.saldoAkhirDebit - l.saldoAkhirKredit;
          totalKasBankAkhir += endVal;
          bankBalancesDetail.push({
            kode: l.kode,
            nama: l.nama,
            awal: l.saldoAwal,
            masuk: l.mutasiDebit,
            keluar: l.mutasiKredit,
            akhir: endVal
          });
        }
      });

      var getEndAsset = function(code) {
        var f = ledgerMap[code];
        return f ? (f.saldoAkhirDebit - f.saldoAkhirKredit) : 0;
      };
      var getEndLiabEq = function(code) {
        var f = ledgerMap[code];
        return f ? (f.saldoAkhirKredit - f.saldoAkhirDebit) : 0;
      };

      var neraca = {
        bankDetail: bankBalancesDetail,
        totalKasBank: totalKasBankAkhir,
        piutangUsaha: getEndAsset('1-104'),
        piutangKasgro: getEndAsset('1-105'),
        piutangKasbon: getEndAsset('1-106'),
        persediaanSeragam: getEndAsset('1-107'),
        pph23DibayarDimuka: getEndAsset('1-108'),
        asetTetap: getEndAsset('1-201'),
        akumPenyusutan: getEndLiabEq('1-202'),
        utangUsaha: getEndLiabEq('2-101'),
        utangPpn: getEndLiabEq('2-102'),
        utangPph21: getEndLiabEq('2-103'),
        utangBpjs: getEndLiabEq('2-104'),
        akrualThr: getEndLiabEq('2-105'),
        akrualPkwt: getEndLiabEq('2-106'),
        utangGaji: getEndLiabEq('2-107'),
        modalDisetor: getEndLiabEq('3-101'),
        labaDitahanAwal: labaDitahanAwal,
        labaBerjalan: labaBersih
      };

      neraca.totalAset = neraca.totalKasBank + neraca.piutangUsaha + neraca.piutangKasgro +
        neraca.piutangKasbon + neraca.persediaanSeragam + neraca.pph23DibayarDimuka +
        (neraca.asetTetap - neraca.akumPenyusutan);

      neraca.totalLiabilitas = neraca.utangUsaha + neraca.utangPpn + neraca.utangPph21 +
        neraca.utangBpjs + neraca.akrualThr + neraca.akrualPkwt + neraca.utangGaji;

      neraca.totalEkuitas = neraca.modalDisetor + neraca.labaDitahanAwal + neraca.labaBerjalan;
      neraca.totalPassiva = neraca.totalLiabilitas + neraca.totalEkuitas;
      neraca.isBalanced = Math.abs(neraca.totalAset - neraca.totalPassiva) < 5;

      var arusKasOperasi = cfInPelanggan - cfOutPayroll - cfOutBpjs - cfOutOpsVendor - cfOutKasbonKasgro;

      return {
        meta: masterData,
        journals: journals,
        ledger: ledgerArray,
        trialBalance: { debit: tbDebitTotal, kredit: tbKreditTotal, isBalanced: Math.abs(tbDebitTotal - tbKreditTotal) < 5 },
        pnl: {
          sites: sitesPnl,
          revReimburse: totRevReimburse,
          revMgmt: totRevMgmt,
          revDenda: totRevDenda,
          totalPendapatan: totalPendapatan,
          cogsGaji: totCogsGaji,
          cogsBpjs: totCogsBpjs,
          cogsThr: totCogsThr,
          cogsOps: totCogsOps,
          totalCogs: totalCogs,
          labaKotor: labaKotor,
          opex: totOpex,
          totalBebanAll: totalBebanAll,
          labaBersih: labaBersih
        },
        payrollSummary: {
          akrualBebanTotal: akrualBebanTotal,
          akrualPotonganTotal: akrualPotonganTotal,
          thpDibayar: thpDibayar,
          totalSetoranBpjs: totalSetoranBpjs,
          rekPayrollCoa: rekPayrollCoa,
          rekBpjsCoa: rekBpjsCoa
        },
        neraca: neraca,
        arusKas: {
          kasAwal: totalBankAwal,
          inPelanggan: cfInPelanggan,
          outPayroll: cfOutPayroll,
          outBpjs: cfOutBpjs,
          outOpsVendor: cfOutOpsVendor,
          outKasbonKasgro: cfOutKasbonKasgro,
          operasiNet: arusKasOperasi,
          kasAkhir: totalBankAwal + arusKasOperasi
        }
      };
    }

    // ============================================================================
    // REKALKULASI REAL-TIME & UPDATE 4 KARTU KPI LIVE SUMMARY
    // ============================================================================
    window.keuRecalcAll = function() {
      var payload = collectFormPayload();
      var eng = computeAccountingEngine(payload, payload.details, KEU_STATE.banks, KEU_STATE.coaList);

      var sumA = 0, sumC = 0, sumD = 0;
      payload.details.forEach(function(d) {
        if (d.tipe_bagian === 'COGS') sumA += d.nominal;
        if (d.tipe_bagian === 'PENDAPATAN') sumC += d.nominal;
        if (d.tipe_bagian === 'OPERASIONAL') sumD += d.nominal;
      });

      document.getElementById('keu-sub-COGS').textContent = formatRp(sumA);
      document.getElementById('keu-sub-AKRUAL-beban').textContent = formatRp(eng.payrollSummary.akrualBebanTotal);
      document.getElementById('keu-sub-AKRUAL-pot').textContent = formatRp(eng.payrollSummary.akrualPotonganTotal);
      document.getElementById('keu-sub-PENDAPATAN').textContent = formatRp(sumC);
      document.getElementById('keu-sub-OPERASIONAL').textContent = formatRp(sumD);

      document.getElementById('keu-disp-bank-awal-tot').textContent = formatRp(eng.arusKas.kasAwal);
      var asetAwal = eng.arusKas.kasAwal + payload.saldo_piutang_usaha + payload.saldo_kasgro +
        payload.saldo_kasbon + payload.saldo_seragam + (payload.aset_tetap - payload.akum_penyusutan);
      document.getElementById('keu-disp-aset-awal').textContent = formatRp(asetAwal);
      document.getElementById('keu-disp-re-awal').textContent = formatRp(eng.neraca.labaDitahanAwal);

      document.getElementById('keu-disp-thp-coa').textContent = 'D: 2-107 | K: ' + eng.payrollSummary.rekPayrollCoa;
      document.getElementById('keu-disp-thp-val').textContent = formatRp(eng.payrollSummary.thpDibayar);
      document.getElementById('keu-disp-bpjs-coa').textContent = 'D: 2-104 | K: ' + eng.payrollSummary.rekBpjsCoa;
      document.getElementById('keu-disp-bpjs-val').textContent = formatRp(eng.payrollSummary.totalSetoranBpjs);

      document.getElementById('keu-kpi-card-rev').textContent = formatRp(eng.pnl.totalPendapatan);
      document.getElementById('keu-kpi-card-rev-sub').textContent =
        'Reimburse: ' + formatRp(eng.pnl.revReimburse) + ' • Fee: ' + formatRp(eng.pnl.revMgmt);

      document.getElementById('keu-kpi-card-exp').textContent = formatRp(eng.pnl.totalBebanAll);
      document.getElementById('keu-kpi-card-exp-sub').textContent =
        'COGS Site: ' + formatRp(eng.pnl.totalCogs) + ' • OPEX HO: ' + formatRp(eng.pnl.opex);

      var netEl = document.getElementById('keu-kpi-card-net');
      netEl.textContent = formatRp(eng.pnl.labaBersih);
      netEl.className = 'text-lg md:text-xl font-extrabold mt-2 keu-mono-num ' +
        (eng.pnl.labaBersih >= 0 ? 'text-emerald-600' : 'text-rose-600');

      var marginPct = eng.pnl.totalPendapatan > 0
        ? ((eng.pnl.labaBersih / eng.pnl.totalPendapatan) * 100).toFixed(2)
        : '0.00';
      document.getElementById('keu-kpi-card-margin').textContent = 'Net Margin: ' + marginPct + '%';

      var balBadge = document.getElementById('keu-kpi-card-balance-badge');
      if (eng.neraca.isBalanced) {
        balBadge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200';
        balBadge.innerHTML = '<i class="fas fa-check-circle"></i> BALANCED (100% SEIMBANG)';
      } else {
        balBadge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-100 text-rose-800 border border-rose-200';
        balBadge.innerHTML = '<i class="fas fa-exclamation-triangle"></i> SELISIH NERACA';
      }
      document.getElementById('keu-kpi-card-cash-end').innerHTML = 'Kas &amp; Bank Akhir: <strong>' + formatRp(eng.neraca.totalKasBank) + '</strong>';

      document.getElementById('keu-sticky-periode').textContent = payload.id_periode || '-';
      document.getElementById('keu-sticky-thp').textContent = formatRp(eng.payrollSummary.thpDibayar);
      document.getElementById('keu-sticky-cash').textContent = formatRp(eng.neraca.totalKasBank);

      KEU_STATE.currentDataset = eng;
      KEU_STATE.currentTitle = 'Laporan Keuangan Periode ' + (payload.id_periode || '-') + ' — ' + payload.cakupan_site;
    };

    // ============================================================================
    // VALIDASI & TERBITKAN LAPORAN KE GOOGLE SHEETS
    // ============================================================================
    window.keuValidateAndPublish = function() {
      var payload = collectFormPayload();
      if (!payload.id_periode) {
        notifyUser('Periode bulan (YYYY-MM) wajib dipilih.', 'warning');
        return;
      }
      if (payload.details.length === 0) {
        notifyUser('Minimal harus ada 1 baris transaksi pada Bagian A, B, C, atau D sebelum menerbitkan laporan.', 'warning');
        return;
      }

      var btn = document.getElementById('keu-btn-publish');
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan...';
      setStatus('Menerbitkan laporan periode ' + payload.id_periode + ' ke Google Sheets...', true, false);

      google.script.run
        .withSuccessHandler(function(res) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-check-double"></i> Validasi &amp; Terbitkan Laporan';

          if (!res || !res.success) {
            setStatus(res ? res.message : 'Gagal menerbitkan laporan.', false, true);
            notifyUser(res ? res.message : 'Gagal menyimpan laporan.', 'error');
            return;
          }

          notifyUser(res.message, 'success');
          window.initKeuanganModule(true);
        })
        .withFailureHandler(function(err) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-check-double"></i> Validasi &amp; Terbitkan Laporan';
          setStatus('Error server: ' + err.message, false, true);
          notifyUser('Error: ' + err.message, 'error');
        })
        .savePeriodeKeuangan(KEU_STATE.companyId, payload);
    };

    window.keuResetForm = function() {
      if (!confirm('Bersihkan seluruh baris transaksi pada form saat ini?')) return;
      ['COGS', 'AKRUAL', 'PENDAPATAN', 'OPERASIONAL'].forEach(function(bag) {
        document.getElementById('keu-tbody-' + bag).innerHTML = '';
      });
      keuRecalcAll();
      notifyUser('Form transaksi telah dibersihkan.', 'info');
    };

    // ============================================================================
    // SUB-TAB 2: DATABASE RIWAYAT & KONSOLIDASI
    // ============================================================================
    function renderRiwayatTable() {
      var tbody = document.getElementById('keu-tbody-riwayat');
      if (!tbody) return;

      if (KEU_STATE.riwayatList.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-10 text-center text-slate-400"><i class="fas fa-folder-open text-2xl mb-2 block text-slate-300"></i>Belum ada laporan keuangan periode yang diterbitkan untuk perusahaan ini.</td></tr>';
        return;
      }

      tbody.innerHTML = KEU_STATE.riwayatList.map(function(p) {
        var eng = computeAccountingEngine(p, p.details || [], KEU_STATE.banks, KEU_STATE.coaList);
        var bankPills = Object.keys(p.saldo_bank_map || {}).map(function(bCoa) {
          var bMeta = KEU_STATE.banks.find(function(x) { return x.kode_coa === bCoa; });
          var bName = bMeta ? bMeta.nama_bank : bCoa;
          return '<span class="inline-block px-2 py-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] mr-1 mb-1">' + esc(bName) + ': <strong>' + formatRp(p.saldo_bank_map[bCoa]) + '</strong></span>';
        }).join('') || '<span class="text-slate-400">Rp 0</span>';

        return [
          '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">',
            '<td class="p-3 font-extrabold font-mono text-indigo-700 dark:text-indigo-400">' + esc(p.id_periode) + '</td>',
            '<td class="p-3 font-semibold">' + esc(p.cakupan_site) + '</td>',
            '<td class="p-3">' + bankPills + '</td>',
            '<td class="p-3 text-right font-mono font-bold text-blue-700 dark:text-blue-400">' + formatRp(eng.pnl.totalPendapatan) + '</td>',
            '<td class="p-3 text-right font-mono font-extrabold ' + (eng.pnl.labaBersih >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600') + '">' + formatRp(eng.pnl.labaBersih) + '</td>',
            '<td class="p-3 text-right font-mono font-bold">' + formatRp(eng.neraca.totalKasBank) + '</td>',
            '<td class="p-3 text-[11px] text-slate-500">' + esc(p.updated_at) + '</td>',
            '<td class="p-3 text-center whitespace-nowrap space-x-1">',
              '<button type="button" onclick="keuViewSavedReport(\'' + esc(p.id_periode) + '\')" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold"><i class="fas fa-eye mr-1"></i>Lihat Laporan</button>',
              '<button type="button" onclick="keuEditSavedReport(\'' + esc(p.id_periode) + '\')" class="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-[11px] font-bold" title="Edit Periode"><i class="fas fa-edit"></i></button>',
              '<button type="button" onclick="keuDeleteSavedReport(\'' + esc(p.id_periode) + '\')" class="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-bold" title="Hapus Periode"><i class="fas fa-trash"></i></button>',
            '</td>',
          '</tr>'
        ].join('');
      }).join('');
    }

    window.keuViewSavedReport = function(idPeriode) {
      var p = KEU_STATE.riwayatList.find(function(x) { return x.id_periode === idPeriode; });
      if (!p) return;
      KEU_STATE.currentDataset = computeAccountingEngine(p, p.details || [], KEU_STATE.banks, KEU_STATE.coaList);
      KEU_STATE.currentTitle = 'Laporan Keuangan Periode ' + p.id_periode + ' — ' + p.cakupan_site;
      keuSwitchMainTab('laporan');
    };

    window.keuEditSavedReport = function(idPeriode) {
      var p = KEU_STATE.riwayatList.find(function(x) { return x.id_periode === idPeriode; });
      if (!p) return;
      applySavedPeriodeToForm(p, true);
      notifyUser('Data periode ' + idPeriode + ' dimuat ke editor.', 'info');
    };

    window.keuDeleteSavedReport = function(idPeriode) {
      if (!confirm('Hapus permanen laporan keuangan periode ' + idPeriode + ' dari Google Sheets?')) return;
      setStatus('Menghapus periode ' + idPeriode + '...', true, false);
      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) {
            notifyUser(res ? res.message : 'Gagal menghapus periode.', 'error');
            return;
          }
          notifyUser(res.message, 'success');
          window.initKeuanganModule(true);
        })
        .withFailureHandler(function(err) {
          notifyUser('Error: ' + err.message, 'error');
        })
        .deletePeriodeKeuangan(KEU_STATE.companyId, idPeriode);
    };

    function populateKonsolidasiFilters() {
      var years = Array.from(new Set(KEU_STATE.riwayatList.map(function(p) { return p.id_periode.slice(0, 4); }))).sort().reverse();
      var selYear = document.getElementById('keu-konsol-year');
      var selMonth = document.getElementById('keu-konsol-month');
      if (selYear) selYear.innerHTML = years.map(function(y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
      if (selMonth) selMonth.innerHTML = KEU_STATE.riwayatList.map(function(p) { return '<option value="' + p.id_periode + '">' + p.id_periode + ' (' + esc(p.cakupan_site) + ')</option>'; }).join('');
    }

    window.keuOnKonsolModeChange = function() {
      var mode = document.getElementById('keu-konsol-mode').value;
      document.getElementById('keu-konsol-year-wrap').classList.toggle('hidden', mode !== 'YEAR' && mode !== 'QUARTER');
      document.getElementById('keu-konsol-quarter-wrap').classList.toggle('hidden', mode !== 'QUARTER');
      document.getElementById('keu-konsol-month-wrap').classList.toggle('hidden', mode !== 'MONTH');
    };

    window.keuGenerateKonsolidasi = function() {
      if (KEU_STATE.riwayatList.length === 0) {
        notifyUser('Belum ada periode tersimpan untuk dikonsolidasikan.', 'warning');
        return;
      }

      var mode = document.getElementById('keu-konsol-mode').value;
      var yearVal = document.getElementById('keu-konsol-year').value;
      var qVal = document.getElementById('keu-konsol-quarter').value;
      var mVal = document.getElementById('keu-konsol-month').value;

      var filtered = KEU_STATE.riwayatList.slice();
      var label = 'Konsolidasi Semua Periode';

      if (mode === 'YEAR') {
        filtered = filtered.filter(function(p) { return p.id_periode.indexOf(yearVal) === 0; });
        label = 'Konsolidasi Tahunan ' + yearVal;
      } else if (mode === 'QUARTER') {
        var qMap = { Q1: ['01', '02', '03'], Q2: ['04', '05', '06'], Q3: ['07', '08', '09'], Q4: ['10', '11', '12'] }[qVal];
        filtered = filtered.filter(function(p) { return p.id_periode.indexOf(yearVal) === 0 && qMap.indexOf(p.id_periode.slice(5, 7)) !== -1; });
        label = 'Konsolidasi ' + qVal + ' ' + yearVal;
      } else if (mode === 'MONTH') {
        filtered = filtered.filter(function(p) { return p.id_periode === mVal; });
        label = 'Laporan Bulanan ' + mVal;
      }

      if (filtered.length === 0) {
        notifyUser('Tidak ditemukan data pada filter konsolidasi tersebut.', 'warning');
        return;
      }

      filtered.sort(function(a, b) { return a.id_periode.localeCompare(b.id_periode); });
      var firstP = filtered[0];
      var lastP = filtered[filtered.length - 1];
      var combinedDetails = [];
      filtered.forEach(function(p) {
        (p.details || []).forEach(function(d) { combinedDetails.push(d); });
      });

      var konsolMaster = {
        id_periode: firstP.id_periode + (filtered.length > 1 ? ' s/d ' + lastP.id_periode : ''),
        cakupan_site: label + ' (' + filtered.length + ' Bulan)',
        saldo_bank_map: firstP.saldo_bank_map || {},
        saldo_piutang_usaha: firstP.saldo_piutang_usaha,
        saldo_kasgro: firstP.saldo_kasgro,
        saldo_kasbon: firstP.saldo_kasbon,
        saldo_seragam: firstP.saldo_seragam,
        aset_tetap: firstP.aset_tetap,
        akum_penyusutan: firstP.akum_penyusutan,
        utang_usaha_awal: firstP.utang_usaha_awal,
        modal_disetor: firstP.modal_disetor,
        rekening_payroll_coa: lastP.rekening_payroll_coa || '1-102',
        rekening_bpjs_coa: lastP.rekening_bpjs_coa || '1-101',
        hc_diminta: filtered.reduce(function(acc, x) { return acc + x.hc_diminta; }, 0) / filtered.length,
        hc_terisi: filtered.reduce(function(acc, x) { return acc + x.hc_terisi; }, 0) / filtered.length,
        hc_turnover: filtered.reduce(function(acc, x) { return acc + x.hc_turnover; }, 0),
        billable_rate: filtered.reduce(function(acc, x) { return acc + x.billable_rate; }, 0),
        ar_overdue: lastP.ar_overdue
      };

      KEU_STATE.currentDataset = computeAccountingEngine(konsolMaster, combinedDetails, KEU_STATE.banks, KEU_STATE.coaList);
      KEU_STATE.currentTitle = label + ' (' + konsolMaster.id_periode + ')';
      keuSwitchMainTab('laporan');
    };

    // ============================================================================
    // SUB-TAB 3: NAVIGASI & RENDER 8 SUB-LAPORAN PSAK
    // ============================================================================
    window.keuSwitchMainTab = function(tabName) {
      ['input', 'riwayat', 'laporan'].forEach(function(t) {
        document.getElementById('keu-view-' + t).classList.toggle('hidden', t !== tabName);
        var btn = document.getElementById('keu-tab-btn-' + t);
        if (btn) {
          btn.className = t === tabName
            ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all bg-indigo-600 text-white shadow-sm flex items-center gap-1.5'
            : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 flex items-center gap-1.5';
        }
      });

      if (tabName === 'laporan') {
        if (!KEU_STATE.currentDataset) keuRecalcAll();
        document.getElementById('keu-rep-active-title').textContent = KEU_STATE.currentTitle;
        renderActiveSubReport();
      }
    };

    window.keuSwitchSubReport = function(repKey) {
      KEU_STATE.activeSubReport = repKey;
      document.querySelectorAll('.keu-subrep-btn').forEach(function(btn) {
        var active = btn.getAttribute('data-rep') === repKey;
        btn.className = active
          ? 'keu-subrep-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-sm'
          : 'keu-subrep-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200';
      });
      renderActiveSubReport();
    };

    function renderActiveSubReport() {
      var canvas = document.getElementById('keu-report-canvas');
      var d = KEU_STATE.currentDataset;
      if (!canvas || !d) return;

      var rep = KEU_STATE.activeSubReport;
      var kopHtml = [
        '<div class="border-b-2 border-slate-900 dark:border-slate-700 pb-3.5 mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">',
          '<div>',
            '<div class="text-[11px] font-extrabold uppercase tracking-widest text-indigo-600">' + esc(KEU_STATE.companyName || 'FinOutsource ERP') + '</div>',
            '<h2 class="text-lg font-extrabold text-slate-900 dark:text-white">' + esc(KEU_STATE.currentTitle) + '</h2>',
            '<p class="text-xs text-slate-500">Periode: ' + esc(d.meta.id_periode) + ' • Cakupan: ' + esc(d.meta.cakupan_site) + '</p>',
          '</div>',
          '<div class="text-right text-[11px] text-slate-500">',
            'Standar Pelaporan: <strong>PSAK (Accrual Basis)</strong><br/>',
            'Status Neraca: <strong class="' + (d.neraca.isBalanced ? 'text-emerald-600' : 'text-rose-600') + '">' + (d.neraca.isBalanced ? 'BALANCED' : 'UNBALANCED') + '</strong>',
          '</div>',
        '</div>'
      ].join('');

      if (rep === 'jurnal') {
        var totD = 0, totK = 0;
        var rows = d.journals.map(function(j) {
          return j.lines.map(function(l, idx) {
            totD += l.debit;
            totK += l.kredit;
            return [
              '<tr class="' + (idx === 0 ? 'border-t border-slate-200 dark:border-slate-700' : '') + '">',
                '<td class="p-2 font-mono text-[11px]">' + (idx === 0 ? esc(j.tanggal) : '') + '</td>',
                '<td class="p-2 font-mono text-[11px] font-bold text-indigo-600">' + (idx === 0 ? esc(j.ref) : '') + '</td>',
                '<td class="p-2 text-[11px]">' + (idx === 0 ? esc(j.site) : '') + '</td>',
                '<td class="p-2 font-mono font-bold">' + esc(l.akun) + '</td>',
                '<td class="p-2 ' + (l.kredit > 0 ? 'pl-7 text-slate-500' : 'font-bold') + '">' + esc(l.nama) + '</td>',
                '<td class="p-2 text-[11px] text-slate-500">' + (idx === 0 ? esc(j.keterangan) : '') + '</td>',
                '<td class="p-2 text-right font-mono">' + (l.debit > 0 ? formatRp(l.debit) : '-') + '</td>',
                '<td class="p-2 text-right font-mono">' + (l.kredit > 0 ? formatRp(l.kredit) : '-') + '</td>',
              '</tr>'
            ].join('');
          }).join('');
        }).join('');

        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">1. Jurnal Umum (General Journal — Double Entry)</h3>',
          '<div class="overflow-x-auto">',
            '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
              '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr>',
                '<th class="p-2 text-left">Tanggal</th><th class="p-2 text-left">Ref</th><th class="p-2 text-left">Site</th><th class="p-2 text-left">Kode CoA</th><th class="p-2 text-left">Nama Akun</th><th class="p-2 text-left">Keterangan</th><th class="p-2 text-right">Debit</th><th class="p-2 text-right">Kredit</th>',
              '</tr></thead>',
              '<tbody>' + (rows || '<tr><td colspan="8" class="p-6 text-center text-slate-400">Belum ada jurnal transaksi pada periode ini.</td></tr>') + '</tbody>',
              '<tfoot class="bg-slate-900 text-white font-bold"><tr>',
                '<td colspan="6" class="p-2.5 text-right">TOTAL JURNAL UMUM</td>',
                '<td class="p-2.5 text-right font-mono">' + formatRp(totD) + '</td>',
                '<td class="p-2.5 text-right font-mono">' + formatRp(totK) + '</td>',
              '</tr></tfoot>',
            '</table>',
          '</div>'
        ].join('');
      } else if (rep === 'bukubesar') {
        var rowsBb = d.ledger.map(function(l) {
          return [
            '<tr class="border-b border-slate-100 dark:border-slate-800">',
              '<td class="p-2 font-mono font-bold text-indigo-600">' + esc(l.kode) + '</td>',
              '<td class="p-2 font-semibold">' + esc(l.nama) + '</td>',
              '<td class="p-2 text-[11px] text-slate-500">' + esc(l.kategori) + '</td>',
              '<td class="p-2 text-right font-mono">' + formatRp(l.saldoAwal) + '</td>',
              '<td class="p-2 text-right font-mono text-emerald-600">' + formatRp(l.mutasiDebit) + '</td>',
              '<td class="p-2 text-right font-mono text-rose-600">' + formatRp(l.mutasiKredit) + '</td>',
              '<td class="p-2 text-right font-mono font-bold">' + (l.saldoAkhirDebit > 0 ? formatRp(l.saldoAkhirDebit) : '-') + '</td>',
              '<td class="p-2 text-right font-mono font-bold">' + (l.saldoAkhirKredit > 0 ? formatRp(l.saldoAkhirKredit) : '-') + '</td>',
            '</tr>'
          ].join('');
        }).join('');

        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">2. Buku Besar &amp; Neraca Saldo (Trial Balance)</h3>',
          '<div class="overflow-x-auto">',
            '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
              '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr>',
                '<th class="p-2 text-left">Kode CoA</th><th class="p-2 text-left">Nama Akun</th><th class="p-2 text-left">Klasifikasi</th><th class="p-2 text-right">Saldo Awal</th><th class="p-2 text-right">Mutasi Debit</th><th class="p-2 text-right">Mutasi Kredit</th><th class="p-2 text-right">Saldo Akhir (D)</th><th class="p-2 text-right">Saldo Akhir (K)</th>',
              '</tr></thead>',
              '<tbody>' + rowsBb + '</tbody>',
              '<tfoot class="bg-slate-900 text-white font-bold"><tr>',
                '<td colspan="6" class="p-2.5 text-right">TOTAL NERACA SALDO (' + (d.trialBalance.isBalanced ? 'BALANCED' : 'SELISIH') + ')</td>',
                '<td class="p-2.5 text-right font-mono">' + formatRp(d.trialBalance.debit) + '</td>',
                '<td class="p-2.5 text-right font-mono">' + formatRp(d.trialBalance.kredit) + '</td>',
              '</tr></tfoot>',
            '</table>',
          '</div>'
        ].join('');
      } else if (rep === 'labarugi') {
        var siteRows = d.pnl.sites.map(function(s) {
          return [
            '<tr class="border-b border-slate-100 dark:border-slate-800">',
              '<td class="p-2 font-bold">' + esc(s.site) + '</td>',
              '<td class="p-2 text-right font-mono">' + formatRp(s.totalPendapatan) + '</td>',
              '<td class="p-2 text-right font-mono text-rose-600">' + formatRp(s.totalCogs) + '</td>',
              '<td class="p-2 text-right font-mono font-semibold">' + formatRp(s.grossProfit) + '</td>',
              '<td class="p-2 text-right font-mono text-slate-500">' + formatRp(s.opexHoSusut) + '</td>',
              '<td class="p-2 text-right font-mono font-extrabold ' + (s.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600') + '">' + formatRp(s.netProfit) + '</td>',
            '</tr>'
          ].join('');
        }).join('');

        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">3. Laporan Laba Rugi (Konsolidasi &amp; Breakdown Per-Site)</h3>',
          '<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">',
            '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
              '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr><th class="p-2 text-left">Pos Laba Rugi Konsolidasi</th><th class="p-2 text-right">Nominal (IDR)</th></tr></thead>',
              '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">',
                '<tr class="bg-blue-50/60 dark:bg-blue-950/30 font-bold"><td colspan="2" class="p-2 text-blue-900 dark:text-blue-200">PENDAPATAN USAHA &amp; LAINNYA</td></tr>',
                '<tr><td class="p-2 pl-4">4-101 Pendapatan Reimburse Gaji &amp; Lembur</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.revReimburse) + '</td></tr>',
                '<tr><td class="p-2 pl-4">4-102 Pendapatan Management Fee</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.revMgmt) + '</td></tr>',
                '<tr><td class="p-2 pl-4">4-201 Pendapatan Denda Keterlambatan</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.revDenda) + '</td></tr>',
                '<tr class="font-bold bg-slate-50 dark:bg-slate-800"><td class="p-2">Total Pendapatan</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.totalPendapatan) + '</td></tr>',
                '<tr class="bg-rose-50/60 dark:bg-rose-950/30 font-bold"><td colspan="2" class="p-2 text-rose-900 dark:text-rose-200">BEBAN POKOK PENDAPATAN (COGS SITE)</td></tr>',
                '<tr><td class="p-2 pl-4">5-101 Beban Gaji, Tunjangan &amp; Lembur</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.cogsGaji) + '</td></tr>',
                '<tr><td class="p-2 pl-4">5-102 Beban BPJS Porsi Perusahaan</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.cogsBpjs) + '</td></tr>',
                '<tr><td class="p-2 pl-4">5-103/104 Cadangan THR &amp; Kompensasi PKWT</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.cogsThr) + '</td></tr>',
                '<tr><td class="p-2 pl-4">5-105/106/107 Beban Ops, MCU &amp; Seragam Site</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.cogsOps) + '</td></tr>',
                '<tr class="font-bold bg-slate-50 dark:bg-slate-800"><td class="p-2">Total COGS</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.pnl.totalCogs) + ')</td></tr>',
                '<tr class="font-bold bg-indigo-50 dark:bg-indigo-950/40"><td class="p-2">LABA KOTOR (GROSS PROFIT)</td><td class="p-2 text-right font-mono">' + formatRp(d.pnl.labaKotor) + '</td></tr>',
                '<tr><td class="p-2 pl-4">6-101/102 Beban Operasional HO &amp; Penyusutan</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.pnl.opex) + ')</td></tr>',
                '<tr class="font-extrabold bg-slate-900 text-white text-sm"><td class="p-2.5">LABA BERSIH PERIODE BERJALAN</td><td class="p-2.5 text-right font-mono">' + formatRp(d.pnl.labaBersih) + '</td></tr>',
              '</tbody>',
            '</table>',
            '<div>',
              '<h4 class="text-xs font-bold uppercase text-slate-600 mb-2">Kontribusi Laba Rugi Per-Site</h4>',
              '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
                '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr>',
                  '<th class="p-2 text-left">Site</th><th class="p-2 text-right">Pendapatan</th><th class="p-2 text-right">COGS</th><th class="p-2 text-right">Gross Profit</th><th class="p-2 text-right">OPEX/Susut</th><th class="p-2 text-right">Net Profit</th>',
                '</tr></thead>',
                '<tbody>' + (siteRows || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Belum ada data per-site.</td></tr>') + '</tbody>',
              '</table>',
            '</div>',
          '</div>'
        ].join('');
      } else if (rep === 'neraca') {
        var bankRows = d.neraca.bankDetail.map(function(b) {
          return '<tr><td class="p-2 pl-6 text-slate-600 dark:text-slate-300">' + esc(b.kode) + ' — ' + esc(b.nama) + '</td><td class="p-2 text-right font-mono">' + formatRp(b.akhir) + '</td></tr>';
        }).join('');

        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">4. Laporan Posisi Keuangan / Neraca Detail (Balance Sheet)</h3>',
          '<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">',
            '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
              '<thead class="bg-slate-900 text-white font-bold"><tr><th class="p-2 text-left">ASET (AKTIVA)</th><th class="p-2 text-right">Saldo Akhir</th></tr></thead>',
              '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">',
                '<tr class="bg-indigo-50/70 dark:bg-indigo-950/30 font-bold"><td class="p-2">Kas &amp; Setara Kas (Rincian Per-Bank)</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.totalKasBank) + '</td></tr>',
                bankRows,
                '<tr><td class="p-2 pl-4">1-104 Piutang Usaha Klien</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.piutangUsaha) + '</td></tr>',
                '<tr><td class="p-2 pl-4">1-105 Piutang Kasgro Klien</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.piutangKasgro) + '</td></tr>',
                '<tr><td class="p-2 pl-4">1-106 Piutang Kasbon Karyawan</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.piutangKasbon) + '</td></tr>',
                '<tr><td class="p-2 pl-4">1-107 Persediaan Seragam &amp; APD</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.persediaanSeragam) + '</td></tr>',
                '<tr><td class="p-2 pl-4">1-108 PPh Pasal 23 Dibayar Dimuka</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.pph23DibayarDimuka) + '</td></tr>',
                '<tr class="bg-slate-50 dark:bg-slate-800 font-bold"><td colspan="2" class="p-2">Aset Tidak Lancar</td></tr>',
                '<tr><td class="p-2 pl-4">1-201 Aset Tetap Bruto</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.asetTetap) + '</td></tr>',
                '<tr><td class="p-2 pl-4">1-202 Akumulasi Penyusutan</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.neraca.akumPenyusutan) + ')</td></tr>',
              '</tbody>',
              '<tfoot class="bg-slate-900 text-white font-extrabold"><tr><td class="p-2.5">TOTAL ASET</td><td class="p-2.5 text-right font-mono">' + formatRp(d.neraca.totalAset) + '</td></tr></tfoot>',
            '</table>',
            '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
              '<thead class="bg-slate-900 text-white font-bold"><tr><th class="p-2 text-left">LIABILITAS &amp; EKUITAS</th><th class="p-2 text-right">Saldo Akhir</th></tr></thead>',
              '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">',
                '<tr class="bg-rose-50/70 dark:bg-rose-950/30 font-bold"><td colspan="2" class="p-2">Liabilitas Jangka Pendek</td></tr>',
                '<tr><td class="p-2 pl-4">2-101 Utang Usaha &amp; Vendor</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.utangUsaha) + '</td></tr>',
                '<tr><td class="p-2 pl-4">2-102 Utang PPN Keluaran (11%)</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.utangPpn) + '</td></tr>',
                '<tr><td class="p-2 pl-4">2-103 Utang PPh Pasal 21</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.utangPph21) + '</td></tr>',
                '<tr><td class="p-2 pl-4">2-104 Utang Iuran BPJS</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.utangBpjs) + '</td></tr>',
                '<tr><td class="p-2 pl-4">2-105 Akrual Cadangan THR (1/12)</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.akrualThr) + '</td></tr>',
                '<tr><td class="p-2 pl-4">2-106 Akrual Cadangan PKWT</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.akrualPkwt) + '</td></tr>',
                '<tr><td class="p-2 pl-4">2-107 Utang Gaji (Payroll Clearing)</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.utangGaji) + '</td></tr>',
                '<tr class="font-bold bg-slate-50 dark:bg-slate-800"><td class="p-2">Total Liabilitas</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.totalLiabilitas) + '</td></tr>',
                '<tr class="bg-emerald-50/70 dark:bg-emerald-950/30 font-bold"><td colspan="2" class="p-2">Ekuitas</td></tr>',
                '<tr><td class="p-2 pl-4">3-101 Modal Disetor</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.modalDisetor) + '</td></tr>',
                '<tr><td class="p-2 pl-4">3-102 Laba Ditahan Awal</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.labaDitahanAwal) + '</td></tr>',
                '<tr><td class="p-2 pl-4">3-103 Laba Periode Berjalan</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.labaBerjalan) + '</td></tr>',
                '<tr class="font-bold bg-slate-50 dark:bg-slate-800"><td class="p-2">Total Ekuitas</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.totalEkuitas) + '</td></tr>',
              '</tbody>',
              '<tfoot class="bg-slate-900 text-white font-extrabold"><tr><td class="p-2.5">TOTAL LIABILITAS &amp; EKUITAS</td><td class="p-2.5 text-right font-mono">' + formatRp(d.neraca.totalPassiva) + '</td></tr></tfoot>',
            '</table>',
          '</div>'
        ].join('');
      } else if (rep === 'aruskas') {
        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">5. Laporan Arus Kas (Cash Flow — Metode Langsung)</h3>',
          '<table class="w-full max-w-3xl text-xs border border-slate-200 dark:border-slate-700">',
            '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr><th class="p-2.5 text-left">Aktivitas Arus Kas</th><th class="p-2.5 text-right">Nominal (IDR)</th></tr></thead>',
            '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">',
              '<tr class="bg-indigo-50/60 dark:bg-indigo-950/30 font-bold"><td colspan="2" class="p-2">ARUS KAS DARI AKTIVITAS OPERASI</td></tr>',
              '<tr><td class="p-2 pl-4">Penerimaan Kas dari Pelanggan, Piutang &amp; Pelunasan Kasgro</td><td class="p-2 text-right font-mono text-emerald-600">' + formatRp(d.arusKas.inPelanggan) + '</td></tr>',
              '<tr><td class="p-2 pl-4">Pembayaran Gaji Bersih (THP) Karyawan</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.arusKas.outPayroll) + ')</td></tr>',
              '<tr><td class="p-2 pl-4">Pembayaran Setoran Iuran BPJS Gabungan</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.arusKas.outBpjs) + ')</td></tr>',
              '<tr><td class="p-2 pl-4">Pembayaran Beban Operasional Site, MCU, Stok, Utang &amp; HO</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.arusKas.outOpsVendor) + ')</td></tr>',
              '<tr><td class="p-2 pl-4">Pencairan Kasgro Klien &amp; Kasbon Karyawan</td><td class="p-2 text-right font-mono text-rose-600">(' + formatRp(d.arusKas.outKasbonKasgro) + ')</td></tr>',
              '<tr class="font-bold bg-slate-50 dark:bg-slate-800"><td class="p-2">Arus Kas Bersih Aktivitas Operasi</td><td class="p-2 text-right font-mono">' + formatRp(d.arusKas.operasiNet) + '</td></tr>',
              '<tr><td class="p-2">Saldo Awal Kas &amp; Bank</td><td class="p-2 text-right font-mono">' + formatRp(d.arusKas.kasAwal) + '</td></tr>',
              '<tr class="bg-slate-900 text-white font-extrabold text-sm"><td class="p-2.5">SALDO AKHIR KAS &amp; BANK</td><td class="p-2.5 text-right font-mono">' + formatRp(d.arusKas.kasAkhir) + '</td></tr>',
            '</tbody>',
          '</table>'
        ].join('');
      } else if (rep === 'ekuitas') {
        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">6. Laporan Perubahan Ekuitas &amp; Catatan Atas Laporan Keuangan (CaLK)</h3>',
          '<table class="w-full text-xs border border-slate-200 dark:border-slate-700 mb-5">',
            '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr>',
              '<th class="p-2 text-left">Keterangan</th><th class="p-2 text-right">Modal Disetor (3-101)</th><th class="p-2 text-right">Laba Ditahan (3-102)</th><th class="p-2 text-right">Laba Berjalan (3-103)</th><th class="p-2 text-right">Total Ekuitas</th>',
            '</tr></thead>',
            '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">',
              '<tr><td class="p-2 font-semibold">Saldo Awal Periode</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.modalDisetor) + '</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.labaDitahanAwal) + '</td><td class="p-2 text-right font-mono">Rp 0</td><td class="p-2 text-right font-mono font-bold">' + formatRp(d.neraca.modalDisetor + d.neraca.labaDitahanAwal) + '</td></tr>',
              '<tr><td class="p-2 font-semibold">Laba / (Rugi) Bersih Periode Berjalan</td><td class="p-2 text-right font-mono">Rp 0</td><td class="p-2 text-right font-mono">Rp 0</td><td class="p-2 text-right font-mono text-emerald-600 font-bold">' + formatRp(d.neraca.labaBerjalan) + '</td><td class="p-2 text-right font-mono font-bold">' + formatRp(d.neraca.labaBerjalan) + '</td></tr>',
            '</tbody>',
            '<tfoot class="bg-slate-900 text-white font-bold"><tr>',
              '<td class="p-2.5">SALDO AKHIR EKUITAS</td><td class="p-2.5 text-right font-mono">' + formatRp(d.neraca.modalDisetor) + '</td><td class="p-2.5 text-right font-mono">' + formatRp(d.neraca.labaDitahanAwal) + '</td><td class="p-2.5 text-right font-mono">' + formatRp(d.neraca.labaBerjalan) + '</td><td class="p-2.5 text-right font-mono">' + formatRp(d.neraca.totalEkuitas) + '</td>',
            '</tr></tfoot>',
          '</table>',
          '<div class="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-xs space-y-1.5">',
            '<div class="font-bold">Catatan Atas Laporan Keuangan (CaLK):</div>',
            '<p>1. <strong>Basis Penyusunan:</strong> Disusun sesuai PSAK berbasis akrual untuk entitas jasa pengelolaan tenaga kerja (outsourcing).</p>',
            '<p>2. <strong>Dana Talangan Klien (Kasgro):</strong> Dicatat pada Piutang Kasgro (1-105) saat pencairan dan dikreditkan kembali ke 1-105 saat pelunasan klien tanpa pengakuan pendapatan.</p>',
            '<p>3. <strong>Transaksi Non-Kas:</strong> Pemakaian persediaan seragam site (5-107) dan penyusutan aset tetap (6-102) tidak mengurangi arus kas periode berjalan.</p>',
          '</div>'
        ].join('');
      } else if (rep === 'pajak') {
        var totPph21 = 0, totPpn = 0, totPph23 = 0;
        var pRows = d.pnl.sites.map(function(s) {
          totPph21 += s.pph21;
          totPpn += s.ppn;
          totPph23 += s.pph23;
          return [
            '<tr class="border-b border-slate-100 dark:border-slate-800">',
              '<td class="p-2 font-bold">' + esc(s.site) + '</td>',
              '<td class="p-2 text-right font-mono">' + formatRp(s.pph21) + '</td>',
              '<td class="p-2 text-right font-mono">' + formatRp(s.ppn) + '</td>',
              '<td class="p-2 text-right font-mono text-indigo-600">' + formatRp(s.pph23) + '</td>',
              '<td class="p-2 text-right font-mono font-bold">' + formatRp(s.pph21 + s.ppn) + '</td>',
            '</tr>'
          ].join('');
        }).join('');

        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">7. Rekapitulasi Kewajiban &amp; Kredit Pajak Per-Site (PPh 21, PPN 11%, PPh 23)</h3>',
          '<table class="w-full text-xs border border-slate-200 dark:border-slate-700">',
            '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr>',
              '<th class="p-2 text-left">Site / Proyek</th><th class="p-2 text-right">Utang PPh 21 (2-103)</th><th class="p-2 text-right">Utang PPN 11% (2-102)</th><th class="p-2 text-right">Kredit Pajak PPh 23 2% (1-108)</th><th class="p-2 text-right">Total Pajak Disetor (PPh 21 + PPN)</th>',
            '</tr></thead>',
            '<tbody>' + (pRows || '<tr><td colspan="5" class="p-4 text-center text-slate-400">Belum ada transaksi pajak pada periode ini.</td></tr>') + '</tbody>',
            '<tfoot class="bg-slate-900 text-white font-bold"><tr>',
              '<td class="p-2.5">TOTAL PAJAK KONSOLIDASI</td><td class="p-2.5 text-right font-mono">' + formatRp(totPph21) + '</td><td class="p-2.5 text-right font-mono">' + formatRp(totPpn) + '</td><td class="p-2.5 text-right font-mono">' + formatRp(totPph23) + '</td><td class="p-2.5 text-right font-mono">' + formatRp(totPph21 + totPpn) + '</td>',
            '</tr></tfoot>',
          '</table>'
        ].join('');
      } else if (rep === 'kpi') {
        var hcDiminta = Number(d.meta.hc_diminta) || 0;
        var hcTerisi = Number(d.meta.hc_terisi) || 0;
        var turnover = Number(d.meta.hc_turnover) || 0;
        var fulfillPct = hcDiminta > 0 ? ((hcTerisi / hcDiminta) * 100).toFixed(1) : '0.0';
        var turnPct = hcTerisi > 0 ? ((turnover / hcTerisi) * 100).toFixed(1) : '0.0';
        var revPerHc = hcTerisi > 0 ? (d.pnl.totalPendapatan / hcTerisi) : 0;
        var gmPct = d.pnl.totalPendapatan > 0 ? ((d.pnl.labaKotor / d.pnl.totalPendapatan) * 100).toFixed(2) : '0.00';
        var nmPct = d.pnl.totalPendapatan > 0 ? ((d.pnl.labaBersih / d.pnl.totalPendapatan) * 100).toFixed(2) : '0.00';

        canvas.innerHTML = kopHtml + [
          '<h3 class="text-sm font-extrabold uppercase text-slate-800 dark:text-slate-200 mb-3">8. KPI Investor &amp; Unit Economics Outsourcing</h3>',
          '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">',
            '<div class="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"><div class="text-[11px] text-slate-500 font-bold uppercase">Gross Profit Margin</div><div class="text-xl font-extrabold text-indigo-600 mt-1">' + gmPct + '%</div><div class="text-[11px] text-slate-500 mt-0.5">Laba Kotor: ' + formatRp(d.pnl.labaKotor) + '</div></div>',
            '<div class="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"><div class="text-[11px] text-slate-500 font-bold uppercase">Net Profit Margin</div><div class="text-xl font-extrabold text-emerald-600 mt-1">' + nmPct + '%</div><div class="text-[11px] text-slate-500 mt-0.5">Laba Bersih: ' + formatRp(d.pnl.labaBersih) + '</div></div>',
            '<div class="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"><div class="text-[11px] text-slate-500 font-bold uppercase">SLA Fulfillment Rate</div><div class="text-xl font-extrabold text-slate-900 dark:text-white mt-1">' + fulfillPct + '%</div><div class="text-[11px] text-slate-500 mt-0.5">' + Math.round(hcTerisi) + ' / ' + Math.round(hcDiminta) + ' Personel</div></div>',
            '<div class="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"><div class="text-[11px] text-slate-500 font-bold uppercase">Revenue / Headcount</div><div class="text-xl font-extrabold text-amber-600 mt-1">' + formatRp(revPerHc) + '</div><div class="text-[11px] text-slate-500 mt-0.5">Turnover Rate: ' + turnPct + '%</div></div>',
          '</div>',
          '<table class="w-full max-w-2xl text-xs border border-slate-200 dark:border-slate-700">',
            '<thead class="bg-slate-100 dark:bg-slate-800 font-bold"><tr><th class="p-2 text-left">Indikator Keuangan &amp; Piutang</th><th class="p-2 text-right">Nilai</th></tr></thead>',
            '<tbody class="divide-y divide-slate-100 dark:divide-slate-800">',
              '<tr><td class="p-2">Nilai Kontrak Tertagih (Billable Contract)</td><td class="p-2 text-right font-mono font-bold">' + formatRp(d.meta.billable_rate) + '</td></tr>',
              '<tr><td class="p-2">Piutang Usaha Akhir Periode</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.piutangUsaha) + '</td></tr>',
              '<tr><td class="p-2">Piutang Overdue (&gt; 30 Hari)</td><td class="p-2 text-right font-mono text-rose-600 font-bold">' + formatRp(d.meta.ar_overdue) + '</td></tr>',
              '<tr><td class="p-2">Eksposur Dana Talangan Kasgro Klien</td><td class="p-2 text-right font-mono">' + formatRp(d.neraca.piutangKasgro) + '</td></tr>',
            '</tbody>',
          '</table>'
        ].join('');
      }
    }

    // ============================================================================
    // EKSPOR EXCEL (.CSV) & WORD (.DOC) — MENGEKSPOR SEMUA TABEL AKTIF
    // ============================================================================
    window.keuExportCsv = function() {
      var tables = Array.from(document.querySelectorAll('#keu-report-canvas table'));
      if (tables.length === 0) {
        notifyUser('Tidak ada tabel aktif untuk diekspor.', 'warning');
        return;
      }

      var csvBlocks = tables.map(function(table) {
        return Array.from(table.querySelectorAll('tr')).map(function(r) {
          return Array.from(r.querySelectorAll('th, td'))
            .map(function(c) { return '"' + c.innerText.replace(/"/g, '""').trim() + '"'; })
            .join(',');
        }).join('\n');
      });

      var blob = new Blob(['\uFEFF' + csvBlocks.join('\n\n')], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'Laporan_Keuangan_' + KEU_STATE.activeSubReport + '.csv';
      a.click();
      URL.revokeObjectURL(url);
    };

    window.keuExportWord = function() {
      var content = document.getElementById('keu-report-canvas').innerHTML;
      var docParts = [
        '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">',
        '<head><meta charset="utf-8"><title>Laporan Keuangan</title>',
        '<style>body{font-family:Arial,sans-serif;font-size:11pt;} table{border-collapse:collapse;width:100%;margin-bottom:16px;} th,td{border:1px solid #999;padding:5px;}</style>',
        '<' + '/head><' + 'body>',
        content,
        '<' + '/body><' + '/html>'
      ];
      var blob = new Blob(['\ufeff', docParts.join('')], { type: 'application/msword' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'Laporan_Keuangan_' + KEU_STATE.activeSubReport + '.doc';
      a.click();
      URL.revokeObjectURL(url);
    };

  } catch (initErr) {
    console.error('[Keuangan.html Init Guard]', initErr);
  }
})();
