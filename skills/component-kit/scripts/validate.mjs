#!/usr/bin/env node
/**
 * component-kit source-level component validator (zero deps, Node 18+ ESM).
 * Inspects actual component source code (index.ts, types.ts, logic/composable, view, styles)
 * instead of forcing bureaucratic 9-section Chinese READMEs or third-party brand skins.
 *
 * Usage:
 *   node validate.mjs <component-dir> [--json] [--strict] [--help]
 */
import fs from 'node:fs';
import path from 'node:path';

function printHelp() {
  console.log(`Usage: node validate.mjs <component-dir> [--json] [--strict] [--help]

Validates a reusable UI component library directory against source-level contracts:
  - Public barrel entrypoint (index.ts / index.js)
  - Decoupled public TypeScript contract (types.ts) without explicit 'any'
  - View implementation (.vue / .tsx / .ts custom element)
  - Style layer consumes CSS custom properties (var(--...)) rather than forcing hardcoded third-party skins
  - Interactive overlay/input components declare ARIA roles/attributes & keyboard handling`);
}

const argv = process.argv.slice(2);
if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
  printHelp();
  process.exit(0);
}

const jsonMode = argv.includes('--json');
const strictMode = argv.includes('--strict');
const targetArg = argv.find((a) => !a.startsWith('--'));
if (!targetArg) {
  console.error('Error: component directory path required.');
  process.exit(1);
}

const compDir = path.resolve(targetArg);
if (!fs.existsSync(compDir) || !fs.statSync(compDir).isDirectory()) {
  console.error(`Error: component directory not found: ${compDir}`);
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(compDir);
const relNames = files.map((f) => path.relative(compDir, f));
const findings = [];
function add(severity, rule, message) {
  findings.push({ severity, rule, message });
}

// 1. Public entry
const hasIndex = relNames.some((f) => /^index\.(?:ts|tsx|js|mjs)$/.test(f));
if (!hasIndex) add('error', 'contract/public-entry', 'Missing public barrel export (index.ts)');

// 2. Decoupled types
const typesFile = files.find((f) => /(?:^|\/)types\.ts$/.test(f));
if (!typesFile) add('error', 'contract/decoupled-types', 'Missing decoupled public types file (types.ts)');

// 3. View file
const viewFiles = files.filter((f) => /\.(?:vue|tsx|jsx)$/.test(f) && !/\.(?:test|spec)\./.test(f));
const hasWebComp = files.some((f) => f.endsWith('.ts') && /customElements\.define/.test(fs.readFileSync(f, 'utf8')));
if (viewFiles.length === 0 && !hasWebComp) {
  add('error', 'structure/missing-view', 'No component view file (.vue/.tsx/.jsx or Web Component) found');
}

// 4. Strict TS: zero explicit `any` in non-test TS/Vue source
const tsSourceFiles = files.filter((f) => /\.(?:ts|tsx|vue)$/.test(f) && !/\.(?:test|spec)\./.test(f));
for (const f of tsSourceFiles) {
  const txt = fs.readFileSync(f, 'utf8');
  if (/(?::\s*any\b|\bas\s+any\b|<any>|@ts-ignore)/.test(txt)) {
    add('error', 'type/strict-ts', `Explicit any or @ts-ignore found in ${path.relative(compDir, f)}`);
  }
}

// 5. CSS token discipline: check styles use CSS variables (var(--...))
const cssFiles = files.filter((f) => /\.(?:css|scss|less)$/.test(f));
let allStyle = cssFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
for (const vf of viewFiles.filter((f) => f.endsWith('.vue'))) {
  const m = fs.readFileSync(vf, 'utf8').match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  if (m) allStyle += '\n' + m[1];
}
if (allStyle.trim().length > 0 && !/var\(--[a-z0-9-]+/i.test(allStyle)) {
  add('warn', 'style/missing-tokens', 'Styles do not reference any CSS custom properties (var(--...)); consume host design tokens instead of hardcoding theme colors');
}

// 6. Accessibility check for interactive/dialog/input components
const allCode = tsSourceFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const looksInteractive = /(dialog|modal|drawer|select|combobox|menu|tabs|tooltip|popover|switch|checkbox|input|button)/i.test(path.basename(compDir) + ' ' + relNames.join(' '));
if (looksInteractive) {
  if (!/\b(?:role=|aria-[a-z]+)/i.test(allCode)) {
    add('warn', 'a11y/missing-aria', 'Interactive component has no ARIA attributes or role declarations');
  }
  if (/(dialog|modal|drawer|select|combobox|menu|tabs)/i.test(path.basename(compDir)) && !/(Escape|keydown|keyup|onKeyDown|@keydown)/i.test(allCode)) {
    add('warn', 'a11y/missing-keyboard', 'Overlay/composite component has no keyboard event handling (e.g., Escape/Arrow keys)');
  }
}

const errors = findings.filter((f) => f.severity === 'error');
const warns = findings.filter((f) => f.severity === 'warn');
const failed = errors.length > 0 || (strictMode && warns.length > 0);

if (jsonMode) {
  console.log(JSON.stringify({ component: path.basename(compDir), filesScanned: files.length, errors: errors.length, warnings: warns.length, passed: !failed, findings }, null, 2));
} else {
  for (const f of findings) console.log(`[${f.severity.toUpperCase()}] ${f.rule} — ${f.message}`);
  console.log(`\nValidated component "${path.basename(compDir)}" (${files.length} files): ${errors.length} error(s), ${warns.length} warning(s) -> ${failed ? 'FAIL' : 'PASS'}`);
}
process.exit(failed ? 1 : 0);
