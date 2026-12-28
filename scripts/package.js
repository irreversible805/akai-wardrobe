const fs = require('fs');
const path = require('path');
const { packager } = require('@electron/packager');

const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

const releaseDir = path.join(root, 'release');
const outDir = path.join(releaseDir, 'akai-wardrobe-win32-x64');
const MIRROR = process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/';

(async () => {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(releaseDir, { recursive: true });

  const appPaths = await packager({
    dir: root,
    out: releaseDir,
    name: 'akai-wardrobe',
    executableName: 'AkaiWardrobe',
    platform: 'win32',
    arch: 'x64',
    icon: path.join(root, 'build', 'icon.ico'),
    appVersion: pkg.version,
    overwrite: true,
    asar: { unpack: '**/focus-helper.exe' },
    extraResource: [path.join(root, 'phone-app', 'build', 'xiaoq-phone.apk')],
    prune: true,
    ignore: [
      /^\/assets($|\/)/,
      /^\/build($|\/)/,
      /^\/test($|\/)/,
      /^\/shots($|\/)/,
      /^\/release($|\/)/,
      /^\/dist($|\/)/,
      /^\/scripts($|\/)/,
      /^\/phone-app($|\/)/,
      /^\/node_modules($|\/)/,
      /^\/README\.md$/,
      /^\/LICENSE$/,
      /^\/\.gitignore$/,
    ],
    download: { mirrorOptions: { mirror: MIRROR } },
    win32metadata: {
      CompanyName: 'akai-wardrobe',
      FileDescription: '阿楷 · 衣橱',
      ProductName: '阿楷 · 衣橱',
      InternalName: 'AkaiWardrobe',
      OriginalFilename: 'AkaiWardrobe.exe',
    },
  });

  const exe = path.join(appPaths[0], 'AkaiWardrobe.exe');
  const unpackedHelper = path.join(appPaths[0], 'resources', 'app.asar.unpacked', 'src', 'native', 'focus-helper.exe');
  const asarFile = path.join(appPaths[0], 'resources', 'app.asar');
  const apkFile = path.join(appPaths[0], 'resources', 'xiaoq-phone.apk');
  for (const file of [exe, asarFile, unpackedHelper, apkFile]) {
    if (!fs.existsSync(file)) throw new Error(`Missing packaged artifact: ${file}`);
  }
  console.log(`app: ${appPaths[0]}`);
  console.log(`exe: ${(fs.statSync(exe).size / 1024 / 1024).toFixed(1)} MB`);
  console.log(`asar: ${(fs.statSync(asarFile).size / 1024).toFixed(0)} KB`);
  console.log(`helper unpacked: ${fs.statSync(unpackedHelper).size} bytes`);
  console.log(`phone apk: ${(fs.statSync(apkFile).size / 1024).toFixed(0)} KB`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
