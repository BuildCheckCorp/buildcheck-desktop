/**
 * electron-builder afterPack hook: put the BuildCheck icon and version
 * information into BuildCheck.exe.
 *
 * electron-builder would normally do this with rcedit from its `winCodeSign`
 * bundle, but that archive contains symbolic links and cannot be unpacked on
 * Windows without the "create symbolic links" privilege, so the build keeps
 * `signAndEditExecutable: false` and edits the executable here instead, with
 * the pure-JavaScript `resedit` library (no external binaries).
 */
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const RT_GROUP_ICON = 14;

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;
  const ResEdit = await import("resedit");
  const info = context.packager.appInfo;
  const exePath = join(context.appOutDir, `${info.productFilename}.exe`);
  const iconPath = join(context.packager.info.projectDir, "build", "icon.ico");

  const exe = ResEdit.NtExecutable.from(readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  // icon: replace the existing icon group (Electron's) in place
  const icons = ResEdit.Data.IconFile.from(readFileSync(iconPath)).icons.map((item) => item.data);
  const groups = res.entries.filter((entry) => entry.type === RT_GROUP_ICON);
  if (groups.length === 0) throw new Error(`no icon group in ${exePath}`);
  for (const group of groups) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons);
  }

  // version resource: product name, description and version instead of Electron's
  const [version] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (version) {
    const [major, minor, patch] = info.version.split(".").map((part) => Number.parseInt(part, 10) || 0);
    version.setFileVersion(major, minor, patch, 0);
    version.setProductVersion(major, minor, patch, 0);
    const strings = {
      ProductName: info.productName,
      FileDescription: info.productName,
      CompanyName: info.companyName || info.productName,
      LegalCopyright: info.copyright,
      OriginalFilename: `${info.productFilename}.exe`,
      InternalName: info.productFilename,
      FileVersion: info.version,
      ProductVersion: info.version,
    };
    for (const lang of version.getAllLanguagesForStringValues()) {
      version.setStringValues(lang, strings);
    }
    version.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`  • afterPack: icon and version info written to ${info.productFilename}.exe`);
};
