// A regular build keeps its existing Android floor and excludes the optional native tracker.
module.exports = {
  dependencies:
    process.env.WEARABLE_ANDROID_BUILD === '1'
      ? {}
      : {
          'react-native-health-connect': { platforms: { android: null } },
        },
};
