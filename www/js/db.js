/**
 * KoreksiLJK Pro - Layer Database Offline IndexedDB & Safe Migration
 * Mendukung Search, Filter, Pagination, In-Memory Cache, dan Penomoran MAX+1.
 */
(function (global) {
  'use strict';

  var DB_NAME = 'KoreksiLJKProDB';
  var DB_VERSION = 1;

  var STORES = {
    PROFIL: 'ProfilSekolah',
    SISWA: 'MasterSiswa',
    UJIAN: 'SesiUjian',
    KUNCI: 'KunciPaket',
    SCAN: 'HasilScanLJK'
  };

  var dbInstance = null;
  var initPromise = null;
  var memCache = {
    profile: null,
    studentsAll: null,
    examsAll: null,
    keysByExam: {},
    scansByExam: {}
  };

  function invalidateCache(scope, key) {
    if (!scope || scope === 'all') {
      memCache.profile = null;
      memCache.studentsAll = null;
      memCache.examsAll = null;
      memCache.keysByExam = {};
      memCache.scansByExam = {};
      return;
    }
    if (scope === 'profile') memCache.profile = null;
    if (scope === 'students') memCache.studentsAll = null;
    if (scope === 'exams') memCache.examsAll = null;
    if (scope === 'keys') {
      if (key) delete memCache.keysByExam[key];
      else memCache.keysByExam = {};
    }
    if (scope === 'scans') {
      if (key) delete memCache.scansByExam[key];
      else memCache.scansByExam = {};
    }
  }

  function openRawDb() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('Browser/WebView tidak mendukung IndexedDB.'));
        return;
      }
      var req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORES.PROFIL)) {
          db.createObjectStore(STORES.PROFIL, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.SISWA)) {
          var sStore = db.createObjectStore(STORES.SISWA, { keyPath: 'nis' });
          sStore.createIndex('kelas', 'kelas', { unique: false });
          sStore.createIndex('nama', 'nama', { unique: false });
          sStore.createIndex('nisn', 'nisn', { unique: false });
          sStore.createIndex('idx', 'idx', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.UJIAN)) {
          var eStore = db.createObjectStore(STORES.UJIAN, { keyPath: 'idUjian' });
          eStore.createIndex('dibuatPada', 'dibuatPada', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.KUNCI)) {
          var kStore = db.createObjectStore(STORES.KUNCI, { keyPath: 'idKunci' });
          kStore.createIndex('idUjian', 'idUjian', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.SCAN)) {
          var rStore = db.createObjectStore(STORES.SCAN, { keyPath: 'idScan' });
          rStore.createIndex('idUjian', 'idUjian', { unique: false });
          rStore.createIndex('nis', 'nis', { unique: false });
          rStore.createIndex('kelas', 'kelas', { unique: false });
          rStore.createIndex('waktuScan', 'waktuScan', { unique: false });
        }
      };
      req.onsuccess = function (ev) {
        resolve(ev.target.result);
      };
      req.onerror = function (ev) {
        reject(ev.target.error || new Error('Gagal membuka IndexedDB.'));
      };
    });
  }

  function reqToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('Transaksi database gagal.')); };
      tx.onabort = function () { reject(tx.error || new Error('Transaksi database dibatalkan.')); };
    });
  }

  /**
   * Safe Migration: Menjamin profil sekolah dan 753 siswa nyata terinisialisasi
   * hanya jika store kosong, tanpa pernah menimpa perubahan pengguna.
   */
  function initDatabase() {
    if (initPromise) return initPromise;
    initPromise = openRawDb().then(function (db) {
      dbInstance = db;
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([STORES.PROFIL, STORES.SISWA], 'readwrite');
        tx.oncomplete = function () { resolve(dbInstance); };
        tx.onerror = function () { reject(tx.error || new Error('Gagal inisialisasi database.')); };
        tx.onabort = function () { reject(tx.error || new Error('Inisialisasi database dibatalkan.')); };

        var pStore = tx.objectStore(STORES.PROFIL);
        var sStore = tx.objectStore(STORES.SISWA);
        var seed = global.KoreksiSeed || {};

        var reqP = pStore.count();
        reqP.onsuccess = function () {
          if (reqP.result === 0 && seed.DEFAULT_SCHOOL_PROFILE) {
            pStore.put(seed.DEFAULT_SCHOOL_PROFILE);
          }
          var reqS = sStore.count();
          reqS.onsuccess = function () {
            if (reqS.result === 0 && Array.isArray(seed.REAL_STUDENTS_753)) {
              var list = seed.REAL_STUDENTS_753;
              for (var i = 0; i < list.length; i++) {
                sStore.put(list[i]);
              }
            }
          };
        };
      });
    }).catch(function (err) {
      initPromise = null;
      throw err;
    });
    return initPromise;
  }

  function getDb() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return initDatabase();
  }

  function getAllFromStore(storeName) {
    return getDb().then(function (db) {
      var tx = db.transaction([storeName], 'readonly');
      return reqToPromise(tx.objectStore(storeName).getAll());
    });
  }

  function padNum(num, width) {
    var s = String(num);
    while (s.length < width) s = '0' + s;
    return s;
  }

  function formatYearMonth(dateObj) {
    var d = dateObj || new Date();
    return String(d.getFullYear()) + padNum(d.getMonth() + 1, 2);
  }

  function formatYearMonthDay(dateObj) {
    var d = dateObj || new Date();
    return String(d.getFullYear()) + padNum(d.getMonth() + 1, 2) + padNum(d.getDate(), 2);
  }

  function computeNextSeqId(keys, prefixWithDash) {
    var maxSeq = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = String(keys[i] || '');
      if (k.indexOf(prefixWithDash) === 0) {
        var tail = parseInt(k.slice(prefixWithDash.length), 10);
        if (!isNaN(tail) && tail > maxSeq) maxSeq = tail;
      }
    }
    return prefixWithDash + padNum(maxSeq + 1, 3);
  }

  // --- PROFIL SEKOLAH ---
  function getSchoolProfile() {
    if (memCache.profile) return Promise.resolve(memCache.profile);
    return getAllFromStore(STORES.PROFIL).then(function (rows) {
      var prof = (rows && rows[0]) || (global.KoreksiSeed && global.KoreksiSeed.DEFAULT_SCHOOL_PROFILE) || {};
      memCache.profile = prof;
      return prof;
    });
  }

  function saveSchoolProfile(profile) {
    return getDb().then(function (db) {
      var payload = Object.assign({}, profile, { id: 'SEKOLAH-UTAMA' });
      var tx = db.transaction([STORES.PROFIL], 'readwrite');
      tx.objectStore(STORES.PROFIL).put(payload);
      return txDone(tx).then(function () {
        invalidateCache('profile');
        memCache.profile = payload;
        return payload;
      });
    });
  }

  // --- MASTER 753 SISWA ---
  function loadAllStudentsCached() {
    if (memCache.studentsAll) return Promise.resolve(memCache.studentsAll);
    return getAllFromStore(STORES.SISWA).then(function (rows) {
      rows.sort(function (a, b) {
        var ca = normalizeClassName(a.kelas);
        var cb = normalizeClassName(b.kelas);
        if (ca !== cb) return ca.localeCompare(cb);
        return String(a.nama).localeCompare(String(b.nama));
      });
      memCache.studentsAll = rows;
      return rows;
    });
  }

  function normalizeClassName(cls) {
    var s = String(cls || '').trim().toUpperCase().replace(/[\s\-]+/g, '');
    s = s.replace(/^VIII/, '8').replace(/^VII/, '7').replace(/^IX/, '9');
    return s;
  }

  function sortClassList(classes) {
    return (classes || []).slice().sort(function (a, b) {
      return normalizeClassName(a).localeCompare(normalizeClassName(b));
    });
  }

  function getStudentsPage(opts) {
    var cfg = opts || {};
    var page = Math.max(1, parseInt(cfg.page, 10) || 1);
    var limit = Math.max(1, parseInt(cfg.limit, 10) || 25);
    var kelasFilter = String(cfg.kelas || 'SEMUA').trim();
    var search = String(cfg.search || '').trim().toLowerCase();

    return loadAllStudentsCached().then(function (all) {
      var classMap = {};
      var lCount = 0;
      var pCount = 0;
      var filtered = [];

      for (var i = 0; i < all.length; i++) {
        var s = all[i];
        if (s.kelas) classMap[s.kelas] = true;
        if (s.jenisKelamin === 'L') lCount++;
        else if (s.jenisKelamin === 'P') pCount++;

        if (kelasFilter && kelasFilter !== 'SEMUA') {
          if (normalizeClassName(s.kelas) !== normalizeClassName(kelasFilter)) continue;
        }
        if (search) {
          var hay = (s.nis + ' ' + s.nisn + ' ' + s.nama + ' ' + s.kelas).toLowerCase();
          if (hay.indexOf(search) === -1) continue;
        }
        filtered.push(s);
      }

      var classes = sortClassList(Object.keys(classMap));
      var total = filtered.length;
      var totalPages = Math.max(1, Math.ceil(total / limit));
      if (page > totalPages) page = totalPages;
      var start = (page - 1) * limit;
      var items = filtered.slice(start, start + limit);

      return {
        items: items,
        total: total,
        totalAll: all.length,
        lCount: lCount,
        pCount: pCount,
        classes: classes,
        page: page,
        limit: limit,
        totalPages: totalPages
      };
    });
  }

  function findStudentByIdx(idx) {
    var target = parseInt(idx, 10);
    if (!target || target <= 0) return Promise.resolve(null);
    return loadAllStudentsCached().then(function (all) {
      for (var i = 0; i < all.length; i++) {
        if (Number(all[i].idx) === target) return all[i];
      }
      return null;
    });
  }

  function findStudentByNis(nis) {
    var target = String(nis || '').trim();
    if (!target) return Promise.resolve(null);
    return loadAllStudentsCached().then(function (all) {
      for (var i = 0; i < all.length; i++) {
        if (String(all[i].nis).trim() === target) return all[i];
      }
      return null;
    });
  }

  function saveStudent(student) {
    return loadAllStudentsCached().then(function (all) {
      var nis = String(student.nis || '').trim();
      if (!nis) throw new Error('NIS wajib diisi.');
      var maxIdx = 0;
      var existingIdx = null;
      for (var i = 0; i < all.length; i++) {
        var n = Number(all[i].idx) || 0;
        if (n > maxIdx) maxIdx = n;
        if (String(all[i].nis) === nis) existingIdx = all[i].idx;
      }
      var rec = {
        idx: existingIdx || Number(student.idx) || (maxIdx + 1),
        nis: nis,
        nisn: String(student.nisn || '').trim(),
        nama: String(student.nama || '').trim().toUpperCase(),
        kelas: String(student.kelas || '').trim().toUpperCase(),
        jenisKelamin: String(student.jenisKelamin || 'L').trim().toUpperCase() === 'P' ? 'P' : 'L',
        noHpWali: String(student.noHpWali || '').trim(),
        statusAktif: student.statusAktif !== false
      };
      return getDb().then(function (db) {
        var tx = db.transaction([STORES.SISWA], 'readwrite');
        tx.objectStore(STORES.SISWA).put(rec);
        return txDone(tx).then(function () {
          invalidateCache('students');
          return rec;
        });
      });
    });
  }

  function deleteStudent(nis) {
    return getDb().then(function (db) {
      var tx = db.transaction([STORES.SISWA], 'readwrite');
      tx.objectStore(STORES.SISWA).delete(String(nis));
      return txDone(tx).then(function () {
        invalidateCache('students');
      });
    });
  }

  function importStudentsRows(rows, replaceExisting) {
    return loadAllStudentsCached().then(function (existing) {
      var maxIdx = 0;
      var idxByNis = {};
      for (var i = 0; i < existing.length; i++) {
        var v = Number(existing[i].idx) || 0;
        if (v > maxIdx) maxIdx = v;
        idxByNis[String(existing[i].nis)] = v;
      }

      return getDb().then(function (db) {
        var tx = db.transaction([STORES.SISWA], 'readwrite');
        var store = tx.objectStore(STORES.SISWA);
        if (replaceExisting) {
          store.clear();
          maxIdx = 0;
          idxByNis = {};
        }
        var imported = 0;
        for (var j = 0; j < rows.length; j++) {
          var r = rows[j];
          var nis = String(r.nis || '').trim();
          var nama = String(r.nama || '').trim();
          if (!nis || !nama) continue;
          var assignedIdx = idxByNis[nis];
          if (!assignedIdx) {
            maxIdx++;
            assignedIdx = maxIdx;
            idxByNis[nis] = assignedIdx;
          }
          store.put({
            idx: assignedIdx,
            nis: nis,
            nisn: String(r.nisn || '').trim(),
            nama: nama.toUpperCase(),
            kelas: String(r.kelas || '').trim().toUpperCase(),
            jenisKelamin: String(r.jenisKelamin || 'L').trim().toUpperCase() === 'P' ? 'P' : 'L',
            noHpWali: String(r.noHpWali || '').trim(),
            statusAktif: true
          });
          imported++;
        }
        return txDone(tx).then(function () {
          invalidateCache('students');
          return imported;
        });
      });
    });
  }

  // --- SESI UJIAN & KUNCI PAKET ---
  function getExamsList() {
    if (memCache.examsAll) return Promise.resolve(memCache.examsAll);
    return getAllFromStore(STORES.UJIAN).then(function (rows) {
      rows.sort(function (a, b) {
        return String(b.dibuatPada || '').localeCompare(String(a.dibuatPada || ''));
      });
      memCache.examsAll = rows;
      return rows;
    });
  }

  function previewNextExamId() {
    return getDb().then(function (db) {
      var tx = db.transaction([STORES.UJIAN], 'readonly');
      return reqToPromise(tx.objectStore(STORES.UJIAN).getAllKeys()).then(function (keys) {
        return computeNextSeqId(keys || [], 'UJN-' + formatYearMonth() + '-');
      });
    });
  }

  function saveExamWithKeys(examPayload, keysByPaket) {
    return getDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([STORES.UJIAN, STORES.KUNCI], 'readwrite');
        var savedRec = null;
        tx.oncomplete = function () {
          invalidateCache('exams');
          if (savedRec) invalidateCache('keys', savedRec.idUjian);
          resolve(savedRec);
        };
        tx.onerror = function () { reject(tx.error || new Error('Gagal menyimpan ujian.')); };
        tx.onabort = function () { reject(tx.error || new Error('Penyimpanan ujian dibatalkan.')); };

        var uStore = tx.objectStore(STORES.UJIAN);
        var kStore = tx.objectStore(STORES.KUNCI);
        var reqKeys = uStore.getAllKeys();
        reqKeys.onsuccess = function () {
          var existingKeys = reqKeys.result || [];
          var isUpdate = Boolean(examPayload.idUjian && existingKeys.indexOf(examPayload.idUjian) !== -1);
          var idUjian = isUpdate
            ? examPayload.idUjian
            : computeNextSeqId(existingKeys, 'UJN-' + formatYearMonth() + '-');

          savedRec = {
            idUjian: idUjian,
            judulUjian: String(examPayload.judulUjian || 'Ujian Sekolah').trim(),
            mapel: String(examPayload.mapel || 'Umum').trim(),
            guruPengampu: String(examPayload.guruPengampu || '').trim(),
            tingkatSasaran: String(examPayload.tingkatSasaran || 'SEMUA').trim(),
            jumlahSoal: Math.min(100, Math.max(5, parseInt(examPayload.jumlahSoal, 10) || 40)),
            jumlahOpsi: parseInt(examPayload.jumlahOpsi, 10) === 5 ? 5 : 4,
            jumlahPaket: Math.min(4, Math.max(1, parseInt(examPayload.jumlahPaket, 10) || 1)),
            pgKompleksMulai: Math.max(0, parseInt(examPayload.pgKompleksMulai, 10) || 0),
            sections: Array.isArray(examPayload.sections) ? examPayload.sections : [],
            questionMeta: Array.isArray(examPayload.questionMeta) ? examPayload.questionMeta : [],
            sourcePhotoSummary: String(examPayload.sourcePhotoSummary || ''),
            topikSoal: Array.isArray(examPayload.topikSoal) ? examPayload.topikSoal : [],
            katrol: examPayload.katrol || {
              enabled: false,
              method: 'linear_minmax',
              targetMin: 68,
              targetMax: 100,
              fixedDelta: 10,
              curveExponent: 0.65,
              kkmFloorRatio: 0.75,
              rounding: 'round'
            },
            kktp: Math.min(100, Math.max(0, Number(examPayload.kktp) || 75)),
            bobotBenar: Number(examPayload.bobotBenar) > 0 ? Number(examPayload.bobotBenar) : 1,
            bobotSalah: Number(examPayload.bobotSalah) || 0,
            bobotKosong: Number(examPayload.bobotKosong) || 0,
            dibuatPada: examPayload.dibuatPada || new Date().toISOString()
          };

          uStore.put(savedRec);

          var paketLetters = ['A', 'B', 'C', 'D'];
          var metaArr = savedRec.questionMeta;
          for (var p = 0; p < savedRec.jumlahPaket; p++) {
            var kode = paketLetters[p];
            var arr = (keysByPaket && keysByPaket[kode]) || [];
            var cleanKey = [];
            for (var q = 0; q < savedRec.jumlahSoal; q++) {
              var qm = metaArr[q];
              var isTextType = qm && (qm.questionType === 'short_answer' || qm.questionType === 'essay');
              if (isTextType) {
                cleanKey.push(String(arr[q] !== undefined ? arr[q] : (qm.textAnswer || '')).trim());
              } else {
                cleanKey.push(String(arr[q] || 'A').trim().toUpperCase());
              }
            }
            kStore.put({
              idKunci: idUjian + '-' + kode,
              idUjian: idUjian,
              kodePaket: kode,
              daftarKunci: cleanKey
            });
          }
        };
      });
    });
  }

  function deleteExamCascade(idUjian) {
    return getDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([STORES.UJIAN, STORES.KUNCI, STORES.SCAN], 'readwrite');
        tx.oncomplete = function () {
          invalidateCache('exams');
          invalidateCache('keys', idUjian);
          invalidateCache('scans', idUjian);
          resolve();
        };
        tx.onerror = function () { reject(tx.error || new Error('Gagal menghapus ujian.')); };
        tx.onabort = function () { reject(tx.error || new Error('Penghapusan ujian dibatalkan.')); };

        var uStore = tx.objectStore(STORES.UJIAN);
        var kStore = tx.objectStore(STORES.KUNCI);
        var rStore = tx.objectStore(STORES.SCAN);
        uStore.delete(idUjian);

        var reqK = kStore.index('idUjian').getAllKeys(idUjian);
        reqK.onsuccess = function () {
          var kKeys = reqK.result || [];
          for (var i = 0; i < kKeys.length; i++) kStore.delete(kKeys[i]);
        };
        var reqR = rStore.index('idUjian').getAllKeys(idUjian);
        reqR.onsuccess = function () {
          var rKeys = reqR.result || [];
          for (var j = 0; j < rKeys.length; j++) rStore.delete(rKeys[j]);
        };
      });
    });
  }

  function getExamKeys(idUjian) {
    if (!idUjian) return Promise.resolve([]);
    if (memCache.keysByExam[idUjian]) return Promise.resolve(memCache.keysByExam[idUjian]);
    return getDb().then(function (db) {
      var tx = db.transaction([STORES.KUNCI], 'readonly');
      return reqToPromise(tx.objectStore(STORES.KUNCI).index('idUjian').getAll(idUjian)).then(function (rows) {
        rows.sort(function (a, b) { return String(a.kodePaket).localeCompare(String(b.kodePaket)); });
        memCache.keysByExam[idUjian] = rows;
        return rows;
      });
    });
  }

  // --- HASIL SCAN LJK ---
  function loadScansByExamCached(idUjian) {
    if (!idUjian) return Promise.resolve([]);
    if (memCache.scansByExam[idUjian]) return Promise.resolve(memCache.scansByExam[idUjian]);
    return getDb().then(function (db) {
      var tx = db.transaction([STORES.SCAN], 'readonly');
      return reqToPromise(tx.objectStore(STORES.SCAN).index('idUjian').getAll(idUjian)).then(function (rows) {
        rows.sort(function (a, b) {
          return String(b.waktuScan || '').localeCompare(String(a.waktuScan || ''));
        });
        memCache.scansByExam[idUjian] = rows;
        return rows;
      });
    });
  }

  function findExistingScanForStudent(idUjian, nis) {
    return loadScansByExamCached(idUjian).then(function (rows) {
      var target = String(nis || '').trim();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].nis).trim() === target) return rows[i];
      }
      return null;
    });
  }

  function saveScanResult(scanPayload, replaceExistingId) {
    return getDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([STORES.SCAN], 'readwrite');
        var savedRec = null;
        tx.oncomplete = function () {
          if (savedRec) invalidateCache('scans', savedRec.idUjian);
          resolve(savedRec);
        };
        tx.onerror = function () { reject(tx.error || new Error('Gagal menyimpan hasil scan.')); };
        tx.onabort = function () { reject(tx.error || new Error('Penyimpanan hasil scan dibatalkan.')); };

        var store = tx.objectStore(STORES.SCAN);
        var reqKeys = store.getAllKeys();
        reqKeys.onsuccess = function () {
          var keys = reqKeys.result || [];
          var idScan = replaceExistingId || scanPayload.idScan;
          if (!idScan) {
            idScan = computeNextSeqId(keys, 'SCN-' + formatYearMonthDay() + '-');
          }
          savedRec = Object.assign({}, scanPayload, {
            idScan: idScan,
            waktuScan: scanPayload.waktuScan || new Date().toISOString()
          });
          store.put(savedRec);
        };
      });
    });
  }

  function deleteScanResult(idScan, idUjian) {
    return getDb().then(function (db) {
      var tx = db.transaction([STORES.SCAN], 'readwrite');
      tx.objectStore(STORES.SCAN).delete(idScan);
      return txDone(tx).then(function () {
        invalidateCache('scans', idUjian);
      });
    });
  }

  function getScanResultsPage(opts) {
    var cfg = opts || {};
    var idUjian = cfg.idUjian;
    var page = Math.max(1, parseInt(cfg.page, 10) || 1);
    var limit = Math.max(1, parseInt(cfg.limit, 10) || 25);
    var kelasFilter = String(cfg.kelas || 'SEMUA').trim();
    var statusFilter = String(cfg.status || 'SEMUA').trim();
    var paketFilter = String(cfg.paket || 'SEMUA').trim();
    var search = String(cfg.search || '').trim().toLowerCase();

    return loadScansByExamCached(idUjian).then(function (all) {
      var filtered = [];
      var classSet = {};
      var tuntasCount = 0;
      var sumNilai = 0;

      for (var i = 0; i < all.length; i++) {
        var r = all[i];
        if (r.kelas) classSet[r.kelas] = true;
        if (r.tuntas) tuntasCount++;
        sumNilai += Number(r.nilaiAkhir) || 0;

        if (kelasFilter !== 'SEMUA' && normalizeClassName(r.kelas) !== normalizeClassName(kelasFilter)) continue;
        if (paketFilter !== 'SEMUA' && String(r.kodePaket) !== paketFilter) continue;
        if (statusFilter === 'TUNTAS' && !r.tuntas) continue;
        if (statusFilter === 'REMEDIAL' && r.tuntas) continue;
        if (search) {
          var hay = (r.nis + ' ' + r.namaSiswa + ' ' + r.kelas + ' ' + r.idScan).toLowerCase();
          if (hay.indexOf(search) === -1) continue;
        }
        filtered.push(r);
      }

      filtered.sort(function (a, b) {
        if (b.nilaiAkhir !== a.nilaiAkhir) return b.nilaiAkhir - a.nilaiAkhir;
        return String(a.namaSiswa).localeCompare(String(b.namaSiswa));
      });

      var total = filtered.length;
      var totalPages = Math.max(1, Math.ceil(total / limit));
      if (page > totalPages) page = totalPages;
      var start = (page - 1) * limit;

      return {
        items: filtered.slice(start, start + limit),
        allFiltered: filtered,
        total: total,
        totalAll: all.length,
        tuntasCount: tuntasCount,
        remedialCount: all.length - tuntasCount,
        meanNilai: all.length > 0 ? Math.round((sumNilai / all.length) * 100) / 100 : 0,
        classes: sortClassList(Object.keys(classSet)),
        page: page,
        limit: limit,
        totalPages: totalPages
      };
    });
  }

  // --- BACKUP & RESTORE ---
  function exportFullBackup() {
    return Promise.all([
      getSchoolProfile(),
      loadAllStudentsCached(),
      getExamsList(),
      getAllFromStore(STORES.KUNCI),
      getAllFromStore(STORES.SCAN)
    ]).then(function (parts) {
      var safeProf = Object.assign({}, parts[0]);
      delete safeProf.geminiApiKey;
      return {
        app: 'KoreksiLJK Pro',
        version: '1.0.2',
        exportedAt: new Date().toISOString(),
        data: {
          ProfilSekolah: [safeProf],
          MasterSiswa: parts[1],
          SesiUjian: parts[2],
          KunciPaket: parts[3],
          HasilScanLJK: parts[4]
        }
      };
    });
  }

  function restoreFullBackup(payload) {
    if (!payload || !payload.data || !Array.isArray(payload.data.MasterSiswa)) {
      return Promise.reject(new Error('Format file backup JSON tidak valid.'));
    }
    var d = payload.data;
    return getDb().then(function (db) {
      var storeNames = [STORES.PROFIL, STORES.SISWA, STORES.UJIAN, STORES.KUNCI, STORES.SCAN];
      var tx = db.transaction(storeNames, 'readwrite');
      for (var s = 0; s < storeNames.length; s++) {
        var name = storeNames[s];
        var st = tx.objectStore(name);
        st.clear();
        var rows = d[name] || [];
        for (var i = 0; i < rows.length; i++) {
          st.put(rows[i]);
        }
      }
      return txDone(tx).then(function () {
        invalidateCache('all');
      });
    });
  }

  global.KoreksiDB = {
    STORES: STORES,
    normalizeClassName: normalizeClassName,
    sortClassList: sortClassList,
    initDatabase: initDatabase,
    invalidateCache: invalidateCache,
    getSchoolProfile: getSchoolProfile,
    saveSchoolProfile: saveSchoolProfile,
    getStudentsPage: getStudentsPage,
    loadAllStudentsCached: loadAllStudentsCached,
    findStudentByIdx: findStudentByIdx,
    findStudentByNis: findStudentByNis,
    saveStudent: saveStudent,
    deleteStudent: deleteStudent,
    importStudentsRows: importStudentsRows,
    getExamsList: getExamsList,
    previewNextExamId: previewNextExamId,
    saveExamWithKeys: saveExamWithKeys,
    deleteExamCascade: deleteExamCascade,
    getExamKeys: getExamKeys,
    loadScansByExamCached: loadScansByExamCached,
    findExistingScanForStudent: findExistingScanForStudent,
    saveScanResult: saveScanResult,
    deleteScanResult: deleteScanResult,
    getScanResultsPage: getScanResultsPage,
    exportFullBackup: exportFullBackup,
    restoreFullBackup: restoreFullBackup
  };
})(window);
