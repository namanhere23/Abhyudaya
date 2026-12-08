// Patterns for credentials that must never be committed (P20-T05). Kept small and specific so the scan
// has no false alarms on test fixtures: each pattern matches the real shape of a key, not the word "secret".
export const SECRET_PATTERNS = [
  { name: 'Meta Model API key', re: /\bLLM_[0-9]{6,}_[A-Za-z0-9_-]{20,}\b/ },
  { name: 'Anthropic API key', re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI-style API key', re: /\bsk-[A-Za-z0-9]{32,}\b/ },
  { name: 'AWS access key id', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'Private key', re: /-----BEGIN (RSA |EC |OPENSSH |DSA |)PRIVATE KEY-----/ },
  {
    name: 'Database URL with a password',
    re: /postgres(ql)?:\/\/[^:\s/]+:(?!password@|postgres@|\$\{)[^@\s]{6,}@(?!localhost|127\.0\.0\.1)/,
  },
];

/** Files that may never be committed at all. */
export const FORBIDDEN_FILES = [
  /(^|\/)\.env$/,
  /(^|\/)\.env\.(?!example$)[^/]+$/,
  /\.pem$/,
  /\.p12$/,
  /id_rsa$/,
];

/** Findings for one file: forbidden name, or a line matching a secret pattern. */
export function scanFile(path, text) {
  const out = [];
  if (FORBIDDEN_FILES.some((re) => re.test(path))) out.push({ path, line: 0, name: 'Forbidden file' });
  text.split('\n').forEach((line, i) => {
    for (const p of SECRET_PATTERNS) if (p.re.test(line)) out.push({ path, line: i + 1, name: p.name });
  });
  return out;
}
