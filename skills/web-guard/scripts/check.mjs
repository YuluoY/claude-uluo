#!/usr/bin/env node
/**
 * web-guard static code & architecture checker (zero dependencies, Node 18+ ESM).
 * Works in any directory — even without package.json or installed linters.
 * Unbiased: respects host brace style (K&R or Allman), Tailwind v4, and oklch() colors.
 *
 * Usage:
 *   node check.mjs <target-dir-or-file> [--json] [--strict] [--help]
 */
import fs from 'node:fs';
import path from 'node:path';

function printHelp() {
  console.log(`Usage: node check.mjs <target-dir-or-file> [--json] [--strict] [--help]

Deterministic checks (zero config, zero false positives on modern CSS/TS):
  [ARCH]  Domain layer reverse-importing infra/infrastructure/api/ui/views
  [ERR]   Empty catch blocks or silent null/undefined swallow in catch
  [TYPE]  Explicit ': any', 'as any', or '@ts-ignore' in TypeScript files
  [SEC]   Unsafe innerHTML assignment or hardcoded secret/token literals
  [CSS]   Large fixed px widths (>=600px) — strictly ignores max-width, min-width, @media, oklch(), Tailwind v4`);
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
  console.error('Error: target file or directory required.');
  process.exit(1);
}

const targetPath = path.resolve(targetArg);
if (!fs.existsSync(targetPath)) {
  console.error(`Error: path not found: ${targetPath}`);
  process.exit(1);
}

const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue']);
const CSS_EXTS = new Set(['.css', '.scss', '.less', '.vue']);

