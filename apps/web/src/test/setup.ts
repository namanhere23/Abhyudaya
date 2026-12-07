import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import hi from '@khel/i18n/locales/hi.json';
import { i18n } from '../lib/i18n';

// In the app Hindi is fetched on demand; tests switch languages directly, so both are loaded up front.
i18n.addResourceBundle('hi', 'translation', hi, true, true);

// Lazy route chunks and jsdom are slow when every workspace's suite runs at once; the 1 s default made
// findBy* queries flaky under that load. Waits still end as soon as the element appears.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom lacks these browser APIs used by Radix and the chart wrapper.
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= RO as unknown as typeof ResizeObserver;
window.matchMedia ??= ((q: string) => ({
  matches: false,
  media: q,
  onchange: null,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= function () {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
