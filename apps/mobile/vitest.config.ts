import { defineConfig } from 'vitest/config';

// Pure logic only (sync engine, offline store on Node's SQLite, PIN, theme parity). Screens need a device
// or the Expo web build; see PHASE_06 notes.
export default defineConfig({ test: { name: 'mobile', include: ['src/**/*.test.ts'], environment: 'node' } });
