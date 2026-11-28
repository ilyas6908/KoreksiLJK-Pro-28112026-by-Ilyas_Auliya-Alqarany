/**
 * KoreksiLJK Pro - Pengendali Utama UI Mobile-First & Alur Aplikasi
 * Zero Nested Template Literals, Zero Dummy Data, In-Memory Cache.
 */
(function (global) {
  'use strict';

  var db = global.KoreksiDB;
  var omr = global.KoreksiOMR;
  var psy = global.KoreksiPsikometri;
  var gen = global.KoreksiLJKGen;
  var exp = global.KoreksiExport;

  var state = {
    view: 'dashboard',
    profile: null,
    exams: [],
    activeExamId: null,
    activeKeys: [],
    activeScans: [],
    activeAnalysis: null,
    studentsPage: { items: [], total: 0, totalAll: 753, lCount: 0, pCount: 0, classes: [], page: 1, totalPages: 1 },
    studentFilter: { kelas: 'SEMUA', search: '', page: 1, limit: 25 },
    nilaiFilter: { kelas: 'SEMUA', status: 'SEMUA', paket: 'SEMUA', search: '', page: 1, limit: 25 },
    analisisFilter: { paket: 'ALL', kelas: 'SEMUA' },
    cameraStream: null,
    cameraTorchOn: false,
    batchMode: false,
    pendingScan: null,
    manualCornerMode: false,
    manualCorners: null,
    deferredInstallPrompt: null,
    editingExamId: null,
    examFormOpen: true,
    editingExamKeys: { A: [], B: [], C: [], D: [] },
    activeKeyTab: 'A',
    isScanningKeyFromCamera: false,
    keyScanExamConfig: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    return exp.escHtml(v);
  }

  function showToast(msg, type) {
    var box = $('toastBox');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () {
      el.classList.add('toast-hide');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 280);
    }, 3200);
  }

  function playScanBeep(ok) {
    try {
      if (navigator.vibrate) navigator.vibrate(ok ? 65 : [60, 50, 60]);
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = ok ? 980 : 380;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(function () {
        osc.stop();
        ctx.close();
      }, 130);
    } catch (e) { /* Abaikan bila browser menolak audio */ }
  }

  function getActiveExam() {
    for (var i = 0; i < state.exams.length; i++) {
      if (state.exams[i].idUjian === state.activeExamId) return state.exams[i];
    }
    return state.exams[0] || null;
  }

  function refreshActiveExamData() {
    var exam = getActiveExam();
    if (!exam) {
      state.activeKeys = [];
      state.activeScans = [];
      state.activeAnalysis = null;
      return Promise.resolve();
    }
    state.activeExamId = exam.idUjian;
    try { localStorage.setItem('kljk_active_exam', exam.idUjian); } catch (e) {}

    return Promise.all([
      db.getExamKeys(exam.idUjian),
      db.loadScansByExamCached(exam.idUjian)
    ]).then(function (res) {
      state.activeKeys = res[0] || [];
      state.activeScans = res[1] || [];
      state.activeAnalysis = psy.analyzeExam(exam, state.activeKeys, state.activeScans, state.analisisFilter);
    });
  }

  function loadInitialData() {
    return db.initDatabase().then(function () {
      return Promise.all([
        db.getSchoolProfile(),
        db.getExamsList(),
        db.getStudentsPage(state.studentFilter)
      ]);
    }).then(function (res) {
      state.profile = res[0];
      state.exams = res[1] || [];
      state.studentsPage = res[2];
      var savedId = '';
      try { savedId = localStorage.getItem('kljk_active_exam') || ''; } catch (e) {}
      if (savedId) state.activeExamId = savedId;
      if (!getActiveExam() && state.exams.length > 0) {
        state.activeExamId = state.exams[0].idUjian;
      }
      return refreshActiveExamData();
    });
  }

  // --- NAVIGASI ---
  function switchView(viewName) {
    if (state.view === 'scan' && viewName !== 'scan') {
      stopCamera();
    }
    state.view = viewName;
    closeMoreDrawer();

    var sections = document.querySelectorAll('.app-view');
    for (var i = 0; i < sections.length; i++) {
      sections[i].classList.toggle('active', sections[i].getAttribute('data-view') === viewName);
    }

    var navBtns = document.querySelectorAll('[data-nav]');
    for (var j = 0; j < navBtns.length; j++) {
      navBtns[j].classList.toggle('active', navBtns[j].getAttribute('data-nav') === viewName);
    }

    var steps = document.querySelectorAll('.flow-step');
    for (var st = 0; st < steps.length; st++) {
      steps[st].classList.toggle('active', steps[st].getAttribute('data-nav') === viewName);
    }

    var moreTrigger = $('btnMoreDrawer');
    if (moreTrigger) {
      var secondary = ['ujian', 'cetak', 'siswa', 'pengaturan'];
      moreTrigger.classList.toggle('active', secondary.indexOf(viewName) !== -1);
    }

    renderCurrentView();
  }

  function openMoreDrawer() {
    var d = $('moreDrawer');
    if (d) d.classList.add('open');
  }

  function closeMoreDrawer() {
    var d = $('moreDrawer');
    if (d) d.classList.remove('open');
  }

  function renderCurrentView() {
    populateExamSelectors();
    if (state.view === 'dashboard') renderDashboard();
    else if (state.view === 'scan') renderScanView();
    else if (state.view === 'nilai') renderNilaiView();
    else if (state.view === 'analisis') renderAnalisisView();
    else if (state.view === 'ujian') renderUjianView();
    else if (state.view === 'cetak') renderCetakView();
    else if (state.view === 'siswa') renderSiswaView();
    else if (state.view === 'pengaturan') renderPengaturanView();
  }

  function populateExamSelectors() {
    var selects = document.querySelectorAll('.exam-selector-sync');
    for (var s = 0; s < selects.length; s++) {
      var sel = selects[s];
      var html = [];
      if (state.exams.length === 0) {
        html.push('<option value="">-- Belum Ada Sesi Ujian --</option>');
      } else {
        for (var i = 0; i < state.exams.length; i++) {
          var ex = state.exams[i];
          var selected = ex.idUjian === state.activeExamId ? ' selected' : '';
          html.push('<option value="' + esc(ex.idUjian) + '"' + selected + '>' + esc(ex.judulUjian) + ' (' + esc(ex.mapel) + ' - ' + ex.jumlahSoal + ' Soal)</option>');
        }
      }
      sel.innerHTML = html.join('');
    }
  }

  // --- VIEW 1: BERANDA ---
  function renderDashboard() {
    var exam = getActiveExam();
    var sum = (state.activeAnalysis && state.activeAnalysis.summary) || { totalPeserta: 0, mean: 0, passRate: 0, kr20: null };

    $('dashTotalSiswa').textContent = String(state.studentsPage.totalAll || 753);
    $('dashTotalKelas').textContent = String((state.studentsPage.classes && state.studentsPage.classes.length) || 24) + ' Rombel';
    $('dashTotalUjian').textContent = String(state.exams.length);
    $('dashTotalScan').textContent = String(sum.totalPeserta || 0);
    $('dashMean').textContent = exam ? String(sum.mean || 0) : '-';
    $('dashKetuntasan').textContent = exam && sum.totalPeserta > 0 ? (sum.passRate + '%') : '-';

    var banner = $('dashActiveExamInfo');
    if (exam) {
      banner.innerHTML =
        '<div class="active-exam-meta">' +
          '<span class="badge badge-blue">' + esc(exam.idUjian) + '</span>' +
          '<strong>' + esc(exam.judulUjian) + '</strong>' +
          '<span>' + esc(exam.mapel) + ' &middot; ' + exam.jumlahSoal + ' Soal (' + exam.jumlahOpsi + ' Opsi) &middot; ' + exam.jumlahPaket + ' Paket &middot; KKTP ' + exam.kktp + '</span>' +
        '</div>';
    } else {
      banner.innerHTML =
        '<div class="empty-inline">' +
          'Belum ada Sesi Ujian. Buat ujian & kunci jawaban pertama Anda untuk mulai memindai LJK.' +
        '</div>';
    }

    // Ringkasan 5 scan terakhir
    var recentBox = $('dashRecentScans');
    var recent = state.activeScans.slice(0, 5);
    if (recent.length === 0) {
      recentBox.innerHTML = '<div class="empty-state-box">Belum ada lembar LJK yang terscan untuk ujian aktif.</div>';
    } else {
      var rows = [];
      for (var i = 0; i < recent.length; i++) {
        var r = recent[i];
        rows.push(
          '<div class="recent-item">' +
            '<div class="recent-main">' +
              '<strong>' + esc(r.namaSiswa) + '</strong>' +
              '<span>NIS ' + esc(r.nis) + ' &middot; ' + esc(r.kelas) + ' &middot; Paket ' + esc(r.kodePaket) + '</span>' +
            '</div>' +
            '<div class="recent-score">' +
              '<span class="score-num">' + r.nilaiAkhir + '</span>' +
              '<span class="badge ' + (r.tuntas ? 'badge-green' : 'badge-red') + '">' + (r.tuntas ? 'Tuntas' : 'Remedial') + '</span>' +
            '</div>' +
          '</div>'
        );
      }
      recentBox.innerHTML = rows.join('');
    }
  }

  // --- VIEW 2: SCANNER KAMERA LJK ---
  function renderScanView() {
    var exam = getActiveExam();
    var alertBox = $('scanNoExamWarning');
    var controlsBox = $('scanWorkspace');
    if (!exam) {
      alertBox.style.display = 'block';
      controlsBox.style.display = 'none';
      return;
    }
    alertBox.style.display = 'none';
    controlsBox.style.display = 'block';

    // Isi opsi paket override
    var pkgSel = $('scanPaketOverride');
    if (pkgSel) {
      var opts = ['<option value="AUTO">Deteksi Otomatis dari LJK</option>'];
      var letters = ['A', 'B', 'C', 'D'];
      for (var p = 0; p < exam.jumlahPaket; p++) {
        opts.push('<option value="' + letters[p] + '">Paket ' + letters[p] + '</option>');
      }
      pkgSel.innerHTML = opts.join('');
    }

    // Isi daftar siswa untuk Simulasi & Koreksi Identitas
    populateStudentSimDropdown();
    renderPendingScanPanel();
  }

  function populateStudentSimDropdown() {
    db.loadAllStudentsCached().then(function (all) {
      var simSel = $('simStudentSelect');
      var opts = [];
      for (var i = 0; i < all.length; i++) {
        var s = all[i];
        opts.push('<option value="' + esc(s.nis) + '">' + esc(s.kelas) + ' — ' + esc(s.nama) + ' (' + esc(s.nis) + ')</option>');
      }
      if (simSel) simSel.innerHTML = opts.join('');

      var clsSel = $('reviewClassFilter');
      if (clsSel) {
        var curCls = clsSel.value || 'SEMUA';
        var classes = state.studentsPage.classes || [];
        var cOpts = ['<option value="SEMUA">Semua Kelas (753)</option>'];
        for (var c = 0; c < classes.length; c++) {
          cOpts.push('<option value="' + esc(classes[c]) + '"' + (curCls === classes[c] ? ' selected' : '') + '>' + esc(classes[c]) + '</option>');
        }
        clsSel.innerHTML = cOpts.join('');
      }
      filterReviewStudentSelect(all);
    });
  }

  function filterReviewStudentSelect(allStudents) {
    var manualSel = $('reviewStudentSelect');
    if (!manualSel) return;
    var clsFilter = $('reviewClassFilter') ? $('reviewClassFilter').value : 'SEMUA';
    var opts = ['<option value="">-- Pilih Siswa --</option>'];
    for (var i = 0; i < allStudents.length; i++) {
      var s = allStudents[i];
      if (clsFilter && clsFilter !== 'SEMUA' && db.normalizeClassName(s.kelas) !== db.normalizeClassName(clsFilter)) continue;
      opts.push('<option value="' + esc(s.nis) + '">' + esc(s.kelas) + ' — ' + esc(s.nama) + ' (' + esc(s.nis) + ')</option>');
    }
    manualSel.innerHTML = opts.join('');
    if (state.pendingScan && state.pendingScan.matchedStudent) {
      manualSel.value = state.pendingScan.matchedStudent.nis;
    }
  }

  function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Kamera langsung tidak tersedia di browser/WebView ini. Gunakan tombol Ambil Foto / Galeri.', 'warn');
      return;
    }
    stopCamera();
    var permPromise = global.KoreksiAndroid
      ? global.KoreksiAndroid.ensureCameraPermission()
      : Promise.resolve({ granted: true });

    permPromise.then(function (perm) {
      if (!perm.granted) {
        throw new Error('Izin kamera Android ditolak. Buka Setelan Aplikasi atau gunakan Ambil Foto / Galeri.');
      }
      var constraints = {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 }
        },
        audio: false
      };
      return navigator.mediaDevices.getUserMedia(constraints);
    }).then(function (stream) {
      state.cameraStream = stream;
      var vid = $('cameraVideo');
      vid.srcObject = stream;
      vid.play();
      $('cameraPlaceholder').style.display = 'none';
      $('cameraVideoWrap').style.display = 'block';
      $('btnStartCamera').style.display = 'none';
      $('btnStopCamera').style.display = 'inline-flex';
      $('btnSnapCamera').disabled = false;
      checkTorchSupport();
    }).catch(function (err) {
      showToast('Kamera tidak dapat dibuka: ' + err.message + '. Gunakan tombol Ambil Foto / Galeri.', 'warn');
    });
  }

  function stopCamera() {
    if (state.cameraStream) {
      var tracks = state.cameraStream.getTracks();
      for (var i = 0; i < tracks.length; i++) tracks[i].stop();
      state.cameraStream = null;
    }
    state.cameraTorchOn = false;
    var vid = $('cameraVideo');
    if (vid) vid.srcObject = null;
    if ($('cameraVideoWrap')) $('cameraVideoWrap').style.display = 'none';
    if ($('cameraPlaceholder')) $('cameraPlaceholder').style.display = 'flex';
    if ($('btnStartCamera')) $('btnStartCamera').style.display = 'inline-flex';
    if ($('btnStopCamera')) $('btnStopCamera').style.display = 'none';
    if ($('btnSnapCamera')) $('btnSnapCamera').disabled = true;
    if ($('btnTorchToggle')) $('btnTorchToggle').style.display = 'none';
  }

  function checkTorchSupport() {
    var btn = $('btnTorchToggle');
    if (!btn || !state.cameraStream) return;
    var track = state.cameraStream.getVideoTracks()[0];
    if (track && track.getCapabilities) {
      var caps = track.getCapabilities();
      btn.style.display = caps && caps.torch ? 'inline-flex' : 'none';
    }
  }

  function toggleTorch() {
    if (!state.cameraStream) return;
    var track = state.cameraStream.getVideoTracks()[0];
    if (!track || !track.applyConstraints) return;
    state.cameraTorchOn = !state.cameraTorchOn;
    track.applyConstraints({ advanced: [{ torch: state.cameraTorchOn }] }).catch(function () {
      state.cameraTorchOn = false;
    });
  }

  function captureFromVideo() {
    var vid = $('cameraVideo');
    if (!vid || !vid.videoWidth) {
      showToast('Kamera belum siap.', 'warn');
      return;
    }
    runOmrOnSource(vid, null);
  }

  function handleNativePhotoFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        runOmrOnSource(img, null);
      };
      img.onerror = function () {
        showToast('File gambar tidak dapat dibaca.', 'error');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function runRealSimulation() {
    var exam = getActiveExam();
    if (!exam) return;
    var simNis = $('simStudentSelect').value;
    db.findStudentByNis(simNis).then(function (stu) {
      var targetStudent = stu || state.studentsPage.items[0];
      var keyRec = state.activeKeys[0];
      var keyArr = (keyRec && keyRec.daftarKunci) || [];
      var letters = omr.LETTERS.slice(0, exam.jumlahOpsi);
      var simAnswers = [];
      for (var q = 0; q < exam.jumlahSoal; q++) {
        // 82% mengikuti kunci agar terlihat realistis untuk siswa target
        if (Math.random() < 0.82 && keyArr[q]) simAnswers.push(keyArr[q]);
        else simAnswers.push(letters[Math.floor(Math.random() * letters.length)]);
      }
      var paket = (keyRec && keyRec.kodePaket) || 'A';
      var simCanvas = gen.renderSimulatedScanCanvas(exam, targetStudent, paket, simAnswers, 2.2);
      runOmrOnSource(simCanvas, null);
    });
  }

  function findKeyForPaket(kodePaket) {
    for (var i = 0; i < state.activeKeys.length; i++) {
      if (state.activeKeys[i].kodePaket === kodePaket) return state.activeKeys[i].daftarKunci;
    }
    return state.activeKeys[0] ? state.activeKeys[0].daftarKunci : [];
  }

  function runOmrOnSource(sourceEl, manualCorners) {
    var exam = state.isScanningKeyFromCamera && state.keyScanExamConfig ? state.keyScanExamConfig : getActiveExam();
    if (!exam) return;
    try {
      var omrRes = omr.analyzeLjkSource(sourceEl, exam, manualCorners);

      if (state.isScanningKeyFromCamera) {
        state.isScanningKeyFromCamera = false;
        state.keyScanExamConfig = null;
        var activeTab = state.activeKeyTab || 'A';
        var newKeys = [];
        for (var q = 0; q < exam.jumlahSoal; q++) {
          var ans = omrRes.answers[q];
          newKeys.push((ans && ans !== '?') ? ans : 'A');
        }
        state.editingExamKeys[activeTab] = newKeys;
        state.examFormOpen = true;
        playScanBeep(true);
        showToast('Kunci jawaban Paket ' + activeTab + ' berhasil dipindai dari LJK!', 'success');
        switchView('ujian');
        return;
      }

      var overridePkg = $('scanPaketOverride') ? $('scanPaketOverride').value : 'AUTO';
      var kodePaket = overridePkg !== 'AUTO' ? overridePkg : (omrRes.kodePaket || 'A');
      if (['A', 'B', 'C', 'D'].indexOf(kodePaket) === -1) kodePaket = 'A';

      var lookupPromise = omrRes.studentIdx > 0
        ? db.findStudentByIdx(omrRes.studentIdx)
        : (omrRes.nisBubble ? db.findStudentByNis(omrRes.nisBubble) : Promise.resolve(null));

      lookupPromise.then(function (matchedStudent) {
        var keyArr = findKeyForPaket(kodePaket);
        var graded = psy.gradeSubmission(omrRes.answers, keyArr, exam);

        state.pendingScan = {
          omrRes: omrRes,
          matchedStudent: matchedStudent,
          kodePaket: kodePaket,
          answers: omrRes.answers.slice(),
          graded: graded,
          hadManualTouch: false
        };
        state.manualCorners = omrRes.corners;
        state.manualCornerMode = false;

        var cleanAuto = Boolean(omrRes.fiducialsFound && matchedStudent && omrRes.ambiguousNumbers.length === 0);
        playScanBeep(cleanAuto);

        if (state.batchMode && cleanAuto) {
          savePendingScan(true);
        } else {
          renderPendingScanPanel();
          if (!omrRes.fiducialsFound) {
            showToast('4 kotak sudut kurang jelas; gunakan Sesuaikan 4 Sudut bila hasil meleset.', 'warn');
          } else if (omrRes.ambiguousNumbers.length > 0) {
            showToast('Ada ' + omrRes.ambiguousNumbers.length + ' nomor ragu/ganda. Silakan ketuk untuk memastikan.', 'warn');
          } else {
            showToast('LJK terbaca! Periksa lalu tekan Simpan Hasil.', 'success');
          }
        }
      });
    } catch (err) {
      playScanBeep(false);
      showToast('Gagal memproses gambar LJK: ' + err.message, 'error');
    }
  }

  function recomputePendingGrade() {
    var ps = state.pendingScan;
    var exam = getActiveExam();
    if (!ps || !exam) return;
    var keyArr = findKeyForPaket(ps.kodePaket);
    ps.graded = psy.gradeSubmission(ps.answers, keyArr, exam);
  }

  function renderPendingScanPanel() {
    var panel = $('scanReviewPanel');
    if (!panel) return;
    var ps = state.pendingScan;
    var exam = getActiveExam();
    if (!ps || !exam) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = 'block';

    // Gambar preview dengan overlay bulatan terdeteksi
    var previewCanvas = $('scanPreviewCanvas');
    var srcCvs = state.manualCornerMode ? ps.omrRes.workCanvas : ps.omrRes.warpedCanvas;
    previewCanvas.width = srcCvs.width;
    previewCanvas.height = srcCvs.height;
    var ctx = previewCanvas.getContext('2d');
    ctx.drawImage(srcCvs, 0, 0);

    if (state.manualCornerMode && state.manualCorners) {
      drawCornerHandlesOverlay(ctx, state.manualCorners);
    } else {
      drawOmrAnswerOverlay(ctx, ps, exam);
    }

    var stuSel = $('reviewStudentSelect');
    if (stuSel) {
      stuSel.value = ps.matchedStudent ? ps.matchedStudent.nis : '';
    }
    var pkgSel = $('reviewPaketSelect');
    if (pkgSel) {
      var opts = [];
      var letters = ['A', 'B', 'C', 'D'];
      for (var p = 0; p < exam.jumlahPaket; p++) {
        opts.push('<option value="' + letters[p] + '"' + (ps.kodePaket === letters[p] ? ' selected' : '') + '>Paket ' + letters[p] + '</option>');
      }
      pkgSel.innerHTML = opts.join('');
    }

    $('reviewScoreVal').textContent = String(ps.graded.nilaiAkhir);
    $('reviewCorrectVal').textContent = ps.graded.jumlahBenar + ' Benar / ' + ps.graded.jumlahSalah + ' Salah / ' + ps.graded.jumlahKosong + ' Kosong';
    var badge = $('reviewStatusBadge');
    badge.textContent = ps.graded.tuntas ? 'TUNTAS' : 'REMEDIAL';
    badge.className = 'badge ' + (ps.graded.tuntas ? 'badge-green' : 'badge-red');

    // Grid Koreksi Sentuh Interaktif (PG, PGK, Benar/Salah, Menjodohkan, Isian, Uraian)
    var keyArr = findKeyForPaket(ps.kodePaket);
    var gridHtml = [];
    for (var q = 0; q < exam.jumlahSoal; q++) {
      var meta = psy.getItemMeta(exam, q);
      var isText = meta.questionType === 'short_answer' || meta.questionType === 'essay';
      var isComplex = meta.questionType === 'pg_complex' || meta.allowMultipleAnswers;
      var ans = String(ps.answers[q] || '');
      var key = String(keyArr[q] !== undefined ? keyArr[q] : (meta.textAnswer || 'A'));
      var det = ps.omrRes.details[q];
      var rowClass = 'touch-q-row';
      if (ans === '?' || (det && det.status === 'RAGU')) rowClass += ' q-warn';
      else if (!ans) rowClass += ' q-blank';
      else if (ps.graded.statusButir[q] === 1) rowClass += ' q-ok';
      else rowClass += ' q-bad';

      if (isText) {
        gridHtml.push(
          '<div class="' + rowClass + '">' +
            '<span class="q-num">' + esc(meta.sectionLabel || '') + meta.displayNumber + '</span>' +
            '<input class="input touch-text-ans" data-tq="' + q + '" value="' + esc(ans) + '" placeholder="' + (meta.questionType === 'essay' ? 'Skor 0–' + meta.weight : 'Jawaban...') + '" />' +
            '<span class="q-key-tag">' + (meta.questionType === 'essay' ? 'Max:' + meta.weight : 'K:' + esc(key)) + '</span>' +
          '</div>'
        );
      } else {
        var activeLetters = psy.getOptionLettersForMeta(meta, exam.jumlahOpsi);
        var btns = [];
        for (var o = 0; o < activeLetters.length; o++) {
          var ltr = activeLetters[o];
          var lbl = ltr;
          if (meta.optionFormat === 'BS' || meta.questionType === 'true_false') lbl = ltr === 'A' ? 'B' : 'S';
          else if (meta.optionFormat === '1234' || meta.optionFormat === '12345') lbl = String(o + 1);
          var isSel = isComplex ? (ans.indexOf(ltr) !== -1) : (ans === ltr);
          var isKeyOpt = isComplex ? (key.indexOf(ltr) !== -1) : (key === ltr);
          var cls = 'opt-pill' + (isSel ? ' selected' : '') + (isKeyOpt ? ' is-key' : '');
          btns.push('<button type="button" class="' + cls + '" data-q="' + q + '" data-opt="' + ltr + '" data-complex="' + (isComplex ? '1' : '0') + '">' + lbl + '</button>');
        }
        btns.push('<button type="button" class="opt-pill opt-clear' + (!ans ? ' selected' : '') + '" data-q="' + q + '" data-opt="" title="Kosongkan">-</button>');

        gridHtml.push(
          '<div class="' + rowClass + '">' +
            '<span class="q-num">' + esc(meta.sectionLabel || '') + meta.displayNumber + (isComplex ? '*' : '') + '</span>' +
            '<div class="q-opts">' + btns.join('') + '</div>' +
            '<span class="q-key-tag">K:' + esc(psy.formatAnswerDisplay(key, meta)) + '</span>' +
          '</div>'
        );
      }
    }
    $('touchCorrectionGrid').innerHTML = gridHtml.join('');
    $('btnToggleCornerMode').textContent = state.manualCornerMode ? 'Selesai & Warp Ulang' : 'Sesuaikan 4 Sudut';
  }

  function drawOmrAnswerOverlay(ctx, ps, exam) {
    var layout = ps.omrRes.layout;
    var keyArr = findKeyForPaket(ps.kodePaket);
    for (var q = 0; q < layout.questions.length; q++) {
      var qSpec = layout.questions[q];
      var ans = String(ps.answers[q] || '');
      var key = String(keyArr[q] || 'A');
      for (var o = 0; o < qSpec.options.length; o++) {
        var opt = qSpec.options[o];
        var isPicked = qSpec.isComplex ? (ans.indexOf(opt.letter) !== -1) : (ans === opt.letter);
        var isKeyOpt = qSpec.isComplex ? (key.indexOf(opt.letter) !== -1) : (key === opt.letter);
        if (isPicked) {
          ctx.beginPath();
          ctx.arc(opt.x, opt.y, opt.r + 3, 0, Math.PI * 2);
          ctx.lineWidth = 3;
          ctx.strokeStyle = (isKeyOpt || key === '*') ? '#059669' : '#E11D48';
          ctx.stroke();
        } else if ((ans === '?' || !isPicked) && isKeyOpt) {
          ctx.beginPath();
          ctx.arc(opt.x, opt.y, opt.r + 2, 0, Math.PI * 2);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#1D4ED8';
          ctx.stroke();
        }
      }
    }
  }

  function drawCornerHandlesOverlay(ctx, corners) {
    var keys = ['tl', 'tr', 'br', 'bl'];
    ctx.strokeStyle = '#1D4ED8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(corners.tl.x, corners.tl.y);
    ctx.lineTo(corners.tr.x, corners.tr.y);
    ctx.lineTo(corners.br.x, corners.br.y);
    ctx.lineTo(corners.bl.x, corners.bl.y);
    ctx.closePath();
    ctx.stroke();

    for (var i = 0; i < keys.length; i++) {
      var pt = corners[keys[i]];
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(217, 119, 6, 0.85)';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  function savePendingScan(fromBatch) {
    var ps = state.pendingScan;
    var exam = getActiveExam();
    if (!ps || !exam) return;
    if (!ps.matchedStudent) {
      showToast('Pilih nama siswa dari 753 daftar siswa terlebih dahulu.', 'warn');
      return;
    }

    db.findExistingScanForStudent(exam.idUjian, ps.matchedStudent.nis).then(function (existing) {
      var replaceId = null;
      if (existing) {
        if (fromBatch) {
          showToast('Siswa ' + ps.matchedStudent.nama + ' sudah terscan. Periksa manual untuk menimpa.', 'warn');
          renderPendingScanPanel();
          return;
        }
        var okReplace = global.confirm('Siswa ' + ps.matchedStudent.nama + ' (' + ps.matchedStudent.nis + ') sudah memiliki nilai (' + existing.nilaiAkhir + '). Timpa dengan hasil scan baru?');
        if (!okReplace) return;
        replaceId = existing.idScan;
      }

      var thumb = omr.createAuditThumbnail(ps.omrRes.warpedCanvas);
      var payload = {
        idUjian: exam.idUjian,
        nis: ps.matchedStudent.nis,
        namaSiswa: ps.matchedStudent.nama,
        kelas: ps.matchedStudent.kelas,
        kodePaket: ps.kodePaket,
        jawabanTerbaca: ps.answers.slice(),
        statusButir: ps.graded.statusButir,
        jumlahBenar: ps.graded.jumlahBenar,
        jumlahSalah: ps.graded.jumlahSalah,
        jumlahKosong: ps.graded.jumlahKosong,
        nilaiAkhir: ps.graded.nilaiAkhir,
        tuntas: ps.graded.tuntas,
        metodeKoreksi: ps.hadManualTouch ? 'OMR-REVISI' : 'OMR-AUTO',
        thumbnailBase64: thumb
      };

      db.saveScanResult(payload, replaceId).then(function (saved) {
        state.pendingScan = null;
        return refreshActiveExamData().then(function () {
          renderPendingScanPanel();
          showToast('Tersimpan: ' + saved.namaSiswa + ' (Nilai ' + saved.nilaiAkhir + ')', 'success');
        });
      }).catch(function (err) {
        showToast('Gagal menyimpan hasil scan: ' + err.message, 'error');
      });
    });
  }

  // --- VIEW 3: REKAP NILAI & KATROL ---
  function syncKatrolControls(exam) {
    var kat = (exam && exam.katrol) || { enabled: false, method: 'linear_minmax', targetMin: 68, targetMax: 100, fixedDelta: 10, curveExponent: 0.65, kkmFloorRatio: 0.75 };
    $('katrolEnableToggle').checked = Boolean(kat.enabled);
    $('katrolMethodSelect').value = kat.method || 'linear_minmax';
    var m = $('katrolMethodSelect').value;
    var lbl = $('katrolParamLabel');
    var pIn = $('katrolParamInput');
    var maxWrap = $('katrolMaxWrap');
    if (m === 'linear_minmax') {
      lbl.textContent = 'Nilai Min Target';
      pIn.value = String(kat.targetMin !== undefined ? kat.targetMin : 68);
      $('katrolTargetMaxInput').value = String(kat.targetMax !== undefined ? kat.targetMax : 100);
      maxWrap.style.display = 'block';
    } else if (m === 'fixed_boost') {
      lbl.textContent = 'Tambah Poin (+Delta)';
      pIn.value = String(kat.fixedDelta !== undefined ? kat.fixedDelta : 10);
      maxWrap.style.display = 'none';
    } else if (m === 'sqrt_curve') {
      lbl.textContent = 'Eksponen Kurva (0.2–1)';
      pIn.value = String(kat.curveExponent !== undefined ? kat.curveExponent : 0.65);
      maxWrap.style.display = 'none';
    } else {
      lbl.textContent = 'Rasio Angkat KKTP (0–1)';
      pIn.value = String(kat.kkmFloorRatio !== undefined ? kat.kkmFloorRatio : 0.75);
      maxWrap.style.display = 'none';
    }
  }

  function renderNilaiView() {
    var exam = getActiveExam();
    if (!exam) {
      $('nilaiTableBody').innerHTML = '<tr><td colspan="6" class="c">Pilih atau buat Sesi Ujian terlebih dahulu.</td></tr>';
      return;
    }
    syncKatrolControls(exam);

    var noStatusFilter = Object.assign({}, state.nilaiFilter, { status: 'SEMUA', idUjian: exam.idUjian });
    db.getScanResultsPage(noStatusFilter).then(function (res) {
      var katrolAll = psy.applyKatrolToList(res.allFiltered || [], exam);
      var statusWant = state.nilaiFilter.status;
      var filteredKatrol = [];
      for (var fi = 0; fi < katrolAll.length; fi++) {
        var itemK = katrolAll[fi];
        if (statusWant === 'TUNTAS' && !itemK.tuntasFinal) continue;
        if (statusWant === 'REMEDIAL' && itemK.tuntasFinal) continue;
        filteredKatrol.push(itemK);
      }
      filteredKatrol.sort(function (a, b) {
        if (b.nilaiFinal !== a.nilaiFinal) return b.nilaiFinal - a.nilaiFinal;
        return String(a.namaSiswa).localeCompare(String(b.namaSiswa));
      });

      var totalShown = filteredKatrol.length;
      var totalPages = Math.max(1, Math.ceil(totalShown / state.nilaiFilter.limit));
      var curPage = Math.min(state.nilaiFilter.page, totalPages);
      state.nilaiFilter.page = curPage;

      var tuntasCount = 0;
      var sumNilai = 0;
      for (var x = 0; x < filteredKatrol.length; x++) {
        if (filteredKatrol[x].tuntasFinal) tuntasCount++;
        sumNilai += filteredKatrol[x].nilaiFinal;
      }

      var kSel = $('nilaiFilterKelas');
      var curK = state.nilaiFilter.kelas;
      var kOpts = ['<option value="SEMUA">Semua Kelas</option>'];
      var allClasses = state.studentsPage.classes || [];
      for (var c = 0; c < allClasses.length; c++) {
        var cls = allClasses[c];
        kOpts.push('<option value="' + esc(cls) + '"' + (curK === cls ? ' selected' : '') + '>' + esc(cls) + '</option>');
      }
      kSel.innerHTML = kOpts.join('');

      $('nilaiStatCount').textContent = totalShown + ' / ' + res.totalAll;
      $('nilaiStatMean').textContent = totalShown > 0 ? String(Math.round((sumNilai / totalShown) * 100) / 100) : '0';
      $('nilaiStatTuntas').textContent = String(tuntasCount);
      $('nilaiStatRemedial').textContent = String(totalShown - tuntasCount);

      var start = (curPage - 1) * state.nilaiFilter.limit;
      var pageItems = filteredKatrol.slice(start, start + state.nilaiFilter.limit);

      if (pageItems.length === 0) {
        $('nilaiTableBody').innerHTML = '<tr><td colspan="6" class="c">Belum ada hasil scan pada filter ini.</td></tr>';
      } else {
        var rows = [];
        for (var i = 0; i < pageItems.length; i++) {
          var r = pageItems[i];
          var deltaTag = r.deltaKatrol > 0 ? (' <small class="text-green">(+' + r.deltaKatrol + ')</small>') : '';
          rows.push(
            '<tr>' +
              '<td class="c">' + (start + i + 1) + '</td>' +
              '<td><div class="cell-wrap"><strong>' + esc(r.namaSiswa) + '</strong><small>NIS ' + esc(r.nis) + ' &middot; ' + esc(r.idScan) + '</small></div></td>' +
              '<td class="c"><span class="badge badge-slate">' + esc(r.kelas) + '</span><br><small>Pkt ' + esc(r.kodePaket) + '</small></td>' +
              '<td class="c">' + r.jumlahBenar + 'B / ' + r.jumlahSalah + 'S<br><small>Asli: ' + r.nilaiAsli + '</small></td>' +
              '<td class="c"><strong>' + r.nilaiFinal + '</strong>' + deltaTag + '<br><span class="badge ' + (r.tuntasFinal ? 'badge-green' : 'badge-red') + '">' + (r.tuntasFinal ? 'Tuntas (' + r.predikat + ')' : 'Remedial') + '</span></td>' +
              '<td class="c"><button type="button" class="btn-icon-sm btn-view-scan" data-scan-id="' + esc(r.idScan) + '" title="Audit & Hapus">Detail</button></td>' +
            '</tr>'
          );
        }
        $('nilaiTableBody').innerHTML = rows.join('');
      }
      $('nilaiPageInfo').textContent = 'Hal ' + curPage + ' / ' + totalPages;
      $('nilaiPrevPage').disabled = curPage <= 1;
      $('nilaiNextPage').disabled = curPage >= totalPages;
    });
  }

  function openScanDetailModal(idScan) {
    var found = null;
    for (var i = 0; i < state.activeScans.length; i++) {
      if (state.activeScans[i].idScan === idScan) { found = state.activeScans[i]; break; }
    }
    if (!found) return;
    var modal = $('scanDetailModal');
    var body = $('scanDetailBody');
    var ansBadges = [];
    for (var q = 0; q < (found.jawabanTerbaca || []).length; q++) {
      var ok = found.statusButir && found.statusButir[q] === 1;
      ansBadges.push('<span class="mini-ans ' + (ok ? 'ok' : 'bad') + '">' + (q + 1) + ':' + esc(found.jawabanTerbaca[q] || '-') + '</span>');
    }
    body.innerHTML =
      '<div class="detail-header">' +
        '<strong>' + esc(found.namaSiswa) + '</strong>' +
        '<span>NIS ' + esc(found.nis) + ' &middot; ' + esc(found.kelas) + ' &middot; Paket ' + esc(found.kodePaket) + '</span>' +
        '<span>Nilai: <strong>' + found.nilaiAkhir + '</strong> (' + found.jumlahBenar + ' Benar, ' + found.jumlahSalah + ' Salah, ' + found.jumlahKosong + ' Kosong)</span>' +
      '</div>' +
      (found.thumbnailBase64 ? '<img class="audit-thumb" src="' + found.thumbnailBase64 + '" alt="Bukti LJK">' : '') +
      '<div class="mini-ans-grid">' + ansBadges.join('') + '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn btn-danger" id="btnDeleteScanItem" data-id="' + esc(found.idScan) + '">Hapus Hasil Scan</button>' +
        '<button type="button" class="btn btn-secondary" id="btnCloseScanDetail">Tutup</button>' +
      '</div>';
    modal.classList.add('open');
  }

  // --- VIEW 4: ANALISIS BUTIR SOAL ---
  function renderAnalisisView() {
    var exam = getActiveExam();
    if (!exam) {
      $('analisisTableBody').innerHTML = '<tr><td colspan="6" class="c">Pilih atau buat Sesi Ujian terlebih dahulu.</td></tr>';
      return;
    }

    var kSel = $('analisisFilterKelas');
    var kOpts = ['<option value="SEMUA">Semua Kelas</option>'];
    var classes = state.studentsPage.classes || [];
    for (var c = 0; c < classes.length; c++) {
      kOpts.push('<option value="' + esc(classes[c]) + '"' + (state.analisisFilter.kelas === classes[c] ? ' selected' : '') + '>' + esc(classes[c]) + '</option>');
    }
    kSel.innerHTML = kOpts.join('');

    var pSel = $('analisisFilterPaket');
    var pOpts = ['<option value="ALL"' + (state.analisisFilter.paket === 'ALL' ? ' selected' : '') + '>Semua Paket</option>'];
    var pLetters = ['A', 'B', 'C', 'D'];
    for (var p = 0; p < exam.jumlahPaket; p++) {
      pOpts.push('<option value="' + pLetters[p] + '"' + (state.analisisFilter.paket === pLetters[p] ? ' selected' : '') + '>Paket ' + pLetters[p] + '</option>');
    }
    pSel.innerHTML = pOpts.join('');

    var an = psy.analyzeExam(exam, state.activeKeys, state.activeScans, state.analisisFilter);
    state.activeAnalysis = an;
    var s = an.summary;

    $('anTotalPeserta').textContent = String(s.totalPeserta);
    $('anMeanMedian').textContent = s.mean + ' / ' + s.median;
    $('anStdDev').textContent = 'SD: ' + s.stdDev + ' (' + s.min + '–' + s.max + ')';
    $('anKr20').textContent = s.kr20 !== null ? String(s.kr20) : '-';
    $('anKr20Label').textContent = s.kr20Label;
    $('anCatCounts').textContent = s.catCounts.baik + ' Baik / ' + s.catCounts.revisi + ' Revisi / ' + s.catCounts.jelek + ' Jelek';

    // Histogram SVG Chart
    renderHistogramSvg(an.histogram);

    // Tabel Butir
    var rows = [];
    for (var i = 0; i < an.items.length; i++) {
      var it = an.items[i];
      var distHtml = [];
      for (var d = 0; d < it.distractorStats.length; d++) {
        var ds = it.distractorStats[d];
        var dCls = 'dist-chip';
        if (ds.isKey) dCls += ' dist-key';
        else if (ds.status === 'MATI') dCls += ' dist-dead';
        else if (ds.status === 'TERBALIK') dCls += ' dist-inv';
        distHtml.push('<span class="' + dCls + '">' + esc(ds.option) + ' ' + ds.pct + '%</span>');
      }
      rows.push(
        '<tr>' +
          '<td class="c"><strong>' + it.nomor + '</strong><br><small>K:' + esc(it.kunci) + '</small></td>' +
          '<td class="c">' + it.correctCount + '<br><small>' + it.difficultyPct + '%</small></td>' +
          '<td class="c"><strong>' + it.difficultyP + '</strong><br><span class="badge ' + it.difficultyInfo.badge + '">' + esc(it.difficultyInfo.label) + '</span></td>' +
          '<td class="c"><strong>' + (it.discriminationD !== null ? it.discriminationD : '-') + '</strong><br><span class="badge ' + it.discriminationInfo.badge + '">' + esc(it.discriminationInfo.label) + '</span></td>' +
          '<td><div class="dist-wrap">' + distHtml.join('') + '</div></td>' +
          '<td class="c"><span class="badge ' + it.recBadge + '">' + esc(it.recommendation) + '</span></td>' +
        '</tr>'
      );
    }
    $('analisisTableBody').innerHTML = rows.join('');
  }

  function renderHistogramSvg(buckets) {
    var box = $('analisisHistogramBox');
    if (!box) return;
    var maxVal = 1;
    for (var i = 0; i < buckets.length; i++) {
      if (buckets[i].count > maxVal) maxVal = buckets[i].count;
    }
    var w = 360;
    var h = 135;
    var barW = 48;
    var gap = 18;
    var startX = 24;
    var bars = [];
    for (var j = 0; j < buckets.length; j++) {
      var b = buckets[j];
      var bh = Math.round((b.count / maxVal) * 80);
      var bx = startX + j * (barW + gap);
      var by = 98 - bh;
      bars.push(
        '<rect x="' + bx + '" y="' + by + '" width="' + barW + '" height="' + bh + '" rx="6" fill="#1D4ED8"></rect>' +
        '<text x="' + (bx + barW / 2) + '" y="' + (by - 5) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#0F172A">' + b.count + '</text>' +
        '<text x="' + (bx + barW / 2) + '" y="118" text-anchor="middle" font-size="11" fill="#475569">' + esc(b.label) + '</text>'
      );
    }
    box.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="histo-svg">' +
      '<line x1="16" y1="98" x2="' + (w - 16) + '" y2="98" stroke="#CBD5E1" stroke-width="1.5"></line>' +
      bars.join('') + '</svg>';
  }

  // --- VIEW 5: SESI UJIAN & KUNCI ---
  function syncExamFormVisibility() {
    var card = $('examFormCard');
    var toggleBtn = $('btnToggleExamForm');
    if (!card) return;
    if (state.exams.length === 0) state.examFormOpen = true;
    card.style.display = state.examFormOpen ? 'block' : 'none';
    if (toggleBtn) {
      toggleBtn.style.display = state.exams.length > 0 ? 'inline-flex' : 'none';
      toggleBtn.textContent = state.examFormOpen ? 'Sembunyikan Form' : 'Buka Form Ujian';
    }
  }

  function focusExamFormCard(pulse) {
    state.examFormOpen = true;
    syncExamFormVisibility();
    var card = $('examFormCard');
    if (card) {
      if (pulse) {
        card.classList.remove('pulse-highlight');
        void card.offsetWidth;
        card.classList.add('pulse-highlight');
      }
      if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function renderUjianView() {
    syncExamFormVisibility();
    var listBox = $('ujianListBox');
    if (state.exams.length === 0) {
      listBox.innerHTML = '<div class="empty-state-box">Belum ada sesi ujian tersimpan. Lengkapi form di atas lalu klik Simpan Sesi Ujian & Kunci.</div>';
    } else {
      var cards = [];
      for (var i = 0; i < state.exams.length; i++) {
        var ex = state.exams[i];
        var isAct = ex.idUjian === state.activeExamId;
        cards.push(
          '<div class="exam-item-card' + (isAct ? ' active-card' : '') + '">' +
            '<div class="exam-item-head">' +
              '<span class="badge badge-blue">' + esc(ex.idUjian) + '</span>' +
              (isAct ? '<span class="badge badge-green">Aktif</span>' : '') +
            '</div>' +
            '<strong>' + esc(ex.judulUjian) + '</strong>' +
            '<p>' + esc(ex.mapel) + ' &middot; ' + ex.jumlahSoal + ' Soal (' + ex.jumlahOpsi + ' Opsi) &middot; ' + ex.jumlahPaket + ' Paket &middot; KKTP ' + ex.kktp + '</p>' +
            '<div class="exam-item-actions">' +
              '<button type="button" class="btn btn-sm btn-primary btn-use-exam" data-id="' + esc(ex.idUjian) + '">Pilih Aktif</button>' +
              '<button type="button" class="btn btn-sm btn-secondary btn-edit-exam" data-id="' + esc(ex.idUjian) + '">Edit &amp; Kunci</button>' +
              '<button type="button" class="btn btn-sm btn-danger btn-del-exam" data-id="' + esc(ex.idUjian) + '">Hapus</button>' +
            '</div>' +
          '</div>'
        );
      }
      listBox.innerHTML = cards.join('');
    }
    renderKeyEditorGrid();
  }

  function startNewExamForm(interactive) {
    state.editingExamId = null;
    $('examFormModeBadge').textContent = 'Mode: Ujian Baru';
    $('examFormModeBadge').className = 'badge badge-blue';
    $('examFormJudul').classList.remove('input-invalid');
    if ($('examPostSaveBanner')) $('examPostSaveBanner').style.display = 'none';

    return db.previewNextExamId().then(function (nextId) {
      $('examFormId').value = nextId;
      $('examFormJudul').value = '';
      $('examFormMapel').value = 'Bahasa Indonesia';
      $('examFormGuru').value = (state.profile && state.profile.namaGuruDefault) || 'Ilyas, S.Pd.';
      $('examFormJumlahSoal').value = '40';
      $('examFormJumlahOpsi').value = '4';
      $('examFormJumlahPaket').value = '1';
      $('examFormKktp').value = '75';
      $('examFormPgKompleksMulai').value = '0';
      $('examFormBobotBenar').value = '1';
      $('examFormBobotSalah').value = '0';
      $('examFormBobotKosong').value = '0';
      state.editingExamKeys = {
        A: initDefaultKeyArr(40),
        B: initDefaultKeyArr(40),
        C: initDefaultKeyArr(40),
        D: initDefaultKeyArr(40)
      };
      state.activeKeyTab = 'A';
      renderKeyEditorGrid();
      if (interactive) {
        focusExamFormCard(true);
        $('examFormJudul').focus();
        showToast('Form Ujian Baru (' + nextId + ') siap diisi.', 'info');
      }
      return nextId;
    }).catch(function (err) {
      showToast('Gagal menyiapkan ID ujian: ' + err.message, 'error');
    });
  }

  function applyPresetAsasMojokerto() {
    startNewExamForm(false).then(function (nextId) {
      $('examFormModeBadge').textContent = 'Mode: Preset ASAS (Siap Simpan)';
      $('examFormModeBadge').className = 'badge badge-green';
      $('examFormJudul').value = 'ASAS I SMP Negeri 1 Gondang';
      $('examFormMapel').value = 'Bahasa Indonesia';
      $('examFormJumlahSoal').value = '40';
      $('examFormJumlahOpsi').value = '4';
      $('examFormJumlahPaket').value = '1';
      $('examFormKktp').value = '75';
      $('examFormPgKompleksMulai').value = '31';
      var asasKey = [
        'A','C','B','D','A','B','D','C','A','B',
        'C','D','A','B','C','D','B','A','C','D',
        'B','A','D','C','B','A','C','D','A','B',
        'AC','BD','ABD','BC','AD','ABC','CD','ACD','BCD','AB'
      ];
      state.editingExamKeys.A = asasKey;
      renderKeyEditorGrid();
      focusExamFormCard(true);
      showToast('Preset ASAS (' + (nextId || 'Baru') + ') terisi! Klik Simpan Sesi Ujian & Kunci.', 'success');
    });
  }

  function initDefaultKeyArr(count) {
    var arr = [];
    for (var i = 0; i < count; i++) arr.push('A');
    return arr;
  }

  function loadExamIntoForm(idUjian) {
    var exam = null;
    for (var i = 0; i < state.exams.length; i++) {
      if (state.exams[i].idUjian === idUjian) { exam = state.exams[i]; break; }
    }
    if (!exam) return;
    state.editingExamId = exam.idUjian;
    $('examFormModeBadge').textContent = 'Mode: Edit ' + exam.idUjian;
    $('examFormModeBadge').className = 'badge badge-amber';
    $('examFormJudul').classList.remove('input-invalid');
    $('examFormId').value = exam.idUjian;
    $('examFormJudul').value = exam.judulUjian;
    $('examFormMapel').value = exam.mapel;
    $('examFormGuru').value = exam.guruPengampu || '';
    $('examFormJumlahSoal').value = String(exam.jumlahSoal);
    $('examFormJumlahOpsi').value = String(exam.jumlahOpsi);
    $('examFormJumlahPaket').value = String(exam.jumlahPaket);
    $('examFormKktp').value = String(exam.kktp);
    $('examFormPgKompleksMulai').value = String(exam.pgKompleksMulai || 0);
    $('examFormBobotBenar').value = String(exam.bobotBenar);
    $('examFormBobotSalah').value = String(exam.bobotSalah);
    $('examFormBobotKosong').value = String(exam.bobotKosong);

    db.getExamKeys(exam.idUjian).then(function (keys) {
      state.editingExamKeys = {
        A: initDefaultKeyArr(exam.jumlahSoal),
        B: initDefaultKeyArr(exam.jumlahSoal),
        C: initDefaultKeyArr(exam.jumlahSoal),
        D: initDefaultKeyArr(exam.jumlahSoal)
      };
      for (var k = 0; k < keys.length; k++) {
        state.editingExamKeys[keys[k].kodePaket] = keys[k].daftarKunci.slice();
      }
      state.activeKeyTab = 'A';
      renderKeyEditorGrid();
      focusExamFormCard(true);
    }).catch(function (err) {
      showToast('Gagal memuat kunci ujian: ' + err.message, 'error');
    });
  }

  function renderKeyEditorGrid() {
    var qCount = Math.min(100, Math.max(5, parseInt($('examFormJumlahSoal').value, 10) || 40));
    var optCount = parseInt($('examFormJumlahOpsi').value, 10) === 5 ? 5 : 4;
    var pkgCount = Math.min(4, Math.max(1, parseInt($('examFormJumlahPaket').value, 10) || 1));
    var pgKompleksMulai = Math.max(0, parseInt($('examFormPgKompleksMulai').value, 10) || 0);

    var pLetters = ['A', 'B', 'C', 'D'];
    if (pLetters.indexOf(state.activeKeyTab) >= pkgCount) state.activeKeyTab = 'A';

    var tabsHtml = [];
    for (var p = 0; p < pkgCount; p++) {
      var code = pLetters[p];
      tabsHtml.push('<button type="button" class="tab-pill' + (state.activeKeyTab === code ? ' active' : '') + '" data-key-tab="' + code + '">Paket ' + code + '</button>');
    }
    $('keyPaketTabs').innerHTML = tabsHtml.join('');

    var curArr = state.editingExamKeys[state.activeKeyTab] || [];
    while (curArr.length < qCount) curArr.push('A');
    state.editingExamKeys[state.activeKeyTab] = curArr;

    var quickStr = curArr.slice(0, qCount).join(' ');
    $('keyQuickString').value = quickStr;

    var rows = [];
    for (var q = 0; q < qCount; q++) {
      var isComplex = pgKompleksMulai > 0 && (q + 1) >= pgKompleksMulai;
      var letters = omr.LETTERS.slice(0, isComplex ? 4 : optCount);
      var val = String(curArr[q] || 'A');
      var btns = [];
      for (var o = 0; o < letters.length; o++) {
        var lbl = isComplex ? String(o + 1) : letters[o];
        var isSel = isComplex ? (val.indexOf(letters[o]) !== -1) : (val === letters[o]);
        btns.push('<button type="button" class="opt-pill' + (isSel ? ' selected' : '') + '" data-kq="' + q + '" data-kopt="' + letters[o] + '" data-kcomplex="' + (isComplex ? '1' : '0') + '">' + lbl + '</button>');
      }
      btns.push('<button type="button" class="opt-pill' + (val === '*' ? ' selected' : '') + '" data-kq="' + q + '" data-kopt="*" data-kcomplex="0" title="Bonus/Anulir">*</button>');
      rows.push('<div class="touch-q-row"><span class="q-num">' + (q + 1) + (isComplex ? '*' : '') + '</span><div class="q-opts">' + btns.join('') + '</div></div>');
    }
    $('keyGridBox').innerHTML = rows.join('');
  }

  function saveExamForm() {
    var judulInput = $('examFormJudul');
    var judul = judulInput.value.trim();
    if (!judul) {
      judulInput.classList.add('input-invalid');
      focusExamFormCard(false);
      judulInput.focus();
      showToast('Nama Ujian wajib diisi terlebih dahulu.', 'warn');
      return;
    }
    judulInput.classList.remove('input-invalid');

    var saveBtn = $('btnSaveExam');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Menyimpan...'; }

    var qCount = Math.min(100, Math.max(5, parseInt($('examFormJumlahSoal').value, 10) || 40));
    var existing = null;
    if (state.editingExamId) {
      for (var ei = 0; ei < state.exams.length; ei++) {
        if (state.exams[ei].idUjian === state.editingExamId) { existing = state.exams[ei]; break; }
      }
    }
    var payload = {
      idUjian: state.editingExamId || null,
      judulUjian: judul,
      mapel: $('examFormMapel').value.trim() || 'Umum',
      guruPengampu: $('examFormGuru').value.trim(),
      jumlahSoal: qCount,
      jumlahOpsi: parseInt($('examFormJumlahOpsi').value, 10) === 5 ? 5 : 4,
      jumlahPaket: Math.min(4, Math.max(1, parseInt($('examFormJumlahPaket').value, 10) || 1)),
      pgKompleksMulai: Math.max(0, parseInt($('examFormPgKompleksMulai').value, 10) || 0),
      sections: existing ? existing.sections : [],
      questionMeta: existing ? existing.questionMeta : [],
      katrol: existing ? existing.katrol : undefined,
      kktp: Number($('examFormKktp').value) || 75,
      bobotBenar: Number($('examFormBobotBenar').value) || 1,
      bobotSalah: Number($('examFormBobotSalah').value) || 0,
      bobotKosong: Number($('examFormBobotKosong').value) || 0
    };

    db.saveExamWithKeys(payload, state.editingExamKeys).then(function (saved) {
      state.activeExamId = saved.idUjian;
      state.editingExamId = saved.idUjian;
      state.examFormOpen = false;
      return db.getExamsList().then(function (list) {
        state.exams = list;
        return refreshActiveExamData();
      }).then(function () {
        if ($('examSavedTitle')) {
          $('examSavedTitle').textContent = saved.judulUjian + ' (' + saved.idUjian + ') aktif & siap digunakan!';
        }
        if ($('examPostSaveBanner')) $('examPostSaveBanner').style.display = 'flex';
        renderCurrentView();
        showToast('Sesi Ujian ' + saved.idUjian + ' & kunci jawaban disimpan.', 'success');
      });
    }).catch(function (err) {
      showToast('Gagal menyimpan sesi ujian: ' + err.message, 'error');
    }).finally(function () {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Simpan Sesi Ujian & Kunci'; }
    });
  }

  // --- VIEW 6: CETAK LJK PINTAR ---
  function renderCetakView() {
    var exam = getActiveExam();
    var clsSel = $('cetakKelasSelect');
    var stuSel = $('cetakSiswaSelect');
    var classes = state.studentsPage.classes || [];
    if (clsSel) {
      var prevCls = clsSel.value;
      var opts = [];
      for (var c = 0; c < classes.length; c++) {
        opts.push('<option value="' + esc(classes[c]) + '">' + esc(classes[c]) + '</option>');
      }
      clsSel.innerHTML = opts.join('');
      if (prevCls) clsSel.value = prevCls;
    }
    db.loadAllStudentsCached().then(function (all) {
      if (stuSel) {
        var prevStu = stuSel.value;
        var sOpts = [];
        for (var i = 0; i < all.length; i++) {
          sOpts.push('<option value="' + esc(all[i].nis) + '">' + esc(all[i].kelas) + ' — ' + esc(all[i].nama) + '</option>');
        }
        stuSel.innerHTML = sOpts.join('');
        if (prevStu) stuSel.value = prevStu;
      }
      updateLjkPreviewCanvas();
    });
    if (!exam) {
      $('cetakPreviewNote').textContent = 'Buat Sesi Ujian terlebih dahulu untuk mencetak LJK sesuai jumlah soal.';
    } else {
      $('cetakPreviewNote').textContent = 'Format LJK siap cetak: ' + exam.jumlahSoal + ' Soal (' + exam.jumlahOpsi + ' Opsi), ' + exam.jumlahPaket + ' Paket.';
    }
  }

  function updateLjkPreviewCanvas() {
    var exam = getActiveExam() || { judulUjian: 'CONTOH LJK', mapel: 'Bahasa Indonesia', idUjian: 'UJN-DEMO', jumlahSoal: 40, jumlahOpsi: 4, jumlahPaket: 2 };
    var mode = $('cetakModeSelect').value;
    var preview = $('cetakPreviewCanvas');
    if (!preview) return;

    var stuPromise = Promise.resolve(null);
    if (mode === 'SISWA') {
      stuPromise = db.findStudentByNis($('cetakSiswaSelect').value);
    } else if (mode === 'KELAS') {
      var cls = $('cetakKelasSelect').value;
      stuPromise = db.getStudentsPage({ kelas: cls, page: 1, limit: 1 }).then(function (r) { return r.items[0] || null; });
    }

    stuPromise.then(function (sampleStu) {
      var cvs = gen.renderLjkCanvas({ exam: exam, student: sampleStu, profile: state.profile });
      preview.width = cvs.width;
      preview.height = cvs.height;
      preview.getContext('2d').drawImage(cvs, 0, 0);
    });
  }

  // --- VIEW 7: 753 SISWA NYATA ---
  function renderSiswaView() {
    db.getStudentsPage(state.studentFilter).then(function (res) {
      state.studentsPage = res;
      $('siswaTotalCount').textContent = res.totalAll + ' Siswa Nyata (' + res.lCount + ' L / ' + res.pCount + ' P)';

      var kSel = $('siswaFilterKelas');
      var opts = ['<option value="SEMUA">Semua 24 Kelas (' + res.totalAll + ')</option>'];
      for (var c = 0; c < res.classes.length; c++) {
        var cls = res.classes[c];
        opts.push('<option value="' + esc(cls) + '"' + (state.studentFilter.kelas === cls ? ' selected' : '') + '>' + esc(cls) + '</option>');
      }
      kSel.innerHTML = opts.join('');

      var rows = [];
      for (var i = 0; i < res.items.length; i++) {
        var s = res.items[i];
        rows.push(
          '<tr>' +
            '<td class="c">' + esc(s.idx) + '</td>' +
            '<td><div class="cell-wrap"><strong>' + esc(s.nama) + '</strong><small>NIS ' + esc(s.nis) + ' &middot; NISN ' + esc(s.nisn) + '</small></div></td>' +
            '<td class="c"><span class="badge badge-slate">' + esc(s.kelas) + '</span></td>' +
            '<td class="c">' + esc(s.jenisKelamin) + '</td>' +
            '<td><small>' + esc(s.noHpWali || '-') + '</small></td>' +
            '<td class="c"><button type="button" class="btn-icon-sm btn-edit-stu" data-nis="' + esc(s.nis) + '">Edit</button></td>' +
          '</tr>'
        );
      }
      $('siswaTableBody').innerHTML = rows.length ? rows.join('') : '<tr><td colspan="6" class="c">Tidak ditemukan siswa yang cocok.</td></tr>';
      $('siswaPageInfo').textContent = 'Hal ' + res.page + ' / ' + res.totalPages + ' (' + res.total + ' siswa)';
      $('siswaPrevPage').disabled = res.page <= 1;
      $('siswaNextPage').disabled = res.page >= res.totalPages;
    });
  }

  // --- VIEW 8: PENGATURAN & APK ---
  function renderPengaturanView() {
    var p = state.profile || {};
    $('profNamaSekolah').value = p.namaSekolah || '';
    $('profAlamat').value = p.alamat || '';
    $('profKepsek').value = p.namaKepsek || '';
    $('profNipKepsek').value = p.nipKepsek || '';
    $('profGuru').value = p.namaGuruDefault || '';
    $('profNipGuru').value = p.nipGuruDefault || '';
    $('profGeminiApiKey').value = p.geminiApiKey || '';

    var installBtn = $('btnInstallPwa');
    if (installBtn) {
      installBtn.style.display = state.deferredInstallPrompt ? 'inline-flex' : 'none';
    }
    if ($('androidPlatformBadge')) {
      $('androidPlatformBadge').textContent = global.KoreksiAndroid
        ? global.KoreksiAndroid.getPlatformLabel()
        : 'Web Browser / Offline';
    }
    if ($('androidCameraStatus')) {
      var camAvail = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) ||
        Boolean(global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid());
      $('androidCameraStatus').textContent = camAvail
        ? 'Kamera & Galeri Siap Dipakai'
        : 'Gunakan Tombol Ambil Foto / Galeri';
    }
  }

  // --- EVENT BINDINGS ---
  function bindEvents() {
    var i;
    var navBtns = document.querySelectorAll('[data-nav]');
    for (i = 0; i < navBtns.length; i++) {
      navBtns[i].addEventListener('click', function () {
        switchView(this.getAttribute('data-nav'));
      });
    }

    $('btnMoreDrawer').addEventListener('click', openMoreDrawer);
    $('moreBackdrop').addEventListener('click', closeMoreDrawer);
    $('btnCloseDrawer').addEventListener('click', closeMoreDrawer);

    $('btnForceRefresh').addEventListener('click', function () {
      db.invalidateCache('all');
      loadInitialData().then(function () {
        renderCurrentView();
        showToast('Data diperbarui dari penyimpanan lokal.', 'success');
      });
    });

    var examSelects = document.querySelectorAll('.exam-selector-sync');
    for (i = 0; i < examSelects.length; i++) {
      examSelects[i].addEventListener('change', function () {
        state.activeExamId = this.value;
        refreshActiveExamData().then(renderCurrentView);
      });
    }

    // Scanner Controls
    $('btnStartCamera').addEventListener('click', startCamera);
    $('btnStopCamera').addEventListener('click', stopCamera);
    $('btnTorchToggle').addEventListener('click', toggleTorch);
    $('btnSnapCamera').addEventListener('click', captureFromVideo);
    $('btnSimulateScan').addEventListener('click', runRealSimulation);
    $('batchModeToggle').addEventListener('change', function () {
      state.batchMode = this.checked;
    });
    $('nativeCameraInput').addEventListener('click', function (e) {
      if (global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid()) {
        e.preventDefault();
        global.KoreksiAndroid.capturePhotoDataUrl('PROMPT').then(function (dataUrl) {
          if (!dataUrl) return;
          var img = new Image();
          img.onload = function () { runOmrOnSource(img, null); };
          img.onerror = function () { showToast('Foto Android tidak dapat dibaca.', 'error'); };
          img.src = dataUrl;
        }).catch(function (err) {
          showToast('Kamera/Galeri Android gagal: ' + err.message, 'warn');
        });
      }
    });
    $('nativeCameraInput').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) handleNativePhotoFile(e.target.files[0]);
      e.target.value = '';
    });

    $('reviewClassFilter').addEventListener('change', function () {
      db.loadAllStudentsCached().then(filterReviewStudentSelect);
    });
    $('reviewStudentSelect').addEventListener('change', function () {
      var nis = this.value;
      if (!state.pendingScan) return;
      db.findStudentByNis(nis).then(function (stu) {
        state.pendingScan.matchedStudent = stu;
      });
    });

    $('reviewPaketSelect').addEventListener('change', function () {
      if (!state.pendingScan) return;
      state.pendingScan.kodePaket = this.value;
      recomputePendingGrade();
      renderPendingScanPanel();
    });

    $('touchCorrectionGrid').addEventListener('change', function (e) {
      if (!e.target.classList.contains('touch-text-ans') || !state.pendingScan) return;
      var q = parseInt(e.target.getAttribute('data-tq'), 10);
      state.pendingScan.answers[q] = e.target.value;
      state.pendingScan.hadManualTouch = true;
      recomputePendingGrade();
      renderPendingScanPanel();
    });

    $('touchCorrectionGrid').addEventListener('click', function (e) {
      var btn = e.target.closest('.opt-pill');
      if (!btn || !state.pendingScan) return;
      var q = parseInt(btn.getAttribute('data-q'), 10);
      var opt = btn.getAttribute('data-opt');
      var isComplex = btn.getAttribute('data-complex') === '1';
      if (isComplex && opt) {
        var cur = String(state.pendingScan.answers[q] || '');
        if (cur === '?') cur = '';
        if (cur.indexOf(opt) !== -1) cur = cur.replace(opt, '');
        else cur = psy.normalizeMultiAnswer(cur + opt);
        state.pendingScan.answers[q] = cur;
      } else {
        state.pendingScan.answers[q] = opt;
      }
      state.pendingScan.hadManualTouch = true;
      recomputePendingGrade();
      renderPendingScanPanel();
    });

    $('btnToggleCornerMode').addEventListener('click', function () {
      if (!state.pendingScan) return;
      if (!state.manualCornerMode) {
        state.manualCornerMode = true;
        renderPendingScanPanel();
      } else {
        state.manualCornerMode = false;
        runOmrOnSource(state.pendingScan.omrRes.workCanvas, state.manualCorners);
      }
    });

    $('scanPreviewCanvas').addEventListener('click', function (e) {
      if (!state.manualCornerMode || !state.manualCorners) return;
      var rect = this.getBoundingClientRect();
      var x = ((e.clientX - rect.left) / rect.width) * this.width;
      var y = ((e.clientY - rect.top) / rect.height) * this.height;
      // Pindahkan sudut terdekat
      var keys = ['tl', 'tr', 'bl', 'br'];
      var bestKey = 'tl';
      var bestDist = Infinity;
      for (var k = 0; k < keys.length; k++) {
        var pt = state.manualCorners[keys[k]];
        var dist = Math.hypot(pt.x - x, pt.y - y);
        if (dist < bestDist) { bestDist = dist; bestKey = keys[k]; }
      }
      state.manualCorners[bestKey] = { x: x, y: y };
      renderPendingScanPanel();
    });

    $('btnSavePendingScan').addEventListener('click', function () { savePendingScan(false); });
    $('btnDiscardPendingScan').addEventListener('click', function () {
      state.pendingScan = null;
      renderPendingScanPanel();
    });

    // Nilai Filters & Exports
    $('nilaiFilterKelas').addEventListener('change', function () { state.nilaiFilter.kelas = this.value; state.nilaiFilter.page = 1; renderNilaiView(); });
    $('nilaiFilterStatus').addEventListener('change', function () { state.nilaiFilter.status = this.value; state.nilaiFilter.page = 1; renderNilaiView(); });
    $('nilaiSearchInput').addEventListener('input', function () { state.nilaiFilter.search = this.value; state.nilaiFilter.page = 1; renderNilaiView(); });
    $('nilaiPrevPage').addEventListener('click', function () { state.nilaiFilter.page--; renderNilaiView(); });
    $('nilaiNextPage').addEventListener('click', function () { state.nilaiFilter.page++; renderNilaiView(); });

    $('nilaiTableBody').addEventListener('click', function (e) {
      var btn = e.target.closest('.btn-view-scan');
      if (btn) openScanDetailModal(btn.getAttribute('data-scan-id'));
    });

    $('scanDetailBody').addEventListener('click', function (e) {
      if (e.target.id === 'btnCloseScanDetail') $('scanDetailModal').classList.remove('open');
      if (e.target.id === 'btnDeleteScanItem') {
        var id = e.target.getAttribute('data-id');
        var exam = getActiveExam();
        if (exam && global.confirm('Hapus hasil scan ' + id + '?')) {
          db.deleteScanResult(id, exam.idUjian).then(function () {
            $('scanDetailModal').classList.remove('open');
            return refreshActiveExamData();
          }).then(function () {
            renderNilaiView();
            showToast('Hasil scan dihapus.', 'info');
          });
        }
      }
    });

    $('btnExportNilaiCsv').addEventListener('click', function () {
      var exam = getActiveExam();
      if (exam) exp.exportGradesCsv(exam, state.activeScans);
    });
    $('btnExportPdfResmi').addEventListener('click', function () {
      var exam = getActiveExam();
      if (exam) exp.openOfficialReportPrint(exam, state.activeAnalysis, state.activeScans, state.profile, state.nilaiFilter.kelas);
    });
    $('btnExportRemedialPdf').addEventListener('click', function () {
      var exam = getActiveExam();
      if (exam && state.activeAnalysis) exp.exportRemedialReportPrint(exam, state.activeAnalysis, state.profile, state.nilaiFilter.kelas);
    });
    $('katrolMethodSelect').addEventListener('change', function () {
      var exam = getActiveExam();
      if (!exam) return;
      var tmpExam = Object.assign({}, exam, {
        katrol: Object.assign({}, exam.katrol || {}, { method: this.value })
      });
      syncKatrolControls(tmpExam);
    });
    $('btnApplyKatrol').addEventListener('click', function () {
      var exam = getActiveExam();
      if (!exam) return;
      var m = $('katrolMethodSelect').value;
      var param = Number($('katrolParamInput').value) || 0;
      var nextKat = Object.assign({}, exam.katrol || {}, {
        enabled: $('katrolEnableToggle').checked,
        method: m,
        rounding: 'round'
      });
      if (m === 'linear_minmax') {
        nextKat.targetMin = param;
        nextKat.targetMax = Number($('katrolTargetMaxInput').value) || 100;
      } else if (m === 'fixed_boost') {
        nextKat.fixedDelta = param;
      } else if (m === 'sqrt_curve') {
        nextKat.curveExponent = param;
      } else {
        nextKat.kkmFloorRatio = param;
      }
      var updatedExam = Object.assign({}, exam, { katrol: nextKat });
      var keysMap = {};
      for (var k = 0; k < state.activeKeys.length; k++) keysMap[state.activeKeys[k].kodePaket] = state.activeKeys[k].daftarKunci;
      db.saveExamWithKeys(updatedExam, keysMap).then(function () {
        return db.getExamsList();
      }).then(function (list) {
        state.exams = list;
        return refreshActiveExamData();
      }).then(function () {
        renderNilaiView();
        showToast(nextKat.enabled ? 'Katrol nilai diterapkan.' : 'Katrol nilai dinonaktifkan.', 'success');
      });
    });

    // Analisis Controls
    $('analisisFilterKelas').addEventListener('change', function () { state.analisisFilter.kelas = this.value; renderAnalisisView(); });
    $('analisisFilterPaket').addEventListener('change', function () { state.analisisFilter.paket = this.value; renderAnalisisView(); });
    $('btnExportAnalisisCsv').addEventListener('click', function () {
      var exam = getActiveExam();
      if (exam && state.activeAnalysis) exp.exportAnalysisCsv(exam, state.activeAnalysis);
    });
    $('btnExportAnalisisPdf').addEventListener('click', function () {
      var exam = getActiveExam();
      if (exam && state.activeAnalysis) exp.openOfficialReportPrint(exam, state.activeAnalysis, state.activeScans, state.profile, state.analisisFilter.kelas);
    });

    // Ujian & Kunci Controls
    if (global.KoreksiPhotoWizard) {
      global.KoreksiPhotoWizard.bindWizardEvents();
    }
    $('btnOpenPhotoWizard').addEventListener('click', function () {
      if (!global.KoreksiPhotoWizard) return;
      global.KoreksiPhotoWizard.open({
        toast: showToast,
        onSaved: function (saved, goToScanner) {
          state.activeExamId = saved.idUjian;
          state.editingExamId = saved.idUjian;
          state.examFormOpen = false;
          db.getExamsList().then(function (list) {
            state.exams = list;
            return refreshActiveExamData();
          }).then(function () {
            if (goToScanner) switchView('scan');
            else renderCurrentView();
          });
        }
      });
    });
    $('btnNewExam').addEventListener('click', function () { startNewExamForm(true); });
    $('btnPresetAsasMojokerto').addEventListener('click', applyPresetAsasMojokerto);
    $('btnToggleExamForm').addEventListener('click', function () {
      state.examFormOpen = !state.examFormOpen;
      syncExamFormVisibility();
    });
    $('examFormJudul').addEventListener('input', function () { this.classList.remove('input-invalid'); });
    $('examFormJumlahSoal').addEventListener('change', renderKeyEditorGrid);
    $('examFormJumlahOpsi').addEventListener('change', renderKeyEditorGrid);
    $('examFormJumlahPaket').addEventListener('change', renderKeyEditorGrid);
    $('examFormPgKompleksMulai').addEventListener('change', renderKeyEditorGrid);
    $('btnSaveExam').addEventListener('click', saveExamForm);

    $('keyPaketTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-key-tab]');
      if (!btn) return;
      state.activeKeyTab = btn.getAttribute('data-key-tab');
      renderKeyEditorGrid();
    });

    $('keyGridBox').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-kq]');
      if (!btn) return;
      var q = parseInt(btn.getAttribute('data-kq'), 10);
      var opt = btn.getAttribute('data-kopt');
      var isComplex = btn.getAttribute('data-kcomplex') === '1';
      if (isComplex && opt !== '*') {
        var cur = String(state.editingExamKeys[state.activeKeyTab][q] || '');
        if (cur === '*') cur = '';
        if (cur.indexOf(opt) !== -1) cur = cur.replace(opt, '');
        else cur = psy.normalizeMultiAnswer(cur + opt);
        state.editingExamKeys[state.activeKeyTab][q] = cur || opt;
      } else {
        state.editingExamKeys[state.activeKeyTab][q] = opt;
      }
      renderKeyEditorGrid();
    });

    $('btnApplyQuickKey').addEventListener('click', function () {
      var raw = $('keyQuickString').value.toUpperCase().trim();
      var qCount = Math.min(100, Math.max(5, parseInt($('examFormJumlahSoal').value, 10) || 40));
      var arr = state.editingExamKeys[state.activeKeyTab] || initDefaultKeyArr(qCount);
      var tokens = raw.indexOf(' ') !== -1 ? raw.split(/\s+/) : raw.replace(/[^A-E*]/g, '').split('');
      var applied = 0;
      for (var i = 0; i < Math.min(qCount, tokens.length); i++) {
        var clean = tokens[i].replace(/[^A-E*]/g, '');
        if (clean) {
          arr[i] = clean === '*' ? '*' : psy.normalizeMultiAnswer(clean);
          applied++;
        }
      }
      state.editingExamKeys[state.activeKeyTab] = arr;
      renderKeyEditorGrid();
      showToast('Kunci Paket ' + state.activeKeyTab + ' diterapkan (' + applied + ' soal).', 'success');
    });

    $('btnScanKeyMaster').addEventListener('click', function () {
      state.keyScanExamConfig = {
        jumlahSoal: Math.min(100, Math.max(5, parseInt($('examFormJumlahSoal').value, 10) || 40)),
        jumlahOpsi: parseInt($('examFormJumlahOpsi').value, 10) === 5 ? 5 : 4,
        jumlahPaket: Math.min(4, Math.max(1, parseInt($('examFormJumlahPaket').value, 10) || 1)),
        pgKompleksMulai: Math.max(0, parseInt($('examFormPgKompleksMulai').value, 10) || 0)
      };
      state.isScanningKeyFromCamera = true;
      showToast('Pindai LJK Kunci Master Paket ' + state.activeKeyTab + '.', 'info');
      switchView('scan');
    });

    $('ujianListBox').addEventListener('click', function (e) {
      var useBtn = e.target.closest('.btn-use-exam');
      var editBtn = e.target.closest('.btn-edit-exam');
      var delBtn = e.target.closest('.btn-del-exam');
      if (useBtn) {
        state.activeExamId = useBtn.getAttribute('data-id');
        refreshActiveExamData().then(function () {
          renderUjianView();
          showToast('Sesi ujian aktif diganti.', 'success');
        });
      } else if (editBtn) {
        loadExamIntoForm(editBtn.getAttribute('data-id'));
      } else if (delBtn) {
        var id = delBtn.getAttribute('data-id');
        if (global.confirm('Hapus ujian ' + id + ' beserta seluruh hasil scannya?')) {
          db.deleteExamCascade(id).then(function () {
            return db.getExamsList();
          }).then(function (list) {
            state.exams = list;
            if (state.activeExamId === id) state.activeExamId = list[0] ? list[0].idUjian : null;
            return refreshActiveExamData();
          }).then(function () {
            renderUjianView();
            showToast('Ujian dihapus.', 'info');
          });
        }
      }
    });

    // Cetak LJK
    $('cetakModeSelect').addEventListener('change', function () {
      $('cetakKelasWrap').style.display = this.value === 'KELAS' ? 'block' : 'none';
      $('cetakSiswaWrap').style.display = this.value === 'SISWA' ? 'block' : 'none';
      updateLjkPreviewCanvas();
    });
    $('cetakKelasSelect').addEventListener('change', updateLjkPreviewCanvas);
    $('cetakSiswaSelect').addEventListener('change', updateLjkPreviewCanvas);

    $('btnPrintLjkPdf').addEventListener('click', function () {
      var exam = getActiveExam() || { judulUjian: 'CONTOH LJK', mapel: 'Umum', idUjian: 'UJN-DEMO', jumlahSoal: 40, jumlahOpsi: 4, jumlahPaket: 1 };
      var mode = $('cetakModeSelect').value;
      var isNativeApk = Boolean(global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid());
      var preWin = (mode !== 'BLANKO' && !isNativeApk) ? global.open('', '_blank') : null;
      if (preWin) {
        preWin.document.write('<p style="font-family:sans-serif;padding:20px">Menyiapkan lembar LJK A4 untuk dicetak...</p>');
      }
      if (mode === 'BLANKO') {
        gen.printLjkBatch(exam, [null], state.profile);
      } else if (mode === 'SISWA') {
        db.findStudentByNis($('cetakSiswaSelect').value).then(function (stu) {
          gen.printLjkBatch(exam, [stu], state.profile, preWin);
        }).catch(function () {
          if (preWin && !preWin.closed) preWin.close();
        });
      } else {
        db.getStudentsPage({ kelas: $('cetakKelasSelect').value, page: 1, limit: 200 }).then(function (res) {
          gen.printLjkBatch(exam, res.items, state.profile, preWin);
        }).catch(function () {
          if (preWin && !preWin.closed) preWin.close();
        });
      }
    });

    $('btnDownloadLjkPng').addEventListener('click', function () {
      var canvas = $('cetakPreviewCanvas');
      var dataUrl = canvas.toDataURL('image/png');
      if (global.KoreksiAndroid && global.KoreksiAndroid.saveOrShareFile) {
        global.KoreksiAndroid.saveOrShareFile('Template_LJK_A4.png', dataUrl, 'image/png', true);
        return;
      }
      var link = document.createElement('a');
      link.download = 'Template_LJK_A4.png';
      link.href = dataUrl;
      link.click();
    });

    // Siswa Controls
    $('siswaFilterKelas').addEventListener('change', function () { state.studentFilter.kelas = this.value; state.studentFilter.page = 1; renderSiswaView(); });
    $('siswaSearchInput').addEventListener('input', function () { state.studentFilter.search = this.value; state.studentFilter.page = 1; renderSiswaView(); });
    $('siswaPrevPage').addEventListener('click', function () { state.studentFilter.page--; renderSiswaView(); });
    $('siswaNextPage').addEventListener('click', function () { state.studentFilter.page++; renderSiswaView(); });
    $('btnExportSiswaCsv').addEventListener('click', function () {
      db.loadAllStudentsCached().then(function (all) { exp.exportStudentsTemplateCsv(all); });
    });

    $('btnSaveStudentForm').addEventListener('click', function () {
      var stu = {
        nis: $('stuFormNis').value,
        nisn: $('stuFormNisn').value,
        nama: $('stuFormNama').value,
        kelas: $('stuFormKelas').value,
        jenisKelamin: $('stuFormJk').value,
        noHpWali: $('stuFormHp').value
      };
      db.saveStudent(stu).then(function () {
        $('studentModal').classList.remove('open');
        renderSiswaView();
        showToast('Data siswa disimpan.', 'success');
      }).catch(function (err) {
        showToast(err.message, 'error');
      });
    });

    $('btnOpenAddStudent').addEventListener('click', function () {
      $('stuFormNis').value = '';
      $('stuFormNisn').value = '';
      $('stuFormNama').value = '';
      $('stuFormKelas').value = 'VII-A';
      $('stuFormJk').value = 'L';
      $('stuFormHp').value = '';
      $('studentModal').classList.add('open');
    });

    $('btnCloseStudentModal').addEventListener('click', function () {
      $('studentModal').classList.remove('open');
    });

    $('siswaTableBody').addEventListener('click', function (e) {
      var btn = e.target.closest('.btn-edit-stu');
      if (!btn) return;
      db.findStudentByNis(btn.getAttribute('data-nis')).then(function (s) {
        if (!s) return;
        $('stuFormNis').value = s.nis;
        $('stuFormNisn').value = s.nisn || '';
        $('stuFormNama').value = s.nama;
        $('stuFormKelas').value = s.kelas;
        $('stuFormJk').value = s.jenisKelamin || 'L';
        $('stuFormHp').value = s.noHpWali || '';
        $('studentModal').classList.add('open');
      });
    });

    $('importSiswaCsvInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        var parsed = parseCsvText(ev.target.result);
        if (parsed.length === 0) {
          showToast('File CSV kosong atau header tidak cocok.', 'error');
          return;
        }
        var replace = global.confirm('Ditemukan ' + parsed.length + ' siswa di CSV. Klik OK untuk MENGGANTI seluruh daftar siswa, atau Batal untuk MENGGABUNG/UPDATE.');
        db.importStudentsRows(parsed, replace).then(function (cnt) {
          renderSiswaView();
          showToast('Berhasil mengimpor ' + cnt + ' siswa.', 'success');
        });
      };
      reader.readAsText(file, 'UTF-8');
      e.target.value = '';
    });

    // Pengaturan & Backup
    $('btnSaveProfile').addEventListener('click', function () {
      db.saveSchoolProfile({
        namaSekolah: $('profNamaSekolah').value.trim() || 'SMP NEGERI 1 GONDANG',
        alamat: $('profAlamat').value.trim(),
        namaKepsek: $('profKepsek').value.trim(),
        nipKepsek: $('profNipKepsek').value.trim(),
        namaGuruDefault: $('profGuru').value.trim(),
        nipGuruDefault: $('profNipGuru').value.trim(),
        geminiApiKey: $('profGeminiApiKey').value.trim()
      }).then(function (saved) {
        state.profile = saved;
        showToast('Profil sekolah & konfigurasi disimpan.', 'success');
      });
    });

    $('btnBackupJson').addEventListener('click', function () {
      db.exportFullBackup().then(function (pkg) {
        var fname = 'Backup_KoreksiLJK_' + new Date().toISOString().slice(0, 10) + '.json';
        var jsonText = JSON.stringify(pkg, null, 2);
        if (global.KoreksiAndroid && global.KoreksiAndroid.saveOrShareFile) {
          return global.KoreksiAndroid.saveOrShareFile(fname, jsonText, 'application/json', false);
        }
        var blob = new Blob([jsonText], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fname;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      });
    });

    if ($('btnCheckAndroidCamera')) {
      $('btnCheckAndroidCamera').addEventListener('click', function () {
        var permPromise = global.KoreksiAndroid
          ? global.KoreksiAndroid.ensureCameraPermission()
          : Promise.resolve({ granted: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), camera: 'web', photos: 'web' });
        permPromise.then(function (res) {
          var txt = res.granted
            ? 'Aktif (Kamera: ' + res.camera + ', Galeri: ' + res.photos + ')'
            : 'Ditolak (' + (res.error || 'Buka Setelan Izin Aplikasi di HP') + ')';
          if ($('androidCameraStatus')) $('androidCameraStatus').textContent = txt;
          showToast(res.granted ? 'Izin kamera & galeri Android aktif.' : txt, res.granted ? 'success' : 'warn');
        });
      });
    }

    $('restoreJsonInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var obj = JSON.parse(ev.target.result);
          db.restoreFullBackup(obj).then(function () {
            return loadInitialData();
          }).then(function () {
            renderCurrentView();
            showToast('Backup berhasil dipulihkan!', 'success');
          });
        } catch (err) {
          showToast('Gagal memulihkan backup: ' + err.message, 'error');
        }
      };
      reader.readAsText(file, 'UTF-8');
      e.target.value = '';
    });

    // PWA Install Prompt
    global.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if ($('btnInstallPwa')) $('btnInstallPwa').style.display = 'inline-flex';
    });

    $('btnInstallPwa').addEventListener('click', function () {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      state.deferredInstallPrompt.userChoice.then(function () {
        state.deferredInstallPrompt = null;
        $('btnInstallPwa').style.display = 'none';
      });
    });
  }

  function parseCsvText(text) {
    var lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    if (lines.length < 2) return [];
    var sep = lines[0].indexOf(';') !== -1 ? ';' : ',';
    var headers = lines[0].split(sep).map(function (h) { return h.trim().toLowerCase(); });
    var out = [];
    for (var i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      var cols = lines[i].split(sep);
      var rowObj = {};
      for (var c = 0; c < headers.length; c++) {
        rowObj[headers[c]] = (cols[c] || '').replace(/^"|"$/g, '').trim();
      }
      out.push({
        nis: rowObj.nis || '',
        nisn: rowObj.nisn || '',
        nama: rowObj.nama || rowObj['nama siswa'] || '',
        kelas: rowObj.kelas || '',
        jenisKelamin: rowObj['l/p'] || rowObj.jk || rowObj['jenis kelamin'] || 'L',
        noHpWali: rowObj['no hp wali'] || rowObj.hp || ''
      });
    }
    return out;
  }

  function registerServiceWorker() {
    if (global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid()) return;
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function bindAndroidBackNavigation() {
    if (!global.KoreksiAndroid || !global.KoreksiAndroid.bindBackButton) return;
    global.KoreksiAndroid.bindBackButton(function () {
      if ($('photoWizardModal') && $('photoWizardModal').classList.contains('open')) {
        $('btnClosePhotoWizard').click();
        return true;
      }
      if ($('scanDetailModal') && $('scanDetailModal').classList.contains('open')) {
        $('scanDetailModal').classList.remove('open');
        return true;
      }
      if ($('moreDrawer') && $('moreDrawer').classList.contains('open')) {
        closeMoreDrawer();
        return true;
      }
      if (state.view !== 'dashboard') {
        switchView('dashboard');
        return true;
      }
      return false;
    });
  }

  function bootApp() {
    bindEvents();
    bindAndroidBackNavigation();
    registerServiceWorker();
    loadInitialData().then(function () {
      return startNewExamForm(false);
    }).then(function () {
      switchView('dashboard');
    }).catch(function (err) {
      showToast('Gagal memuat database lokal: ' + err.message, 'error');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootApp);
  } else {
    bootApp();
  }
})(window);
