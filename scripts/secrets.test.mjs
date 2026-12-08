import { describe, expect, it } from 'vitest';
import { scanFile } from './secrets-lib.mjs';

describe('secrets scan', () => {
  it('finds real-looking keys and forbidden files', () => {
    const key = ['sk', 'ant', 'api03', 'A'.repeat(40)].join('-');
    expect(scanFile('a.ts', `const k = '${key}';`).map((f) => f.name)).toEqual(['Anthropic API key']);
    expect(scanFile('x/.env', 'A=1').map((f) => f.name)).toEqual(['Forbidden file']);
    const dbUrl = ['postgres://', 'khel', ':', 'synthetic-password', '@db.internal:5432/khel'].join('');
    expect(scanFile('db.ts', dbUrl)).toHaveLength(1);
    const meta = ['LLM', '1'.repeat(10), 'A'.repeat(32)].join('_');
    expect(scanFile('server.ts', meta).map((finding) => finding.name)).toEqual(['Meta Model API key']);
  });

  it('leaves examples, placeholders and local test settings alone', () => {
    expect(
      scanFile('.env.example', 'ANTHROPIC_API_KEY=\nDATABASE_URL=postgres://user:password@host/db'),
    ).toEqual([]);
    expect(scanFile('e2e/playwright.config.ts', "JWT_SECRET: 'e2e-only-jwt-secret'")).toEqual([]);
    expect(scanFile('a.ts', 'postgres://postgres:postgres@localhost:5432/khel')).toEqual([]);
  });
});
