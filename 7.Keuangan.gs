/**
 * ============================================================================
 * MODUL KEUANGAN ENTERPRISE — MODE PRODUKSI (FINOUTSOURCE ERP)
 * Sistem: GaKa Taktis v15.0_UNIFIED_CORE (Tahap 6 Upgrade - Cache Lintas Modul & Rapih Endpoint)
 * File: Keuangan.gs
 * VERSI OPTIMASI: Cross-Module Cache Reuse, Batch Row Delete & Single-Pass Portal
 * ============================================================================
 */

const KEU_SHEETS = {
  MASTER_BANK: 'KEU_MASTER_BANK',
  PERIODE_MASTER: 'KEU_PERIODE_MASTER',
  TRANSAKSI_DETAIL: 'KEU_TRANSAKSI_DETAIL',
  MASTER_COA: 'KEU_MASTER_COA',
  PENGAJUAN_KARYAWAN: 'KEU_PENGAJUAN_KARYAWAN',
  // Sheet standar bawaan Code.gs agar tetap sinkron untuk E-Slip Gaji, Invoice & Buku Kas
  PAYROLL_SLIPS: 'Payroll_Slips',
  CLIENT_INVOICES: 'Client_Invoices',
  CASH_LEDGER: 'Cash_Ledger'
};

function invalidateKeuanganCache_(companyId) {
  const cleanId = String(companyId || '').trim();
  if (!cleanId) return;
  const cache = getScriptCacheSafe_();
  if (!cache) return;
  try {
    const verKey = 'KEU_VER_' + cleanId;
    const curVer = Number(cache.get(verKey) || '1');
    cache.put(verKey, String(curVer + 1), 21600);
  } catch (e) {}
}

function getKeuanganCacheVersion_(companyId) {
  const cache = getScriptCacheSafe_();
  if (!cache) return '1';
  try {
    return cache.get('KEU_VER_' + String(companyId || '').trim()) || '1';
  } catch (e) {
    return '1';
  }
}

/**
 * Helper internal: Mengambil ID Spreadsheet & Folder perusahaan dari Master Registry Code.gs
 */
function getCompanyFinanceInfra_(companyId) {
  if (!companyId) {
    throw new Error('Parameter companyId wajib disertakan.');
  }
  const infra = getOrCreateMasterInfra_();
  const regFound = findRegistryRowByCompanyId_(infra.regSheet, companyId);
  if (!regFound || !regFound.data) {
    throw new Error('Perusahaan dengan ID "' + companyId + '" tidak ditemukan di Master Registry.');
  }

  const rowData = regFound.data;
  const storageFolderId = String(rowData[5] || '').trim();
  const dbManajemenId = String(rowData[6] || '').trim();
  const dbPresensiId = String(rowData[7] || '').trim();
  const dbHCId = String(rowData[8] || '').trim();
  const dbKeuanganId = String(rowData[9] || '').trim();

  if (!dbKeuanganId) {
    throw new Error('Database Keuangan (dbKeuanganId) belum dikonfigurasi untuk perusahaan ini.');
  }

  return {
    companyId: String(companyId).trim(),
    companyName: String(rowData[1] || companyId).trim(),
    storageFolderId: storageFolderId,
    dbManajemenId: dbManajemenId,
    dbPresensiId: dbPresensiId,
    dbHCId: dbHCId,
    dbKeuanganId: dbKeuanganId
  };
}

/**
 * Menginisialisasi seluruh struktur sheet & header di dbKeuanganId
 * serta mengisi 3 bank standar awal & 37 akun CoA PSAK jasa outsourcing.
 */
function ensureKeuanganSchemas_(ssKeuangan, forceFullCheck) {
  if (!forceFullCheck) {
    const existingNames = {};
    ssKeuangan.getSheets().forEach(function(sh) {
      existingNames[sh.getName()] = true;
    });
    const requiredList = Object.keys(KEU_SHEETS).map(function(k) { return KEU_SHEETS[k]; });
    const allPresent = requiredList.every(function(name) { return Boolean(existingNames[name]); });
    if (allPresent) return;
  }

  // 1. KEU_MASTER_BANK
  const sheetBank = ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.MASTER_BANK, [
    'bank_id',
    'kode_coa',
    'nama_bank',
    'no_rekening',
    'status'
  ], '#0f766e');

  if (sheetBank.getLastRow() <= 1) {
    const defaultBanks = [
      ['BNK-01', '1-101', 'Bank Mandiri', '-', 'AKTIF'],
      ['BNK-02', '1-102', 'Bank BCA', '-', 'AKTIF'],
      ['BNK-03', '1-103', 'Bank BNI', '-', 'AKTIF']
    ];
    sheetBank.getRange(2, 1, defaultBanks.length, defaultBanks[0].length).setValues(defaultBanks);
  }

  // 2. KEU_PERIODE_MASTER
  ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.PERIODE_MASTER, [
    'id_periode',
    'cakupan_site',
    'saldo_bank_json',
    'saldo_piutang_usaha',
    'saldo_kasgro',
    'saldo_kasbon',
    'saldo_seragam',
    'aset_tetap',
    'akum_penyusutan',
    'utang_usaha_awal',
    'modal_disetor',
    'hc_diminta',
    'hc_terisi',
    'hc_turnover',
    'billable_rate',
    'ar_overdue',
    'updated_at'
  ], '#0f766e');

  // 3. KEU_TRANSAKSI_DETAIL
  ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.TRANSAKSI_DETAIL, [
    'id_detail',
    'id_periode',
    'tipe_bagian',
    'tanggal',
    'site_unit',
    'kategori_transaksi',
    'keterangan',
    'kode_bank_coa',
    'nama_bank',
    'nominal',
    'ppn',
    'pph23',
    'persen_lunas',
    'coa_debit',
    'coa_kredit'
  ], '#0f766e');

  // 4. KEU_MASTER_COA
  const sheetCoa = ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.MASTER_COA, [
    'kode_akun',
    'nama_akun',
    'kategori',
    'saldo_normal'
  ], '#1e293b');

  if (sheetCoa.getLastRow() <= 1) {
    const defaultCoa = getDefaultPsakOutsourcingCoa_();
    sheetCoa.getRange(2, 1, defaultCoa.length, defaultCoa[0].length).setValues(defaultCoa);
  }

  // 5. KEU_PENGAJUAN_KARYAWAN (Portal Kasbon & Reimburse)
  ensureKeuPengajuanSheet_(ssKeuangan);

  // 6. Pertahankan sheet bawaan Code.gs agar tetap sinkron
  ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.PAYROLL_SLIPS, [
    'SLIP_ID',
    'PERIODE',
    'SITE_UNIT',
    'KETERANGAN',
    'GAJI_BRUTO',
    'POTONGAN_TOTAL',
    'THP_DIBAYAR',
    'REKENING_SUMBER',
    'STATUS',
    'UPDATED_AT'
  ], '#0f766e');

  ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.CLIENT_INVOICES, [
    'INVOICE_ID',
    'PERIODE',
    'TANGGAL',
    'SITE_UNIT',
    'KATEGORI',
    'KETERANGAN',
    'DPP_NOMINAL',
    'PPN_11',
    'PPH_23',
    'TOTAL_TAGIHAN',
    'PERSEN_LUNAS',
    'KAS_DITERIMA',
    'PIUTANG_SISA',
    'BANK_TUJUAN',
    'UPDATED_AT'
  ], '#0f766e');

  ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.CASH_LEDGER, [
    'LEDGER_ID',
    'PERIODE',
    'TANGGAL',
    'AKUN_BANK_COA',
    'NAMA_BANK',
    'SITE_UNIT',
    'KATEGORI',
    'DESKRIPSI',
    'DEBIT_MASUK',
    'KREDIT_KELUAR',
    'REF_ID',
    'UPDATED_AT'
  ], '#334155');
}

function ensureKeuPengajuanSheet_(ssKeuangan) {
  return ensureSheetWithHeaders_(ssKeuangan, KEU_SHEETS.PENGAJUAN_KARYAWAN, [
    'id_req',
    'user_id',
    'tanggal',
    'jenis',
    'nominal',
    'keterangan',
    'status',
    'sisa_pinjaman',
    'cicilan_per_bulan',
    'bukti_url'
  ], '#1e293b');
}

/**
 * Daftar 37 Akun Standar PSAK Jasa Outsourcing & Tenaga Kerja
 */
