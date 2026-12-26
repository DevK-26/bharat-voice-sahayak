import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Documentation must keep up with the code: every environment variable the config reads is listed in
// .env.example, the README environment table and render.yaml.

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const vars = [...new Set([...read('src/config.js').matchAll(/env\.([A-Z][A-Z0-9_]+)/g)].map((m) => m[1]))].sort();

test('the config reads the variables this project documents (sanity check on the extraction)', () => {
  for (const v of ['PORT', 'PUBLIC_BASE_URL', 'TWILIO_AUTH_TOKEN', 'DASHBOARD_USER', 'DASHBOARD_PASSWORD', 'DEFAULT_LANG', 'RATE_LIMIT', 'DATABASE_URL', 'TRUST_PROXY']) {
    assert.ok(vars.includes(v), v);
  }
});

test('.env.example lists every variable, with placeholders only (no real-looking secrets)', () => {
  const text = read('.env.example');
  for (const v of vars) assert.match(text, new RegExp(`^#?\\s*${v}=`, 'm'), `.env.example is missing ${v}`);
  for (const line of text.split('\n')) {
    const m = /^([A-Z_]*(TOKEN|PASSWORD|SID|KEY|DATABASE_URL))=(.+)$/.exec(line);
    if (m) assert.fail(`secret-like variable has a value in .env.example: ${m[1]}`);
  }
});

test('README environment table documents every variable', () => {
  const readme = read('README.md');
  for (const v of vars) assert.match(readme, new RegExp(`\\| \`${v}\` \\|`), `README env table is missing ${v}`);
});

test('render.yaml declares every variable as sync:false (names only, no values)', () => {
  const yaml = read('render.yaml');
  for (const v of vars) {
    if (v === 'PORT') continue; // Render provides PORT itself
    if (v === 'ALLOW_UNSIGNED_SMS') continue; // unsafe local-testing switch: deliberately NOT offered on Render (checked below)
    assert.match(yaml, new RegExp(`key: ${v}\\b[^\\n]*\\n\\s+sync: false`), `render.yaml is missing ${v}`);
  }
  assert.ok(!/ALLOW_UNSIGNED_SMS/.test(yaml), 'render.yaml must not offer the unsafe ALLOW_UNSIGNED_SMS switch');
  assert.ok(!/value:/.test(yaml), 'no inline values in render.yaml');
});

test('package.json still has zero dependencies and no install scripts', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.ok(!pkg[field] || Object.keys(pkg[field]).length === 0, field);
  }
  for (const s of ['preinstall', 'install', 'postinstall']) assert.equal(pkg.scripts?.[s], undefined, s);
});

test('src/ imports only node: built-ins and relative files (zero npm dependencies)', async () => {
  const { readdir } = await import('node:fs/promises');
  const files = [];
  const walk = async (dir) => {
    for (const e of await readdir(new URL(dir, import.meta.url), { withFileTypes: true })) {
      if (e.isDirectory()) await walk(`${dir}${e.name}/`);
      else if (e.name.endsWith('.js')) files.push(`${dir}${e.name}`);
    }
  };
  await walk('../src/');
  assert.ok(files.length >= 15);
  for (const f of files) {
    const text = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const m of text.matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/g)) {
      assert.match(m[1], /^(node:|\.{1,2}\/)/, `${f} imports ${m[1]}`);
    }
  }
  // the only bare-specifier dynamic import is the OPTIONAL, injectable Postgres driver
  const dyn = [];
  for (const f of files) for (const m of readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) dyn.push(`${f}:${m[1]}`);
  assert.deepEqual(dyn, ['../src/storage/index.js:pg']);
});
