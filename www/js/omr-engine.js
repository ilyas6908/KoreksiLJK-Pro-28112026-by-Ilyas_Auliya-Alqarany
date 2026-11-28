/**
 * KoreksiLJK Pro - Mesin OMR Computer Vision 100% Offline (Pure JS + Canvas)
 * Menyediakan Geometri LJK Bersama, Pengkodean Kode Siswa 16-bit CRC-6,
 * Deteksi 4 Penanda Sudut Konsentris, Homografi 2D, dan Pembacaan Bulatan Adaptif.
 */
(function (global) {
  'use strict';

  var CANON_W = 1000;
  var CANON_H = 1414;
  var LETTERS = ['A', 'B', 'C', 'D', 'E'];
  var PAKET_LETTERS = ['A', 'B', 'C', 'D'];

  var FIDUCIALS = {
    tl: { x: 65, y: 65 },
    tr: { x: 935, y: 65 },
    bl: { x: 65, y: 1349 },
    br: { x: 935, y: 1349 }
  };

  /**
   * CRC-6 (polinomial 0x43) untuk validasi 10-bit indeks siswa (0..1023).
   */
  function computeCrc6(val10) {
    var data = (val10 & 1023) << 6;
    var poly = 0x43 << 9;
    for (var i = 15; i >= 6; i--) {
      if (data & (1 << i)) {
        data ^= (poly >> (15 - i));
      }
    }
    return data & 63;
  }

  function encodeStudentBinary18(studentIdx) {
    var val = Math.max(0, Math.min(1023, parseInt(studentIdx, 10) || 0));
    var crc = computeCrc6(val);
    var bits = [1]; // Bit 0 kalibrasi hitam
    var i;
    for (i = 9; i >= 0; i--) bits.push((val >> i) & 1);
    for (i = 5; i >= 0; i--) bits.push((crc >> i) & 1);
    bits.push(1); // Bit 17 kalibrasi hitam
    return bits;
  }

  function decodeStudentBinary18(bits) {
    if (!bits || bits.length !== 18) return { valid: false, studentIdx: 0 };
    if (bits[0] !== 1 || bits[17] !== 1) return { valid: false, studentIdx: 0 };
    var val = 0;
    var crcRead = 0;
    var i;
    for (i = 1; i <= 10; i++) val = (val << 1) | (bits[i] ? 1 : 0);
    for (i = 11; i <= 16; i++) crcRead = (crcRead << 1) | (bits[i] ? 1 : 0);
    var expected = computeCrc6(val);
    return { valid: crcRead === expected, studentIdx: val };
  }

  /**
   * Menghitung koordinat kanonis seluruh elemen LJK (berlaku identik untuk Generator & Scanner).
   */
  function getLjkGeometry(config) {
    var cfg = config || {};
    var qCount = Math.min(100, Math.max(5, parseInt(cfg.jumlahSoal, 10) || 40));
    var optCount = parseInt(cfg.jumlahOpsi, 10) === 5 ? 5 : 4;
    var pkgCount = Math.min(4, Math.max(1, parseInt(cfg.jumlahPaket, 10) || 1));
    var pgKompleksMulai = Math.max(0, parseInt(cfg.pgKompleksMulai, 10) || 0);

    // Strip biner 18-bit di bagian atas
    var barStartX = 276;
    var barStep = 26;
    var barSize = 18;
    var barY = 65;
    var barBits = [];
    for (var b = 0; b < 18; b++) {
      barBits.push({ x: barStartX + b * barStep, y: barY, size: barSize });
    }

    // Kotak NIS 5 kolom (0..9) di sisi kanan atas
    var nisCols = [];
    var nisStartX = 566;
    var nisColStep = 36;
    var nisStartY = 211;
    var nisRowStep = 15.0;
    for (var c = 0; c < 5; c++) {
      var rows = [];
      for (var d = 0; d < 10; d++) {
        rows.push({ digit: d, x: nisStartX + c * nisColStep, y: nisStartY + d * nisRowStep, r: 6.2 });
      }
      nisCols.push(rows);
    }

    // Bulatan Paket Soal (A, B, C, D)
    var paketBubbles = [];
    var pStartX = 785;
    var pStepX = 40;
    var pY = 232;
    for (var p = 0; p < 4; p++) {
      paketBubbles.push({ kode: PAKET_LETTERS[p], x: pStartX + p * pStepX, y: pY, r: 12, active: p < pkgCount });
    }

    // Zona Jawaban 1..100 Soal
    var cols = 2;
    if (qCount > 75) cols = 4;
    else if (qCount > 50) cols = 3;
    else if (qCount <= 15) cols = 1;

    var rowsPerCol = Math.ceil(qCount / cols);
    var zoneLeft = cols === 1 ? 260 : 62;
    var zoneRight = cols === 1 ? 740 : 938;
    var zoneTop = 392;
    var zoneBottom = 1308;
    var colGap = cols === 1 ? 0 : 16;
    var colW = (zoneRight - zoneLeft - colGap * (cols - 1)) / cols;
    var rowStep = Math.min(44, (zoneBottom - zoneTop) / Math.max(1, rowsPerCol));
    var bubbleR = cols === 4 ? 11.2 : (cols === 3 ? 12.5 : 14);
    var labelW = cols === 4 ? 32 : 42;
    var optAvail = colW - labelW - 10;
    var optStep = optAvail / optCount;

    var questions = [];
    for (var q = 0; q < qCount; q++) {
      var colIdx = Math.floor(q / rowsPerCol);
      var rowIdx = q % rowsPerCol;
      var colX = zoneLeft + colIdx * (colW + colGap);
      var cy = zoneTop + rowIdx * rowStep + rowStep * 0.5;
      var isComplex = pgKompleksMulai > 0 && (q + 1) >= pgKompleksMulai;
      var qOptCount = isComplex ? 4 : optCount;
      var options = [];
      for (var o = 0; o < qOptCount; o++) {
        options.push({
          letter: LETTERS[o],
          displayLabel: isComplex ? String(o + 1) : LETTERS[o],
          x: colX + labelW + o * optStep + optStep * 0.5,
          y: cy,
          r: bubbleR
        });
      }
      questions.push({
        nomor: q + 1,
        isComplex: isComplex,
        colIdx: colIdx,
        rowIdx: rowIdx,
        labelX: colX + 6,
        y: cy,
        options: options
      });
    }

    return {
      width: CANON_W,
      height: CANON_H,
      fiducials: FIDUCIALS,
      barBits: barBits,
      nisCols: nisCols,
      paketBubbles: paketBubbles,
      questions: questions,
      cols: cols,
      rowsPerCol: rowsPerCol,
      colW: colW,
      zoneLeft: zoneLeft,
      colGap: colGap,
      zoneTop: zoneTop,
      rowStep: rowStep,
      optCount: optCount,
      qCount: qCount,
      pkgCount: pkgCount
    };
  }

  function buildGrayscaleAndIntegral(imageData) {
    var w = imageData.width;
    var h = imageData.height;
    var src = imageData.data;
    var gray = new Uint8Array(w * h);
    var integral = new Int32Array((w + 1) * (h + 1));

    for (var y = 0; y < h; y++) {
      var rowSum = 0;
      var rowOffset = y * w;
      var intRow = (y + 1) * (w + 1);
      var prevIntRow = y * (w + 1);
      for (var x = 0; x < w; x++) {
        var idx4 = (rowOffset + x) * 4;
        var lum = (src[idx4] * 77 + src[idx4 + 1] * 150 + src[idx4 + 2] * 29) >> 8;
        gray[rowOffset + x] = lum;
        rowSum += lum;
        integral[intRow + x + 1] = integral[prevIntRow + x + 1] + rowSum;
      }
    }
    return { w: w, h: h, gray: gray, integral: integral };
  }

  function buildAdaptiveBinary(grayObj) {
    var w = grayObj.w;
    var h = grayObj.h;
    var gray = grayObj.gray;
    var integral = grayObj.integral;
    var bin = new Uint8Array(w * h);
    var r = Math.max(12, Math.round(Math.min(w, h) * 0.032));

    for (var y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r);
      var y1 = Math.min(h - 1, y + r);
      var dy = y1 - y0 + 1;
      for (var x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r);
        var x1 = Math.min(w - 1, x + r);
        var area = (x1 - x0 + 1) * dy;
        var sum = integral[(y1 + 1) * (w + 1) + (x1 + 1)]
          - integral[y0 * (w + 1) + (x1 + 1)]
          - integral[(y1 + 1) * (w + 1) + x0]
          + integral[y0 * (w + 1) + x0];
        var mean = sum / area;
        var v = gray[y * w + x];
        bin[y * w + x] = (v < mean * 0.78 && v < 195) ? 1 : 0;
      }
    }
    return bin;
  }

  /**
   * Mendeteksi pola konsentris 1:1:1..3:1:1 (B-W-B-W-B) pada satu baris atau kolom.
   */
  function matchConcentricRuns(counts) {
    var total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    if (total < 10) return false;
    var unit = total / 5.0;
    var tol = unit * 0.65;
    if (Math.abs(counts[0] - unit) > tol) return false;
    if (Math.abs(counts[1] - unit) > tol) return false;
    if (Math.abs(counts[2] - unit) > tol * 1.3) return false;
    if (Math.abs(counts[3] - unit) > tol) return false;
    if (Math.abs(counts[4] - unit) > tol) return false;
    return true;
  }

  function verifyVerticalCross(bin, w, h, cx, cy, expectedUnit) {
    var y = Math.round(cy);
    var x = Math.round(cx);
    if (x < 0 || x >= w || y < 0 || y >= h || bin[y * w + x] !== 1) return false;
    var counts = [0, 0, 0, 0, 0];
    var up = y;
    while (up >= 0 && bin[up * w + x] === 1) { counts[2]++; up--; }
    while (up >= 0 && bin[up * w + x] === 0) { counts[1]++; up--; }
    while (up >= 0 && bin[up * w + x] === 1) { counts[0]++; up--; }
    var dn = y + 1;
    while (dn < h && bin[dn * w + x] === 1) { counts[2]++; dn++; }
    while (dn < h && bin[dn * w + x] === 0) { counts[3]++; dn++; }
    while (dn < h && bin[dn * w + x] === 1) { counts[4]++; dn++; }

    var vTotal = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
    if (!matchConcentricRuns(counts)) return false;
    var ratio = vTotal / Math.max(1, expectedUnit * 5);
    return ratio >= 0.65 && ratio <= 1.5;
  }

  function scanRegionForConcentric(bin, w, h, xStart, yStart, xEnd, yEnd) {
    var candidates = [];
    for (var y = yStart; y < yEnd; y += 2) {
      var counts = [0, 0, 0, 0, 0];
      var state = 0; // 0: mencari B0
      var rowOff = y * w;
      for (var x = xStart; x < xEnd; x++) {
        var b = bin[rowOff + x];
        if (b === 1) {
          if (state === 0 || state === 2 || state === 4) {
            counts[state]++;
          } else {
            state++;
            if (state === 5) state = 4;
            counts[state] = 1;
          }
        } else {
          if (state === 1 || state === 3) {
            counts[state]++;
          } else if (state === 0 && counts[0] > 0) {
            state = 1;
            counts[1] = 1;
          } else if (state === 2) {
            state = 3;
            counts[3] = 1;
          } else if (state === 4) {
            if (matchConcentricRuns(counts)) {
              var total = counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
              var cx = x - counts[4] - counts[3] - counts[2] * 0.5;
              if (verifyVerticalCross(bin, w, h, cx, y, total / 5.0)) {
                candidates.push({ x: cx, y: y, size: total });
              }
            }
            counts[0] = counts[2];
            counts[1] = counts[3];
            counts[2] = counts[4];
            counts[3] = 1;
            counts[4] = 0;
            state = 3;
          }
        }
      }
    }
    if (candidates.length === 0) return null;

    // Kelompokkan titik yang berdekatan, ambil klaster paling padat
    var clusters = [];
    for (var i = 0; i < candidates.length; i++) {
      var pt = candidates[i];
      var matched = null;
      for (var c = 0; c < clusters.length; c++) {
        var cl = clusters[c];
        if (Math.abs(cl.x - pt.x) < 18 && Math.abs(cl.y - pt.y) < 18) {
          cl.sumX += pt.x;
          cl.sumY += pt.y;
          cl.sumSize += pt.size;
          cl.count++;
          cl.x = cl.sumX / cl.count;
          cl.y = cl.sumY / cl.count;
          matched = cl;
          break;
        }
      }
      if (!matched) {
        clusters.push({ x: pt.x, y: pt.y, sumX: pt.x, sumY: pt.y, sumSize: pt.size, count: 1 });
      }
    }
    clusters.sort(function (a, b) { return b.count - a.count; });
    return { x: clusters[0].x, y: clusters[0].y, confidence: clusters[0].count };
  }

  function findCornerFiducials(bin, w, h) {
    var xMidL = Math.floor(w * 0.42);
    var xMidR = Math.floor(w * 0.58);
    var yMidT = Math.floor(h * 0.38);
    var yMidB = Math.floor(h * 0.62);

    var tl = scanRegionForConcentric(bin, w, h, 0, 0, xMidL, yMidT);
    var tr = scanRegionForConcentric(bin, w, h, xMidR, 0, w, yMidT);
    var bl = scanRegionForConcentric(bin, w, h, 0, yMidB, xMidL, h);
    var br = scanRegionForConcentric(bin, w, h, xMidR, yMidB, w, h);

    var foundAll = Boolean(tl && tr && bl && br);
    return {
      foundAll: foundAll,
      corners: {
        tl: tl || { x: Math.round(w * 0.065), y: Math.round(h * 0.046), fallback: true },
        tr: tr || { x: Math.round(w * 0.935), y: Math.round(h * 0.046), fallback: true },
        bl: bl || { x: Math.round(w * 0.065), y: Math.round(h * 0.954), fallback: true },
        br: br || { x: Math.round(w * 0.935), y: Math.round(h * 0.954), fallback: true }
      }
    };
  }

  /**
   * Menyelesaikan matriks Homografi 2D (3x3) dari 4 pasang titik kanonis -> gambar sumber.
   */
  function solveGaussian8(A, b) {
    var n = 8;
    var i, j, k;
    for (i = 0; i < n; i++) {
      var maxRow = i;
      for (k = i + 1; k < n; k++) {
        if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
      }
      var tmpRow = A[i]; A[i] = A[maxRow]; A[maxRow] = tmpRow;
      var tmpB = b[i]; b[i] = b[maxRow]; b[maxRow] = tmpB;

      var pivot = A[i][i] || 1e-12;
      for (j = i; j < n; j++) A[i][j] /= pivot;
      b[i] /= pivot;

      for (k = 0; k < n; k++) {
        if (k === i) continue;
        var factor = A[k][i];
        for (j = i; j < n; j++) A[k][j] -= factor * A[i][j];
        b[k] -= factor * b[i];
      }
    }
    return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
  }

  function computeHomography(srcPts, dstPts) {
    var A = [];
    var b = [];
    for (var i = 0; i < 4; i++) {
      var sx = srcPts[i].x;
      var sy = srcPts[i].y;
      var dx = dstPts[i].x;
      var dy = dstPts[i].y;
      A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
      b.push(dx);
      A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
      b.push(dy);
    }
    return solveGaussian8(A, b);
  }

  function warpToCanonical(srcGrayObj, srcRgbaData, corners) {
    var srcPts = [FIDUCIALS.tl, FIDUCIALS.tr, FIDUCIALS.bl, FIDUCIALS.br];
    var dstPts = [corners.tl, corners.tr, corners.bl, corners.br];
    var H = computeHomography(srcPts, dstPts);

    var sw = srcGrayObj.w;
    var sh = srcGrayObj.h;
    var sGray = srcGrayObj.gray;
    var sRgba = srcRgbaData.data;

    var outGray = new Uint8Array(CANON_W * CANON_H);
    var outRgba = new Uint8ClampedArray(CANON_W * CANON_H * 4);

    var h0 = H[0], h1 = H[1], h2 = H[2];
    var h3 = H[3], h4 = H[4], h5 = H[5];
    var h6 = H[6], h7 = H[7], h8 = H[8];

    for (var v = 0; v < CANON_H; v++) {
      var rowOff = v * CANON_W;
      for (var u = 0; u < CANON_W; u++) {
        var denom = h6 * u + h7 * v + h8;
        var x = (h0 * u + h1 * v + h2) / denom;
        var y = (h3 * u + h4 * v + h5) / denom;
        var xi = Math.floor(x);
        var yi = Math.floor(y);
        var outIdx = rowOff + u;
        var out4 = outIdx * 4;

        if (xi >= 0 && xi < sw - 1 && yi >= 0 && yi < sh - 1) {
          var fx = x - xi;
          var fy = y - yi;
          var w00 = (1 - fx) * (1 - fy);
          var w10 = fx * (1 - fy);
          var w01 = (1 - fx) * fy;
          var w11 = fx * fy;

          var p00 = yi * sw + xi;
          var p10 = p00 + 1;
          var p01 = p00 + sw;
          var p11 = p01 + 1;

          outGray[outIdx] = Math.round(sGray[p00] * w00 + sGray[p10] * w10 + sGray[p01] * w01 + sGray[p11] * w11);
          var c00 = p00 * 4; var c10 = p10 * 4; var c01 = p01 * 4; var c11 = p11 * 4;
          outRgba[out4] = Math.round(sRgba[c00] * w00 + sRgba[c10] * w10 + sRgba[c01] * w01 + sRgba[c11] * w11);
          outRgba[out4 + 1] = Math.round(sRgba[c00 + 1] * w00 + sRgba[c10 + 1] * w10 + sRgba[c01 + 1] * w01 + sRgba[c11 + 1] * w11);
          outRgba[out4 + 2] = Math.round(sRgba[c00 + 2] * w00 + sRgba[c10 + 2] * w10 + sRgba[c01 + 2] * w01 + sRgba[c11 + 2] * w11);
          outRgba[out4 + 3] = 255;
        } else {
          outGray[outIdx] = 255;
          outRgba[out4] = 255;
          outRgba[out4 + 1] = 255;
          outRgba[out4 + 2] = 255;
          outRgba[out4 + 3] = 255;
        }
      }
    }

    return { gray: outGray, rgba: outRgba };
  }

  function sampleBoxMean(gray, x0, y0, x1, y1) {
    var lx0 = Math.max(0, Math.round(x0));
    var ly0 = Math.max(0, Math.round(y0));
    var lx1 = Math.min(CANON_W - 1, Math.round(x1));
    var ly1 = Math.min(CANON_H - 1, Math.round(y1));
    var sum = 0;
    var count = 0;
    for (var y = ly0; y <= ly1; y++) {
      var off = y * CANON_W;
      for (var x = lx0; x <= lx1; x++) {
        sum += gray[off + x];
        count++;
      }
    }
    return count > 0 ? sum / count : 255;
  }

  function sampleBubbleDarkness(gray, cx, cy, r) {
    var rIn = r * 0.64;
    var rOut1 = r * 1.18;
    var rOut2 = r * 1.48;
    var x0 = Math.max(0, Math.floor(cx - rOut2));
    var x1 = Math.min(CANON_W - 1, Math.ceil(cx + rOut2));
    var y0 = Math.max(0, Math.floor(cy - rOut2));
    var y1 = Math.min(CANON_H - 1, Math.ceil(cy + rOut2));

    var inSum = 0;
    var inCount = 0;
    var ringVals = [];
    var rInSq = rIn * rIn;
    var rOut1Sq = rOut1 * rOut1;
    var rOut2Sq = rOut2 * rOut2;

    for (var y = y0; y <= y1; y++) {
      var dy = y - cy;
      var dy2 = dy * dy;
      var off = y * CANON_W;
      for (var x = x0; x <= x1; x++) {
        var dx = x - cx;
        var d2 = dx * dx + dy2;
        if (d2 <= rInSq) {
          inSum += gray[off + x];
          inCount++;
        } else if (d2 >= rOut1Sq && d2 <= rOut2Sq) {
          ringVals.push(gray[off + x]);
        }
      }
    }

    var inMean = inCount > 0 ? inSum / inCount : 255;
    var paperWhite = 235;
    if (ringVals.length > 0) {
      ringVals.sort(function (a, b) { return a - b; });
      paperWhite = ringVals[Math.floor(ringVals.length * 0.78)];
    }
    var denom = Math.max(45, paperWhite);
    return Math.max(0, (paperWhite - inMean) / denom);
  }

  function readStudentBar(gray, layout) {
    var bitsSpec = layout.barBits;
    var scores = [];
    var whiteRefs = [];
    for (var i = 0; i < bitsSpec.length; i++) {
      var b = bitsSpec[i];
      var half = b.size * 0.35;
      var darkMean = sampleBoxMean(gray, b.x - half, b.y - half, b.x + half, b.y + half);
      var refTop = sampleBoxMean(gray, b.x - half, b.y - 22, b.x + half, b.y - 14);
      var refBot = sampleBoxMean(gray, b.x - half, b.y + 14, b.x + half, b.y + 22);
      var whiteRef = Math.max(refTop, refBot);
      whiteRefs.push(whiteRef);
      scores.push({ darkMean: darkMean, whiteRef: whiteRef });
    }
    // Bit 0 dan 17 harus selalu hitam
    var blackRef = (scores[0].darkMean + scores[17].darkMean) * 0.5;
    var avgWhite = (scores[0].whiteRef + scores[17].whiteRef) * 0.5;
    if (avgWhite - blackRef < 25) {
      return { valid: false, studentIdx: 0 };
    }
    var mid = (blackRef + avgWhite) * 0.5;
    var bits = [];
    for (var k = 0; k < scores.length; k++) {
      bits.push(scores[k].darkMean < mid ? 1 : 0);
    }
    return decodeStudentBinary18(bits);
  }

  function readNisBubbles(gray, layout) {
    var cols = layout.nisCols;
    var digits = [];
    var filledCount = 0;
    for (var c = 0; c < cols.length; c++) {
      var bestDigit = '';
      var bestDark = 0;
      var secondDark = 0;
      for (var d = 0; d < cols[c].length; d++) {
        var b = cols[c][d];
        var dark = sampleBubbleDarkness(gray, b.x, b.y, b.r);
        if (dark > bestDark) {
          secondDark = bestDark;
          bestDark = dark;
          bestDigit = String(b.digit);
        } else if (dark > secondDark) {
          secondDark = dark;
        }
      }
      if (bestDark >= 0.24 && (bestDark - secondDark) >= 0.08) {
        digits.push(bestDigit);
        filledCount++;
      } else {
        digits.push('');
      }
    }
    return filledCount === 5 ? digits.join('') : '';
  }

  function readPaketBubble(gray, layout) {
    var best = '';
    var bestDark = 0;
    var secondDark = 0;
    for (var i = 0; i < layout.paketBubbles.length; i++) {
      var pb = layout.paketBubbles[i];
      if (!pb.active) continue;
      var dark = sampleBubbleDarkness(gray, pb.x, pb.y, pb.r);
      if (dark > bestDark) {
        secondDark = bestDark;
        bestDark = dark;
        best = pb.kode;
      } else if (dark > secondDark) {
        secondDark = dark;
      }
    }
    if (bestDark >= 0.24 && (bestDark - secondDark) >= 0.10) {
      return { kodePaket: best, confidence: bestDark };
    }
    return { kodePaket: '', confidence: 0 };
  }

  function readAnswerGrid(gray, layout) {
    var FILL_THRESHOLD = 0.23;
    var AMBIGUITY_GAP = 0.11;
    var LOW_CONF_THRESHOLD = 0.31;

    var answers = [];
    var details = [];
    var ambiguousNumbers = [];

    for (var q = 0; q < layout.questions.length; q++) {
      var qSpec = layout.questions[q];
      var optScores = [];
      var top1 = { letter: '', dark: 0 };
      var top2 = { letter: '', dark: 0 };

      for (var o = 0; o < qSpec.options.length; o++) {
        var opt = qSpec.options[o];
        var dark = sampleBubbleDarkness(gray, opt.x, opt.y, opt.r);
        optScores.push({ letter: opt.letter, dark: dark });
        if (dark > top1.dark) {
          top2 = top1;
          top1 = { letter: opt.letter, dark: dark };
        } else if (dark > top2.dark) {
          top2 = { letter: opt.letter, dark: dark };
        }
      }

      var status = 'VALID';
      var chosen = top1.letter;
      if (qSpec.isComplex) {
        var multi = [];
        for (var sIdx = 0; sIdx < optScores.length; sIdx++) {
          if (optScores[sIdx].dark >= FILL_THRESHOLD) {
            multi.push(optScores[sIdx].letter);
          }
        }
        chosen = multi.join('');
        status = multi.length === 0 ? 'KOSONG' : 'VALID';
      } else if (top1.dark < FILL_THRESHOLD) {
        chosen = '';
        status = 'KOSONG';
      } else if (top2.dark >= FILL_THRESHOLD && (top1.dark - top2.dark) < AMBIGUITY_GAP) {
        chosen = '?';
        status = 'GANDA';
        ambiguousNumbers.push(qSpec.nomor);
      } else if (top1.dark < LOW_CONF_THRESHOLD) {
        status = 'RAGU';
        ambiguousNumbers.push(qSpec.nomor);
      }

      answers.push(chosen);
      details.push({
        nomor: qSpec.nomor,
        chosen: chosen,
        status: status,
        top1: top1,
        top2: top2,
        scores: optScores
      });
    }

    return {
      answers: answers,
      details: details,
      ambiguousNumbers: ambiguousNumbers
    };
  }

  /**
   * Analisis lengkap foto/kanvas LJK secara offline.
   */
  function analyzeLjkSource(sourceEl, examConfig, manualCorners) {
    var srcW = sourceEl.videoWidth || sourceEl.naturalWidth || sourceEl.width;
    var srcH = sourceEl.videoHeight || sourceEl.naturalHeight || sourceEl.height;
    if (!srcW || !srcH) {
      throw new Error('Gambar sumber kosong atau belum siap.');
    }

    var maxDim = 1280;
    var scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    var workW = Math.max(200, Math.round(srcW * scale));
    var workH = Math.max(200, Math.round(srcH * scale));

    var workCanvas = document.createElement('canvas');
    workCanvas.width = workW;
    workCanvas.height = workH;
    var wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    wCtx.drawImage(sourceEl, 0, 0, workW, workH);
    var srcRgba = wCtx.getImageData(0, 0, workW, workH);

    var grayObj = buildGrayscaleAndIntegral(srcRgba);
    var bin = buildAdaptiveBinary(grayObj);

    var fiducialResult = manualCorners
      ? { foundAll: true, corners: manualCorners }
      : findCornerFiducials(bin, workW, workH);

    var warped = warpToCanonical(grayObj, srcRgba, fiducialResult.corners);
    var layout = getLjkGeometry(examConfig);

    var barDecoded = readStudentBar(warped.gray, layout);
    var nisBubble = barDecoded.valid && barDecoded.studentIdx > 0 ? '' : readNisBubbles(warped.gray, layout);
    var paketResult = readPaketBubble(warped.gray, layout);
    var gridResult = readAnswerGrid(warped.gray, layout);

    var warpedCanvas = document.createElement('canvas');
    warpedCanvas.width = CANON_W;
    warpedCanvas.height = CANON_H;
    var warpCtx = warpedCanvas.getContext('2d');
    var imgData = new ImageData(warped.rgba, CANON_W, CANON_H);
    warpCtx.putImageData(imgData, 0, 0);

    return {
      fiducialsFound: fiducialResult.foundAll,
      corners: fiducialResult.corners,
      workSize: { width: workW, height: workH },
      studentIdx: barDecoded.valid ? barDecoded.studentIdx : 0,
      barValid: barDecoded.valid,
      nisBubble: nisBubble,
      kodePaket: paketResult.kodePaket,
      answers: gridResult.answers,
      details: gridResult.details,
      ambiguousNumbers: gridResult.ambiguousNumbers,
      layout: layout,
      warpedCanvas: warpedCanvas,
      workCanvas: workCanvas
    };
  }

  /**
   * Membuat thumbnail JPEG terkompresi dari LJK hasil pelurusan untuk bukti audit.
   */
  function createAuditThumbnail(warpedCanvas) {
    var thumb = document.createElement('canvas');
    thumb.width = 320;
    thumb.height = 452;
    var ctx = thumb.getContext('2d');
    ctx.drawImage(warpedCanvas, 0, 0, thumb.width, thumb.height);
    return thumb.toDataURL('image/jpeg', 0.62);
  }

  global.KoreksiOMR = {
    CANON_W: CANON_W,
    CANON_H: CANON_H,
    FIDUCIALS: FIDUCIALS,
    LETTERS: LETTERS,
    PAKET_LETTERS: PAKET_LETTERS,
    encodeStudentBinary18: encodeStudentBinary18,
    decodeStudentBinary18: decodeStudentBinary18,
    getLjkGeometry: getLjkGeometry,
    analyzeLjkSource: analyzeLjkSource,
    createAuditThumbnail: createAuditThumbnail
  };
})(window);
