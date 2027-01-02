const fs = require('node:fs');
const path = require('node:path');
const resedit = require('resedit');

function patchWindowsExecutable(exePath, icoPath, versionStr = '0.1.0', displayName = 'Driftune') {
  const exeBuf = fs.readFileSync(exePath);
  const exe = resedit.NtExecutable.from(exeBuf, { ignoreCert: true });
  const res = resedit.NtExecutableResource.from(exe);

  // 1. Replace executable icon group with Driftune multi-size ICO
  if (fs.existsSync(icoPath)) {
    const iconFile = resedit.Data.IconFile.from(fs.readFileSync(icoPath));
    const existingGroups = resedit.Resource.IconGroupEntry.fromEntries(res.entries);
    const groupId = existingGroups.length > 0 ? existingGroups[0].id : 1;
    resedit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      groupId,
      1033,
      iconFile.icons.map((icon) => icon.data)
    );
  }

  // 2. Patch VersionInfo so Task Manager shows "Driftune" instead of "Electron"
  const verParts = versionStr
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0)
    .slice(0, 4);
  while (verParts.length < 4) verParts.push(0);

  const viList = resedit.Resource.VersionInfo.fromEntries(res.entries);
  const versionInfos = viList.length > 0 ? viList : [resedit.Resource.VersionInfo.createEmpty()];
  for (const vi of versionInfos) {
    // Task Manager показывает имена из VS_VERSIONINFO: патчим ВСЕ существующие
    // Lang/Codepage-таблицы (Electron может нести больше одной), а не только 1033.
    const langs = typeof vi.getAllLanguagesForStringValues === 'function'
      ? vi.getAllLanguagesForStringValues()
      : [];
    if (langs.length === 0) {
      langs.push({ lang: 1033, codepage: 1200 });
    }
    for (const language of langs) {
      vi.setFileVersion(verParts[0], verParts[1], verParts[2], verParts[3], language.lang);
      vi.setProductVersion(verParts[0], verParts[1], verParts[2], verParts[3], language.lang);
      vi.setStringValues(
        { lang: language.lang, codepage: language.codepage },
        {
          CompanyName: 'Driftune',
          FileDescription: displayName,
          FileVersion: versionStr,
          InternalName: displayName,
          LegalCopyright: 'Copyright © Driftune',
          OriginalFilename: `${displayName}.exe`,
          ProductName: displayName,
          ProductVersion: versionStr,
        }
      );
    }
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const outBuf = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, outBuf);
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const productFilename = context.packager.appInfo.productFilename || 'Driftune';
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`);
  const icoPath = path.join(context.packager.projectDir, 'resources', 'icon.ico');
  const pkgVersion = context.packager.appInfo.version || '0.1.0';

  if (fs.existsSync(exePath)) {
    patchWindowsExecutable(exePath, icoPath, pkgVersion, productFilename);
    console.log(`[afterPack] Patched Windows PE icon & VersionInfo in ${exePath}`);
  }
};
