import * as SecureStore from 'expo-secure-store';

/** Small secret values in the platform keystore (Android Keystore / iOS Keychain). */
export const kv = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