function getDefaultPsakOutsourcingCoa_() {
  return [
    // ASET LANCAR (1-1xx)
    ['1-100', 'Kas Kecil (Petty Cash)', 'Aset Lancar', 'DEBIT'],
    ['1-101', 'Bank Mandiri', 'Aset Lancar', 'DEBIT'],
    ['1-102', 'Bank BCA', 'Aset Lancar', 'DEBIT'],
    ['1-103', 'Bank BNI', 'Aset Lancar', 'DEBIT'],
    ['1-104', 'Piutang Usaha Klien', 'Aset Lancar', 'DEBIT'],
    ['1-105', 'Piutang Kasgro / Dana Talangan Klien', 'Aset Lancar', 'DEBIT'],
    ['1-106', 'Piutang Kasbon Karyawan', 'Aset Lancar', 'DEBIT'],
    ['1-107', 'Persediaan Seragam & Perlengkapan Site', 'Aset Lancar', 'DEBIT'],
    ['1-108', 'Pajak Dibayar Dimuka - PPh Pasal 23', 'Aset Lancar', 'DEBIT'],
    ['1-109', 'Biaya Dibayar Dimuka (Asuransi / Sewa)', 'Aset Lancar', 'DEBIT'],

    // ASET TIDAK LANCAR (1-2xx)
    ['1-201', 'Aset Tetap (Kendaraan, IT & Peralatan)', 'Aset Tidak Lancar', 'DEBIT'],
    ['1-202', 'Akumulasi Penyusutan Aset Tetap', 'Aset Tidak Lancar', 'KREDIT'],

    // LIABILITAS JANGKA PENDEK (2-1xx)
    ['2-101', 'Utang Usaha & Vendor', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-102', 'Utang Pajak - PPN Keluaran (11%)', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-103', 'Utang Pajak - PPh Pasal 21 Karyawan', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-104', 'Utang Iuran BPJS Kesehatan & Ketenagakerjaan', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-105', 'Akrual Cadangan THR Karyawan (1/12)', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-106', 'Akrual Cadangan Kompensasi Akhir PKWT', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-107', 'Utang Gaji & Upah (Payroll Clearing)', 'Liabilitas Jangka Pendek', 'KREDIT'],
    ['2-108', 'Pendapatan Diterima Dimuka Klien', 'Liabilitas Jangka Pendek', 'KREDIT'],

    // EKUITAS (3-1xx)
    ['3-101', 'Modal Disetor Pemegang Saham', 'Ekuitas', 'KREDIT'],
    ['3-102', 'Laba Ditahan (Retained Earnings)', 'Ekuitas', 'KREDIT'],
    ['3-103', 'Laba Tahun / Periode Berjalan', 'Ekuitas', 'KREDIT'],

    // PENDAPATAN USAHA & LAINNYA (4-1xx - 4-2xx)
    ['4-101', 'Pendapatan Jasa Outsourcing (Reimburse Gaji & Lembur)', 'Pendapatan Usaha', 'KREDIT'],
    ['4-102', 'Pendapatan Management Fee / Jasa Pengelolaan', 'Pendapatan Usaha', 'KREDIT'],
    ['4-201', 'Pendapatan Denda Keterlambatan & Penalti Absensi', 'Pendapatan Lain-Lain', 'KREDIT'],
    ['4-202', 'Pendapatan Jasa Giro & Bunga Bank', 'Pendapatan Lain-Lain', 'KREDIT'],

    // BEBAN POKOK PENDAPATAN / COGS SITE (5-1xx)
    ['5-101', 'Beban Gaji Pokok, Tunjangan & Lembur Tenaga Kerja Site', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],
    ['5-102', 'Beban Iuran BPJS Kesehatan & TK (Porsi Perusahaan)', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],
    ['5-103', 'Beban Cadangan THR Tenaga Kerja (1/12)', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],
    ['5-104', 'Beban Cadangan Kompensasi PKWT', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],
    ['5-105', 'Beban Operasional Lapangan & Supervisi Site', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],
    ['5-106', 'Beban Rekrutmen, Pelatihan & Medical Check-Up (MCU)', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],
    ['5-107', 'Beban Pemakaian Seragam & APD Tenaga Kerja', 'Beban Pokok Pendapatan (COGS)', 'DEBIT'],

    // BEBAN OPERASIONAL HEAD OFFICE / UMUM (6-1xx)
    ['6-101', 'Beban Operasional & Administrasi Head Office (HO)', 'Beban Operasional Umum', 'DEBIT'],
    ['6-102', 'Beban Penyusutan Aset Tetap', 'Beban Operasional Umum', 'DEBIT'],
    ['6-103', 'Beban Administrasi Bank & Transfer Payroll', 'Beban Operasional Umum', 'DEBIT']
  ];
}

/**
 * Helper konversi angka aman
 */