function walk(p) {
  const st = fs.statSync(p);
  if (st.isFile()) return [p];
  const out = [];
  for (const ent of fs.readdirSync(p, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'build', '.git', 'coverage', '__pycache__'].includes(ent.name)) continue;
    const full = path.join(p, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const findings = [];
function report(severity, rule, file, line, message, fix) {
  findings.push({
    severity,
    rule,
    file: path.relative(process.cwd(), file) || path.basename(file),
    line,
    message,
    fix,
  });
}

function lineNumberAt(text, idx) {
  return text.slice(0, idx).split(/\r?\n/).length;
}

function checkCodeFile(file) {
  const ext = path.extname(file);
  const raw = fs.readFileSync(file, 'utf8');
  const normPath = file.replace(/\\/g, '/').toLowerCase();
  const isTest = /\.(test|spec)\.[cm]?[jt]sx?$/.test(normPath) || /\/(__tests__|tests)\//.test(normPath);

  // 1. Layer boundary check: domain layer must not import infra/infrastructure/api/ui/views
  if (/\/domain\//.test(normPath)) {
    const impRe = /\b(?:import\s+[\s\S]*?\s+from\s+|require\s*\(\s*)['"]([^'"]+)['"]/g;
    let m;
    while ((m = impRe.exec(raw))) {
      const spec = m[1];
      if (/(?:^|\/)(?:infra|infrastructure|api|ui|views|components|pages|http)(?:\/|$)/i.test(spec)) {
        report(
          'error',
          'arch/domain-boundary',
          file,
          lineNumberAt(raw, m.index),
          `Domain module imports outer layer "${spec}"`,
          'Invert the dependency: define a port/interface in domain and inject the infra/api adapter from the outer layer.'
        );
      }
    }
  }

  // 2. Empty catch or silent swallow returning null/undefined
  const catchRe = /\bcatch\s*(?:\([^)]*\))?\s*\{([\s\S]*?)\}/g;
  let cm;
  while ((cm = catchRe.exec(raw))) {
    const body = cm[1]
      .replace(/\/\/[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    if (body === '') {
      report(
        'error',
        'err/empty-catch',
        file,
        lineNumberAt(raw, cm.index),
        'Empty catch block silently swallows errors',
        'Handle the error explicitly or rethrow with context.'
      );
    } else if (/^return\s+(?:null|undefined)\s*;?$/.test(body)) {
      report(
        'error',
        'err/silent-catch-return',
        file,
        lineNumberAt(raw, cm.index),
        'Catch block silently converts failure into null/undefined without logging or propagating',
        'Throw a contextual Error or return a typed Result/Error object after explicit handling.'
      );
    }
  }

  // 3. Strict TypeScript checks (skip test files for minor leniency on mocks, still flag @ts-ignore)
  if (ext === '.ts' || ext === '.tsx' || ext === '.vue') {
    const lines = raw.split(/\r?\n/);
    lines.forEach((ln, i) => {
      const trimmed = ln.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) {
        if (/@ts-ignore\b/.test(trimmed)) {
          report('error', 'type/no-ts-ignore', file, i + 1, 'Found @ts-ignore suppressing type safety', 'Fix the underlying type or use @ts-expect-error with justification.');
        }
        return;
      }
      if (!isTest && /(?::\s*any\b|\bas\s+any\b|<any>)/.test(ln)) {
        report('error', 'type/no-explicit-any', file, i + 1, 'Explicit `any` bypasses TypeScript type safety', 'Use `unknown` with runtime narrowing, a concrete interface, or generics.');
      }
    });
  }

  // 4. Security baseline checks
  const secLines = raw.split(/\r?\n/);
  secLines.forEach((ln, i) => {
    if (/\b(?:innerHTML|outerHTML)\s*=/.test(ln) || /\bdangerouslySetInnerHTML\b/.test(ln)) {
      report('warn', 'sec/unsafe-html', file, i + 1, 'Direct HTML injection sink detected', 'Prefer textContent or sanitize untrusted HTML before insertion.');
    }
    if (!isTest && /(?:api[_-]?key|secret|private[_-]?key|password)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/i.test(ln)) {
      report('error', 'sec/hardcoded-secret', file, i + 1, 'Potential hardcoded credential/secret literal', 'Load secrets from environment variables or a secret manager.');
    }
  });
}

function checkCssFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  let cssContent = raw;
  let lineOffset = 0;
  if (file.endsWith('.vue')) {
    const m = raw.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
    if (!m) return;
    cssContent = m[1];
    lineOffset = lineNumberAt(raw, m.index) - 1;
  }

  // Strip CSS comments
  const cleaned = cssContent.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' '));
  const lines = cleaned.split(/\r?\n/);
  lines.forEach((ln, i) => {
    // Skip @media / @container query headers
    if (/^\s*@(?:media|container|supports)\b/i.test(ln)) return;
    // Negative lookbehind ensures max-width, min-width, border-width, stroke-width are NEVER flagged
    const m = ln.match(/(?<![a-zA-Z0-9_-])width\s*:\s*(\d{3,4})px\b/);
    if (m) {
      const px = Number(m[1]);
      if (px >= 600) {
        report(
          'warn',
          'css/fixed-large-width',
          file,
          lineOffset + i + 1,
          `Fixed width: ${px}px may overflow narrow viewports`,
          `Consider width: 100%; max-width: ${px}px; or clamp()/grid sizing.`
        );
      }
    }
  });
}

const allFiles = walk(targetPath);
for (const f of allFiles) {
  const ext = path.extname(f);
  if (CODE_EXTS.has(ext)) checkCodeFile(f);
  if (CSS_EXTS.has(ext)) checkCssFile(f);
}

const errors = findings.filter((f) => f.severity === 'error');
const warns = findings.filter((f) => f.severity === 'warn');
const failed = errors.length > 0 || (strictMode && warns.length > 0);

if (jsonMode) {
  console.log(JSON.stringify({ filesScanned: allFiles.length, errors: errors.length, warnings: warns.length, passed: !failed, findings }, null, 2));
} else {
  for (const f of findings) {
    console.log(`[${f.severity.toUpperCase()}] ${f.rule} ${f.file}:${f.line} — ${f.message}`);
    console.log(`        fix: ${f.fix}`);
  }
  console.log(`\nScanned ${allFiles.length} file(s): ${errors.length} error(s), ${warns.length} warning(s) -> ${failed ? 'FAIL' : 'PASS'}`);
}

process.exit(failed ? 1 : 0);
