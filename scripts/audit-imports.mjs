// Static import/export audit for the tgcloud runtime.
// Walks every .js file under tgcloud/, resolves relative imports, and checks
// that each named import actually exists in the target module's exports.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../tgcloud', import.meta.url)));

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (entry.endsWith('.js')) out.push(full);
  }
  return out;
}

const files = walk(root);

const EXPORT_FN = /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g;
const EXPORT_CONST = /export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g;
const EXPORT_CLASS = /export\s+class\s+([A-Za-z_$][\w$]*)/g;
const EXPORT_LIST = /export\s*\{([^}]*)\}/g;
const IMPORT_FROM = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
const IMPORT_BARE = /import\s+['"]([^'"]+)['"]/g;

function exportsOf(code) {
  const names = new Set();
  for (const re of [EXPORT_FN, EXPORT_CONST, EXPORT_CLASS]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(code))) names.add(m[1]);
  }
  EXPORT_LIST.lastIndex = 0;
  let m;
  while ((m = EXPORT_LIST.exec(code))) {
    for (const part of m[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const asMatch = trimmed.match(/\s+as\s+([A-Za-z_$][\w$]*)$/);
      names.add(asMatch ? asMatch[1] : trimmed.replace(/^type\s+/, ''));
    }
  }
  if (/export\s+default\b/.test(code)) names.add('default');
  return names;
}

const exportMap = new Map();
for (const file of files) exportMap.set(file, exportsOf(readFileSync(file, 'utf8')));

const problems = [];
for (const file of files) {
  const code = readFileSync(file, 'utf8');
  IMPORT_FROM.lastIndex = 0;
  let m;
  while ((m = IMPORT_FROM.exec(code))) {
    const clause = m[1].trim();
    const spec = m[2];
    if (!spec.startsWith('.')) continue; // platform module (sdk/...)
    const target = resolve(dirname(file), spec);
    if (!exportMap.has(target)) {
      problems.push(`${relative(root, file)}: cannot resolve '${spec}'`);
      continue;
    }
    const named = clause.match(/\{([\s\S]*)\}/);
    if (!named) continue;
    const available = exportMap.get(target);
    for (const part of named[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const clean = trimmed.replace(/^type\s+/, '');
      const localName = clean.split(/\s+as\s+/)[0].trim();
      if (!localName) continue;
      if (!available.has(localName)) {
        problems.push(`${relative(root, file)}: '${localName}' is not exported by ${spec}`);
      }
    }
  }
  IMPORT_BARE.lastIndex = 0;
  while ((m = IMPORT_BARE.exec(code))) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue;
    const target = resolve(dirname(file), spec);
    if (!exportMap.has(target)) problems.push(`${relative(root, file)}: cannot resolve '${spec}'`);
  }
}

if (problems.length) {
  console.log(`✗ ${problems.length} import problem(s):`);
  for (const p of problems) console.log('  -', p);
  process.exit(1);
}
console.log(`✓ import audit clean across ${files.length} modules`);
