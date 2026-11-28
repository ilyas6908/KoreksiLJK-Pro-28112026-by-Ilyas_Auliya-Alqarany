/**
 * KoreksiLJK Pro - Generator Lembar Jawab Komputer (LJK) Pintar A4
 * Menggunakan koordinat kanonis yang sama persis dengan KoreksiOMR.
 */
(function (global) {
  'use strict';

  function drawFiducial(ctx, cx, cy) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - 32, cy - 32, 64, 64);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(cx - 24, cy - 24, 48, 48);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - 16, cy - 16, 32, 32);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(cx - 8, cy - 8, 16, 16);
  }

  function drawStudentBinaryStrip(ctx, layout, studentIdx) {
    var bits = global.KoreksiOMR.encodeStudentBinary18(studentIdx);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(256, 38, 488, 54);
    for (var i = 0; i < layout.barBits.length; i++) {
      var b = layout.barBits[i];
      ctx.fillStyle = bits[i] === 1 ? '#0F172A' : '#FFFFFF';
      ctx.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
      if (bits[i] === 0) {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
      }
    }
  }

  function drawCircle(ctx, x, y, r, label, filled) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (filled) {
      ctx.fillStyle = '#1E293B';
      ctx.fill();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#1E293B';
    ctx.stroke();

    if (label && !filled) {
      ctx.fillStyle = '#64748B';
      ctx.font = '600 ' + Math.round(r * 0.92) + 'px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 0.5);
    }
  }

  /**
   * Merender 1 lembar LJK A4 utuh ke elemen Canvas (1000 x 1414).
   */
  function renderLjkCanvas(opts) {
    var cfg = opts || {};
    var exam = cfg.exam || { judulUjian: 'ASESMEN SUMATIF', mapel: 'Mata Pelajaran', idUjian: 'UJN-BARU', jumlahSoal: 40, jumlahOpsi: 4, jumlahPaket: 1 };
    var student = cfg.student || null;
    var profile = cfg.profile || { namaSekolah: 'SMP NEGERI 1 GONDANG', alamat: 'Kec. Gondang, Kab. Mojokerto' };
    var layout = global.KoreksiOMR.getLjkGeometry(exam);

    var canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, layout.width, layout.height);

    // 4 Penanda Sudut Konsentris
    drawFiducial(ctx, layout.fiducials.tl.x, layout.fiducials.tl.y);
    drawFiducial(ctx, layout.fiducials.tr.x, layout.fiducials.tr.y);
    drawFiducial(ctx, layout.fiducials.bl.x, layout.fiducials.bl.y);
    drawFiducial(ctx, layout.fiducials.br.x, layout.fiducials.br.y);

    // Strip Biner 18-bit ID Siswa
    drawStudentBinaryStrip(ctx, layout, student ? student.idx : 0);

    // Header Kop Sekolah & Judul Ujian
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
    ctx.fillText(String(profile.namaSekolah || 'SMP NEGERI 1 GONDANG').toUpperCase(), 500, 122);

    ctx.font = '600 15px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('LEMBAR JAWAB KOMPUTER (LJK) — ' + String(exam.judulUjian || '').toUpperCase(), 500, 145);

    ctx.font = '500 13px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('Mapel: ' + (exam.mapel || '-') + '  |  Kode Ujian: ' + (exam.idUjian || '-') + '  |  ' + exam.jumlahSoal + ' Soal', 500, 165);

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(56, 174);
    ctx.lineTo(944, 174);
    ctx.stroke();

    // Kotak Identitas Siswa (Kiri)
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(56, 184, 480, 172);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(56, 184, 480, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
    ctx.fillText('IDENTITAS PESERTA DIDIK', 68, 201);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 14px "Segoe UI", Arial, sans-serif';
    if (student) {
      ctx.fillText('Nama   : ' + student.nama, 68, 232);
      ctx.fillText('NIS    : ' + student.nis + '   |   NISN : ' + (student.nisn || '-'), 68, 258);
      ctx.fillText('Kelas  : ' + student.kelas + '   |   ID Bar: #' + student.idx, 68, 284);
      ctx.font = '500 12px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#475569';
      ctx.fillText('Tanda Tangan Peserta: ___________________________', 68, 336);
    } else {
      ctx.fillText('Nama   : _______________________________________', 68, 234);
      ctx.fillText('NIS    : _____________________  Kelas : __________', 68, 266);
      ctx.fillText('Tanggal: _____________________  Paraf : __________', 68, 298);
      ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#475569';
      ctx.fillText('*Untuk blanko umum, hitamkan bulatan NIS 5 digit di kanan.', 68, 338);
    }

    // Kotak NIS 5 Digit (Tengah)
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(546, 184, 214, 172);
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(546, 184, 214, 18);
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.font = '700 10px "Segoe UI", Arial, sans-serif';
    ctx.fillText(student ? 'NIS (' + student.nis + ')' : 'ARSIR NIS (5 DIGIT)', 653, 196);

    for (var c = 0; c < layout.nisCols.length; c++) {
      for (var d = 0; d < layout.nisCols[c].length; d++) {
        var nb = layout.nisCols[c][d];
        drawCircle(ctx, nb.x, nb.y, nb.r, String(nb.digit), false);
      }
    }

    // Kotak Paket Soal & Petunjuk (Kanan)
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(768, 184, 176, 172);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(768, 184, 176, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
    ctx.fillText('PAKET SOAL', 856, 201);

    for (var p = 0; p < layout.paketBubbles.length; p++) {
      var pb = layout.paketBubbles[p];
      if (!pb.active) continue;
      var prefillPaket = cfg.highlightPaket && cfg.highlightPaket === pb.kode;
      drawCircle(ctx, pb.x, pb.y, pb.r, pb.kode, prefillPaket);
    }

    ctx.fillStyle = '#334155';
    ctx.textAlign = 'left';
    ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText('PETUNJUK PENGISIAN:', 778, 274);
    ctx.font = '500 10.5px "Segoe UI", Arial, sans-serif';
    ctx.fillText('1. Gunakan pensil 2B /', 778, 293);
    ctx.fillText('   bolpoin hitam pekat.', 778, 307);
    ctx.fillText('2. Hitamkan penuh bulatan.', 778, 323);
    ctx.fillText('3. Jaga 4 kotak sudut bersih.', 778, 339);

    // Header Zona Jawaban
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(56, 366, 888, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
    ctx.fillText('PILIHAN JAWABAN (HITAMKAN SATU BULATAN YANG PALING BENAR)', 500, 381);

    // Bingkai per kolom soal
    for (var col = 0; col < layout.cols; col++) {
      var cx = layout.zoneLeft + col * (layout.colW + layout.colGap);
      var colH = layout.rowsPerCol * layout.rowStep + 8;
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx, layout.zoneTop - 2, layout.colW, colH);
    }

    // Nomor & Bulatan Jawaban
    for (var q = 0; q < layout.questions.length; q++) {
      var qSpec = layout.questions[q];
      ctx.fillStyle = qSpec.isComplex ? '#1D4ED8' : '#0F172A';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + (layout.cols === 4 ? '12' : '13') + 'px "Segoe UI", Arial, sans-serif';
      ctx.fillText(String(qSpec.nomor) + (qSpec.isComplex ? '*' : '.'), qSpec.labelX + (layout.cols === 4 ? 22 : 28), qSpec.y + 0.5);

      var prefill = cfg.prefillAnswers ? String(cfg.prefillAnswers[q] || '') : '';
      for (var o = 0; o < qSpec.options.length; o++) {
        var opt = qSpec.options[o];
        var isMarked = qSpec.isComplex ? (prefill.indexOf(opt.letter) !== -1) : (prefill === opt.letter);
        drawCircle(ctx, opt.x, opt.y, opt.r, opt.displayLabel || opt.letter, isMarked);
      }
    }

    // Footer Penanda Sistem
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'center';
    ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
    ctx.fillText('KoreksiLJK Pro Offline OMR System — ' + (profile.namaSekolah || 'SMP NEGERI 1 GONDANG'), 500, 1384);

    return canvas;
  }

  /**
   * Membuat gambar simulasi LJK yang sudah diisi & dimiringkan untuk uji mesin OMR.
   */
  function renderSimulatedScanCanvas(exam, student, paketKode, answers, tiltDeg) {
    var baseCanvas = renderLjkCanvas({
      exam: exam,
      student: student,
      highlightPaket: paketKode,
      prefillAnswers: answers
    });

    // Tambahkan contoh bulatan ganda bila diminta untuk uji deteksi ragu
    var angle = ((Number(tiltDeg) || 0) * Math.PI) / 180;
    var out = document.createElement('canvas');
    out.width = 1120;
    out.height = 1540;
    var ctx = out.getContext('2d');

    // Latar meja abu-abu netral dengan sedikit variasi cahaya
    var grad = ctx.createLinearGradient(0, 0, out.width, out.height);
    grad.addColorStop(0, '#CBD5E1');
    grad.addColorStop(1, '#94A3B8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.save();
    ctx.translate(out.width / 2, out.height / 2);
    ctx.rotate(angle);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
    ctx.shadowBlur = 18;
    ctx.drawImage(baseCanvas, -baseCanvas.width / 2, -baseCanvas.height / 2);
    ctx.restore();

    return out;
  }

  /**
   * Membuka halaman cetak A4 resmi berisi LJK siswa terpilih (siap Save as PDF di Android/PC).
   */
  function printLjkBatch(exam, studentsList, profile, preOpenedWin) {
    var list = (studentsList && studentsList.length > 0) ? studentsList : [null];
    var pagesHtml = [];
    for (var i = 0; i < list.length; i++) {
      var cvs = renderLjkCanvas({ exam: exam, student: list[i], profile: profile });
      var dataUrl = cvs.toDataURL('image/png');
      var label = list[i] ? (list[i].nis + ' - ' + list[i].nama) : 'Blanko Umum';
      pagesHtml.push(
        '<div class="ljk-page">' +
          '<img src="' + dataUrl + '" alt="LJK ' + label.replace(/"/g, '') + '">' +
        '</div>'
      );
    }

    var printAutoScript = '<scr' + 'ipt>setTimeout(function(){ window.print(); }, 400);</scr' + 'ipt>';
    var docHtml =
      '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">' +
      '<title>Cetak LJK - ' + (exam.judulUjian || 'Ujian') + '</title>' +
      '<style>' +
        '@page { size: A4 portrait; margin: 4mm; }' +
        'body { margin: 0; padding: 0; background: #e2e8f0; font-family: Arial, sans-serif; }' +
        '.toolbar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }' +
        '.btn { background: #1d4ed8; color: #fff; border: 0; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; }' +
        '.ljk-page { background: #fff; width: 202mm; margin: 12px auto; box-shadow: 0 2px 10px rgba(0,0,0,0.15); page-break-after: always; }' +
        '.ljk-page img { width: 100%; height: auto; display: block; }' +
        '@media print { body { background: #fff; } .toolbar { display: none; } .ljk-page { margin: 0; box-shadow: none; width: 100%; } }' +
      '</style></head><body>' +
      '<div class="toolbar">' +
        '<span>Total Lembar LJK: ' + list.length + ' halaman A4</span>' +
        '<button class="btn" onclick="window.print()">Cetak / Simpan PDF</button>' +
      '</div>' +
      pagesHtml.join('') +
      printAutoScript +
      '</body></html>';

    if (global.KoreksiAndroid && global.KoreksiAndroid.isNativeAndroid()) {
      if (preOpenedWin && !preOpenedWin.closed) { try { preOpenedWin.close(); } catch (e) {} }
      global.KoreksiAndroid.saveOrShareFile('Cetak-LJK-' + (exam.idUjian || 'A4') + '.html', docHtml, 'text/html;charset=utf-8', false);
      return false;
    }

    var win = (preOpenedWin && !preOpenedWin.closed) ? preOpenedWin : global.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(docHtml);
      win.document.close();
      return true;
    }
    if (preOpenedWin && !preOpenedWin.closed) { try { preOpenedWin.close(); } catch (e) {} }

    // Fallback unduh/bagikan file HTML bila pop-up diblokir WebView APK
    if (global.KoreksiAndroid && global.KoreksiAndroid.saveOrShareFile) {
      global.KoreksiAndroid.saveOrShareFile('Cetak-LJK-' + (exam.idUjian || 'A4') + '.html', docHtml, 'text/html;charset=utf-8', false);
      return false;
    }
    var blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Cetak-LJK-' + (exam.idUjian || 'A4') + '.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return false;
  }

  global.KoreksiLJKGen = {
    renderLjkCanvas: renderLjkCanvas,
    renderSimulatedScanCanvas: renderSimulatedScanCanvas,
    printLjkBatch: printLjkBatch
  };
})(window);
