const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
module.exports = function withWindowsPreview(config) {
  config=withAppBuildGradle(config,mod=>{
    const anchor='    autolinkLibrariesWithApp()';
    const marker='// UPX Windows preview paths';
    if(!mod.modResults.contents.includes(marker)){
      if(!mod.modResults.contents.includes(anchor))throw Error('Missing React Native autolink anchor');
      mod.modResults.contents=mod.modResults.contents.replace(anchor,`${marker}
    def sourceRoot = System.getenv("TINDIO_SOURCE_ROOT")
    def shortRoot = System.getenv("TINDIO_PATH_SAFE_ROOT")
    if (sourceRoot && shortRoot) {
        reactNativeDir = file(reactNativeDir.get().asFile.absolutePath.replace(sourceRoot, shortRoot))
        codegenDir = file(codegenDir.get().asFile.absolutePath.replace(sourceRoot, shortRoot))
        cliFile = file(cliFile.get().asFile.absolutePath.replace(sourceRoot, shortRoot))
        hermesCommand = hermesCommand.get().replace(sourceRoot, shortRoot)
        entryFile = file(new File(projectRoot, "android/upx-preview-entry.js"))
    }
    hermesFlags = ["-O"]
${anchor}`);
      mod.modResults.contents+=`\nif (System.getenv("TINDIO_REUSE_RELEASE_BUNDLE") == "1") {
    tasks.matching { it.name == "createBundleReleaseJsAndAssets" }.configureEach { onlyIf { false } }
}\n`;
    }
    return mod;
  });
  return withDangerousMod(config,['android',async mod=>{
    fs.writeFileSync(path.join(mod.modRequest.platformProjectRoot,'upx-preview-entry.js'),"import '../node_modules/expo-router/entry';\n");
    return mod;
  }]);
};
