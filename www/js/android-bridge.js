/**
 * KoreksiLJK Pro - Jembatan Native Android Capacitor 6
 * Menangani izin Kamera Live & Galeri Android 13+, ekspor/bagikan berkas di WebView,
 * dan tombol Back fisik HP secara aman (fallback mulus di Browser PC & Standalone).
 */
(function (global) {
  'use strict';

  function getCapacitor() {
    return global.Capacitor || null;
  }

  function isNativeAndroid() {
    var cap = getCapacitor();
    if (!cap) return false;
    var isNative = typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : Boolean(cap.isNative);
    var platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : (cap.platform || '');
    return Boolean(isNative && platform === 'android');
  }

  function getPlugins() {
    var cap = getCapacitor();
    return (cap && cap.Plugins) ? cap.Plugins : {};
  }

  function getPlatformLabel() {
    if (isNativeAndroid()) return 'APK Native Android (Capacitor)';
    if (global.location && global.location.protocol === 'file:') return 'File Tunggal Offline (Standalone HTML)';
    return 'Web App / PWA Offline Ready';
  }

  /**
   * Meminta izin Kamera & Galeri runtime saat berjalan di APK Android sebelum memanggil getUserMedia.
   */
  function ensureCameraPermission() {
    var plugins = getPlugins();
    if (!isNativeAndroid() || !plugins.Camera) {
      return Promise.resolve({ granted: true, source: 'web', camera: 'granted', photos: 'granted' });
    }
    var checkFn = typeof plugins.Camera.checkPermissions === 'function'
      ? plugins.Camera.checkPermissions()
      : Promise.resolve({});

    return checkFn.then(function (status) {
      var camOk = status && (status.camera === 'granted' || status.camera === 'limited');
      var phoOk = status && (status.photos === 'granted' || status.photos === 'limited');
      if (camOk && phoOk) {
        return { granted: true, source: 'capacitor', camera: status.camera, photos: status.photos };
      }
      if (typeof plugins.Camera.requestPermissions !== 'function') {
        return { granted: true, source: 'capacitor-fallback', camera: 'prompt', photos: 'prompt' };
      }
      return plugins.Camera.requestPermissions({ permissions: ['camera', 'photos'] }).then(function (res) {
        var cOk = res && (res.camera === 'granted' || res.camera === 'limited');
        return {
          granted: Boolean(cOk),
          source: 'capacitor',
          camera: (res && res.camera) || 'denied',
          photos: (res && res.photos) || 'denied'
        };
      });
    }).catch(function (err) {
      return { granted: false, source: 'capacitor', error: err && err.message ? err.message : String(err) };
    });
  }

  /**
   * Membuka kamera atau galeri native via Capacitor Camera Plugin (khusus APK Android).
   */
  function capturePhotoDataUrl(preferSource) {
    var plugins = getPlugins();
    if (!isNativeAndroid() || !plugins.Camera || typeof plugins.Camera.getPhoto !== 'function') {
      return Promise.resolve(null);
    }
    return ensureCameraPermission().then(function (perm) {
      if (!perm.granted) {
        throw new Error('Izin kamera Android ditolak. Aktifkan izin Kamera di Setelan HP.');
      }
      return plugins.Camera.getPhoto({
        quality: 92,
        allowEditing: false,
        resultType: 'dataUrl',
        source: preferSource === 'PHOTOS' ? 'PHOTOS' : (preferSource === 'PROMPT' ? 'PROMPT' : 'CAMERA'),
        correctOrientation: true
      });
    }).then(function (photo) {
      return (photo && photo.dataUrl) ? photo.dataUrl : null;
    });
  }

  function browserDownload(filename, content, mimeType, isDataUrl) {
    var href = '';
    var shouldRevoke = false;
    if (isDataUrl) {
      href = String(content || '');
    } else {
      var blob = new Blob([content], { type: mimeType || 'application/octet-stream' });
      href = URL.createObjectURL(blob);
      shouldRevoke = true;
    }
    var a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (shouldRevoke) {
      setTimeout(function () { URL.revokeObjectURL(href); }, 1200);
    }
    return Promise.resolve({ ok: true, mode: 'browser' });
  }

  /**
   * Simpan & bagikan berkas (CSV, JSON, PNG, HTML cetak) secara andal di Android APK & Browser.
   */
  function saveOrShareFile(filename, content, mimeType, isDataUrl) {
    var plugins = getPlugins();
    if (!isNativeAndroid() || !plugins.Filesystem || !plugins.Share) {
      return browserDownload(filename, content, mimeType, isDataUrl);
    }

    var safeName = String(filename || 'berkas').replace(/[^a-zA-Z0-9._-]/g, '_');
    var payload = isDataUrl
      ? String(content || '').replace(/^data:[^;]+;base64,/, '')
      : String(content || '');
    var writeOpts = {
      path: safeName,
      data: payload,
      directory: 'CACHE'
    };
    if (!isDataUrl) {
      writeOpts.encoding = 'utf8';
    }

    return plugins.Filesystem.writeFile(writeOpts).then(function (res) {
      var uriPromise = (res && res.uri)
        ? Promise.resolve(res.uri)
        : plugins.Filesystem.getUri({ path: safeName, directory: 'CACHE' }).then(function (u) { return u && u.uri; });
      return uriPromise;
    }).then(function (fileUri) {
      if (!fileUri) throw new Error('URI berkas sementara tidak ditemukan.');
      return plugins.Share.share({
        title: safeName,
        text: 'Ekspor dari KoreksiLJK Pro: ' + safeName,
        url: fileUri,
        dialogTitle: 'Simpan / Bagikan ' + safeName
      });
    }).then(function () {
      return { ok: true, mode: 'capacitor-share' };
    }).catch(function () {
      return browserDownload(safeName, content, mimeType, isDataUrl);
    });
  }

  function bindBackButton(onBackRequest) {
    var plugins = getPlugins();
    if (!isNativeAndroid() || !plugins.App || typeof plugins.App.addListener !== 'function') {
      return;
    }
    plugins.App.addListener('backButton', function () {
      var handled = typeof onBackRequest === 'function' ? onBackRequest() : false;
      if (!handled && typeof plugins.App.exitApp === 'function') {
        plugins.App.exitApp();
      }
    });
  }

  global.KoreksiAndroid = {
    isNativeAndroid: isNativeAndroid,
    getPlatformLabel: getPlatformLabel,
    ensureCameraPermission: ensureCameraPermission,
    capturePhotoDataUrl: capturePhotoDataUrl,
    saveOrShareFile: saveOrShareFile,
    bindBackButton: bindBackButton
  };
})(window);
