const { withAppBuildGradle } = require('expo/config-plugins');

// Expo's template builds release with "proguard-android.txt", which contains
// -dontoptimize: R8 shrinks and renames but never optimizes. The "-optimize"
// file has the same keep rules without that flag. android/ is regenerated on
// every EAS build, so the swap has to happen here.
const OLD = /getDefaultProguardFile\((["'])proguard-android\.txt\1\)/g;
const NEW = 'getDefaultProguardFile("proguard-android-optimize.txt")';

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    const contents = cfg.modResults.contents.replace(OLD, NEW);
    // Fail the build rather than ship silently without optimization.
    if (!contents.includes('proguard-android-optimize.txt')) {
      throw new Error('withR8Optimize: no getDefaultProguardFile call found in app/build.gradle');
    }
    cfg.modResults.contents = contents;
    return cfg;
  });
