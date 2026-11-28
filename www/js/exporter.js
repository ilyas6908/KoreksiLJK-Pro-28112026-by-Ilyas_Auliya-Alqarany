/**
 * KoreksiLJK Pro - Modul Ekspor Laporan Resmi PDF & Excel/CSV (UTF-8 BOM)
 * Dilengkapi proteksi CSV Formula Injection dan kop sekolah SMPN 1 Gondang.
 */
(function (global) {
  'use strict';

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeCsvCell(val) {
    var s = String(val === null || val === undefined ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\n\r;]/.test(s)) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  var PRINT_AUTO_SCRIPT = '<scr' + 'ipt>setTimeout(function(){ window.print(); }, 400);</scr' + 'ipt>';

  function openPrintWindowOrDownload(filename, html) {
    if (global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid()) {
      global.KoreksiAndroid.saveOrShareFile(filename, html, 'text/html;charset=utf-8', false);
      return;
    }
    var win = global.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      return;
    }
    triggerDownload(filename, html, 'text/html;charset=utf-8');
  }

  function triggerDownload(filename, content, mimeType) {
    if (global.KoreksiAndroid && global.KoreksiAndroid.saveOrShareFile) {
      global.KoreksiAndroid.saveOrShareFile(filename, content, mimeType, false);
      return;
    }
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }

  function exportGradesCsv(exam, scanResults) {
    var katrolList = global.KoreksiPsikometri ? global.KoreksiPsikometri.applyKatrolToList(scanResults, exam) : scanResults;
    var rows = [];
    var header = ['Peringkat', 'ID Scan', 'NIS', 'Nama Siswa', 'Kelas', 'Paket', 'Benar', 'Salah', 'Kosong', 'Nilai Asli', 'Nilai Final (Katrol)', 'Delta', 'Predikat', 'Status', 'Metode'];
    for (var q = 1; q <= exam.jumlahSoal; q++) {
      header.push('Q' + q);
    }
    rows.push(header.map(sanitizeCsvCell).join(','));

    var sorted = (katrolList || []).slice().sort(function (a, b) {
      var sa = a.nilaiFinal !== undefined ? a.nilaiFinal : a.nilaiAkhir;
      var sb = b.nilaiFinal !== undefined ? b.nilaiFinal : b.nilaiAkhir;
      if (sb !== sa) return sb - sa;
      return String(a.namaSiswa).localeCompare(String(b.namaSiswa));
    });

    for (var i = 0; i < sorted.length; i++) {
      var r = sorted[i];
      var nilaiAsli = r.nilaiAsli !== undefined ? r.nilaiAsli : r.nilaiAkhir;
      var nilaiFinal = r.nilaiFinal !== undefined ? r.nilaiFinal : r.nilaiAkhir;
      var statusOk = r.tuntasFinal !== undefined ? r.tuntasFinal : r.tuntas;
      var line = [
        i + 1,
        r.idScan,
        r.nis,
        r.namaSiswa,
        r.kelas,
        r.kodePaket,
        r.jumlahBenar,
        r.jumlahSalah,
        r.jumlahKosong,
        nilaiAsli,
        nilaiFinal,
        r.deltaKatrol || 0,
        r.predikat || '-',
        statusOk ? 'TUNTAS' : 'REMEDIAL',
        r.metodeKoreksi
      ];
      for (var k = 0; k < exam.jumlahSoal; k++) {
        line.push((r.jawabanTerbaca && r.jawabanTerbaca[k]) || '-');
      }
      rows.push(line.map(sanitizeCsvCell).join(','));
    }

    var bom = '\uFEFF';
    var safeTitle = String(exam.judulUjian || exam.idUjian).replace(/[^a-zA-Z0-9_-]+/g, '_');
    triggerDownload('Nilai_' + exam.idUjian + '_' + safeTitle + '.csv', bom + rows.join('\r\n'), 'text/csv;charset=utf-8;');
  }

  function exportRemedialReportPrint(exam, analysis, profile, kelasLabel) {
    var prof = profile || {};
    var remList = (analysis && analysis.remedialStudents) || [];
    var topics = (analysis && analysis.topicAnalysis) || [];

    var topicRows = [];
    for (var t = 0; t < topics.length; t++) {
      var tp = topics[t];
      topicRows.push(
        '<tr>' +
          '<td><strong>' + escHtml(tp.topic) + '</strong></td>' +
          '<td class="c">' + escHtml(tp.numbers.join(', ')) + '</td>' +
          '<td class="c">' + tp.averageAccuracy + '%</td>' +
          '<td class="c">' + escHtml(tp.status) + '</td>' +
        '</tr>'
      );
    }

    var stuRows = [];
    for (var i = 0; i < remList.length; i++) {
      var s = remList[i];
      var weakKeys = Object.keys(s.weakTopicMap || {});
      var focusParts = [];
      for (var w = 0; w < weakKeys.length; w++) {
        focusParts.push(escHtml(weakKeys[w]) + ' (No. ' + s.weakTopicMap[weakKeys[w]].join(', ') + ')');
      }
      stuRows.push(
        '<tr>' +
          '<td class="c">' + (i + 1) + '</td>' +
          '<td class="c">' + escHtml(s.nis) + '</td>' +
          '<td><strong>' + escHtml(s.namaSiswa) + '</strong></td>' +
          '<td class="c">' + escHtml(s.kelas) + '</td>' +
          '<td class="c"><strong>' + s.nilaiFinal + '</strong></td>' +
          '<td>' + (focusParts.length ? focusParts.join('; ') : 'Latihan soal nomor: ' + s.wrongNums.join(', ')) + '</td>' +
        '</tr>'
      );
    }

    var todayStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    var html =
      '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">' +
      '<title>Program Remedial - ' + escHtml(exam.judulUjian) + '</title>' +
      '<style>' +
        '@page { size: A4 portrait; margin: 12mm; }' +
        'body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 11px; margin: 0; padding: 16px; }' +
        '.toolbar { background: #0f172a; color: #fff; padding: 10px 16px; border-radius: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }' +
        '.btn { background: #1d4ed8; color: #fff; border: 0; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; }' +
        '.kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 8px; margin-bottom: 12px; }' +
        '.kop h1 { margin: 0; font-size: 16px; text-transform: uppercase; }' +
        'h2 { font-size: 13px; margin: 14px 0 6px; border-left: 4px solid #e11d48; padding-left: 8px; }' +
        'table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }' +
        'th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; }' +
        'th { background: #0f172a; color: #fff; font-size: 10px; text-transform: uppercase; }' +
        '.c { text-align: center !important; }' +
        '.ttd { display: flex; justify-content: space-between; margin-top: 24px; }' +
        '@media print { body { padding: 0; } .toolbar { display: none; } }' +
      '</style></head><body>' +
      '<div class="toolbar"><span>Program Remedial &amp; Materi Prioritas</span><button class="btn" onclick="window.print()">Cetak / Simpan PDF</button></div>' +
      '<div class="kop"><h1>' + escHtml(prof.namaSekolah || 'SMP NEGERI 1 GONDANG') + '</h1>' +
      '<p>PROGRAM REMEDIAL PESERTA DIDIK — ' + escHtml(exam.judulUjian) + ' (' + escHtml(kelasLabel || 'Semua Kelas') + ' | KKTP ' + exam.kktp + ')</p></div>' +
      '<h2>1. Peta Penguasaan Materi / Topik Kelas</h2>' +
      '<table><thead><tr><th>Topik / Materi</th><th>Nomor Soal</th><th>Rata-rata Benar</th><th>Status</th></tr></thead>' +
      '<tbody>' + (topicRows.length ? topicRows.join('') : '<tr><td colspan="4" class="c">Belum ada data.</td></tr>') + '</tbody></table>' +
      '<h2>2. Daftar Siswa Remedial (' + remList.length + ' Siswa)</h2>' +
      '<table><thead><tr><th>No</th><th>NIS</th><th>Nama Lengkap</th><th>Kelas</th><th>Nilai</th><th>Fokus Materi &amp; Soal Diulang</th></tr></thead>' +
      '<tbody>' + (stuRows.length ? stuRows.join('') : '<tr><td colspan="6" class="c">Seluruh siswa telah mencapai KKTP!</td></tr>') + '</tbody></table>' +
      '<div class="ttd">' +
        '<div>Mengetahui, Kepala Sekolah<br><br><br><br><strong>' + escHtml(prof.namaKepsek || 'SUBAI, S.Pd.') + '</strong><br>NIP. ' + escHtml(prof.nipKepsek || '-') + '</div>' +
        '<div>Mojokerto, ' + escHtml(todayStr) + '<br>Guru Mata Pelajaran<br><br><br><br><strong>' + escHtml(exam.guruPengampu || prof.namaGuruDefault || '-') + '</strong><br>NIP. ' + escHtml(prof.nipGuruDefault || '-') + '</div>' +
      '</div>' +
      PRINT_AUTO_SCRIPT + '</body></html>';

    openPrintWindowOrDownload('Program_Remedial_' + exam.idUjian + '.html', html);
  }

  function exportAnalysisCsv(exam, analysis) {
    var rows = [];
    var header = ['No Soal', 'Kunci', 'Benar', 'Salah', 'Kosong', 'Tingkat Kesukaran (P)', 'Kategori P', 'Daya Pembeda (D)', 'Kategori D', 'Pengecoh Mati', 'Rekomendasi', 'Detail Opsi (%)'];
    rows.push(header.map(sanitizeCsvCell).join(','));

    var items = (analysis && analysis.items) || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var distParts = [];
      for (var d = 0; d < it.distractorStats.length; d++) {
        var ds = it.distractorStats[d];
        distParts.push(ds.option + ':' + ds.pct + '%(' + ds.status + ')');
      }
      var line = [
        it.nomor,
        it.kunci,
        it.correctCount,
        it.wrongCount,
        it.blankCount,
        it.difficultyP,
        it.difficultyInfo.label,
        it.discriminationD !== null ? it.discriminationD : 'N/A',
        it.discriminationInfo.label,
        it.deadDistractors,
        it.recommendation,
        distParts.join(' | ')
      ];
      rows.push(line.map(sanitizeCsvCell).join(','));
    }

    var bom = '\uFEFF';
    triggerDownload('AnalisisButir_' + exam.idUjian + '.csv', bom + rows.join('\r\n'), 'text/csv;charset=utf-8;');
  }

  function exportStudentsTemplateCsv(students) {
    var rows = [['NIS', 'NISN', 'Nama', 'Kelas', 'L/P', 'No HP Wali'].map(sanitizeCsvCell).join(',')];
    for (var i = 0; i < (students || []).length; i++) {
      var s = students[i];
      rows.push([s.nis, s.nisn, s.nama, s.kelas, s.jenisKelamin, s.noHpWali].map(sanitizeCsvCell).join(','));
    }
    triggerDownload('Data_Siswa_SMPN1Gondang.csv', '\uFEFF' + rows.join('\r\n'), 'text/csv;charset=utf-8;');
  }

  function openOfficialReportPrint(exam, analysis, scanResults, profile, kelasLabel) {
    var prof = profile || {};
    var sum = (analysis && analysis.summary) || {};
    var katrolList = global.KoreksiPsikometri ? global.KoreksiPsikometri.applyKatrolToList(scanResults, exam) : scanResults;
    var sorted = (katrolList || []).slice().sort(function (a, b) {
      var sa = a.nilaiFinal !== undefined ? a.nilaiFinal : a.nilaiAkhir;
      var sb = b.nilaiFinal !== undefined ? b.nilaiFinal : b.nilaiAkhir;
      if (sb !== sa) return sb - sa;
      return String(a.namaSiswa).localeCompare(String(b.namaSiswa));
    });

    var nilaiRows = [];
    for (var i = 0; i < sorted.length; i++) {
      var r = sorted[i];
      var nAsli = r.nilaiAsli !== undefined ? r.nilaiAsli : r.nilaiAkhir;
      var nFinal = r.nilaiFinal !== undefined ? r.nilaiFinal : r.nilaiAkhir;
      var okStatus = r.tuntasFinal !== undefined ? r.tuntasFinal : r.tuntas;
      nilaiRows.push(
        '<tr>' +
          '<td class="c">' + (i + 1) + '</td>' +
          '<td class="c">' + escHtml(r.nis) + '</td>' +
          '<td>' + escHtml(r.namaSiswa) + '</td>' +
          '<td class="c">' + escHtml(r.kelas) + '</td>' +
          '<td class="c">' + escHtml(r.kodePaket) + '</td>' +
          '<td class="c">' + r.jumlahBenar + ' / ' + r.jumlahSalah + '</td>' +
          '<td class="c">' + nAsli + '</td>' +
          '<td class="c"><strong>' + nFinal + '</strong></td>' +
          '<td class="c">' + (okStatus ? '<span class="ok">Tuntas</span>' : '<span class="rem">Remedial</span>') + '</td>' +
        '</tr>'
      );
    }

    var itemRows = [];
    var items = (analysis && analysis.items) || [];
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      var distHtml = [];
      for (var d = 0; d < it.distractorStats.length; d++) {
        var ds = it.distractorStats[d];
        distHtml.push(escHtml(ds.option) + ': ' + ds.pct + '%');
      }
      itemRows.push(
        '<tr>' +
          '<td class="c">' + it.nomor + '</td>' +
          '<td class="c"><strong>' + escHtml(it.kunci) + '</strong></td>' +
          '<td class="c">' + it.correctCount + '/' + (sum.totalPeserta || 0) + '</td>' +
          '<td class="c">' + it.difficultyP + ' (' + escHtml(it.difficultyInfo.label) + ')</td>' +
          '<td class="c">' + (it.discriminationD !== null ? it.discriminationD : '-') + ' (' + escHtml(it.discriminationInfo.label) + ')</td>' +
          '<td>' + distHtml.join(' &middot; ') + '</td>' +
          '<td>' + escHtml(it.recommendation) + '</td>' +
        '</tr>'
      );
    }

    var todayStr = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    var html =
      '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">' +
      '<title>Laporan Resmi KoreksiLJK - ' + escHtml(exam.judulUjian) + '</title>' +
      '<style>' +
        '@page { size: A4 portrait; margin: 12mm; }' +
        'body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; margin: 0; padding: 16px; }' +
        '.toolbar { background: #0f172a; color: #fff; padding: 10px 16px; border-radius: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }' +
        '.btn { background: #1d4ed8; color: #fff; border: 0; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; }' +
        '.kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 8px; margin-bottom: 12px; }' +
        '.kop h1 { margin: 0; font-size: 16px; text-transform: uppercase; }' +
        '.kop p { margin: 2px 0 0; font-size: 11px; color: #334155; }' +
        '.meta { width: 100%; margin-bottom: 12px; border-collapse: collapse; }' +
        '.meta td { padding: 2px 6px; font-size: 11px; }' +
        '.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }' +
        '.stat-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; }' +
        '.stat-box .lbl { font-size: 10px; color: #475569; }' +
        '.stat-box .val { font-size: 15px; font-weight: 700; margin-top: 2px; }' +
        'h2 { font-size: 13px; margin: 14px 0 6px; border-left: 4px solid #1d4ed8; padding-left: 8px; }' +
        'table.grid { width: 100%; border-collapse: collapse; margin-bottom: 14px; }' +
        'table.grid th, table.grid td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; }' +
        'table.grid th { background: #0f172a; color: #fff; font-size: 10px; text-transform: uppercase; }' +
        '.c { text-align: center !important; }' +
        '.ok { color: #059669; font-weight: 700; }' +
        '.rem { color: #e11d48; font-weight: 700; }' +
        '.page-break { page-break-before: always; }' +
        '.ttd { display: flex; justify-content: space-between; margin-top: 24px; }' +
        '.ttd div { width: 42%; }' +
        '@media print { body { padding: 0; } .toolbar { display: none; } }' +
      '</style></head><body>' +
      '<div class="toolbar"><span>Pratinjau Laporan Nilai &amp; Analisis Butir Soal</span><button class="btn" onclick="window.print()">Cetak / Simpan PDF</button></div>' +
      '<div class="kop"><h1>' + escHtml(prof.namaSekolah || 'SMP NEGERI 1 GONDANG') + '</h1>' +
      '<p>' + escHtml(prof.alamat || 'Kec. Gondang, Kab. Mojokerto') + '</p></div>' +
      '<table class="meta">' +
        '<tr><td><strong>Nama Ujian</strong></td><td>: ' + escHtml(exam.judulUjian) + ' (' + escHtml(exam.idUjian) + ')</td><td><strong>Kelas Filter</strong></td><td>: ' + escHtml(kelasLabel || 'Semua Kelas') + '</td></tr>' +
        '<tr><td><strong>Mata Pelajaran</strong></td><td>: ' + escHtml(exam.mapel) + '</td><td><strong>KKTP / KKM</strong></td><td>: ' + exam.kktp + '</td></tr>' +
        '<tr><td><strong>Guru Pengampu</strong></td><td>: ' + escHtml(exam.guruPengampu || prof.namaGuruDefault || '-') + '</td><td><strong>Jumlah Soal</strong></td><td>: ' + exam.jumlahSoal + ' Butir (' + exam.jumlahOpsi + ' Opsi)</td></tr>' +
      '</table>' +
      '<div class="stats">' +
        '<div class="stat-box"><div class="lbl">Peserta Terscan</div><div class="val">' + (sum.totalPeserta || 0) + ' Siswa</div></div>' +
        '<div class="stat-box"><div class="lbl">Rata-rata / Median</div><div class="val">' + (sum.mean || 0) + ' / ' + (sum.median || 0) + '</div></div>' +
        '<div class="stat-box"><div class="lbl">Ketuntasan</div><div class="val">' + (sum.passRate || 0) + '% (' + (sum.passCount || 0) + ' Tuntas)</div></div>' +
        '<div class="stat-box"><div class="lbl">Reliabilitas KR-20</div><div class="val">' + (sum.kr20 !== null && sum.kr20 !== undefined ? sum.kr20 : '-') + '</div></div>' +
      '</div>' +
      '<h2>1. Daftar Nilai Hasil Koreksi LJK</h2>' +
      '<table class="grid"><thead><tr><th>No</th><th>NIS</th><th>Nama Lengkap</th><th>Kelas</th><th>Paket</th><th>B / S</th><th>Asli</th><th>Final</th><th>Status</th></tr></thead>' +
      '<tbody>' + (nilaiRows.length ? nilaiRows.join('') : '<tr><td colspan="9" class="c">Belum ada data hasil scan.</td></tr>') + '</tbody></table>' +
      '<div class="page-break"></div>' +
      '<h2>2. Analisis Psikometri Butir Soal (' + escHtml(sum.kr20Label || '') + ')</h2>' +
      '<table class="grid"><thead><tr><th>No</th><th>Kunci</th><th>Benar</th><th>Kesukaran (P)</th><th>Daya Pembeda (D)</th><th>Sebaran Pilihan</th><th>Rekomendasi</th></tr></thead>' +
      '<tbody>' + (itemRows.length ? itemRows.join('') : '<tr><td colspan="7" class="c">Belum ada butir soal.</td></tr>') + '</tbody></table>' +
      '<div class="ttd">' +
        '<div>Mengetahui,<br>Kepala Sekolah<br><br><br><br><strong>' + escHtml(prof.namaKepsek || 'SUBAI, S.Pd.') + '</strong><br>NIP. ' + escHtml(prof.nipKepsek || '-') + '</div>' +
        '<div>Mojokerto, ' + escHtml(todayStr) + '<br>Guru Mata Pelajaran<br><br><br><br><strong>' + escHtml(exam.guruPengampu || prof.namaGuruDefault || '-') + '</strong><br>NIP. ' + escHtml(prof.nipGuruDefault || '-') + '</div>' +
      '</div>' +
      PRINT_AUTO_SCRIPT +
      '</body></html>';

    openPrintWindowOrDownload('Laporan_' + exam.idUjian + '.html', html);
  }

  global.KoreksiExport = {
    escHtml: escHtml,
    exportGradesCsv: exportGradesCsv,
    exportAnalysisCsv: exportAnalysisCsv,
    exportStudentsTemplateCsv: exportStudentsTemplateCsv,
    openOfficialReportPrint: openOfficialReportPrint,
    exportRemedialReportPrint: exportRemedialReportPrint
  };
})(window);
