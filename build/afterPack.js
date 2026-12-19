// Puts the AB Live icon and version details on the .exe ourselves, so the build
// doesn't need electron-builder's code-signing helper (which needs admin rights or
// Windows Developer Mode to unpack, and is why the first build attempt used to fail).
const path = require('path');
const { execFileSync } = require('child_process');
module.exports = async (ctx) => {
  // Mac without a Developer ID: seal the finished universal app with a free local signature, as the other AB LIVE apps do.
  if (ctx.electronPlatformName === 'darwin') {
    if (process.env.CSC_LINK || /-temp$/.test(ctx.appOutDir)) return;
    const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--entitlements', path.join(__dirname, 'entitlements.mac.plist'), app], { stdio: 'inherit' });
    return;
  }
  if (ctx.electronPlatformName !== 'win32') return;
  const pkg = ctx.packager.appInfo;
  const exe = path.join(ctx.appOutDir, `${pkg.productFilename}.exe`);
  try {
    const m = require('rcedit'); const rcedit = m.rcedit || m.default || m;
    await rcedit(exe, {
      icon: path.join(__dirname, 'icon.ico'),
      'file-version': pkg.version, 'product-version': pkg.version,
      'version-string': { ProductName: pkg.productName, FileDescription: pkg.productName, CompanyName: 'AB LIVE', LegalCopyright: 'AB LIVE', OriginalFilename: `${pkg.productFilename}.exe` },
    });
    console.log('  • AB Live icon and version ' + pkg.version + ' added to the exe');
  } catch (e) {
    console.log('  • Could not add the icon to the exe (' + (e && e.message) + '). The app still works; it just shows the standard icon.');
  }
};
