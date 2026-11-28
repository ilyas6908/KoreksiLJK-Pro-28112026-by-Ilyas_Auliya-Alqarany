/**
 * KoreksiLJK Pro - Mesin Penilaian, Katrol Nilai (4 Metode),
 * Program Remedial Per Topik, Dukungan Tipe Soal Lengkap (PG, PGK, BS, Menjodohkan, Isian, Uraian),
 * & Analisis Psikometri Butir Soal.
 */
(function (global) {
  'use strict';

  var ALL_LETTERS = ['A', 'B', 'C', 'D', 'E'];

  function round2(val) {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  function round3(val) {
    return Math.round((Number(val) || 0) * 1000) / 1000;
  }

  function normalizeMultiAnswer(val) {
    var clean = String(val || '').toUpperCase().replace(/[^A-E]/g, '');
    if (clean.length <= 1) return clean;
    var set = {};
    for (var i = 0; i < clean.length; i++) set[clean.charAt(i)] = true;
    var sorted = [];
    for (var j = 0; j < ALL_LETTERS.length; j++) {
      if (set[ALL_LETTERS[j]]) sorted.push(ALL_LETTERS[j]);
    }
    return sorted.join('');
  }

  function getItemMeta(examConfig, idx) {
    var cfg = examConfig || {};
    var metaList = Array.isArray(cfg.questionMeta) ? cfg.questionMeta : [];
    if (metaList[idx]) return metaList[idx];
    var pgKompleksMulai = Math.max(0, parseInt(cfg.pgKompleksMulai, 10) || 0);
    var isComplex = pgKompleksMulai > 0 && (idx + 1) >= pgKompleksMulai;
    return {
      number: idx + 1,
      displayNumber: idx + 1,
      questionType: isComplex ? 'pg_complex' : 'pg_single',
      optionFormat: isComplex ? '1234' : (cfg.jumlahOpsi === 5 ? 'ABCDE' : 'ABCD'),
      allowMultipleAnswers: isComplex,
      weight: Number(cfg.bobotBenar) > 0 ? Number(cfg.bobotBenar) : 1
    };
  }

  function formatAnswerDisplay(val, metaOrIsComplex) {
    var s = String(val === null || val === undefined ? '' : val).trim();
    if (!s) return '-';
    if (s === '?') return 'Ganda';
    if (s === '*') return 'Bonus';

    var meta = typeof metaOrIsComplex === 'object' && metaOrIsComplex
      ? metaOrIsComplex
      : { questionType: metaOrIsComplex ? 'pg_complex' : 'pg_single', optionFormat: metaOrIsComplex ? '1234' : 'ABCD' };

    if (meta.questionType === 'short_answer' || meta.questionType === 'essay') {
      return s;
    }
    if (meta.questionType === 'true_false' || meta.optionFormat === 'BS') {
      var up = s.toUpperCase();
      if (up === 'A' || up === 'B' || up === 'BENAR' || up === 'TRUE') {
        return up === 'B' ? 'S' : 'B';
      }
      if (up === 'S' || up === 'SALAH' || up === 'FALSE') return 'S';
      return up;
    }
    if (meta.optionFormat === '1234' || meta.optionFormat === '12345') {
      var map = { A: '1', B: '2', C: '3', D: '4', E: '5' };
      var out = [];
      var up2 = s.toUpperCase();
      for (var i = 0; i < up2.length; i++) {
        out.push(map[up2.charAt(i)] || up2.charAt(i));
      }
      return out.join(',');
    }
    var up3 = s.toUpperCase();
    return up3.length > 1 && meta.allowMultipleAnswers ? up3.split('').join(',') : up3;
  }

  function matchShortAnswer(ansStr, keyStr) {
    var a = String(ansStr || '').trim().toLowerCase();
    var k = String(keyStr || '').trim().toLowerCase();
    if (!a || !k) return false;
    var variants = k.split('|');
    for (var i = 0; i < variants.length; i++) {
      if (variants[i].trim() === a) return true;
    }
    return false;
  }

  function gradeSubmission(answers, answerKey, examConfig) {
    var cfg = examConfig || {};
    var k = Math.min(100, Math.max(1, parseInt(cfg.jumlahSoal, 10) || answerKey.length || 40));
    var defaultWb = Number(cfg.bobotBenar) > 0 ? Number(cfg.bobotBenar) : 1;
    var wS = Number(cfg.bobotSalah) || 0;
    var wK = Number(cfg.bobotKosong) || 0;
    var kktp = Number(cfg.kktp) || 75;

    var statusButir = [];
    var benar = 0;
    var salah = 0;
    var kosong = 0;
    var skorMentah = 0;
    var maxSkor = 0;

    for (var i = 0; i < k; i++) {
      var meta = getItemMeta(cfg, i);
      var itemWeight = Number(meta.weight) > 0 ? Number(meta.weight) : defaultWb;
      maxSkor += itemWeight;

      var rawAns = String((answers && answers[i]) || '').trim();
      var rawKey = String((answerKey && answerKey[i]) !== undefined ? answerKey[i] : (meta.textAnswer || 'A')).trim();

      if (rawKey === '*') {
        statusButir.push(1);
        benar++;
        skorMentah += itemWeight;
        continue;
      }

      if (!rawAns) {
        statusButir.push(0);
        kosong++;
        skorMentah += wK;
        continue;
      }

      if (meta.questionType === 'essay') {
        var numScore = parseFloat(rawAns.replace(',', '.'));
        if (!isNaN(numScore)) {
          var clamped = Math.max(0, Math.min(itemWeight, numScore));
          skorMentah += clamped;
          if (clamped >= itemWeight * 0.6) { statusButir.push(1); benar++; }
          else { statusButir.push(0); salah++; }
        } else if (rawAns.toUpperCase() === 'BENAR' || rawAns.toUpperCase() === 'OK') {
          statusButir.push(1);
          benar++;
          skorMentah += itemWeight;
        } else {
          statusButir.push(0);
          salah++;
        }
        continue;
      }

      if (meta.questionType === 'short_answer') {
        if (matchShortAnswer(rawAns, rawKey)) {
          statusButir.push(1);
          benar++;
          skorMentah += itemWeight;
        } else {
          statusButir.push(0);
          salah++;
          skorMentah += wS;
        }
        continue;
      }

      var ansUp = rawAns.toUpperCase();
      var keyUp = rawKey.toUpperCase();
      if (ansUp === '?') {
        statusButir.push(0);
        salah++;
        skorMentah += wS;
      } else {
        var isComplex = meta.questionType === 'pg_complex' || meta.allowMultipleAnswers;
        var ansNorm = isComplex ? normalizeMultiAnswer(ansUp) : ansUp;
        var keyNorm = isComplex ? normalizeMultiAnswer(keyUp) : keyUp;
        if (ansNorm === keyNorm) {
          statusButir.push(1);
          benar++;
          skorMentah += itemWeight;
        } else {
          statusButir.push(0);
          salah++;
          skorMentah += wS;
        }
      }
    }

    var nilaiAkhir = maxSkor > 0 ? Math.max(0, Math.min(100, (skorMentah / maxSkor) * 100)) : 0;
    nilaiAkhir = round2(nilaiAkhir);

    return {
      statusButir: statusButir,
      jumlahBenar: benar,
      jumlahSalah: salah,
      jumlahKosong: kosong,
      skorMentah: round2(skorMentah),
      nilaiAkhir: nilaiAkhir,
      tuntas: nilaiAkhir >= kktp
    };
  }

  function applyKatrolScore(rawScore, allRawScores, kktp, katrolConfig) {
    var cfg = katrolConfig || {};
    var val = Math.max(0, Math.min(100, Number(rawScore) || 0));
    if (!cfg.enabled || cfg.method === 'none') {
      return round2(val);
    }

    var curved = val;
    if (cfg.method === 'fixed_boost') {
      curved = val + (Number(cfg.fixedDelta) || 0);
    } else if (cfg.method === 'sqrt_curve') {
      var exp = Math.max(0.2, Math.min(1, Number(cfg.curveExponent) || 0.65));
      curved = Math.pow(val / 100, exp) * 100;
    } else if (cfg.method === 'linear_minmax') {
      var tMin = Math.max(0, Math.min(100, Number(cfg.targetMin) || 68));
      var tMax = Math.max(tMin, Math.min(100, Number(cfg.targetMax) || 100));
      var minC = val;
      var maxC = val;
      for (var i = 0; i < allRawScores.length; i++) {
        var s = Number(allRawScores[i]);
        if (s < minC) minC = s;
        if (s > maxC) maxC = s;
      }
      if (maxC - minC < 0.0001) {
        curved = val >= tMax ? val : (tMin + tMax) / 2;
      } else {
        curved = tMin + ((val - minC) / (maxC - minC)) * (tMax - tMin);
      }
    } else if (cfg.method === 'kkm_floor') {
      if (val < kktp) {
        var ratio = Math.max(0, Math.min(1, Number(cfg.kkmFloorRatio) || 0.75));
        curved = val + (kktp - val) * ratio;
      }
    }

    curved = Math.max(0, Math.min(100, curved));
    if (cfg.rounding === 'ceil') return Math.ceil(curved);
    if (cfg.rounding === 'none') return round2(curved);
    return Math.round(curved);
  }

  function getPredicate(score, kktp) {
    if (score >= 90) return 'A';
    if (score >= Math.max(80, kktp + 5)) return 'B';
    if (score >= kktp) return 'C';
    return 'D';
  }

  function applyKatrolToList(scanResults, exam) {
    var list = scanResults || [];
    var cfg = (exam && exam.katrol) || { enabled: false };
    var kktp = (exam && Number(exam.kktp)) || 75;
    var allRaw = [];
    for (var i = 0; i < list.length; i++) allRaw.push(Number(list[i].nilaiAkhir) || 0);

    var out = [];
    for (var j = 0; j < list.length; j++) {
      var r = list[j];
      var raw = Number(r.nilaiAkhir) || 0;
      var finalScore = applyKatrolScore(raw, allRaw, kktp, cfg);
      var delta = round2(finalScore - raw);
      out.push(Object.assign({}, r, {
        nilaiAsli: raw,
        nilaiFinal: finalScore,
        deltaKatrol: delta,
        tuntasFinal: finalScore >= kktp,
        predikat: getPredicate(finalScore, kktp)
      }));
    }
    return out;
  }

  function classifyDifficulty(p) {
    if (p < 0.30) return { code: 'SUKAR', label: 'Sukar', badge: 'badge-amber' };
    if (p <= 0.70) return { code: 'SEDANG', label: 'Sedang', badge: 'badge-green' };
    return { code: 'MUDAH', label: 'Mudah', badge: 'badge-blue' };
  }

  function classifyDiscrimination(d) {
    if (d === null || isNaN(d)) return { code: 'NA', label: 'Min. 2 Data', badge: 'badge-slate' };
    if (d >= 0.40) return { code: 'SANGAT_BAIK', label: 'Sangat Baik', badge: 'badge-green' };
    if (d >= 0.30) return { code: 'BAIK', label: 'Baik', badge: 'badge-green' };
    if (d >= 0.20) return { code: 'CUKUP', label: 'Cukup', badge: 'badge-amber' };
    return { code: 'JELEK', label: 'Jelek', badge: 'badge-red' };
  }

  function classifyKr20(r) {
    if (r === null || isNaN(r)) return 'Belum Cukup Data';
    if (r >= 0.80) return 'Sangat Tinggi (Reliabel)';
    if (r >= 0.70) return 'Tinggi (Reliabel)';
    if (r >= 0.50) return 'Cukup';
    return 'Rendah (Perlu Perbaikan)';
  }

  function getOptionLettersForMeta(meta, defaultOptCount) {
    if (meta.questionType === 'true_false' || meta.optionFormat === 'BS') return ['A', 'B'];
    if (meta.questionType === 'short_answer' || meta.questionType === 'essay') return [];
    if (meta.optionFormat === 'ABCDE' || meta.optionFormat === '12345' || meta.optionFormat === 'MATCH') {
      return ALL_LETTERS.slice(0, 5);
    }
    if (meta.optionFormat === 'ABCD' || meta.optionFormat === '1234') {
      return ALL_LETTERS.slice(0, 4);
    }
    return ALL_LETTERS.slice(0, defaultOptCount || 4);
  }

  function analyzeExam(exam, keyRecords, scanResults, options) {
    var opts = options || {};
    var paketFilter = String(opts.paket || 'ALL').toUpperCase();
    var kelasFilter = String(opts.kelas || 'SEMUA').toUpperCase();
    var k = exam ? exam.jumlahSoal : 40;
    var optCount = exam ? exam.jumlahOpsi : 4;
    var topikArr = (exam && Array.isArray(exam.topikSoal)) ? exam.topikSoal : [];

    var keysMap = {};
    for (var kr = 0; kr < (keyRecords || []).length; kr++) {
      keysMap[keyRecords[kr].kodePaket] = keyRecords[kr].daftarKunci || [];
    }

    var katrolList = applyKatrolToList(scanResults || [], exam);
    var filtered = [];
    for (var i = 0; i < katrolList.length; i++) {
      var s = katrolList[i];
      if (paketFilter !== 'ALL' && String(s.kodePaket || 'A').toUpperCase() !== paketFilter) continue;
      if (kelasFilter !== 'SEMUA' && String(s.kelas || '').toUpperCase() !== kelasFilter) continue;
      filtered.push(s);
    }

    var n = filtered.length;
    var nilaiArr = [];
    var rawCorrectArr = [];
    var passCount = 0;

    for (var j = 0; j < n; j++) {
      var val = Number(filtered[j].nilaiFinal) || 0;
      nilaiArr.push(val);
      rawCorrectArr.push(Number(filtered[j].jumlahBenar) || 0);
      if (filtered[j].tuntasFinal) passCount++;
    }

    var sortedNilai = nilaiArr.slice().sort(function (a, b) { return a - b; });
    var sumNilai = 0;
    var sumRaw = 0;
    for (var x = 0; x < n; x++) {
      sumNilai += nilaiArr[x];
      sumRaw += rawCorrectArr[x];
    }
    var mean = n > 0 ? sumNilai / n : 0;
    var meanRaw = n > 0 ? sumRaw / n : 0;
    var median = 0;
    if (n > 0) {
      var mid = Math.floor(n / 2);
      median = n % 2 !== 0 ? sortedNilai[mid] : (sortedNilai[mid - 1] + sortedNilai[mid]) / 2;
    }

    var varNilai = 0;
    var varRaw = 0;
    for (var v = 0; v < n; v++) {
      var d1 = nilaiArr[v] - mean;
      var d2 = rawCorrectArr[v] - meanRaw;
      varNilai += d1 * d1;
      varRaw += d2 * d2;
    }
    var stdDev = n > 0 ? Math.sqrt(varNilai / n) : 0;
    var sigmaRawSq = n > 0 ? varRaw / n : 0;

    var sortedByScore = filtered.slice().sort(function (a, b) {
      if ((b.jumlahBenar || 0) !== (a.jumlahBenar || 0)) return (b.jumlahBenar || 0) - (a.jumlahBenar || 0);
      return (b.nilaiAsli || 0) - (a.nilaiAsli || 0);
    });
    var groupSize = 0;
    if (n >= 15) groupSize = Math.max(1, Math.round(n * 0.27));
    else if (n >= 2) groupSize = Math.floor(n / 2);

    var upperGroup = groupSize > 0 ? sortedByScore.slice(0, groupSize) : [];
    var lowerGroup = groupSize > 0 ? sortedByScore.slice(n - groupSize) : [];

    var items = [];
    var sumPq = 0;
    var catCounts = { baik: 0, revisi: 0, jelek: 0 };
    var topicMap = {};

    for (var q = 0; q < k; q++) {
      var meta = getItemMeta(exam, q);
      var isComplex = meta.questionType === 'pg_complex' || meta.allowMultipleAnswers;
      var isTextType = meta.questionType === 'short_answer' || meta.questionType === 'essay';
      var qLetters = getOptionLettersForMeta(meta, optCount);

      var correctTotal = 0;
      var wrongTotal = 0;
      var blankTotal = 0;
      var doubleTotal = 0;
      var optCounts = {};
      var upperCounts = {};
      var lowerCounts = {};

      for (var ol = 0; ol < qLetters.length; ol++) {
        optCounts[qLetters[ol]] = 0;
        upperCounts[qLetters[ol]] = 0;
        lowerCounts[qLetters[ol]] = 0;
      }

      for (var pIdx = 0; pIdx < n; pIdx++) {
        var stu = filtered[pIdx];
        var isRight = Number((stu.statusButir && stu.statusButir[q]) || 0) === 1;
        if (isRight) correctTotal++;
        var ans = String((stu.jawabanTerbaca && stu.jawabanTerbaca[q]) || '').toUpperCase();
        if (!ans) {
          blankTotal++;
        } else if (ans === '?') {
          doubleTotal++;
          wrongTotal++;
        } else {
          if (!isRight) wrongTotal++;
          if (!isTextType) {
            for (var ch = 0; ch < ans.length; ch++) {
              var letterCh = ans.charAt(ch);
              if (optCounts[letterCh] !== undefined) optCounts[letterCh]++;
            }
          }
        }
      }

      var upperCorrect = 0;
      var lowerCorrect = 0;
      for (var u = 0; u < upperGroup.length; u++) {
        if (Number((upperGroup[u].statusButir && upperGroup[u].statusButir[q]) || 0) === 1) upperCorrect++;
        if (!isTextType) {
          var ua = String((upperGroup[u].jawabanTerbaca && upperGroup[u].jawabanTerbaca[q]) || '').toUpperCase();
          for (var uc = 0; uc < ua.length; uc++) {
            if (upperCounts[ua.charAt(uc)] !== undefined) upperCounts[ua.charAt(uc)]++;
          }
        }
      }
      for (var l = 0; l < lowerGroup.length; l++) {
        if (Number((lowerGroup[l].statusButir && lowerGroup[l].statusButir[q]) || 0) === 1) lowerCorrect++;
        if (!isTextType) {
          var la = String((lowerGroup[l].jawabanTerbaca && lowerGroup[l].jawabanTerbaca[q]) || '').toUpperCase();
          for (var lc = 0; lc < la.length; lc++) {
            if (lowerCounts[la.charAt(lc)] !== undefined) lowerCounts[la.charAt(lc)]++;
          }
        }
      }

      var pVal = n > 0 ? correctTotal / n : 0;
      sumPq += pVal * (1 - pVal);

      var dVal = groupSize > 0 ? (upperCorrect / groupSize) - (lowerCorrect / groupSize) : null;
      var activeKeyRaw = paketFilter !== 'ALL' && keysMap[paketFilter]
        ? String(keysMap[paketFilter][q] !== undefined ? keysMap[paketFilter][q] : (meta.textAnswer || 'A'))
        : (keysMap.A ? String(keysMap.A[q] !== undefined ? keysMap.A[q] : (meta.textAnswer || 'A')) : (meta.textAnswer || 'A'));

      var distractorStats = [];
      var deadDistractors = 0;
      var invertedDistractors = 0;

      if (!isTextType) {
        for (var ol2 = 0; ol2 < qLetters.length; ol2++) {
          var letter = qLetters[ol2];
          var cnt = optCounts[letter];
          var pct = n > 0 ? round2((cnt / n) * 100) : 0;
          var keyUpVal = activeKeyRaw.toUpperCase();
          var isKey = (paketFilter !== 'ALL' || Object.keys(keysMap).length <= 1) && keyUpVal.indexOf(letter) !== -1;
          var uCnt = upperCounts[letter];
          var lCnt = lowerCounts[letter];
          var dStatus = 'KUNCI';

          if (!isKey) {
            if (n === 0) dStatus = 'BELUM';
            else if (pct < 5) { dStatus = 'MATI'; deadDistractors++; }
            else if (groupSize > 0 && uCnt > lCnt) { dStatus = 'TERBALIK'; invertedDistractors++; }
            else dStatus = 'EFEKTIF';
          }

          var dispOpt = letter;
          if (meta.questionType === 'true_false' || meta.optionFormat === 'BS') dispOpt = letter === 'A' ? 'B' : 'S';
          else if (meta.optionFormat === '1234' || meta.optionFormat === '12345') dispOpt = String(ol2 + 1);

          distractorStats.push({
            option: dispOpt,
            count: cnt,
            pct: pct,
            upperCount: uCnt,
            lowerCount: lCnt,
            isKey: isKey,
            status: dStatus
          });
        }
      }

      var diffInfo = classifyDifficulty(pVal);
      var discInfo = classifyDiscrimination(dVal);

      var recommendation = 'Pertahankan';
      var recBadge = 'badge-green';
      if (n < 2) {
        recommendation = 'Menunggu Data';
        recBadge = 'badge-slate';
      } else if (dVal < 0.20) {
        recommendation = 'Revisi Total / Ganti';
        recBadge = 'badge-red';
        catCounts.jelek++;
      } else if ((!isTextType && (deadDistractors > 0 || invertedDistractors > 0)) || dVal < 0.30 || pVal < 0.20 || pVal > 0.85) {
        recommendation = (!isTextType && deadDistractors > 0) ? 'Revisi Pengecoh' : 'Perlu Peninjauan';
        recBadge = 'badge-amber';
        catCounts.revisi++;
      } else {
        catCounts.baik++;
      }

      var topicName = (meta.topic && String(meta.topic).trim()) ||
        (topikArr[q] && String(topikArr[q]).trim()) ||
        (isComplex ? 'Penalaran Kompleks' : 'Materi Umum');
      if (!topicMap[topicName]) {
        topicMap[topicName] = { topic: topicName, count: 0, sumP: 0, numbers: [] };
      }
      topicMap[topicName].count++;
      topicMap[topicName].sumP += pVal;
      topicMap[topicName].numbers.push(q + 1);

      items.push({
        nomor: meta.displayNumber || (q + 1),
        sectionLabel: meta.sectionLabel || '',
        questionType: meta.questionType,
        isComplex: isComplex,
        topic: topicName,
        kunci: (paketFilter !== 'ALL' || Object.keys(keysMap).length <= 1) ? formatAnswerDisplay(activeKeyRaw, meta) : 'Multi',
        difficultyP: round3(pVal),
        difficultyPct: round2(pVal * 100),
        difficultyInfo: diffInfo,
        discriminationD: dVal !== null ? round3(dVal) : null,
        discriminationInfo: discInfo,
        correctCount: correctTotal,
        wrongCount: wrongTotal,
        blankCount: blankTotal,
        doubleCount: doubleTotal,
        distractorStats: distractorStats,
        deadDistractors: deadDistractors,
        recommendation: recommendation,
        recBadge: recBadge
      });
    }

    var topicAnalysis = [];
    var tKeys = Object.keys(topicMap);
    for (var tk = 0; tk < tKeys.length; tk++) {
      var tm = topicMap[tKeys[tk]];
      var avgAcc = tm.count > 0 ? round2((tm.sumP / tm.count) * 100) : 0;
      topicAnalysis.push({
        topic: tm.topic,
        questionCount: tm.count,
        numbers: tm.numbers,
        averageAccuracy: avgAcc,
        status: avgAcc >= 75 ? 'Tuntas' : (avgAcc >= 55 ? 'Perlu Penguatan' : 'Remedial')
      });
    }

    var remedialStudents = [];
    for (var rs = 0; rs < filtered.length; rs++) {
      var stuR = filtered[rs];
      if (stuR.tuntasFinal) continue;
      var wrongNums = [];
      var weakTopicMap = {};
      for (var qi = 0; qi < k; qi++) {
        var okItem = Number((stuR.statusButir && stuR.statusButir[qi]) || 0) === 1;
        if (!okItem) {
          wrongNums.push(qi + 1);
          var tName = items[qi] ? items[qi].topic : 'Materi Umum';
          if (!weakTopicMap[tName]) weakTopicMap[tName] = [];
          weakTopicMap[tName].push(qi + 1);
        }
      }
      remedialStudents.push({
        nis: stuR.nis,
        namaSiswa: stuR.namaSiswa,
        kelas: stuR.kelas,
        nilaiAsli: stuR.nilaiAsli,
        nilaiFinal: stuR.nilaiFinal,
        kktp: exam ? exam.kktp : 75,
        wrongNums: wrongNums,
        weakTopicMap: weakTopicMap
      });
    }

    var kr20 = null;
    if (n >= 2 && k > 1 && sigmaRawSq > 0) {
      kr20 = round3((k / (k - 1)) * (1 - (sumPq / sigmaRawSq)));
    }

    var buckets = [
      { label: '< 60', min: 0, max: 59.999, count: 0 },
      { label: '60-69', min: 60, max: 69.999, count: 0 },
      { label: '70-79', min: 70, max: 79.999, count: 0 },
      { label: '80-89', min: 80, max: 89.999, count: 0 },
      { label: '90-100', min: 90, max: 100, count: 0 }
    ];
    for (var bIdx = 0; bIdx < nilaiArr.length; bIdx++) {
      var sc = nilaiArr[bIdx];
      for (var bk = 0; bk < buckets.length; bk++) {
        if (sc >= buckets[bk].min && sc <= buckets[bk].max) {
          buckets[bk].count++;
          break;
        }
      }
    }

    return {
      summary: {
        totalPeserta: n,
        mean: round2(mean),
        median: round2(median),
        min: n > 0 ? round2(sortedNilai[0]) : 0,
        max: n > 0 ? round2(sortedNilai[n - 1]) : 0,
        stdDev: round2(stdDev),
        passCount: passCount,
        remedialCount: n - passCount,
        passRate: n > 0 ? round2((passCount / n) * 100) : 0,
        kr20: kr20,
        kr20Label: classifyKr20(kr20),
        groupSize: groupSize,
        groupModeLabel: n >= 15 ? '27% Atas/Bawah' : (n >= 2 ? '50% Atas/Bawah' : '-'),
        catCounts: catCounts
      },
      items: items,
      topicAnalysis: topicAnalysis,
      remedialStudents: remedialStudents,
      histogram: buckets
    };
  }

  global.KoreksiPsikometri = {
    normalizeMultiAnswer: normalizeMultiAnswer,
    getItemMeta: getItemMeta,
    getOptionLettersForMeta: getOptionLettersForMeta,
    formatAnswerDisplay: formatAnswerDisplay,
    gradeSubmission: gradeSubmission,
    applyKatrolToList: applyKatrolToList,
    analyzeExam: analyzeExam
  };
})(window);