function toSafeNum_(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

/**
 * Helper membaca sheet menjadi array of objects dengan zona waktu WIB
 */
function sheetToObjects_(sheet) {
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(function(h) { return String(h).trim(); });
  const result = [];
  for (let r = 1; r < values.length; r++) {
    const obj = {};
    let hasData = false;
    for (let c = 0; c < headers.length; c++) {
      let cellVal = values[r][c];
      if (Object.prototype.toString.call(cellVal) === '[object Date]' && !isNaN(cellVal.getTime())) {
        cellVal = Utilities.formatDate(cellVal, 'Asia/Jakarta', 'yyyy-MM-dd');
      }
      if (cellVal !== '' && cellVal !== null && cellVal !== undefined) {
        hasData = true;
      }
      obj[headers[c]] = cellVal;
    }
    if (hasData) result.push(obj);
  }
  return result;
}

/**
 * Helper menghapus baris berdasarkan kecocokan nilai pada kolom (1-based)
 * Menggunakan pengelompokan blok berurutan (batch deleteRows) agar hemat panggilan RPC.
 */
function deleteRowsByColumnValue_(sheet, colIndex1Based, targetValue) {
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  const targetClean = String(targetValue).trim();
  const values = sheet.getRange(2, colIndex1Based, lastRow - 1, 1).getValues();

  let blockEnd = -1;
  let blockStart = -1;

  for (let i = values.length - 1; i >= 0; i--) {
    const sheetRow = i + 2;
    if (String(values[i][0]).trim() === targetClean) {
      if (blockEnd === -1) {
        blockEnd = sheetRow;
      }
      blockStart = sheetRow;
    } else if (blockEnd !== -1) {
      sheet.deleteRows(blockStart, blockEnd - blockStart + 1);
      blockEnd = -1;
      blockStart = -1;
    }
  }

  if (blockEnd !== -1) {
    sheet.deleteRows(blockStart, blockEnd - blockStart + 1);
  }
}

/**
 * Helper internal: Memuat peta proyek & profil karyawan dari cache Manajemen atau dbManajemenId
 */
function loadManajemenMapsForFinance_(dbManajemenId, companyId) {
  const projectMap = {};
  const projectsList = [];
  const userMap = {};

  // Cek cache Manajemen terlebih dahulu agar tidak membuka 1_DB_Manajemen_Master berulang kali
  const cachedMgt = (companyId && typeof getChunkedManajemenCache_ === 'function')
    ? getChunkedManajemenCache_('MGT_DATA_' + String(companyId).trim())
    : null;

  if (cachedMgt && cachedMgt.success && Array.isArray(cachedMgt.users)) {
    (cachedMgt.projects || []).forEach(function(p) {
      if (!p) return;
      const status = String(p.status || 'AKTIF').toUpperCase().trim();
      if (status === 'NONAKTIF' || status === 'INACTIVE' || status === 'DELETED') return;

      const pid = String(p.id || '').trim();
      const pname = String(p.name || pid).trim();
      if (!pid && !pname) return;
      const key = pid || pname;

      const item = {
        project_id: key,
        project_name: pname || key,
        billing_rate: toSafeNum_(p.billingRate),
        mgmt_fee: toSafeNum_(p.mgmtFee)
      };
      projectMap[key] = item;
      projectsList.push(item);
    });

    (cachedMgt.users || []).forEach(function(u) {
      const unameRaw = String(u.username || '').trim();
      if (!unameRaw) return;
      const unameKey = unameRaw.toLowerCase();

      const pid = String(u.projectId || '').trim() || 'HO';
      const pMeta = projectMap[pid];
      const pName = pMeta ? pMeta.project_name : (pid === 'HO' ? 'Kantor Pusat (HO)' : pid);

      userMap[unameKey] = {
        username: unameRaw,
        full_name: String(u.name || unameRaw).trim(),
        role: String(u.role || 'KARYAWAN').toUpperCase().trim(),
        jabatan: String(u.jabatan || 'Staff').trim(),
        project_id: pid,
        project_name: pName,
        status_ptkp: String(u.statusPtkp || 'TK/0').trim(),
        base_salary: toSafeNum_(u.baseSalary),
        allowance_fixed: toSafeNum_(u.allowanceFixed),
        late_penalty_min: toSafeNum_(u.latePenaltyMin),
        no_clockin_penalty: toSafeNum_(u.noClockInPenalty),
        no_clockout_penalty: toSafeNum_(u.noClockOutPenalty),
        alpha_penalty_day: toSafeNum_(u.alphaPenaltyDay),
        status: String(u.status || 'AKTIF').toUpperCase().trim()
      };
    });

    return { projectMap: projectMap, projectsList: projectsList, userMap: userMap };
  }

  if (!dbManajemenId) {
    return { projectMap: projectMap, projectsList: projectsList, userMap: userMap };
  }

  const ssManajemen = SpreadsheetApp.openById(dbManajemenId);

  // 1. Baca Master_Projects
  const rawProjects = sheetToObjects_(ssManajemen.getSheetByName('Master_Projects'));
  rawProjects.forEach(function(p) {
    const status = String(p.STATUS || p.status || 'AKTIF').toUpperCase().trim();
    if (status === 'NONAKTIF' || status === 'INACTIVE' || status === 'DELETED') return;

    const pid = String(p.PROJECT_ID || p.project_id || '').trim();
    const pname = String(p.PROJECT_NAME || p.project_name || pid).trim();
    if (!pid && !pname) return;
    const key = pid || pname;

    const item = {
      project_id: key,
      project_name: pname || key,
      billing_rate: toSafeNum_(p.BILLING_RATE || p.billing_rate),
      mgmt_fee: toSafeNum_(p.MGMT_FEE || p.mgmt_fee)
    };
    projectMap[key] = item;
    projectsList.push(item);
  });

  // 2. Baca Company_Users
  const rawUsers = sheetToObjects_(ssManajemen.getSheetByName('Company_Users'));
  rawUsers.forEach(function(u) {
    const unameRaw = String(u.USERNAME || u.USER_ID || u.NIK || u.username || '').trim();
    if (!unameRaw) return;
    const unameKey = unameRaw.toLowerCase();

    const pid = String(u.PROJECT_ID || u.project_id || '').trim() || 'HO';
    const pMeta = projectMap[pid];
    const pName = pMeta ? pMeta.project_name : (pid === 'HO' ? 'Kantor Pusat (HO)' : pid);

    userMap[unameKey] = {
      username: unameRaw,
      full_name: String(u.FULL_NAME || u.full_name || unameRaw).trim(),
      role: String(u.ROLE || u.role || 'KARYAWAN').toUpperCase().trim(),
      jabatan: String(u.JABATAN || u.jabatan || 'Staff').trim(),
      project_id: pid,
      project_name: pName,
      status_ptkp: String(u.STATUS_PTKP || u.status_ptkp || 'TK/0').trim(),
      base_salary: toSafeNum_(u.BASE_SALARY || u.base_salary),
      allowance_fixed: toSafeNum_(u.ALLOWANCE_FIXED || u.allowance_fixed),
      late_penalty_min: toSafeNum_(u.LATE_PENALTY_MIN || u.late_penalty_min),
      no_clockin_penalty: toSafeNum_(u.NO_CLOCKIN_PENALTY || u.no_clockin_penalty),
      no_clockout_penalty: toSafeNum_(u.NO_CLOCKOUT_PENALTY || u.no_clockout_penalty),
      alpha_penalty_day: toSafeNum_(u.ALPHA_PENALTY_DAY || u.alpha_penalty_day),
      status: String(u.STATUS || u.status || 'AKTIF').toUpperCase().trim()
    };
  });

  return { projectMap: projectMap, projectsList: projectsList, userMap: userMap };
}

/**
 * ============================================================================
 * 1. BOOTSTRAP KEUANGAN COMPANY (SINGLE-CALL INIT UNTUK FRONTEND)
 * ============================================================================
 */
function bootstrapKeuanganCompany(companyId, periodeYYYYMM) {
  try {
    const cleanCompId = String(companyId || '').trim();
    const keuVer = getKeuanganCacheVersion_(cleanCompId);
    const bootCacheKey = 'KEU_BOOT_V' + keuVer + '_' + cleanCompId;

    if (typeof getChunkedManajemenCache_ === 'function') {
      const cachedBoot = getChunkedManajemenCache_(bootCacheKey);
      if (cachedBoot && cachedBoot.success) {
        return Object.assign({}, cachedBoot, {
          requestedPeriode: periodeYYYYMM || ''
        });
      }
    }

    const infra = getCompanyFinanceInfra_(cleanCompId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    ensureKeuanganSchemas_(ssKeuangan, false);

    // 1. Ambil daftar proyek/site aktif dari cache atau dbManajemenId (+ Kantor Pusat HO)
    let projects = [];
    try {
      const mMaps = loadManajemenMapsForFinance_(infra.dbManajemenId, infra.companyId);
      projects = mMaps.projectsList;
    } catch (eProj) {}

    const hasHo = projects.some(function(pr) {
      return pr.project_name.toLowerCase() === 'kantor pusat (ho)';
    });
    if (!hasHo) {
      projects.push({
        project_id: 'HO',
        project_name: 'Kantor Pusat (HO)',
        billing_rate: 0,
        mgmt_fee: 0
      });
    }

    // 2. Ambil daftar bank aktif & CoA
    const banksAll = sheetToObjects_(ssKeuangan.getSheetByName(KEU_SHEETS.MASTER_BANK));
    const banks = banksAll.filter(function(b) {
      return String(b.status || 'AKTIF').toUpperCase().trim() === 'AKTIF';
    });
    const coaList = sheetToObjects_(ssKeuangan.getSheetByName(KEU_SHEETS.MASTER_COA));

    // 3. Ambil seluruh riwayat periode & detail transaksi
    const periodesRaw = sheetToObjects_(ssKeuangan.getSheetByName(KEU_SHEETS.PERIODE_MASTER));
    const detailsRaw = sheetToObjects_(ssKeuangan.getSheetByName(KEU_SHEETS.TRANSAKSI_DETAIL));

    const detailsByPeriode = {};
    detailsRaw.forEach(function(d) {
      const pid = String(d.id_periode || '').trim();
      if (!pid) return;
      if (!detailsByPeriode[pid]) detailsByPeriode[pid] = [];
      detailsByPeriode[pid].push({
        id_detail: String(d.id_detail || ''),
        id_periode: pid,
        tipe_bagian: String(d.tipe_bagian || '').toUpperCase().trim(),
        tanggal: normalizeDateYMD_(d.tanggal) || String(d.tanggal || ''),
        site_unit: String(d.site_unit || 'Kantor Pusat (HO)'),
        kategori_transaksi: String(d.kategori_transaksi || ''),
        keterangan: String(d.keterangan || ''),
        kode_bank_coa: String(d.kode_bank_coa || '1-101'),
        nama_bank: String(d.nama_bank || ''),
        nominal: toSafeNum_(d.nominal),
        ppn: toSafeNum_(d.ppn),
        pph23: toSafeNum_(d.pph23),
        persen_lunas: toSafeNum_(d.persen_lunas),
        coa_debit: String(d.coa_debit || ''),
        coa_kredit: String(d.coa_kredit || '')
      });
    });

    const riwayatList = periodesRaw.map(function(p) {
      const pid = String(p.id_periode || '').trim();
      let parsedBankObj = {};
      try {
        parsedBankObj = p.saldo_bank_json ? JSON.parse(String(p.saldo_bank_json)) : {};
      } catch (eJson) {
        parsedBankObj = {};
      }

      return {
        id_periode: pid,
        cakupan_site: String(p.cakupan_site || 'Konsolidasi All Site'),
        saldo_bank_map: parsedBankObj,
        saldo_bank_json: JSON.stringify(parsedBankObj),
        saldo_piutang_usaha: toSafeNum_(p.saldo_piutang_usaha),
        saldo_kasgro: toSafeNum_(p.saldo_kasgro),
        saldo_kasbon: toSafeNum_(p.saldo_kasbon),
        saldo_seragam: toSafeNum_(p.saldo_seragam),
        aset_tetap: toSafeNum_(p.aset_tetap),
        akum_penyusutan: toSafeNum_(p.akum_penyusutan),
        utang_usaha_awal: toSafeNum_(p.utang_usaha_awal),
        modal_disetor: toSafeNum_(p.modal_disetor),
        hc_diminta: toSafeNum_(p.hc_diminta),
        hc_terisi: toSafeNum_(p.hc_terisi),
        hc_turnover: toSafeNum_(p.hc_turnover),
        billable_rate: toSafeNum_(p.billable_rate),
        ar_overdue: toSafeNum_(p.ar_overdue),
        updated_at: String(p.updated_at || ''),
        details: detailsByPeriode[pid] || []
      };
    });

    riwayatList.sort(function(a, b) {
      return b.id_periode.localeCompare(a.id_periode);
    });

    const storageUsage = typeof getCompanyStorageUsage_ === 'function'
      ? getCompanyStorageUsage_(infra.companyId)
      : null;

    const payloadResult = {
      success: true,
      companyId: infra.companyId,
      companyName: infra.companyName,
      requestedPeriode: periodeYYYYMM || '',
      projects: projects,
      banks: banks,
      coaList: coaList,
      riwayatList: riwayatList,
      storageUsage: storageUsage
    };

    if (typeof putChunkedManajemenCache_ === 'function') {
      putChunkedManajemenCache_(bootCacheKey, payloadResult, 90);
    }

    return payloadResult;
  } catch (err) {
    return {
      success: false,
      message: 'Gagal memuat modul keuangan: ' + err.message
    };
  }
}

/**
 * ============================================================================
 * 2. ADD CUSTOM BANK (MULTI-BANK DINAMIS)
 * ============================================================================
 */
function addCustomBank(companyId, payloadBank) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    if (!payloadBank || !payloadBank.nama_bank) {
      throw new Error('Nama bank wajib diisi.');
    }

    const namaBankClean = String(payloadBank.nama_bank).trim();
    const noRekClean = String(payloadBank.no_rekening || '-').trim();

    const infra = getCompanyFinanceInfra_(companyId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    ensureKeuanganSchemas_(ssKeuangan, true);

    const sheetBank = ssKeuangan.getSheetByName(KEU_SHEETS.MASTER_BANK);
    const sheetCoa = ssKeuangan.getSheetByName(KEU_SHEETS.MASTER_COA);

    const existingBanks = sheetToObjects_(sheetBank);
    const existingCoas = sheetToObjects_(sheetCoa);

    const duplicate = existingBanks.find(function(b) {
      return String(b.nama_bank).toLowerCase() === namaBankClean.toLowerCase() &&
             String(b.no_rekening).toLowerCase() === noRekClean.toLowerCase();
    });
    if (duplicate) {
      return {
        success: true,
        bank: duplicate,
        message: 'Rekening bank tersebut sudah terdaftar sebelumnya (' + duplicate.kode_coa + ').'
      };
    }

    let maxBankNum = 0;
    existingBanks.forEach(function(b) {
      const m = String(b.bank_id || '').match(/BNK-(\d+)/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxBankNum) maxBankNum = n;
      }
    });
    const nextBankId = 'BNK-' + String(maxBankNum + 1).padStart(2, '0');

    let maxCoaSuffix = 109;
    existingBanks.forEach(function(b) {
      const m = String(b.kode_coa || '').match(/^1-(\d+)$/);
      if (m) {
        const suffix = parseInt(m[1], 10);
        if (suffix >= 110 && suffix > maxCoaSuffix) {
          maxCoaSuffix = suffix;
        }
      }
    });
    existingCoas.forEach(function(c) {
      const m = String(c.kode_akun || '').match(/^1-(\d+)$/);
      if (m) {
        const suffix = parseInt(m[1], 10);
        if (suffix >= 110 && suffix <= 199 && suffix > maxCoaSuffix) {
          maxCoaSuffix = suffix;
        }
      }
    });

    const nextKodeCoa = '1-' + String(maxCoaSuffix + 1);
    sheetBank.appendRow([nextBankId, nextKodeCoa, namaBankClean, noRekClean, 'AKTIF']);

    const coaLabel = namaBankClean + (noRekClean && noRekClean !== '-' ? ' (' + noRekClean + ')' : '');
    const alreadyInCoa = existingCoas.some(function(c) {
      return String(c.kode_akun).trim() === nextKodeCoa;
    });
    if (!alreadyInCoa) {
      sheetCoa.appendRow([nextKodeCoa, coaLabel, 'Aset Lancar', 'DEBIT']);
    }

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(infra.companyId, ['keuangan', 'manajemen']);
    } else {
      invalidateKeuanganCache_(infra.companyId);
    }

    return {
      success: true,
      bank: {
        bank_id: nextBankId,
        kode_coa: nextKodeCoa,
        nama_bank: namaBankClean,
        no_rekening: noRekClean,
        status: 'AKTIF'
      },
      message: 'Rekening "' + namaBankClean + '" berhasil ditambahkan (' + nextKodeCoa + ').'
    };
  } catch (err) {
    return {
      success: false,
      message: 'Gagal menambahkan bank baru: ' + err.message
    };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * ============================================================================
 * 3. SAVE PERIODE KEUANGAN (UPSERT + SINKRONISASI SHEET BAWAAN CODE.GS)
 * ============================================================================
 */
function savePeriodeKeuangan(companyId, payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    if (!payload || !payload.id_periode) {
      throw new Error('ID Periode (YYYY-MM) wajib diisi.');
    }

    const idPeriode = String(payload.id_periode).trim();
    const infra = getCompanyFinanceInfra_(companyId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    ensureKeuanganSchemas_(ssKeuangan, true);

    const nowStr = getNowWIB_();

    // A. UPSERT KEU_PERIODE_MASTER
    const sheetPeriode = ssKeuangan.getSheetByName(KEU_SHEETS.PERIODE_MASTER);
    const saldoBankJsonStr = typeof payload.saldo_bank_map === 'object'
      ? JSON.stringify(payload.saldo_bank_map)
      : (payload.saldo_bank_json || '{}');

    const masterRowData = [
      idPeriode,
      String(payload.cakupan_site || 'Konsolidasi All Site'),
      saldoBankJsonStr,
      toSafeNum_(payload.saldo_piutang_usaha),
      toSafeNum_(payload.saldo_kasgro),
      toSafeNum_(payload.saldo_kasbon),
      toSafeNum_(payload.saldo_seragam),
      toSafeNum_(payload.aset_tetap),
      toSafeNum_(payload.akum_penyusutan),
      toSafeNum_(payload.utang_usaha_awal),
      toSafeNum_(payload.modal_disetor),
      toSafeNum_(payload.hc_diminta),
      toSafeNum_(payload.hc_terisi),
      toSafeNum_(payload.hc_turnover),
      toSafeNum_(payload.billable_rate),
      toSafeNum_(payload.ar_overdue),
      nowStr
    ];

    const lastRowMaster = sheetPeriode.getLastRow();
    let foundMasterRowIdx = -1;
    if (lastRowMaster > 1) {
      const periodeIds = sheetPeriode.getRange(2, 1, lastRowMaster - 1, 1).getValues();
      for (let i = 0; i < periodeIds.length; i++) {
        if (String(periodeIds[i][0]).trim() === idPeriode) {
          foundMasterRowIdx = i + 2;
          break;
        }
      }
    }

    if (foundMasterRowIdx > 0) {
      sheetPeriode.getRange(foundMasterRowIdx, 1, 1, masterRowData.length).setValues([masterRowData]);
    } else {
      sheetPeriode.appendRow(masterRowData);
    }

    // B. REPLACE DETAIL TRANSAKSI UNTUK PERIODE INI DI KEU_TRANSAKSI_DETAIL
    const sheetDetail = ssKeuangan.getSheetByName(KEU_SHEETS.TRANSAKSI_DETAIL);
    deleteRowsByColumnValue_(sheetDetail, 2, idPeriode);

    const details = Array.isArray(payload.details) ? payload.details : [];
    const detailRowsToInsert = [];

    details.forEach(function(item, idx) {
      const idDetail = item.id_detail || ('TRX-' + idPeriode.replace('-', '') + '-' + String(idx + 1).padStart(3, '0'));
      detailRowsToInsert.push([
        idDetail,
        idPeriode,
        String(item.tipe_bagian || '').toUpperCase().trim(),
        normalizeDateYMD_(item.tanggal) || String(item.tanggal || (idPeriode + '-28')),
        String(item.site_unit || 'Kantor Pusat (HO)'),
        String(item.kategori_transaksi || ''),
        String(item.keterangan || ''),
        String(item.kode_bank_coa || '1-101'),
        String(item.nama_bank || ''),
        toSafeNum_(item.nominal),
        toSafeNum_(item.ppn),
        toSafeNum_(item.pph23),
        toSafeNum_(item.persen_lunas),
        String(item.coa_debit || ''),
        String(item.coa_kredit || '')
      ]);
    });

    if (detailRowsToInsert.length > 0) {
      sheetDetail
        .getRange(sheetDetail.getLastRow() + 1, 1, detailRowsToInsert.length, detailRowsToInsert[0].length)
        .setValues(detailRowsToInsert);
    }

    // C. SINKRONISASI KE SHEET BAWAAN CODE.GS (Client_Invoices, Payroll_Slips, Cash_Ledger)
    syncToLegacyCodeGsSheets_(ssKeuangan, idPeriode, details, payload, nowStr);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(infra.companyId, ['keuangan', 'manajemen']);
    } else {
      invalidateKeuanganCache_(infra.companyId);
    }

    return {
      success: true,
      id_periode: idPeriode,
      total_rows: detailRowsToInsert.length,
      message: 'Laporan keuangan periode ' + idPeriode + ' berhasil diterbitkan & disimpan.'
    };
  } catch (err) {
    return {
      success: false,
      message: 'Gagal menyimpan periode keuangan: ' + err.message
    };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * Helper sinkronisasi rekap transaksi periode ke sheet bawaan Code.gs
 */
function syncToLegacyCodeGsSheets_(ssKeuangan, idPeriode, details, payload, nowStr) {
  const sheetInvoices = ssKeuangan.getSheetByName(KEU_SHEETS.CLIENT_INVOICES);
  const sheetPayroll = ssKeuangan.getSheetByName(KEU_SHEETS.PAYROLL_SLIPS);
  const sheetCash = ssKeuangan.getSheetByName(KEU_SHEETS.CASH_LEDGER);

  deleteRowsByColumnValue_(sheetInvoices, 2, idPeriode);
  deleteRowsByColumnValue_(sheetPayroll, 2, idPeriode);
  deleteRowsByColumnValue_(sheetCash, 2, idPeriode);

  const invoiceRows = [];
  const cashRows = [];
  const sitePayrollMap = {};

  const rekPayrollCoa = String(payload.rekening_payroll_coa || '1-102');
  const rekPayrollName = String(payload.rekening_payroll_nama || 'Bank BCA');
  const rekBpjsCoa = String(payload.rekening_bpjs_coa || '1-101');
  const rekBpjsName = String(payload.rekening_bpjs_nama || 'Bank Mandiri');

  let totalBpjsPerusahaan = 0;
  let totalBpjsKaryawan = 0;

  details.forEach(function(d, idx) {
    const bagian = String(d.tipe_bagian || '').toUpperCase().trim();
    const site = String(d.site_unit || 'Kantor Pusat (HO)');
    const kat = String(d.kategori_transaksi || '');
    const ket = String(d.keterangan || '');
    const tgl = normalizeDateYMD_(d.tanggal) || String(d.tanggal || (idPeriode + '-28'));
    const nom = toSafeNum_(d.nominal);
    const ppn = toSafeNum_(d.ppn);
    const pph23 = toSafeNum_(d.pph23);
    const pctLunas = toSafeNum_(d.persen_lunas);
    const bankCoa = String(d.kode_bank_coa || '1-101');
    const bankNama = String(d.nama_bank || bankCoa);

    if (nom <= 0) return;

    if (!sitePayrollMap[site]) {
      sitePayrollMap[site] = { bruto: 0, potongan: 0 };
    }

    if (bagian === 'COGS') {
      if (kat.indexOf('BPJS') !== -1) {
        totalBpjsPerusahaan += nom;
      } else {
        sitePayrollMap[site].bruto += nom;
      }
    } else if (bagian === 'AKRUAL') {
      if (kat.indexOf('Potongan BPJS') !== -1) {
        sitePayrollMap[site].potongan += nom;
        totalBpjsKaryawan += nom;
      } else if (
        kat.indexOf('PPh 21') !== -1 ||
        kat.indexOf('Kasbon') !== -1 ||
        kat.indexOf('Seragam') !== -1 ||
        kat.indexOf('Denda') !== -1
      ) {
        sitePayrollMap[site].potongan += nom;
      }
    } else if (bagian === 'PENDAPATAN') {
      const totalTagihan = nom + ppn - pph23;
      const kasDiterima = Math.round(totalTagihan * (pctLunas / 100));
      const piutangSisa = Math.max(0, totalTagihan - kasDiterima);

      if (kat.indexOf('Kasgro') === -1) {
        invoiceRows.push([
          'INV-' + idPeriode.replace('-', '') + '-' + String(invoiceRows.length + 1).padStart(3, '0'),
          idPeriode,
          tgl,
          site,
          kat,
          ket,
          nom,
          ppn,
          pph23,
          totalTagihan,
          pctLunas,
          kasDiterima,
          piutangSisa,
          bankCoa + ' - ' + bankNama,
          nowStr
        ]);
      }

      if (kasDiterima > 0) {
        cashRows.push([
          'CSH-' + idPeriode.replace('-', '') + '-' + String(cashRows.length + 1).padStart(3, '0'),
          idPeriode,
          tgl,
          bankCoa,
          bankNama,
          site,
          kat,
          ket + ' (' + pctLunas + '% Lunas)',
          kasDiterima,
          0,
          'BAGIAN-C-' + (idx + 1),
          nowStr
        ]);
      }
    } else if (bagian === 'OPERASIONAL') {
      const isNonKas = kat.indexOf('Pemakaian Seragam') !== -1 || kat.indexOf('Penyusutan') !== -1;
      if (!isNonKas) {
        cashRows.push([
          'CSH-' + idPeriode.replace('-', '') + '-' + String(cashRows.length + 1).padStart(3, '0'),
          idPeriode,
          tgl,
          bankCoa,
          bankNama,
          site,
          kat,
          ket,
          0,
          nom,
          'BAGIAN-D-' + (idx + 1),
          nowStr
        ]);
      }
    }
  });

  const payrollRows = [];
  Object.keys(sitePayrollMap).forEach(function(siteName, sIdx) {
    const rec = sitePayrollMap[siteName];
    if (rec.bruto > 0 || rec.potongan > 0) {
      const thp = Math.max(0, rec.bruto - rec.potongan);
      payrollRows.push([
        'SLP-' + idPeriode.replace('-', '') + '-' + String(sIdx + 1).padStart(3, '0'),
        idPeriode,
        siteName,
        'Rekap Payroll Periode ' + idPeriode,
        rec.bruto,
        rec.potongan,
        thp,
        rekPayrollCoa + ' - ' + rekPayrollName,
        'PUBLISHED',
        nowStr
      ]);

      if (thp > 0) {
        cashRows.push([
          'CSH-' + idPeriode.replace('-', '') + '-' + String(cashRows.length + 1).padStart(3, '0'),
          idPeriode,
          idPeriode + '-28',
          rekPayrollCoa,
          rekPayrollName,
          siteName,
          'Pembayaran Gaji (THP)',
          'Transfer Payroll Nett Site ' + siteName,
          0,
          thp,
          'PAYROLL-' + idPeriode,
          nowStr
        ]);
      }
    }
  });

  const totalSetoranBpjs = totalBpjsPerusahaan + totalBpjsKaryawan;
  if (totalSetoranBpjs > 0) {
    cashRows.push([
      'CSH-' + idPeriode.replace('-', '') + '-' + String(cashRows.length + 1).padStart(3, '0'),
      idPeriode,
      idPeriode + '-28',
      rekBpjsCoa,
      rekBpjsName,
      'Konsolidasi Site',
      'Setoran Iuran BPJS',
      'Setoran BPJS Perusahaan & Karyawan Periode ' + idPeriode,
      0,
      totalSetoranBpjs,
      'BPJS-' + idPeriode,
      nowStr
    ]);
  }

  if (invoiceRows.length > 0) {
    sheetInvoices.getRange(sheetInvoices.getLastRow() + 1, 1, invoiceRows.length, invoiceRows[0].length).setValues(invoiceRows);
  }
  if (payrollRows.length > 0) {
    sheetPayroll.getRange(sheetPayroll.getLastRow() + 1, 1, payrollRows.length, payrollRows[0].length).setValues(payrollRows);
  }
  if (cashRows.length > 0) {
    sheetCash.getRange(sheetCash.getLastRow() + 1, 1, cashRows.length, cashRows[0].length).setValues(cashRows);
  }
}

/**
 * ============================================================================
 * 4. DELETE PERIODE KEUANGAN
 * ============================================================================
 */
function deletePeriodeKeuangan(companyId, idPeriode) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    if (!idPeriode) throw new Error('ID Periode wajib disertakan.');
    const idClean = String(idPeriode).trim();

    const infra = getCompanyFinanceInfra_(companyId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    ensureKeuanganSchemas_(ssKeuangan, false);

    deleteRowsByColumnValue_(ssKeuangan.getSheetByName(KEU_SHEETS.PERIODE_MASTER), 1, idClean);
    deleteRowsByColumnValue_(ssKeuangan.getSheetByName(KEU_SHEETS.TRANSAKSI_DETAIL), 2, idClean);
    deleteRowsByColumnValue_(ssKeuangan.getSheetByName(KEU_SHEETS.CLIENT_INVOICES), 2, idClean);
    deleteRowsByColumnValue_(ssKeuangan.getSheetByName(KEU_SHEETS.PAYROLL_SLIPS), 2, idClean);
    deleteRowsByColumnValue_(ssKeuangan.getSheetByName(KEU_SHEETS.CASH_LEDGER), 2, idClean);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(infra.companyId, ['keuangan', 'manajemen']);
    } else {
      invalidateKeuanganCache_(infra.companyId);
    }

    return {
      success: true,
      message: 'Data keuangan periode ' + idClean + ' berhasil dihapus permanen.'
    };
  } catch (err) {
    return {
      success: false,
      message: 'Gagal menghapus periode keuangan: ' + err.message
    };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * ============================================================================
 * 5. UPLOAD BUKTI TRANSAKSI KE DRIVE STORAGE PERUSAHAAN (CEK KUOTA STORAGE)
 * Mendukung pemanggilan positional (companyId, fileName, mimeType, base64Data)
 * maupun objek (companyId, { fileName, mimeType, base64Data }).
 * ============================================================================
 */
function uploadBuktiKeuangan(companyId, fileName, mimeType, base64Data) {
  try {
    const infra = getCompanyFinanceInfra_(companyId);
    if (!infra.storageFolderId) {
      throw new Error('Folder Storage perusahaan belum dikonfigurasi.');
    }

    let origName = 'bukti_keuangan.jpg';
    let mType = 'image/jpeg';
    let b64Raw = '';

    if (fileName && typeof fileName === 'object') {
      origName = String(fileName.fileName || fileName.originalFileName || 'bukti_keuangan.jpg').trim();
      mType = String(fileName.mimeType || 'image/jpeg').trim();
      b64Raw = String(fileName.dataUrl || fileName.base64Data || '').trim();
    } else {
      origName = String(fileName || 'bukti_keuangan.jpg').trim();
      mType = String(mimeType || 'image/jpeg').trim();
      b64Raw = String(base64Data || '').trim();
    }

    if (!b64Raw) {
      throw new Error('Data berkas kosong.');
    }

    const dataUrl = b64Raw.indexOf('data:') === 0
      ? b64Raw
      : ('data:' + mType + ';base64,' + b64Raw);

    const safePrefix = 'KEU_' + origName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);

    const fileUrl = saveBase64FileWithQuota_(
      infra.companyId,
      infra.storageFolderId,
      'Storage_Bukti_Keuangan',
      safePrefix,
      dataUrl,
      origName
    );

    return {
      success: true,
      url: fileUrl,
      file: {
        url: fileUrl,
        name: origName
      }
    };
  } catch (err) {
    return {
      success: false,
      message: 'Gagal mengunggah bukti transaksi: ' + (err.message || err.toString())
    };
  }
}

/**
 * ============================================================================
 * 6. SYNC DATA PER BAGIAN ('COGS', 'AKRUAL', atau 'PENDAPATAN')
 * Menarik data riil secara terpisah dari dbManajemenId, dbPresensiId, & dbKeuanganId
 * menggunakan kunci USERNAME v14.7 tanpa menimpa bagian lain.
 * ============================================================================
 */
function syncDataPerBagian(companyId, periodeYYYYMM, tipeBagian, filterProjectId) {
  try {
    if (!periodeYYYYMM || !/^\d{4}-\d{2}$/.test(String(periodeYYYYMM).trim())) {
      throw new Error('Format periode harus YYYY-MM (contoh: 2026-11).');
    }

    const periodeClean = String(periodeYYYYMM).trim();
    const bagianClean = String(tipeBagian || '').toUpperCase().trim();
    if (['COGS', 'AKRUAL', 'PENDAPATAN'].indexOf(bagianClean) === -1) {
      throw new Error('Parameter tipeBagian harus COGS, AKRUAL, atau PENDAPATAN.');
    }

    const filterProjClean = filterProjectId && filterProjectId !== 'ALL'
      ? String(filterProjectId).trim()
      : '';

    const infra = getCompanyFinanceInfra_(companyId);
    if (!infra.dbManajemenId || !infra.dbPresensiId) {
      throw new Error('Database Manajemen atau Presensi belum terhubung pada perusahaan ini.');
    }

    const mMaps = loadManajemenMapsForFinance_(infra.dbManajemenId, infra.companyId);
    const projectMap = mMaps.projectMap;
    const allUsersMap = mMaps.userMap;

    const ssPresensi = SpreadsheetApp.openById(infra.dbPresensiId);

    const activeUserMap = {};
    const siteAgg = {};

    const ensureSiteAgg = function(pid, fallbackName) {
      const pMeta = projectMap[pid];
      const sName = pMeta ? pMeta.project_name : (fallbackName || pid || 'Kantor Pusat (HO)');
      if (!siteAgg[pid]) {
        siteAgg[pid] = {
          project_id: pid,
          site_unit: sName,
          billing_rate: pMeta ? pMeta.billing_rate : 0,
          mgmt_fee: pMeta ? pMeta.mgmt_fee : 0,
          hc_aktif: 0,
          total_gaji_tunjangan: 0,
          total_lembur_menit: 0,
          nominal_lembur: 0,
          total_denda_absensi: 0,
          total_cicilan_kasbon: 0,
          detail_pelanggaran: { telat_menit: 0, no_in: 0, no_out: 0, alpha: 0 }
        };
      }
      return siteAgg[pid];
    };

    // Agregasi Karyawan AKTIF per Project Site
    Object.keys(allUsersMap).forEach(function(unameKey) {
      const u = allUsersMap[unameKey];
      if (u.status !== 'AKTIF') return;
      if (filterProjClean && u.project_id !== filterProjClean && u.project_name !== filterProjClean) return;

      const agg = ensureSiteAgg(u.project_id, u.project_name);
      agg.hc_aktif += 1;
      agg.total_gaji_tunjangan += (u.base_salary + u.allowance_fixed);
      activeUserMap[unameKey] = u;
    });

    const items = [];
    const defaultTgl = periodeClean + '-28';

    // ========================================================================
    // BAGIAN A: COGS (Gaji Pokok + Tunjangan Tetap & Lembur APPROVED)
    // ========================================================================
    if (bagianClean === 'COGS') {
      const rawOt = sheetToObjects_(ssPresensi.getSheetByName('Overtime_Logs'));
      rawOt.forEach(function(ot) {
        const otDate = normalizeDateYMD_(ot.DATE || ot.TANGGAL || ot.date);
        if (!otDate || otDate.indexOf(periodeClean) !== 0) return;

        const status = String(ot.STATUS || ot.status || '').toUpperCase().trim();
        if (status !== 'APPROVED' && status !== 'DISETUJUI') return;

        const unameKey = String(ot.USERNAME || ot.USER_ID || ot.NIK || ot.username || '').trim().toLowerCase();
        const uObj = activeUserMap[unameKey] || allUsersMap[unameKey];
        const pid = uObj ? uObj.project_id : String(ot.PROJECT_ID || '').trim();
        if (!pid) return;
        if (filterProjClean && pid !== filterProjClean) return;

        const agg = ensureSiteAgg(pid, uObj ? uObj.project_name : pid);
        const durMin = toSafeNum_(ot.DURATION_MIN || ot.duration_min);
        if (durMin > 0) {
          const jamLembur = durMin / 60;
          const upahPerJam = (uObj && uObj.base_salary > 0) ? (uObj.base_salary / 173) : 0;
          const nominalOt = Math.round(jamLembur * upahPerJam * 1.5);
          agg.total_lembur_menit += durMin;
          agg.nominal_lembur += nominalOt;
        }
      });

      Object.keys(siteAgg).forEach(function(pid) {
        const s = siteAgg[pid];
        if (s.total_gaji_tunjangan > 0) {
          items.push({
            tipe_bagian: 'COGS',
            tanggal: defaultTgl,
            site_unit: s.site_unit,
            kategori_transaksi: 'Gaji Pokok & Tunjangan Site',
            keterangan: 'Gaji & Tunjangan Tetap (' + s.hc_aktif + ' Karyawan Aktif)',
            nominal: Math.round(s.total_gaji_tunjangan),
            hc_count: s.hc_aktif
          });
        }
        if (s.nominal_lembur > 0) {
          const jamTot = (s.total_lembur_menit / 60).toFixed(1);
          items.push({
            tipe_bagian: 'COGS',
            tanggal: defaultTgl,
            site_unit: s.site_unit,
            kategori_transaksi: 'Upah Lembur Tenaga Kerja Site',
            keterangan: 'Lembur Approved (' + jamTot + ' Jam)',
            nominal: Math.round(s.nominal_lembur),
            hc_count: s.hc_aktif
          });
        }
      });
    }

    // ========================================================================
    // BAGIAN B: AKRUAL & POTONGAN (Denda Absensi + Cicilan Kasbon Approved)
    // ========================================================================
    if (bagianClean === 'AKRUAL') {
      const rawAtt = sheetToObjects_(ssPresensi.getSheetByName('Attendance_Logs'));
      rawAtt.forEach(function(log) {
        const logDate = normalizeDateYMD_(log.DATE || log.TANGGAL || log.date);
        if (!logDate || logDate.indexOf(periodeClean) !== 0) return;

        const unameKey = String(log.USERNAME || log.USER_ID || log.NIK || log.username || '').trim().toLowerCase();
        const uObj = activeUserMap[unameKey] || allUsersMap[unameKey];
        const pid = uObj ? uObj.project_id : String(log.PROJECT_ID || '').trim();
        if (!pid) return;
        if (filterProjClean && pid !== filterProjClean) return;

        const agg = ensureSiteAgg(pid, uObj ? uObj.project_name : pid);
        const attStatus = String(log.STATUS || log.ATTENDANCE_STATUS || log.status || '').toUpperCase().trim();
        const lateMin = toSafeNum_(log.LATE_MIN || log.late_min);
        const clockIn = String(log.CLOCK_IN || log.TIME_IN || log.clock_in || '').trim();
        const clockOut = String(log.CLOCK_OUT || log.TIME_OUT || log.clock_out || '').trim();

        let dendaBaris = 0;

        if (attStatus === 'CUTI' || attStatus === 'IZIN' || attStatus === 'SAKIT' || attStatus === 'OFF') {
          dendaBaris = 0;
        } else if (attStatus === 'ALPHA' || attStatus === 'ALPA' || attStatus === 'ABSENT') {
          if (uObj && uObj.alpha_penalty_day > 0) {
            dendaBaris += uObj.alpha_penalty_day;
            agg.detail_pelanggaran.alpha += 1;
          }
        } else {
          if (lateMin > 0 && uObj && uObj.late_penalty_min > 0) {
            dendaBaris += Math.round(lateMin * uObj.late_penalty_min);
            agg.detail_pelanggaran.telat_menit += lateMin;
          }
          if ((!clockIn || clockIn === '-') && uObj && uObj.no_clockin_penalty > 0) {
            dendaBaris += uObj.no_clockin_penalty;
            agg.detail_pelanggaran.no_in += 1;
          }
          if ((!clockOut || clockOut === '-') && uObj && uObj.no_clockout_penalty > 0) {
            dendaBaris += uObj.no_clockout_penalty;
            agg.detail_pelanggaran.no_out += 1;
          }
        }

        agg.total_denda_absensi += dendaBaris;
      });

      // Tarik juga cicilan Kasbon aktif yang sudah APPROVED di KEU_PENGAJUAN_KARYAWAN
      try {
        const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
        const rawReq = sheetToObjects_(ensureKeuPengajuanSheet_(ssKeuangan));
        rawReq.forEach(function(req) {
          const jenis = String(req.jenis || '').toUpperCase().trim();
          const status = String(req.status || '').toUpperCase().trim();
          const sisa = toSafeNum_(req.sisa_pinjaman);
          const cicilan = toSafeNum_(req.cicilan_per_bulan);
          if (jenis === 'KASBON' && status === 'APPROVED' && sisa > 0 && cicilan > 0) {
            const unameKey = String(req.user_id || '').trim().toLowerCase();
            const uObj = activeUserMap[unameKey] || allUsersMap[unameKey];
            const pid = uObj ? uObj.project_id : 'HO';
            if (filterProjClean && pid !== filterProjClean) return;
            const agg = ensureSiteAgg(pid, uObj ? uObj.project_name : 'Kantor Pusat (HO)');
            agg.total_cicilan_kasbon += Math.min(sisa, cicilan);
          }
        });
      } catch (eKasbon) {}

      Object.keys(siteAgg).forEach(function(pid) {
        const s = siteAgg[pid];
        if (s.total_denda_absensi > 0) {
          const pInfo = [];
          if (s.detail_pelanggaran.telat_menit > 0) pInfo.push('Telat ' + s.detail_pelanggaran.telat_menit + 'm');
          if (s.detail_pelanggaran.no_in > 0) pInfo.push('No-In ' + s.detail_pelanggaran.no_in + 'x');
          if (s.detail_pelanggaran.no_out > 0) pInfo.push('No-Out ' + s.detail_pelanggaran.no_out + 'x');
          if (s.detail_pelanggaran.alpha > 0) pInfo.push('Alpha ' + s.detail_pelanggaran.alpha + 'h');

          items.push({
            tipe_bagian: 'AKRUAL',
            tanggal: defaultTgl,
            site_unit: s.site_unit,
            kategori_transaksi: 'Potongan Denda Keterlambatan / Absensi',
            keterangan: 'Potongan Denda Absensi (' + (pInfo.join(', ') || 'Rekap Presensi') + ')',
            nominal: Math.round(s.total_denda_absensi),
            hc_count: s.hc_aktif
          });
        }

        if (s.total_cicilan_kasbon > 0) {
          items.push({
            tipe_bagian: 'AKRUAL',
            tanggal: defaultTgl,
            site_unit: s.site_unit,
            kategori_transaksi: 'Potongan Kasbon Karyawan',
            keterangan: 'Cicilan Kasbon Karyawan Aktif Periode ' + periodeClean,
            nominal: Math.round(s.total_cicilan_kasbon),
            hc_count: s.hc_aktif
          });
        }
      });
    }

    // ========================================================================
    // BAGIAN C: PENDAPATAN INVOICE KLIEN (Reimburse Gaji & BPJS + Management Fee)
    // ========================================================================
    if (bagianClean === 'PENDAPATAN') {
      Object.keys(siteAgg).forEach(function(pid) {
        const s = siteAgg[pid];
        if (pid === 'HO' && s.billing_rate === 0) return;

        const dasarReimburse = s.billing_rate > 0
          ? Math.round(s.hc_aktif * s.billing_rate)
          : Math.round(s.total_gaji_tunjangan);

        if (dasarReimburse > 0) {
          items.push({
            tipe_bagian: 'PENDAPATAN',
            tanggal: defaultTgl,
            site_unit: s.site_unit,
            kategori_transaksi: 'Reimburse Gaji & Tunjangan Klien',
            keterangan: 'Tagihan Reimburse Tenaga Kerja (' + s.hc_aktif + ' Personel)',
            kode_bank_coa: '1-101',
            nominal: dasarReimburse,
            ppn: 0,
            pph23: 0,
            persen_lunas: 100,
            hc_count: s.hc_aktif
          });
        }

        let nilaiMgmtFee = 0;
        if (s.mgmt_fee > 0) {
          nilaiMgmtFee = s.mgmt_fee <= 100
            ? Math.round(dasarReimburse * (s.mgmt_fee / 100))
            : Math.round(s.mgmt_fee * s.hc_aktif);
        }

        if (nilaiMgmtFee > 0) {
          const ppn11 = Math.round(nilaiMgmtFee * 0.11);
          const pph23 = Math.round(nilaiMgmtFee * 0.02);
          items.push({
            tipe_bagian: 'PENDAPATAN',
            tanggal: defaultTgl,
            site_unit: s.site_unit,
            kategori_transaksi: 'Management Fee / Jasa Pengelolaan',
            keterangan: 'Tagihan Management Fee ' + s.site_unit,
            kode_bank_coa: '1-101',
            nominal: nilaiMgmtFee,
            ppn: ppn11,
            pph23: pph23,
            persen_lunas: 100,
            hc_count: s.hc_aktif
          });
        }
      });
    }

    return {
      success: true,
      periode: periodeClean,
      tipeBagian: bagianClean,
      items: items,
      message: items.length > 0
        ? 'Ditemukan ' + items.length + ' item transaksi riil untuk Bagian ' + bagianClean + ' pada periode ' + periodeClean + '.'
        : 'Tidak ada data transaksi riil untuk Bagian ' + bagianClean + ' pada periode ' + periodeClean + '.'
    };
  } catch (err) {
    return {
      success: false,
      items: [],
      message: 'Gagal menarik data server: ' + err.message
    };
  }
}

/**
 * ============================================================================
 * 7. PORTAL KEUANGAN PRIBADI KARYAWAN (SINGLE-PASS MULTI-DB ISOLATED)
 * ============================================================================
 */
function buildEmployeeFinancePortalData_(companyId, userId, periode) {
  if (!companyId || !userId) {
    return { success: false, message: 'Sesi perusahaan atau username karyawan tidak valid.' };
  }

  const infra = getCompanyFinanceInfra_(companyId);
  const targetUserRaw = String(userId).trim();
  const targetUserKey = targetUserRaw.toLowerCase();
  const targetPeriode = String(periode || '').trim() || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');

  // 1. Ambil Profil & Komponen Gaji Pokok dari cache Manajemen atau 1_DB_Manajemen_Master
  let gajiPokok = 0;
  let tunjangan = 0;
  let namaKaryawan = targetUserRaw;
  let jabatan = '-';
  let siteProyek = '-';
  let latePenaltyMin = 0;
  let noClockInPenalty = 0;
  let noClockOutPenalty = 0;
  let alphaPenaltyDay = 0;

  if (infra.dbManajemenId) {
    const mMaps = loadManajemenMapsForFinance_(infra.dbManajemenId, infra.companyId);
    const uProfile = mMaps.userMap[targetUserKey];
    if (uProfile) {
      namaKaryawan = uProfile.full_name;
      jabatan = uProfile.jabatan;
      siteProyek = uProfile.project_name;
      gajiPokok = uProfile.base_salary;
      tunjangan = uProfile.allowance_fixed;
      latePenaltyMin = uProfile.late_penalty_min;
      noClockInPenalty = uProfile.no_clockin_penalty;
      noClockOutPenalty = uProfile.no_clockout_penalty;
      alphaPenaltyDay = uProfile.alpha_penalty_day;
    }
  }

  // 2. Hitung Lembur Approved, Potongan Absensi, Hari Hadir & Frekuensi Telat (1x buka dbPresensiId)
  let lembur = 0;
  let dendaAbsen = 0;
  let hariHadir = 0;
  let jumlahTelat = 0;
  const logPotonganAbsen = [];

  if (infra.dbPresensiId) {
    const ssPresensi = SpreadsheetApp.openById(infra.dbPresensiId);

    // 2a. Overtime_Logs (STATUS === 'APPROVED')
    const rawOt = sheetToObjects_(ssPresensi.getSheetByName('Overtime_Logs'));
    rawOt.forEach(function(ot) {
      const unameRow = String(ot.USERNAME || ot.USER_ID || ot.NIK || '').trim().toLowerCase();
      const tglStr = normalizeDateYMD_(ot.DATE || ot.TANGGAL || ot.date);
      const stStr = String(ot.STATUS || '').toUpperCase().trim();
      if (unameRow === targetUserKey && tglStr.indexOf(targetPeriode) === 0 && (stStr === 'APPROVED' || stStr === 'DISETUJUI')) {
        const durMin = toSafeNum_(ot.DURATION_MIN || ot.duration_min);
        if (durMin > 0 && gajiPokok > 0) {
          const upahPerJam = gajiPokok / 173;
          lembur += Math.round((durMin / 60) * upahPerJam * 1.5);
        }
      }
    });

    // 2b. Attendance_Logs (Telat, No-In, No-Out, Alpha, Hari Hadir)
    const rawAtt = sheetToObjects_(ssPresensi.getSheetByName('Attendance_Logs'));
    rawAtt.forEach(function(att) {
      const unameRow = String(att.USERNAME || att.USER_ID || att.NIK || '').trim().toLowerCase();
      const tglStr = normalizeDateYMD_(att.DATE || att.TANGGAL || att.date);
      if (unameRow !== targetUserKey || tglStr.indexOf(targetPeriode) !== 0) return;

      const attStatus = String(att.STATUS || '').toUpperCase().trim();
      if (attStatus === 'HADIR' || attStatus === 'PRESENT' || attStatus === 'TELAT' || attStatus === 'TERLAMBAT' || attStatus === 'LATE' || att.CLOCK_IN) {
        if (attStatus !== 'CUTI' && attStatus !== 'IZIN' && attStatus !== 'SAKIT' && attStatus !== 'OFF') {
          hariHadir += 1;
        }
      }

      if (attStatus === 'CUTI' || attStatus === 'IZIN' || attStatus === 'SAKIT' || attStatus === 'OFF') return;

      const lateMin = toSafeNum_(att.LATE_MIN);
      const clockIn = String(att.CLOCK_IN || '').trim();
      const clockOut = String(att.CLOCK_OUT || '').trim();

      if (lateMin > 0 || attStatus === 'TELAT' || attStatus === 'TERLAMBAT' || attStatus === 'LATE') {
        jumlahTelat += 1;
      }

      let dendaHari = 0;
      const alasanList = [];

      if (attStatus === 'ALPHA' || attStatus === 'ALPA' || attStatus === 'ABSENT') {
        if (alphaPenaltyDay > 0) {
          dendaHari += alphaPenaltyDay;
          alasanList.push('Alpha / Tanpa Keterangan');
        }
      } else {
        if (lateMin > 0 && latePenaltyMin > 0) {
          dendaHari += Math.round(lateMin * latePenaltyMin);
          alasanList.push('Terlambat ' + lateMin + ' menit');
        }
        if ((!clockIn || clockIn === '-') && noClockInPenalty > 0) {
          dendaHari += noClockInPenalty;
          alasanList.push('Tidak Absen Masuk');
        }
        if ((!clockOut || clockOut === '-') && noClockOutPenalty > 0) {
          dendaHari += noClockOutPenalty;
          alasanList.push('Tidak Absen Pulang');
        }
      }

      if (dendaHari > 0) {
        dendaAbsen += dendaHari;
        logPotonganAbsen.push({
          tanggal: tglStr,
          keterangan: alasanList.join(', '),
          nominal: dendaHari
        });
      }
    });
  }

  // 3. Ambil Riwayat Pengajuan & Status Publikasi Periode (1x buka dbKeuanganId)
  const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
  const shReq = ensureKeuPengajuanSheet_(ssKeuangan);
  const reqRows = shReq.getDataRange().getValues();
  const pengajuanList = [];
  let sisaKasbon = 0;
  let cicilanBulanIni = 0;

  for (let r = 1; r < reqRows.length; r++) {
    if (String(reqRows[r][1] || '').trim().toLowerCase() === targetUserKey) {
      const jenis = String(reqRows[r][3] || '').toUpperCase().trim();
      const nom = toSafeNum_(reqRows[r][4]);
      const status = String(reqRows[r][6] || '').toUpperCase().trim();
      const sisa = toSafeNum_(reqRows[r][7]);
      const cicil = toSafeNum_(reqRows[r][8]);

      if (jenis === 'KASBON' && status === 'APPROVED' && sisa > 0) {
        sisaKasbon += sisa;
        cicilanBulanIni += Math.min(sisa, cicil);
      }

      pengajuanList.push({
        id_req: String(reqRows[r][0] || ''),
        tanggal: normalizeDateYMD_(reqRows[r][2]) || String(reqRows[r][2] || ''),
        jenis: jenis,
        nominal: nom,
        keterangan: String(reqRows[r][5] || ''),
        status: status,
        sisa_pinjaman: sisa,
        cicilan_per_bulan: cicil,
        bukti_url: String(reqRows[r][9] || '')
      });
    }
  }

  let isPublished = false;
  const shPeriode = ssKeuangan.getSheetByName(KEU_SHEETS.PERIODE_MASTER);
  if (shPeriode && shPeriode.getLastRow() >= 2) {
    const pIds = shPeriode.getRange(2, 1, shPeriode.getLastRow() - 1, 1).getValues();
    isPublished = pIds.some(function(row) {
      return String(row[0] || '').trim() === targetPeriode;
    });
  }

  // 4. Kalkulasi Slip Gaji Pribadi
  const bpjsKaryawan = Math.round(gajiPokok * 0.03); // 1% BPJS Kes + 2% JHT
  const totalPendapatan = gajiPokok + tunjangan + lembur;
  const totalPotongan = bpjsKaryawan + dendaAbsen + cicilanBulanIni;
  const thpBersih = Math.max(0, totalPendapatan - totalPotongan);

  return {
    success: true,
    profil: {
      userId: targetUserRaw,
      nama: namaKaryawan,
      jabatan: jabatan,
      site: siteProyek
    },
    slip: {
      periode: targetPeriode,
      gajiPokok: gajiPokok,
      tunjangan: tunjangan,
      lembur: lembur,
      totalPendapatan: totalPendapatan,
      bpjsKaryawan: bpjsKaryawan,
      dendaAbsen: dendaAbsen,
      cicilanKasbon: cicilanBulanIni,
      totalPotongan: totalPotongan,
      thpBersih: thpBersih,
      hariHadir: hariHadir,
      jumlahTelat: jumlahTelat,
      isPublished: isPublished
    },
    sisaKasbon: sisaKasbon,
    logPotonganAbsen: logPotonganAbsen,
    pengajuanList: pengajuanList.reverse()
  };
}

/** @deprecated Gunakan getEmployeeFinancePortal() — dipertahankan untuk kompatibilitas. */
function getPortalKeuanganKaryawan(companyId, userId, periode) {
  try {
    return buildEmployeeFinancePortalData_(companyId, userId, periode);
  } catch (err) {
    return { success: false, message: 'Gagal memuat portal karyawan: ' + err.message };
  }
}

/**
 * ============================================================================
 * 8. SUBMIT PENGAJUAN KASBON & REIMBURSE KARYAWAN (DENGAN OPSIONAL UPLOAD BUKTI)
 * ============================================================================
 */
function submitPengajuanKeuanganKaryawan(companyId, payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const infra = getCompanyFinanceInfra_(companyId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    const sh = ensureKeuPengajuanSheet_(ssKeuangan);

    const userRaw = String(payload.userId || payload.username || '').trim();
    const jenis = String(payload.jenis || 'REIMBURSE').toUpperCase().trim();
    const nom = toSafeNum_(payload.nominal);
    const keterangan = String(payload.keterangan || '').trim();

    if (!userRaw || nom <= 0 || !keterangan) {
      return { success: false, message: 'Nominal dan keterangan pengajuan wajib diisi lengkap.' };
    }

    let buktiUrl = String(payload.bukti_url || '').trim();
    const proofBase64 = String(payload.proofBase64 || payload.bukti_base64 || '').trim();
    const proofFileName = String(payload.proofFileName || 'bukti_pengajuan.jpg').trim();

    if (!buktiUrl && proofBase64 && infra.storageFolderId) {
      const safeUser = userRaw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20);
      buktiUrl = saveBase64FileWithQuota_(
        infra.companyId,
        infra.storageFolderId,
        'Storage_Bukti_Keuangan',
        jenis + '_' + safeUser,
        proofBase64,
        proofFileName
      );
    }

    const idReq = 'REQ-' + new Date().getTime();
    const tgl = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    const tenor = Math.max(1, toSafeNum_(payload.tenor) || 1);
    const cicilanPerBulan = jenis === 'KASBON' ? Math.ceil(nom / tenor) : 0;

    sh.appendRow([
      idReq,
      userRaw,
      tgl,
      jenis,
      nom,
      keterangan,
      'PENDING',
      jenis === 'KASBON' ? nom : 0,
      cicilanPerBulan,
      buktiUrl
    ]);

    if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(infra.companyId, ['keuangan', 'manajemen']);
    } else {
      invalidateKeuanganCache_(infra.companyId);
    }

    return {
      success: true,
      id_req: idReq,
      bukti_url: buktiUrl,
      message: 'Pengajuan ' + jenis + ' berhasil dikirim ke bagian Finance.'
    };
  } catch (err) {
    return { success: false, message: 'Gagal mengirim pengajuan: ' + (err.message || err.toString()) };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * ============================================================================
 * 9. APPROVAL PENGAJUAN KASBON & REIMBURSE KARYAWAN (SISI FINANCE / OWNER)
 * ============================================================================
 */
function getPendingPengajuanKeuangan(companyId) {
  try {
    const cleanCompId = String(companyId || '').trim();
    const keuVer = getKeuanganCacheVersion_(cleanCompId);
    const pendCacheKey = 'KEU_PEND_V' + keuVer + '_' + cleanCompId;

    if (typeof getChunkedManajemenCache_ === 'function') {
      const cachedPend = getChunkedManajemenCache_(pendCacheKey);
      if (cachedPend && cachedPend.success) {
        return cachedPend;
      }
    }

    const infra = getCompanyFinanceInfra_(cleanCompId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    const shReq = ensureKeuPengajuanSheet_(ssKeuangan);

    if (shReq.getLastRow() <= 1) {
      const emptyRes = { success: true, items: [] };
      if (typeof putChunkedManajemenCache_ === 'function') {
        putChunkedManajemenCache_(pendCacheKey, emptyRes, 60);
      }
      return emptyRes;
    }

    // Peta Profil Karyawan dari cache Manajemen atau 1_DB_Manajemen_Master
    let empMap = {};
    if (infra.dbManajemenId) {
      try {
        const mMaps = loadManajemenMapsForFinance_(infra.dbManajemenId, infra.companyId);
        empMap = mMaps.userMap;
      } catch (eMap) {}
    }

    const rows = shReq.getDataRange().getValues();
    const pendingList = [];

    for (let r = 1; r < rows.length; r++) {
      const status = String(rows[r][6] || '').toUpperCase().trim();
      if (status === 'PENDING') {
        const uId = String(rows[r][1] || '').trim();
        const info = empMap[uId.toLowerCase()] || {
          full_name: uId,
          project_name: 'Kantor Pusat (HO)',
          base_salary: 0
        };

        pendingList.push({
          rowIndex: r + 1,
          id_req: String(rows[r][0] || ''),
          user_id: uId,
          nama_karyawan: info.full_name,
          site_unit: info.project_name,
          gaji_pokok: info.base_salary,
          tanggal: normalizeDateYMD_(rows[r][2]) || String(rows[r][2] || ''),
          jenis: String(rows[r][3] || '').toUpperCase().trim(),
          nominal: toSafeNum_(rows[r][4]),
          keterangan: String(rows[r][5] || ''),
          cicilan_per_bulan: toSafeNum_(rows[r][8]),
          bukti_url: String(rows[r][9] || '')
        });
      }
    }

    const resObj = { success: true, items: pendingList.reverse() };
    if (typeof putChunkedManajemenCache_ === 'function') {
      putChunkedManajemenCache_(pendCacheKey, resObj, 60);
    }
    return resObj;
  } catch (err) {
    return { success: false, message: 'Gagal memuat antrean persetujuan: ' + err.message };
  }
}

function processApprovalPengajuanKeuangan(companyId, payload) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const infra = getCompanyFinanceInfra_(companyId);
    const ssKeuangan = SpreadsheetApp.openById(infra.dbKeuanganId);
    const shReq = ensureKeuPengajuanSheet_(ssKeuangan);

    const rows = shReq.getDataRange().getValues();
    const targetId = String(payload.id_req || '').trim();
    const decision = String(payload.decision || '').toUpperCase().trim(); // 'APPROVED' atau 'REJECTED'
    const catatanFinance = String(payload.catatan || '').trim();

    for (let r = 1; r < rows.length; r++) {
      if (String(rows[r][0] || '').trim() === targetId) {
        const currentStatus = String(rows[r][6] || '').toUpperCase().trim();
        if (currentStatus !== 'PENDING') {
          return {
            success: false,
            message: 'Pengajuan ini sudah diproses sebelumnya (' + currentStatus + ').'
          };
        }

        const rowNum = r + 1;
        const jenis = String(rows[r][3] || '').toUpperCase().trim();
        const nom = toSafeNum_(rows[r][4]);
        const oldKet = String(rows[r][5] || '');

        shReq.getRange(rowNum, 7).setValue(decision);
        if (catatanFinance) {
          shReq.getRange(rowNum, 6).setValue(oldKet + ' [Finance: ' + catatanFinance + ']');
        }
        if (decision === 'REJECTED') {
          shReq.getRange(rowNum, 8).setValue(0);
        }

        if (typeof invalidateAllTenantCaches_ === 'function') {
      invalidateAllTenantCaches_(infra.companyId, ['keuangan', 'manajemen']);
    } else {
      invalidateKeuanganCache_(infra.companyId);
    }

        return {
          success: true,
          decision: decision,
          message: decision === 'APPROVED'
            ? 'Pengajuan ' + jenis + ' sebesar Rp ' + nom.toLocaleString('id-ID') + ' disetujui & siap dicatat ke jurnal.'
            : 'Pengajuan ' + targetId + ' telah ditolak.'
        };
      }
    }

    return { success: false, message: 'ID Pengajuan tidak ditemukan.' };
  } catch (err) {
    return { success: false, message: 'Gagal memproses persetujuan: ' + err.message };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * ============================================================================
 * 10. ADAPTER INTEGRASI FRONTEND (Keuangan2.html & Keuangan.html <-> Keuangan.gs)
 * ============================================================================
 */

// 1. Bridge untuk memuat E-Slip, Sisa Kasbon & Riwayat di Keuangan2.html (Single-Pass)
function getEmployeeFinancePortal(companyId, nik, periode) {
  try {
    const res = buildEmployeeFinancePortalData_(companyId, nik, periode);
    if (!res || !res.success) return res;

    const targetPeriode = String(periode || '').trim();
    const s = res.slip || {};
    const mappedRequests = (res.pengajuanList || []).map(function(r) {
      const isKasbon = String(r.jenis || '').toUpperCase() === 'KASBON';
      const tenorCalc = (isKasbon && toSafeNum_(r.cicilan_per_bulan) > 0)
        ? Math.max(1, Math.round(toSafeNum_(r.nominal) / toSafeNum_(r.cicilan_per_bulan)))
        : 1;

      return {
        id_req: r.id_req,
        tanggal: r.tanggal,
        jenis: r.jenis,
        nominal: toSafeNum_(r.nominal),
        tenor: tenorCalc,
        keterangan: r.keterangan,
        status: r.status,
        sisa_pinjaman: toSafeNum_(r.sisa_pinjaman),
        cicilan_per_bulan: toSafeNum_(r.cicilan_per_bulan),
        bukti_url: r.bukti_url || ''
      };
    });

    return {
      success: true,
      profil: res.profil,
      sisa_kasbon: toSafeNum_(res.sisaKasbon),
      slip: {
        periode: s.periode || targetPeriode,
        site_unit: (res.profil && res.profil.site) ? res.profil.site : '-',
        gaji_pokok: toSafeNum_(s.gajiPokok),
        tunjangan: toSafeNum_(s.tunjangan),
        lembur: toSafeNum_(s.lembur),
        bonus: 0,
        pot_bpjs: toSafeNum_(s.bpjsKaryawan),
        pot_pph21: 0,
        pot_denda: toSafeNum_(s.dendaAbsen),
        pot_kasbon: toSafeNum_(s.cicilanKasbon),
        pot_seragam: 0,
        hari_hadir: toSafeNum_(s.hariHadir),
        jumlah_telat: toSafeNum_(s.jumlahTelat),
        is_published: Boolean(s.isPublished)
      },
      requests: mappedRequests
    };
  } catch (err) {
    return { success: false, message: 'Gagal memuat portal karyawan: ' + err.message };
  }
}

// 2. Bridge untuk submit Kasbon / Reimburse + Upload Foto Struk dari Keuangan2.html
function submitEmployeeFinanceRequest(companyId, payload) {
  const p = payload || {};
  let proofDataUrl = '';
  let proofFileName = 'bukti_pengajuan.jpg';

  if (p.bukti_file && p.bukti_file.base64) {
    const mType = String(p.bukti_file.mimeType || 'image/jpeg').trim();
    const b64 = String(p.bukti_file.base64 || '').trim();
    proofDataUrl = b64.indexOf('data:') === 0 ? b64 : ('data:' + mType + ';base64,' + b64);
    proofFileName = String(p.bukti_file.name || proofFileName).trim();
  }

  return submitPengajuanKeuanganKaryawan(companyId, {
    userId: p.nik || p.userId || p.username || '',
    jenis: p.jenis || 'REIMBURSE',
    nominal: p.nominal,
    tenor: p.tenor || 1,
    keterangan: p.keterangan,
    proofBase64: proofDataUrl,
    proofFileName: proofFileName
  });
}

// 3. Bridge untuk membaca antrean PENDING di Modal Approval Keuangan.html
function getPendingEmpFinanceRequests(companyId) {
  const res = getPendingPengajuanKeuangan(companyId);
  if (!res || !res.success) return res;

  const mappedItems = (res.items || []).map(function(it) {
    const isKasbon = String(it.jenis || '').toUpperCase() === 'KASBON';
    const tenorCalc = (isKasbon && toSafeNum_(it.cicilan_per_bulan) > 0)
      ? Math.max(1, Math.round(toSafeNum_(it.nominal) / toSafeNum_(it.cicilan_per_bulan)))
      : 1;

    return {
      id_pengajuan: it.id_req,
      id_req: it.id_req,
      nik: it.user_id,
      nama_karyawan: it.nama_karyawan,
      site_unit: it.site_unit,
      gaji_pokok: it.gaji_pokok,
      tanggal: it.tanggal,
      jenis: it.jenis,
      nominal: it.nominal,
      tenor: tenorCalc,
      keterangan: it.keterangan,
      cicilan_per_bulan: it.cicilan_per_bulan,
      bukti_url: it.bukti_url || ''
    };
  });

  return {
    success: true,
    items: mappedItems
  };
}

// 4. Bridge untuk tombol Setujui / Tolak di Modal Approval Keuangan.html
function processEmpFinanceRequest(companyId, idPengajuan, decision, bankCoa) {
  return processApprovalPengajuanKeuangan(companyId, {
    id_req: idPengajuan,
    decision: decision,
    catatan: bankCoa ? ('Pencairan via ' + bankCoa) : ''
  });
}
