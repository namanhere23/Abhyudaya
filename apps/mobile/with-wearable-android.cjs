const { withGradleProperties, withProjectBuildGradle, withSettingsGradle } = require('expo/config-plugins');
const withHealthConnect = require('react-native-health-connect/app.plugin.js');

// The standard app supports API 24. Only the pilot APK links the API 26+ AndroidX client.
module.exports = function withWearableAndroid(config) {
  const enabled = process.env.WEARABLE_ANDROID_BUILD === '1';
  if (enabled) {
    config.android ??= {};
    config.android.permissions = [
      ...new Set([
        ...(config.android.permissions ?? []),
        'android.permission.health.READ_SLEEP',
        'android.permission.health.READ_STEPS',
        'android.permission.health.READ_RESTING_HEART_RATE',
      ]),
    ];
    config = withHealthConnect(config);
    if (process.platform === 'win32') {
      // The SDK's old Ninja rejects generated pnpm dependency paths longer than 260 characters.
      config = withProjectBuildGradle(config, (mod) => {
        const windowsCmake = `
subprojects {
  ['com.android.application', 'com.android.library'].each { pluginId ->
    plugins.withId(pluginId) {
      androidComponents.finalizeDsl { android -> android.externalNativeBuild.cmake.version = '3.31.6' }
    }
  }
}
`;
        if (!mod.modResults.contents.includes(windowsCmake)) {
          const anchor = 'apply plugin: "expo-root-project"';
          if (!mod.modResults.contents.includes(anchor)) throw new Error('Expo root build plugin missing');
          mod.modResults.contents = mod.modResults.contents.replace(anchor, windowsCmake + '\n' + anchor);
        }
        return mod;
      });
    }
  }
  config = withGradleProperties(config, (mod) => {
    const key = 'android.minSdkVersion';
    if (enabled && !mod.modResults.some((entry) => entry.type === 'property' && entry.key === key)) {
      mod.modResults.push({ type: 'property', key, value: '26' });
    }
    return mod;
  });
  return withSettingsGradle(config, (mod) => {
    const anchor = 'expoAutolinking.useExpoModules()';
    const exclusion =
      "if (System.getenv('WEARABLE_ANDROID_BUILD') != '1') { expoAutolinking.exclude = (expoAutolinking.exclude ?: []) + ['react-native-health-connect'] }";
    if (!mod.modResults.contents.includes(exclusion)) {
      if (!mod.modResults.contents.includes(anchor))
        throw new Error('Expo Android autolinking settings missing');
      mod.modResults.contents = mod.modResults.contents.replace(anchor, exclusion + '\n' + anchor);
    }
    return mod;
  });
};
