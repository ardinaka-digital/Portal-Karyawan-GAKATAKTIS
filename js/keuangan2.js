/* ============================================================================
   NAMA FILE: js/keuangan2.js (LOGIKA PORTAL MANDIRI KARYAWAN — E-SLIP & KASBON)
   ============================================================================ */

(function() {
  try {
    // ============================================================================
    // STATE PORTAL MANDIRI KARYAWAN (Keuangan2)
    // ============================================================================
    var EMP_KEU_STATE = {
      companyId: '',
      companyName: '',
      nik: '',
      nama: '',
      jabatan: '',
      siteUnit: '',
      noRekening: '',
      proofFile: null, // { name, mimeType, base64 }
      historyList: []
    };

    function empNotify(msg, type) {
      if (typeof AppNotify !== 'undefined' && AppNotify && typeof AppNotify.toast === 'function') {
        AppNotify.toast(msg, type || 'info');
      } else {
        console.log('[KeuanganKaryawan]', msg);
      }
    }

    function empFormatRp(num) {
      var val = Math.round(Number(num) || 0);
      var sign = val < 0 ? '-' : '';
      return sign + 'Rp ' + Math.abs(val).toLocaleString('id-ID');
    }

    function empEsc(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function resolveEmployeeSession() {
      var sessionObj = {};
      try {
        sessionObj = JSON.parse(localStorage.getItem('MYCOMPANY_ACTIVE_SESSION_V14_7') || '{}');
      } catch (e) {}

      var dbUser = (window.DB && window.DB.currentUser) ? window.DB.currentUser : (sessionObj.currentUser || {});
      EMP_KEU_STATE.companyId = (window.DB && window.DB.companyId) ? window.DB.companyId : (sessionObj.companyId || '');
      EMP_KEU_STATE.companyName = (window.DB && window.DB.companyName) ? window.DB.companyName : (sessionObj.companyName || EMP_KEU_STATE.companyId || 'Perusahaan');
      EMP_KEU_STATE.nik = dbUser.nik || dbUser.employee_id || dbUser.id || dbUser.username || '';
      EMP_KEU_STATE.nama = dbUser.nama || dbUser.name || dbUser.full_name || 'Karyawan';
      EMP_KEU_STATE.jabatan = dbUser.jabatan || dbUser.position || 'Personel Site';
      EMP_KEU_STATE.siteUnit = dbUser.site_unit || dbUser.project_name || dbUser.site || 'Kantor Pusat (HO)';
      EMP_KEU_STATE.noRekening = dbUser.no_rekening || dbUser.bank_account || '-';
    }

    // ============================================================================
    // INISIALISASI UTAMA (DIPANGGIL OTOMATIS DARI js/keuangan.js)
    // ============================================================================
    window.initKeuanganKaryawanModule = function(forceReload) {
      resolveEmployeeSession();

      var inpPeriode = document.getElementById('emp-keu-periode');
      if (inpPeriode && !inpPeriode.value) {
        var now = new Date();
        inpPeriode.value = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      }

      document.getElementById('emp-keu-nama').textContent = EMP_KEU_STATE.nama;
      document.getElementById('emp-keu-sub').textContent =
        'NIK: ' + (EMP_KEU_STATE.nik || '-') + ' • Site: ' + EMP_KEU_STATE.siteUnit + ' • Jabatan: ' + EMP_KEU_STATE.jabatan;

      document.getElementById('emp-slip-company').textContent = EMP_KEU_STATE.companyName.toUpperCase();
      document.getElementById('emp-slip-id-nama').textContent = EMP_KEU_STATE.nama;
      document.getElementById('emp-slip-id-nik').textContent = EMP_KEU_STATE.nik || '-';
      document.getElementById('emp-slip-id-site').textContent = EMP_KEU_STATE.siteUnit;
      document.getElementById('emp-slip-rek').textContent = 'Transfer Rekening: ' + EMP_KEU_STATE.noRekening;

      empOnReqJenisChange();
      window.loadEmployeeFinancePortal(forceReload);
    };

    // ============================================================================
    // LOAD DATA E-SLIP GAJI, KASBON & RIWAYAT PENGAJUAN DARI SERVER
    // ============================================================================
    window.loadEmployeeFinancePortal = function(showToast) {
      resolveEmployeeSession();
      var periode = document.getElementById('emp-keu-periode').value || '';
      var statusPill = document.getElementById('emp-keu-status-pill');

      document.getElementById('emp-slip-periode-lbl').textContent = periode || '-';
      document.getElementById('emp-slip-printed-at').textContent = 'Dicetak: ' + new Date().toLocaleString('id-ID');

      if (!EMP_KEU_STATE.companyId || !EMP_KEU_STATE.nik) {
        if (statusPill) statusPill.textContent = 'Sesi Karyawan Belum Lengkap';
        return;
      }

      if (statusPill) {
        statusPill.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200';
        statusPill.textContent = 'Memuat Data...';
      }

      if (typeof google === 'undefined' || !google.script || !google.script.run || typeof google.script.run.getEmployeeFinancePortal !== 'function') {
        if (statusPill) statusPill.textContent = 'Mode Offline / Backend Belum Terpasang';
        return;
      }

      google.script.run
        .withSuccessHandler(function(res) {
          if (!res || !res.success) {
            if (statusPill) {
              statusPill.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200';
              statusPill.textContent = res ? res.message : 'Gagal memuat slip';
            }
            return;
          }

          var slip = res.slip || {};
          var gapok = Number(slip.gaji_pokok) || 0;
          var tunj = Number(slip.tunjangan) || 0;
          var lembur = Number(slip.lembur) || 0;
          var bonus = Number(slip.bonus) || 0;
          var totIn = gapok + tunj + lembur + bonus;

          var bpjs = Number(slip.pot_bpjs) || 0;
          var pph21 = Number(slip.pot_pph21) || 0;
          var denda = Number(slip.pot_denda) || 0;
          var cicilanKasbon = Number(slip.pot_kasbon) || 0;
          var potSeragam = Number(slip.pot_seragam) || 0;
          var totPotKasbonSeragam = cicilanKasbon + potSeragam;
          var totOut = bpjs + pph21 + denda + totPotKasbonSeragam;
          var thp = Math.max(0, totIn - totOut);

          var sisaKasbon = Number(res.sisa_kasbon) || 0;
          var hariHadir = Number(slip.hari_hadir) || 0;
          var jumlahTelat = Number(slip.jumlah_telat) || 0;

          // Update 3 Kartu Ringkasan
          document.getElementById('emp-keu-thp').textContent = empFormatRp(thp);
          document.getElementById('emp-keu-thp-info').textContent = slip.is_published
            ? 'Status Slip: Terbit Resmi (Final)'
            : 'Status Slip: Estimasi Berjalan';

          document.getElementById('emp-keu-sisa-kasbon').textContent = empFormatRp(sisaKasbon);
          document.getElementById('emp-keu-cicilan-info').textContent = 'Potongan bulan ini: ' + empFormatRp(cicilanKasbon);

          document.getElementById('emp-keu-denda').textContent = empFormatRp(denda);
          document.getElementById('emp-keu-absen-info').textContent =
            'Hadir: ' + hariHadir + ' hari • Keterlambatan: ' + jumlahTelat + 'x';

          // Update Rincian E-Slip
          document.getElementById('emp-slip-id-hadir').textContent = hariHadir + ' Hari';
          if (slip.site_unit) document.getElementById('emp-slip-id-site').textContent = slip.site_unit;
          if (slip.no_rekening) document.getElementById('emp-slip-rek').textContent = 'Transfer Rekening: ' + slip.no_rekening;

          document.getElementById('emp-slip-gapok').textContent = empFormatRp(gapok);
          document.getElementById('emp-slip-tunj').textContent = empFormatRp(tunj);
          document.getElementById('emp-slip-lembur').textContent = empFormatRp(lembur);
          document.getElementById('emp-slip-bonus').textContent = empFormatRp(bonus);
          document.getElementById('emp-slip-tot-in').textContent = empFormatRp(totIn);

          document.getElementById('emp-slip-bpjs').textContent = empFormatRp(bpjs);
          document.getElementById('emp-slip-pph21').textContent = empFormatRp(pph21);
          document.getElementById('emp-slip-denda').textContent = empFormatRp(denda);
          document.getElementById('emp-slip-kasbon').textContent = empFormatRp(totPotKasbonSeragam);
          document.getElementById('emp-slip-tot-out').textContent = empFormatRp(totOut);
          document.getElementById('emp-slip-thp-final').textContent = empFormatRp(thp);

          if (statusPill) {
            statusPill.className = slip.is_published
              ? 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200';
            statusPill.textContent = slip.is_published ? 'Slip Resmi Terbit' : 'Estimasi Bulan Berjalan';
          }

          EMP_KEU_STATE.historyList = res.requests || [];
          renderEmpRequestHistory();

          if (showToast) empNotify('Data slip gaji diperbarui.', 'success');
        })
        .withFailureHandler(function(err) {
          if (statusPill) {
            statusPill.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200';
            statusPill.textContent = 'Gagal Koneksi Server';
          }
          empNotify('Error memuat portal gaji: ' + err.message, 'error');
        })
        .getEmployeeFinancePortal(EMP_KEU_STATE.companyId, EMP_KEU_STATE.nik, periode);
    };

    // ============================================================================
    // INTERAKSI FORM PENGAJUAN KASBON & REIMBURSE + KOMPRESI BUKTI STRUK
    // ============================================================================
    window.empOnReqJenisChange = function() {
      var jenis = document.getElementById('emp-req-jenis').value;
      var tenorWrap = document.getElementById('emp-req-tenor-wrap');
      var previewEl = document.getElementById('emp-req-cicilan-preview');
      var fileBadge = document.getElementById('emp-req-file-badge');
      var ketInp = document.getElementById('emp-req-ket');

      if (jenis === 'KASBON') {
        tenorWrap.classList.remove('hidden');
        previewEl.classList.remove('hidden');
        fileBadge.textContent = '(Opsional untuk Kasbon)';
        ketInp.placeholder = 'Contoh: Keperluan mendesak keluarga / biaya pengobatan';
        empUpdateCicilanPreview();
      } else {
        tenorWrap.classList.add('hidden');
        previewEl.classList.add('hidden');
        fileBadge.textContent = '(Wajib lampirkan foto struk/nota)';
        ketInp.placeholder = 'Contoh: Klaim BBM & parkir operasional site';
      }
    };

    window.empUpdateCicilanPreview = function() {
      var nom = Number(document.getElementById('emp-req-nominal').value) || 0;
      var tenor = Math.max(1, parseInt(document.getElementById('emp-req-tenor').value, 10) || 1);
      var cicilan = Math.round(nom / tenor);
      var previewEl = document.getElementById('emp-req-cicilan-preview');
      if (previewEl) {
        previewEl.innerHTML = 'Estimasi potongan gaji per bulan (' + tenor + 'x): <strong>' + empFormatRp(cicilan) + '</strong>';
      }
    };

    window.empHandleProofFileChange = function(inputEl) {
      var file = inputEl.files && inputEl.files[0];
      if (!file) return;

      var lbl = document.getElementById('emp-req-file-label');
      var clearBtn = document.getElementById('emp-req-file-clear');
      lbl.innerHTML = '<i class="fas fa-spinner fa-spin mr-1 text-indigo-600"></i>Memproses ' + empEsc(file.name) + '...';

      if (file.type && file.type.indexOf('image/') === 0) {
        var reader = new FileReader();
        reader.onload = function(ev) {
          var img = new Image();
          img.onload = function() {
            var maxDim = 1200;
            var w = img.width;
            var h = img.height;
            if (w > maxDim || h > maxDim) {
              if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
              else { w = Math.round((w * maxDim) / h); h = maxDim; }
            }
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            var compressedDataUrl = canvas.toDataURL('image/jpeg', 0.78);

            EMP_KEU_STATE.proofFile = {
              name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
              mimeType: 'image/jpeg',
              base64: compressedDataUrl.split(',')[1]
            };
            lbl.innerHTML = '<i class="fas fa-check-circle mr-1 text-emerald-600"></i>' + empEsc(EMP_KEU_STATE.proofFile.name);
            clearBtn.classList.remove('hidden');
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      } else {
        var pdfReader = new FileReader();
        pdfReader.onload = function(ev) {
          EMP_KEU_STATE.proofFile = {
            name: file.name,
            mimeType: file.type || 'application/pdf',
            base64: ev.target.result.split(',')[1]
          };
          lbl.innerHTML = '<i class="fas fa-file-pdf mr-1 text-rose-600"></i>' + empEsc(file.name);
          clearBtn.classList.remove('hidden');
        };
        pdfReader.readAsDataURL(file);
      }
    };

    window.empClearProofFile = function() {
      EMP_KEU_STATE.proofFile = null;
      var fileInp = document.getElementById('emp-req-file');
      if (fileInp) fileInp.value = '';
      document.getElementById('emp-req-file-label').innerHTML =
        '<i class="fas fa-camera mr-1.5 text-indigo-600"></i>Pilih foto struk atau PDF...';
      document.getElementById('emp-req-file-clear').classList.add('hidden');
    };

    window.submitEmpFinanceReq = function() {
      resolveEmployeeSession();

      if (typeof google === 'undefined' || !google.script || !google.script.run || typeof google.script.run.submitEmployeeFinanceRequest !== 'function') {
        empNotify('Fitur pengajuan sedang dinonaktifkan sementara.', 'warning');
        return;
      }

      var jenis = document.getElementById('emp-req-jenis').value;
      var nominal = Number(document.getElementById('emp-req-nominal').value) || 0;
      var tenor = jenis === 'KASBON' ? (parseInt(document.getElementById('emp-req-tenor').value, 10) || 1) : 1;
      var ket = document.getElementById('emp-req-ket').value.trim();

      if (nominal <= 0) {
        empNotify('Nominal pengajuan wajib diisi lebih dari Rp 0.', 'warning');
        return;
      }
      if (!ket) {
        empNotify('Keterangan / keperluan pengajuan wajib diisi.', 'warning');
        return;
      }
      if (jenis === 'REIMBURSE' && !EMP_KEU_STATE.proofFile) {
        empNotify('Klaim Reimburse wajib melampirkan foto struk / nota.', 'warning');
        return;
      }

      var btn = document.getElementById('emp-btn-submit-req');
      btn.disabled = true;
      btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mengirim Pengajuan...';

      var payload = {
        nik: EMP_KEU_STATE.nik,
        nama_karyawan: EMP_KEU_STATE.nama,
        site_unit: EMP_KEU_STATE.siteUnit,
        jenis: jenis,
        nominal: nominal,
        tenor: tenor,
        keterangan: ket,
        bukti_file: EMP_KEU_STATE.proofFile
      };

      google.script.run
        .withSuccessHandler(function(res) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-paper-plane"></i> Kirim Pengajuan ke Finance';

          if (!res || !res.success) {
            empNotify(res ? res.message : 'Gagal mengirim pengajuan.', 'error');
            return;
          }

          document.getElementById('emp-req-nominal').value = '';
          document.getElementById('emp-req-ket').value = '';
          empClearProofFile();
          empUpdateCicilanPreview();

          empNotify(res.message || 'Pengajuan berhasil dikirim ke Finance!', 'success');
          window.loadEmployeeFinancePortal(false);
        })
        .withFailureHandler(function(err) {
          btn.disabled = false;
          btn.innerHTML = '<i class="fas fa-paper-plane"></i> Kirim Pengajuan ke Finance';
          empNotify('Error server: ' + err.message, 'error');
        })
        .submitEmployeeFinanceRequest(EMP_KEU_STATE.companyId, payload);
    };

    // ============================================================================
    // RENDER RIWAYAT PENGAJUAN KASBON & REIMBURSE KARYAWAN
    // ============================================================================
    function renderEmpRequestHistory() {
      var tbody = document.getElementById('emp-tbody-req-history');
      var countBadge = document.getElementById('emp-req-history-count');
      if (!tbody) return;

      var list = EMP_KEU_STATE.historyList || [];
      if (countBadge) countBadge.textContent = list.length + ' Pengajuan';

      if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-8 text-center text-slate-400">Belum ada riwayat pengajuan kasbon atau reimburse.</td></tr>';
        return;
      }

      tbody.innerHTML = list.map(function(r) {
        var isKasbon = String(r.jenis || '').toUpperCase() === 'KASBON';
        var jenisBadge = isKasbon
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">KASBON</span>'
          : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">REIMBURSE</span>';

        var st = String(r.status || 'PENDING').toUpperCase();
        var statusBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800"><i class="fas fa-clock mr-1"></i>Menunggu Verifikasi</span>';
        if (st === 'APPROVED') {
          statusBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800"><i class="fas fa-check-circle mr-1"></i>Disetujui Finance</span>';
        } else if (st === 'REJECTED') {
          statusBadge = '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800"><i class="fas fa-times-circle mr-1"></i>Ditolak</span>';
        }

        var buktiHtml = r.bukti_url
          ? '<a href="' + empEsc(r.bukti_url) + '" target="_blank" class="text-indigo-600 hover:underline font-bold"><i class="fas fa-paperclip mr-1"></i>Lihat</a>'
          : '<span class="text-slate-400">-</span>';

        return [
          '<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">',
            '<td class="p-3 font-mono text-[11px]">' + empEsc(r.tanggal || '-') + '</td>',
            '<td class="p-3">' + jenisBadge + '</td>',
            '<td class="p-3">' + empEsc(r.keterangan || '-') + '</td>',
            '<td class="p-3 text-right font-mono font-bold">' + empFormatRp(r.nominal) + '</td>',
            '<td class="p-3 text-center font-mono">' + (isKasbon ? (r.tenor || 1) + ' Bln' : '-') + '</td>',
            '<td class="p-3 text-center">' + buktiHtml + '</td>',
            '<td class="p-3 text-center">' + statusBadge + '</td>',
          '</tr>'
        ].join('');
      }).join('');
    }

  } catch (empInitErr) {
    console.error('[Keuangan2.html Init Guard]', empInitErr);
  }
})();
