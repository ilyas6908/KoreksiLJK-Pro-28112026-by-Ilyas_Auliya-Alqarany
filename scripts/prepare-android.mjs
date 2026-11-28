import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const appDir = path.join(androidDir, 'app');
const manifestPath = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');
const buildGradlePath = path.join(appDir, 'build.gradle');
const stringsXmlPath = path.join(appDir, 'src', 'main', 'res', 'values', 'strings.xml');

if (!fs.existsSync(manifestPath)) {
  throw new Error('Folder android/ belum ditemukan. Jalankan "npx cap add android" terlebih dahulu.');
}

// 1. Suntik izin lengkap Android 13+ (CAMERA, FLASHLIGHT, READ_MEDIA_IMAGES) & <queries> kamera/galeri
let manifest = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.FLASHLIGHT" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />'
];

const missingPerms = [];
for (const tag of requiredPermissions) {
  const nameMatch = tag.match(/android:name="([^"]+)"/);
  if (nameMatch && !manifest.includes(nameMatch[1])) {
    missingPerms.push('    ' + tag);
  }
}

if (missingPerms.length > 0) {
  manifest = manifest.replace('<application', missingPerms.join('\n') + '\n    <application');
}

if (!manifest.includes('android.media.action.IMAGE_CAPTURE')) {
  const queriesBlock = [
    '    <queries>',
    '        <intent>',
    '            <action android:name="android.media.action.IMAGE_CAPTURE" />',
    '        </intent>',
    '        <intent>',
    '            <action android:name="android.intent.action.GET_CONTENT" />',
    '            <data android:mimeType="image/*" />',
    '        </intent>',
    '        <intent>',
    '            <action android:name="android.intent.action.PICK" />',
    '            <data android:mimeType="image/*" />',
    '        </intent>',
    '    </queries>'
  ].join('\n');
  manifest = manifest.replace('</manifest>', queriesBlock + '\n</manifest>');
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('OK AndroidManifest.xml diperbarui (izin kamera live & galeri Android 13+).');

// 2. Pastikan app_name konsisten di strings.xml
if (fs.existsSync(stringsXmlPath)) {
  let stringsXml = fs.readFileSync(stringsXmlPath, 'utf8');
  stringsXml = stringsXml.replace(/<string name="app_name">.*?<\/string>/, '<string name="app_name">KoreksiLJK Pro</string>');
  stringsXml = stringsXml.replace(/<string name="title_activity_main">.*?<\/string>/, '<string name="title_activity_main">KoreksiLJK Pro</string>');
  fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
  console.log('OK strings.xml disetel ke KoreksiLJK Pro.');
}

// 3. Setel versionCode & versionName di app/build.gradle
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 4');
  gradle = gradle.replace(/versionName\s+"[^"]+"/, 'versionName "1.0.4"');
  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
  console.log('OK app/build.gradle versionName 1.0.4 (versionCode 4).');
}

// 4. Salin / resize ikon launcher Android dari www/icons/icon-512.png
const srcIcon512 = path.join(root, 'www', 'icons', 'icon-512.png');
const srcIcon192 = path.join(root, 'www', 'icons', 'icon-192.png');
const resDir = path.join(appDir, 'src', 'main', 'res');
const mipmapSizes = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192]
];

function tryResizeIcon(src, dest, sizePx) {
  try {
    execFileSync('python3', [
      '-c',
      `from PIL import Image; im = Image.open(${JSON.stringify(src)}).convert('RGBA').resize((${sizePx}, ${sizePx})); im.save(${JSON.stringify(dest)})`
    ], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (fs.existsSync(srcIcon512)) {
  for (const [folder, px] of mipmapSizes) {
    const targetDir = path.join(resDir, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    for (const fname of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const dest = path.join(targetDir, fname);
      if (!tryResizeIcon(srcIcon512, dest, px)) {
        const fallback = px <= 192 && fs.existsSync(srcIcon192) ? srcIcon192 : srcIcon512;
        fs.copyFileSync(fallback, dest);
      }
    }
  }
  console.log('OK ikon launcher mipmap-* disiapkan dari www/icons/icon-512.png.');
}
