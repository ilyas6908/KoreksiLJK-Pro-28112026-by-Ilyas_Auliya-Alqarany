/**
 * KoreksiLJK Pro - Wizard Insert Template Kustom (Foto Kunci LJK)
 * Membaca struktur bagian soal sekaligus mengekstrak seluruh kunci jawaban objektif
 * (PG A-D/A-E, PG Kompleks, Benar/Salah, Menjodohkan) otomatis dari foto LJK,
 * baik via Gemini Vision AI (API Key opsional) maupun OMR Offline + Editor Bagian Cepat.
 */
(function (global) {
  'use strict';

  var ALL_LETTERS = ['A', 'B', 'C', 'D', 'E'];
  var TYPE_LABELS = {
    pg_single: 'Pilihan Ganda',
    pg_complex: 'PG Kompleks',
    true_false: 'Benar / Salah',
    matching: 'Menjodohkan',
    short_answer: 'Isian Singkat',
    essay: 'Uraian'
  };

  var wizState = {
    step: 1,
    photoDataUrl: '',
    rotationDeg: 0,
    camStream: null,
    analyzing: false,
    analysisMode: 'IDLE',
    summaryNote: '',
    metadata: {
      judulUjian: '',
      mapel: 'Bahasa Indonesia',
      guruPengampu: '',
      kktp: 75
    },
    sections: [],
    questions: [],
    onSavedCallback: null,
    toastFn: null
  };

  function $(id) { return document.getElementById(id); }

  function esc(v) {
    return global.KoreksiExport ? global.KoreksiExport.escHtml(v) : String(v || '');
  }

  function toast(msg, type) {
    if (typeof wizState.toastFn === 'function') wizState.toastFn(msg, type);
  }

  function stopWizardCamera() {
    if (wizState.camStream) {
      var tracks = wizState.camStream.getTracks();
      for (var i = 0; i < tracks.length; i++) tracks[i].stop();
      wizState.camStream = null;
    }
    var v = $('wizCameraVideo');
    if (v) v.srcObject = null;
    if ($('wizCamWrap')) $('wizCamWrap').style.display = 'none';
  }

  function defaultOptionFormatForType(qType) {
    if (qType === 'pg_complex') return '1234';
    if (qType === 'true_false') return 'BS';
    if (qType === 'matching') return 'MATCH';
    if (qType === 'short_answer' || qType === 'essay') return 'TEXT';
    return 'ABCD';
  }

  function allowedLettersForFormat(fmt) {
    if (fmt === 'BS') return ['A', 'B'];
    if (fmt === 'ABCDE' || fmt === '12345' || fmt === 'MATCH') return ['A', 'B', 'C', 'D', 'E'];
    if (fmt === 'TEXT') return [];
    return ['A', 'B', 'C', 'D'];
  }

  function normalizeExtractedKey(rawAnswer, sec) {
    var s = String(rawAnswer || '').trim();
    if (!s) return { key: '', confidence: 'unmarked' };
    var up = s.toUpperCase();

    if (sec.questionType === 'short_answer' || sec.questionType === 'essay') {
      return { key: s, confidence: 'high' };
    }

    if (sec.questionType === 'true_false' || sec.optionFormat === 'BS') {
      if (up === 'B' || up === 'BENAR' || up === 'TRUE' || up === 'T' || up === 'A' || up === '1') {
        return { key: 'A', confidence: 'high' };
      }
      if (up === 'S' || up === 'SALAH' || up === 'FALSE' || up === 'F' || up === '2') {
        return { key: 'B', confidence: 'high' };
      }
      return { key: 'A', confidence: 'uncertain' };
    }

    // Konversi angka 1..5 menjadi A..E
    var converted = up
      .replace(/1/g, 'A')
      .replace(/2/g, 'B')
      .replace(/3/g, 'C')
      .replace(/4/g, 'D')
      .replace(/5/g, 'E')
      .replace(/[^A-E]/g, '');

    var allowed = allowedLettersForFormat(sec.optionFormat);
    var filtered = [];
    for (var i = 0; i < converted.length; i++) {
      var ch = converted.charAt(i);
      if (allowed.indexOf(ch) !== -1 && filtered.indexOf(ch) === -1) {
        filtered.push(ch);
      }
    }

    if (filtered.length === 0) {
      return { key: allowed[0] || 'A', confidence: 'unmarked' };
    }

    if (sec.questionType === 'pg_complex' || sec.allowMultipleAnswers) {
      filtered.sort(function (a, b) { return ALL_LETTERS.indexOf(a) - ALL_LETTERS.indexOf(b); });
      return { key: filtered.join(''), confidence: 'high' };
    }

    return { key: filtered[0], confidence: filtered.length > 1 ? 'uncertain' : 'high' };
  }

  function buildQuestionsFromSections(sections, extractedMap, prevQuestions) {
    var prevByKey = {};
    for (var p = 0; p < (prevQuestions || []).length; p++) {
      var pq = prevQuestions[p];
      prevByKey[(pq.sectionId || '') + ':' + (pq.displayNumber || pq.number)] = pq;
    }

    var out = [];
    var seq = 1;
    for (var s = 0; s < sections.length; s++) {
      var sec = sections[s];
      var start = Math.max(1, parseInt(sec.startNumber, 10) || 1);
      var end = Math.max(start, Math.min(start + 99, parseInt(sec.endNumber, 10) || start));
      var isMulti = sec.questionType === 'pg_complex' || Boolean(sec.allowMultipleAnswers);
      var isText = sec.questionType === 'short_answer' || sec.questionType === 'essay';
      var allowed = allowedLettersForFormat(sec.optionFormat);

      for (var disp = start; disp <= end; disp++) {
        var mapKey = s + ':' + disp;
        var numKey = 'N:' + disp;
        var ext = extractedMap ? (extractedMap[mapKey] || (!isText ? extractedMap[numKey] : null)) : null;
        var prev = prevByKey[sec.id + ':' + disp];

        var keyVal = '';
        var conf = 'high';
        if (ext) {
          var norm = normalizeExtractedKey(ext.answer, sec);
          keyVal = norm.key;
          conf = ext.confidence || norm.confidence || 'high';
        } else if (prev) {
          var prevWasText = prev.questionType === 'short_answer' || prev.questionType === 'essay';
          if (prevWasText === isText) {
            if (isText) {
              keyVal = prev.keyVal;
              conf = prev.confidence || 'high';
            } else {
              var normPrev = normalizeExtractedKey(prev.keyVal, sec);
              keyVal = normPrev.key;
              conf = prev.confidence || normPrev.confidence || 'high';
            }
          } else if (!isText) {
            keyVal = isMulti ? ((allowed[0] || 'A') + (allowed[2] || 'C')) : (allowed[0] || 'A');
            conf = 'unmarked';
          }
        } else if (!isText) {
          keyVal = isMulti ? ((allowed[0] || 'A') + (allowed[2] || 'C')) : (allowed[0] || 'A');
          conf = 'unmarked';
        }

        if (isText && ext && ext.textAnswer) keyVal = String(ext.textAnswer);

        out.push({
          number: seq++,
          displayNumber: disp,
          sectionId: sec.id,
          sectionLabel: sec.sectionLabel,
          questionType: sec.questionType,
          optionFormat: sec.optionFormat,
          allowMultipleAnswers: isMulti,
          keyVal: keyVal,
          confidence: isText ? (keyVal ? 'high' : 'need_input') : conf,
          weight: prev ? prev.weight : (sec.questionType === 'essay' ? 5 : 1),
          topic: prev ? prev.topic : (sec.title || TYPE_LABELS[sec.questionType] || 'Materi Ujian')
        });
      }
    }
    return out.slice(0, 100);
  }

  function getAsasDefaultSections() {
    return [
      { id: 'sec-1', sectionLabel: 'I.', title: 'Pilihan Ganda', questionType: 'pg_single', startNumber: 1, endNumber: 30, optionFormat: 'ABCD', allowMultipleAnswers: false },
      { id: 'sec-2', sectionLabel: 'II.', title: 'PG Kompleks', questionType: 'pg_complex', startNumber: 31, endNumber: 40, optionFormat: '1234', allowMultipleAnswers: true },
      { id: 'sec-3', sectionLabel: 'III.', title: 'Uraian', questionType: 'essay', startNumber: 1, endNumber: 5, optionFormat: 'TEXT', allowMultipleAnswers: false }
    ];
  }

  function compressImageElement(img, rotateDeg) {
    var canvas = document.createElement('canvas');
    var maxDim = 1400;
    var scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    var w = Math.max(1, Math.round(img.width * scale));
    var h = Math.max(1, Math.round(img.height * scale));
    var rot = ((rotateDeg % 360) + 360) % 360;

    if (rot === 90 || rot === 270) {
      canvas.width = h;
      canvas.height = w;
    } else {
      canvas.width = w;
      canvas.height = h;
    }
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.88), canvas: canvas };
  }

  function callGeminiVisionExtract(apiKey, dataUrl) {
    var cleanBase64 = String(dataUrl || '').replace(/^data:[^;]+;base64,/, '');
    var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(apiKey);

    var promptText =
      'Anda adalah mesin pembaca Lembar Kunci LJK sekolah Indonesia. ' +
      'Analisis foto lembar kunci LJK ini secara teliti dan lakukan DUA tugas sekaligus:\n' +
      '1. Baca kop/judul ujian (templateName, subject) dan susun daftar sections secara berurutan:\n' +
      '   - pg_single (ABCD atau ABCDE)\n' +
      '   - pg_complex (opsi 1234/12345/ABCD/ABCDE dengan allowMultipleAnswers=true)\n' +
      '   - true_false (opsi BS untuk Benar/Salah)\n' +
      '   - matching (opsi MATCH / A-E untuk Menjodohkan)\n' +
      '   - short_answer (opsi TEXT untuk Isian Singkat)\n' +
      '   - essay (opsi TEXT untuk Uraian)\n' +
      '2. EKSTRAK SELURUH KUNCI JAWABAN OBJEKTIF yang dilingkari, disilang, dicentang, dihitamkan, atau ditulis di foto!\n' +
      '   - Masukkan ke array extractedKeys dengan sectionIndex (0-based), number (nomor soal di bagian itu), answer (contoh "C", atau "1,3" / "AC" untuk PG Kompleks, atau "B"/"S" untuk Benar/Salah), dan confidence ("high", "uncertain", atau "unmarked").\n' +
      '   - Untuk Isian Singkat, isi textAnswer bila terbaca di foto.';

    var body = {
      contents: [{
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } },
          { text: promptText }
        ]
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            templateName: { type: 'STRING' },
            subject: { type: 'STRING' },
            summaryNote: { type: 'STRING' },
            sections: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  sectionLabel: { type: 'STRING' },
                  title: { type: 'STRING' },
                  questionType: { type: 'STRING', enum: ['pg_single', 'pg_complex', 'true_false', 'matching', 'short_answer', 'essay'] },
                  startNumber: { type: 'INTEGER' },
                  endNumber: { type: 'INTEGER' },
                  optionFormat: { type: 'STRING', enum: ['ABCD', 'ABCDE', '1234', '12345', 'BS', 'MATCH', 'TEXT'] },
                  allowMultipleAnswers: { type: 'BOOLEAN' }
                },
                required: ['sectionLabel', 'title', 'questionType', 'startNumber', 'endNumber', 'optionFormat', 'allowMultipleAnswers']
              }
            },
            extractedKeys: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  sectionIndex: { type: 'INTEGER' },
                  number: { type: 'INTEGER' },
                  answer: { type: 'STRING' },
                  textAnswer: { type: 'STRING' },
                  confidence: { type: 'STRING', enum: ['high', 'uncertain', 'unmarked'] }
                },
                required: ['sectionIndex', 'number', 'answer', 'confidence']
              }
            }
          },
          required: ['templateName', 'sections', 'extractedKeys']
        }
      }
    };

    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().then(function (json) {
        if (!res.ok) {
          var errMsg = (json && json.error && json.error.message) || ('HTTP ' + res.status);
          throw new Error(errMsg);
        }
        var txt = json && json.candidates && json.candidates[0] &&
          json.candidates[0].content && json.candidates[0].content.parts &&
          json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text;
        if (!txt) throw new Error('Respon Gemini AI kosong.');
        return JSON.parse(txt);
      });
    });
  }

  function runPhotoAnalysis(sourceCanvas) {
    wizState.analyzing = true;
    setWizardStep(2);

    global.KoreksiDB.getSchoolProfile().then(function (prof) {
      var apiKey = String((prof && prof.geminiApiKey) || '').trim();
      var useAi = Boolean(apiKey && navigator.onLine !== false);

      if (useAi) {
        return callGeminiVisionExtract(apiKey, wizState.photoDataUrl).then(function (aiRes) {
          var sections = (aiRes.sections || []).map(function (s, idx) {
            return {
              id: 'sec-' + (idx + 1),
              sectionLabel: s.sectionLabel || ((idx + 1) + '.'),
              title: s.title || TYPE_LABELS[s.questionType] || 'Bagian',
              questionType: s.questionType || 'pg_single',
              startNumber: Math.max(1, parseInt(s.startNumber, 10) || 1),
              endNumber: Math.max(1, parseInt(s.endNumber, 10) || 20),
              optionFormat: s.optionFormat || defaultOptionFormatForType(s.questionType),
              allowMultipleAnswers: s.questionType === 'pg_complex' || Boolean(s.allowMultipleAnswers)
            };
          });
          if (sections.length === 0) sections = getAsasDefaultSections();

          var extMap = {};
          var keysArr = aiRes.extractedKeys || [];
          for (var k = 0; k < keysArr.length; k++) {
            var ek = keysArr[k];
            extMap[ek.sectionIndex + ':' + ek.number] = ek;
            extMap['N:' + ek.number] = ek;
          }

          wizState.analysisMode = 'AI_VISION';
          wizState.metadata.judulUjian = aiRes.templateName || 'Template Foto Kunci LJK';
          if (aiRes.subject) wizState.metadata.mapel = aiRes.subject;
          wizState.summaryNote = aiRes.summaryNote || ('AI Vision mengekstrak ' + sections.length + ' bagian & kunci jawaban objektif otomatis.');
          wizState.sections = sections;
          wizState.questions = buildQuestionsFromSections(sections, extMap, []);
          wizState.analyzing = false;
          setWizardStep(3);
        }).catch(function (err) {
          toast('AI Vision gagal (' + err.message + '). Beralih ke mode Offline OMR.', 'warn');
          runOfflineAnalysisFallback(sourceCanvas);
        });
      }

      runOfflineAnalysisFallback(sourceCanvas);
    });
  }

  function runOfflineAnalysisFallback(sourceCanvas) {
    try {
      var omrCfg = { jumlahSoal: 40, jumlahOpsi: 4, jumlahPaket: 1, pgKompleksMulai: 31 };
      var omrRes = global.KoreksiOMR.analyzeLjkSource(sourceCanvas, omrCfg, null);
      if (omrRes.fiducialsFound) {
        var secs = [
          { id: 'sec-1', sectionLabel: 'I.', title: 'Pilihan Ganda', questionType: 'pg_single', startNumber: 1, endNumber: 30, optionFormat: 'ABCD', allowMultipleAnswers: false },
          { id: 'sec-2', sectionLabel: 'II.', title: 'PG Kompleks', questionType: 'pg_complex', startNumber: 31, endNumber: 40, optionFormat: '1234', allowMultipleAnswers: true }
        ];
        var extMap = {};
        for (var i = 0; i < omrRes.answers.length; i++) {
          var sIdx = i < 30 ? 0 : 1;
          var a = omrRes.answers[i];
          extMap[sIdx + ':' + (i + 1)] = {
            answer: (a && a !== '?') ? a : 'A',
            confidence: (a && a !== '?') ? 'high' : 'unmarked'
          };
        }
        wizState.analysisMode = 'OFFLINE_OMR';
        wizState.metadata.judulUjian = 'Template Kunci OMR Offline';
        wizState.summaryNote = 'Terdeteksi LJK ber-4 sudut kalibrasi! Seluruh kunci objektif (1–40) diekstrak secara offline.';
        wizState.sections = secs;
        wizState.questions = buildQuestionsFromSections(secs, extMap, []);
        wizState.analyzing = false;
        setWizardStep(3);
        return;
      }
    } catch (e) { /* lanjut ke editor bagian offline */ }

    var fallbackSecs = getAsasDefaultSections();
    wizState.analysisMode = 'OFFLINE_MANUAL';
    wizState.metadata.judulUjian = 'Template Kustom LJK Foto';
    wizState.summaryNote = 'Mode Offline (tanpa Gemini API Key). Foto tersimpan sebagai referensi—sesuaikan struktur bagian atau masukkan API Key di Profil & APK agar foto bebas terbaca otomatis.';
    wizState.sections = fallbackSecs;
    wizState.questions = buildQuestionsFromSections(fallbackSecs, {}, []);
    wizState.analyzing = false;
    setWizardStep(3);
  }

  function handleImageLoaded(img) {
    var res = compressImageElement(img, wizState.rotationDeg);
    wizState.photoDataUrl = res.dataUrl;
    runPhotoAnalysis(res.canvas);
  }

  function loadSampleLjkWithKeys() {
    var sampleExam = {
      judulUjian: 'ASAS I BAHASA INDONESIA (KUNCI)',
      mapel: 'Bahasa Indonesia',
      idUjian: 'KUNCI-MASTER',
      jumlahSoal: 40,
      jumlahOpsi: 4,
      jumlahPaket: 1,
      pgKompleksMulai: 31
    };
    var sampleKeys = [
      'B','D','A','C','B','A','D','C','A','B',
      'C','D','A','B','C','D','B','A','C','D',
      'B','A','D','C','B','A','C','D','A','B',
      'AC','BD','ABD','BC','AD','ABC','CD','ACD','BCD','AB'
    ];
    var cvs = global.KoreksiLJKGen.renderLjkCanvas({
      exam: sampleExam,
      student: null,
      highlightPaket: 'A',
      prefillAnswers: sampleKeys
    });
    wizState.photoDataUrl = cvs.toDataURL('image/jpeg', 0.9);
    runPhotoAnalysis(cvs);
  }

  function setWizardStep(stepNum) {
    wizState.step = stepNum;
    renderWizardModal();
  }

  function renderWizardModal() {
    var modal = $('photoWizardModal');
    if (!modal) return;
    modal.classList.add('open');

    var pills = modal.querySelectorAll('.wiz-step-pill');
    for (var i = 0; i < pills.length; i++) {
      var sn = parseInt(pills[i].getAttribute('data-wstep'), 10);
      pills[i].classList.toggle('active', sn === wizState.step);
      pills[i].classList.toggle('done', sn < wizState.step);
    }

    $('wizStep1').style.display = wizState.step === 1 ? 'block' : 'none';
    $('wizStep2').style.display = wizState.step === 2 ? 'block' : 'none';
    $('wizStep3').style.display = wizState.step === 3 ? 'block' : 'none';

    if (wizState.step === 1) {
      $('wizRotateBadge').textContent = wizState.rotationDeg + '°';
      global.KoreksiDB.getSchoolProfile().then(function (prof) {
        var hasKey = Boolean(prof && prof.geminiApiKey);
        $('wizModeHint').textContent = hasKey
          ? 'Mode Aktif: AI Vision Gemini siap membaca struktur & kunci objektif dari foto LJK apa saja.'
          : 'Mode Offline: Bisa membaca kunci OMR terkalibrasi, atau isi Gemini API Key di Pengaturan untuk membaca foto LJK bebas.';
      });
    } else if (wizState.step === 3) {
      renderWizardStep3();
    }
  }

  function renderWizardStep3() {
    $('wizMetaJudul').value = wizState.metadata.judulUjian || '';
    $('wizMetaMapel').value = wizState.metadata.mapel || 'Bahasa Indonesia';
    $('wizMetaKktp').value = String(wizState.metadata.kktp || 75);
    $('wizSummaryBanner').textContent = wizState.summaryNote;

    if ($('wizPhotoThumb')) {
      $('wizPhotoThumb').src = wizState.photoDataUrl || '';
      $('wizPhotoThumb').style.display = wizState.photoDataUrl ? 'block' : 'none';
    }

    // Hitung ringkasan otomatis
    var objTotal = 0;
    var objAuto = 0;
    var objUncertain = 0;
    var nonObjCount = 0;

    for (var q = 0; q < wizState.questions.length; q++) {
      var item = wizState.questions[q];
      if (item.questionType === 'short_answer' || item.questionType === 'essay') {
        nonObjCount++;
      } else {
        objTotal++;
        if (item.confidence === 'high') objAuto++;
        else objUncertain++;
      }
    }

    $('wizCountObjAuto').textContent = objAuto + ' / ' + objTotal;
    $('wizCountUncertain').textContent = String(objUncertain);
    $('wizCountNonObj').textContent = String(nonObjCount);

    // Render editor bagian soal
    var secRows = [];
    for (var s = 0; s < wizState.sections.length; s++) {
      var sec = wizState.sections[s];
      secRows.push(
        '<div class="wiz-sec-row" data-sec-idx="' + s + '">' +
          '<input class="input wiz-sec-lbl" value="' + esc(sec.sectionLabel) + '" title="Label Bagian" />' +
          '<select class="input wiz-sec-type">' +
            '<option value="pg_single"' + (sec.questionType === 'pg_single' ? ' selected' : '') + '>PG Tunggal</option>' +
            '<option value="pg_complex"' + (sec.questionType === 'pg_complex' ? ' selected' : '') + '>PG Kompleks</option>' +
            '<option value="true_false"' + (sec.questionType === 'true_false' ? ' selected' : '') + '>Benar / Salah</option>' +
            '<option value="matching"' + (sec.questionType === 'matching' ? ' selected' : '') + '>Menjodohkan</option>' +
            '<option value="short_answer"' + (sec.questionType === 'short_answer' ? ' selected' : '') + '>Isian Singkat</option>' +
            '<option value="essay"' + (sec.questionType === 'essay' ? ' selected' : '') + '>Uraian</option>' +
          '</select>' +
          '<select class="input wiz-sec-fmt">' +
            '<option value="ABCD"' + (sec.optionFormat === 'ABCD' ? ' selected' : '') + '>A–D</option>' +
            '<option value="ABCDE"' + (sec.optionFormat === 'ABCDE' ? ' selected' : '') + '>A–E</option>' +
            '<option value="1234"' + (sec.optionFormat === '1234' ? ' selected' : '') + '>1–4</option>' +
            '<option value="12345"' + (sec.optionFormat === '12345' ? ' selected' : '') + '>1–5</option>' +
            '<option value="BS"' + (sec.optionFormat === 'BS' ? ' selected' : '') + '>B / S</option>' +
            '<option value="MATCH"' + (sec.optionFormat === 'MATCH' ? ' selected' : '') + '>Jodoh</option>' +
            '<option value="TEXT"' + (sec.optionFormat === 'TEXT' ? ' selected' : '') + '>Teks</option>' +
          '</select>' +
          '<input type="number" class="input wiz-sec-start" min="1" max="200" value="' + sec.startNumber + '" title="No Mulai" />' +
          '<input type="number" class="input wiz-sec-end" min="1" max="200" value="' + sec.endNumber + '" title="No Akhir" />' +
          '<button type="button" class="btn btn-sm btn-danger wiz-sec-del" data-idx="' + s + '">Hapus</button>' +
        '</div>'
      );
    }
    $('wizSectionsBox').innerHTML = secRows.join('');

    // Render Ringkasan Kunci Objektif (Otomatis Terisi)
    var objHtml = [];
    var nonObjHtml = [];

    for (var qi = 0; qi < wizState.questions.length; qi++) {
      var it = wizState.questions[qi];
      var isText = it.questionType === 'short_answer' || it.questionType === 'essay';

      if (isText) {
        nonObjHtml.push(
          '<div class="wiz-text-row">' +
            '<div class="wiz-text-head">' +
              '<strong>' + esc(it.sectionLabel) + ' No. ' + it.displayNumber + ' (' + esc(TYPE_LABELS[it.questionType]) + ')</strong>' +
              '<label class="inline-wt">Bobot: <input type="number" class="input input-wt" min="0.5" step="0.5" data-widx="' + qi + '" value="' + it.weight + '" /></label>' +
            '</div>' +
            '<input class="input wiz-text-ans" data-tidx="' + qi + '" value="' + esc(it.keyVal) + '" placeholder="' + (it.questionType === 'short_answer' ? 'Tulis jawaban singkat (pisahkan | jika ada variasi)...' : 'Tulis rubrik / kata kunci uraian...') + '" />' +
          '</div>'
        );
      } else {
        var allowed = allowedLettersForFormat(it.optionFormat);
        var btns = [];
        for (var o = 0; o < allowed.length; o++) {
          var ltr = allowed[o];
          var lbl = ltr;
          if (it.optionFormat === 'BS') lbl = ltr === 'A' ? 'B' : 'S';
          else if (it.optionFormat === '1234' || it.optionFormat === '12345') lbl = String(o + 1);
          var isSel = it.allowMultipleAnswers ? (it.keyVal.indexOf(ltr) !== -1) : (it.keyVal === ltr);
          btns.push('<button type="button" class="opt-pill' + (isSel ? ' selected' : '') + '" data-wqi="' + qi + '" data-wopt="' + ltr + '">' + lbl + '</button>');
        }
        var rowCls = 'touch-q-row' + (it.confidence === 'uncertain' || it.confidence === 'unmarked' ? ' q-warn' : ' q-ok');
        objHtml.push(
          '<div class="' + rowCls + '">' +
            '<span class="q-num">' + esc(it.sectionLabel) + it.displayNumber + '</span>' +
            '<div class="q-opts">' + btns.join('') + '</div>' +
          '</div>'
        );
      }
    }

    $('wizObjKeysBox').innerHTML = objHtml.length
      ? objHtml.join('')
      : '<div class="empty-state-box">Tidak ada bagian soal objektif.</div>';
    $('wizNonObjKeysBox').innerHTML = nonObjHtml.length
      ? nonObjHtml.join('')
      : '<div class="empty-state-box">Tidak ada soal Isian Singkat atau Uraian pada template ini—Anda dapat langsung menyimpan!</div>';
  }

  function saveWizardToDatabase(goToScanner) {
    var judul = $('wizMetaJudul').value.trim() || 'Template LJK Kustom';
    var mapel = $('wizMetaMapel').value.trim() || 'Umum';
    var kktp = Number($('wizMetaKktp').value) || 75;

    if (wizState.questions.length === 0) {
      toast('Minimal harus ada 1 soal sebelum disimpan.', 'warn');
      return;
    }

    var hasFiveOpts = wizState.sections.some(function (s) {
      return s.optionFormat === 'ABCDE' || s.optionFormat === '12345' || s.optionFormat === 'MATCH';
    });
    var firstComplexNum = 0;
    var keyArr = [];
    var metaArr = [];

    for (var i = 0; i < wizState.questions.length; i++) {
      var q = wizState.questions[i];
      if (!firstComplexNum && q.questionType === 'pg_complex') firstComplexNum = q.number;
      keyArr.push(q.keyVal || '');
      metaArr.push({
        number: q.number,
        displayNumber: q.displayNumber,
        sectionId: q.sectionId,
        sectionLabel: q.sectionLabel,
        questionType: q.questionType,
        optionFormat: q.optionFormat,
        allowMultipleAnswers: q.allowMultipleAnswers,
        textAnswer: (q.questionType === 'short_answer' || q.questionType === 'essay') ? q.keyVal : '',
        weight: q.weight || 1,
        topic: q.topic || 'Materi Ujian'
      });
    }

    global.KoreksiDB.getSchoolProfile().then(function (prof) {
      var payload = {
        judulUjian: judul,
        mapel: mapel,
        guruPengampu: (prof && prof.namaGuruDefault) || '',
        jumlahSoal: wizState.questions.length,
        jumlahOpsi: hasFiveOpts ? 5 : 4,
        jumlahPaket: 1,
        pgKompleksMulai: firstComplexNum,
        sections: wizState.sections,
        questionMeta: metaArr,
        sourcePhotoSummary: wizState.summaryNote,
        kktp: kktp,
        bobotBenar: 1,
        bobotSalah: 0,
        bobotKosong: 0
      };
      return global.KoreksiDB.saveExamWithKeys(payload, { A: keyArr });
    }).then(function (saved) {
      stopWizardCamera();
      $('photoWizardModal').classList.remove('open');
      toast('Template ' + saved.idUjian + ' (' + saved.jumlahSoal + ' soal) & seluruh kunci tersimpan!', 'success');
      if (typeof wizState.onSavedCallback === 'function') {
        wizState.onSavedCallback(saved, goToScanner);
      }
    }).catch(function (err) {
      toast('Gagal menyimpan template foto: ' + err.message, 'error');
    });
  }

  function bindWizardEvents() {
    $('btnClosePhotoWizard').addEventListener('click', function () {
      stopWizardCamera();
      $('photoWizardModal').classList.remove('open');
    });

    function loadDataUrlIntoWizard(dataUrl) {
      if (!dataUrl) return;
      stopWizardCamera();
      var img = new Image();
      img.onload = function () { handleImageLoaded(img); };
      img.onerror = function () { toast('Gambar tidak valid.', 'error'); };
      img.src = dataUrl;
    }

    $('wizFileCamera').addEventListener('click', function (e) {
      if (global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid()) {
        e.preventDefault();
        global.KoreksiAndroid.capturePhotoDataUrl('CAMERA').then(loadDataUrlIntoWizard).catch(function (err) {
          toast('Kamera Android gagal: ' + err.message, 'warn');
        });
      }
    });
    $('wizFileGallery').addEventListener('click', function (e) {
      if (global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid()) {
        e.preventDefault();
        global.KoreksiAndroid.capturePhotoDataUrl('PHOTOS').then(loadDataUrlIntoWizard).catch(function (err) {
          toast('Galeri Android gagal: ' + err.message, 'warn');
        });
      }
    });

    $('wizFileCamera').addEventListener('change', handleFileEvent);
    $('wizFileGallery').addEventListener('change', handleFileEvent);

    function handleFileEvent(e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      stopWizardCamera();
      var reader = new FileReader();
      reader.onload = function (ev) {
        loadDataUrlIntoWizard(ev.target.result);
      };
      reader.readAsDataURL(f);
      e.target.value = '';
    }

    $('btnWizRotate').addEventListener('click', function () {
      wizState.rotationDeg = (wizState.rotationDeg + 90) % 360;
      $('wizRotateBadge').textContent = wizState.rotationDeg + '°';
    });

    $('btnWizStartCam').addEventListener('click', function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('Kamera live tidak tersedia; gunakan tombol Foto Kamera HP.', 'warn');
        return;
      }
      stopWizardCamera();
      var permPromise = global.KoreksiAndroid
        ? global.KoreksiAndroid.ensureCameraPermission()
        : Promise.resolve({ granted: true });

      permPromise.then(function (perm) {
        if (!perm.granted) {
          throw new Error('Izin kamera Android ditolak. Aktifkan izin Kamera atau pakai Foto Kamera HP.');
        }
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      }).then(function (stream) {
        wizState.camStream = stream;
        var v = $('wizCameraVideo');
        v.srcObject = stream;
        v.play();
        $('wizCamWrap').style.display = 'block';
      }).catch(function (err) {
        toast('Kamera tidak dapat dibuka: ' + err.message, 'warn');
      });
    });

    $('btnWizSnapCam').addEventListener('click', function () {
      var v = $('wizCameraVideo');
      if (!v || !v.videoWidth) return;
      var cvs = document.createElement('canvas');
      cvs.width = v.videoWidth;
      cvs.height = v.videoHeight;
      cvs.getContext('2d').drawImage(v, 0, 0);
      stopWizardCamera();
      var img = new Image();
      img.onload = function () { handleImageLoaded(img); };
      img.src = cvs.toDataURL('image/jpeg', 0.9);
    });

    $('btnWizLoadSample').addEventListener('click', loadSampleLjkWithKeys);

    $('btnWizManualSections').addEventListener('click', function () {
      wizState.analysisMode = 'MANUAL';
      wizState.metadata.judulUjian = 'Template LJK Kustom';
      wizState.summaryNote = 'Penyusunan struktur bagian manual.';
      wizState.sections = getAsasDefaultSections();
      wizState.questions = buildQuestionsFromSections(wizState.sections, {}, []);
      setWizardStep(3);
    });

    $('btnWizAddSection').addEventListener('click', function () {
      var last = wizState.sections[wizState.sections.length - 1];
      var nextStart = last ? (last.endNumber + 1) : 1;
      var romans = ['I.', 'II.', 'III.', 'IV.', 'V.', 'VI.'];
      wizState.sections.push({
        id: 'sec-' + (wizState.sections.length + 1),
        sectionLabel: romans[wizState.sections.length] || ((wizState.sections.length + 1) + '.'),
        title: 'Bagian Baru',
        questionType: 'pg_single',
        startNumber: nextStart,
        endNumber: nextStart + 4,
        optionFormat: 'ABCD',
        allowMultipleAnswers: false
      });
      wizState.questions = buildQuestionsFromSections(wizState.sections, {}, wizState.questions);
      renderWizardStep3();
    });

    $('wizSectionsBox').addEventListener('change', function (e) {
      var row = e.target.closest('.wiz-sec-row');
      if (!row) return;
      var idx = parseInt(row.getAttribute('data-sec-idx'), 10);
      var sec = wizState.sections[idx];
      if (!sec) return;
      sec.sectionLabel = row.querySelector('.wiz-sec-lbl').value.trim() || sec.sectionLabel;
      var newType = row.querySelector('.wiz-sec-type').value;
      if (newType !== sec.questionType) {
        sec.questionType = newType;
        sec.optionFormat = defaultOptionFormatForType(newType);
        sec.allowMultipleAnswers = newType === 'pg_complex';
      } else {
        sec.optionFormat = row.querySelector('.wiz-sec-fmt').value;
      }
      sec.startNumber = Math.max(1, parseInt(row.querySelector('.wiz-sec-start').value, 10) || 1);
      sec.endNumber = Math.max(sec.startNumber, parseInt(row.querySelector('.wiz-sec-end').value, 10) || sec.startNumber);
      wizState.questions = buildQuestionsFromSections(wizState.sections, {}, wizState.questions);
      renderWizardStep3();
    });

    $('wizSectionsBox').addEventListener('click', function (e) {
      var btn = e.target.closest('.wiz-sec-del');
      if (!btn || wizState.sections.length <= 1) return;
      var idx = parseInt(btn.getAttribute('data-idx'), 10);
      wizState.sections.splice(idx, 1);
      wizState.questions = buildQuestionsFromSections(wizState.sections, {}, wizState.questions);
      renderWizardStep3();
    });

    $('wizObjKeysBox').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-wqi]');
      if (!btn) return;
      var qi = parseInt(btn.getAttribute('data-wqi'), 10);
      var opt = btn.getAttribute('data-wopt');
      var it = wizState.questions[qi];
      if (!it) return;
      if (it.allowMultipleAnswers) {
        var cur = String(it.keyVal || '');
        if (cur.indexOf(opt) !== -1) cur = cur.replace(opt, '');
        else cur = global.KoreksiPsikometri.normalizeMultiAnswer(cur + opt);
        it.keyVal = cur || opt;
      } else {
        it.keyVal = opt;
      }
      it.confidence = 'high';
      renderWizardStep3();
    });

    $('wizNonObjKeysBox').addEventListener('input', function (e) {
      if (e.target.classList.contains('wiz-text-ans')) {
        var tidx = parseInt(e.target.getAttribute('data-tidx'), 10);
        if (wizState.questions[tidx]) {
          wizState.questions[tidx].keyVal = e.target.value;
          wizState.questions[tidx].confidence = e.target.value.trim() ? 'high' : 'need_input';
        }
      } else if (e.target.classList.contains('input-wt')) {
        var widx = parseInt(e.target.getAttribute('data-widx'), 10);
        if (wizState.questions[widx]) {
          wizState.questions[widx].weight = Math.max(0.5, Number(e.target.value) || 1);
        }
      }
    });

    $('btnWizBackStep1').addEventListener('click', function () { setWizardStep(1); });
    $('btnWizSaveTemplate').addEventListener('click', function () { saveWizardToDatabase(false); });
    $('btnWizSaveAndScan').addEventListener('click', function () { saveWizardToDatabase(true); });
  }

  function open(opts) {
    wizState.onSavedCallback = opts && opts.onSaved;
    wizState.toastFn = opts && opts.toast;
    wizState.step = 1;
    wizState.photoDataUrl = '';
    wizState.rotationDeg = 0;
    wizState.sections = [];
    wizState.questions = [];
    renderWizardModal();
  }

  global.KoreksiPhotoWizard = {
    bindWizardEvents: bindWizardEvents,
    open: open,
    normalizeExtractedKey: normalizeExtractedKey,
    buildQuestionsFromSections: buildQuestionsFromSections
  };
})(window);
