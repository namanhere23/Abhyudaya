/**
 * Web build of the app (developer preview and browser checks): there is no keystore in a browser, so values
 * go to localStorage. Field users on the web use the web console (apps/web), not this build.
 */
export const kv = {
  get: async (key: string) => localStorage.getItem(key),
  set: async (key: string, value: string) => localStorage.setItem(key, value),
  remove: async (key: string) => localStorage.removeItem(key),
};
