#!/usr/bin/env node
/**
 * html-proto deterministic zero-build HTML/CSS blueprint validator (zero deps, Node 18+ ESM).
 * Supports both single-page (index.html) and multi-page blueprint directories.
 *
 * Usage:
 *   node validate.mjs <html-file-or-dir> [--json] [--strict] [--help]
 */
import fs from 'node:fs';
import path from 'node:path';

function printHelp() {
  console.log(`Usage: node validate.mjs <html-file-or-dir> [--json] [--strict] [--help]

Checks zero-build standalone HTML/CSS interactive prototypes:
  - Valid HTML document structure (<!DOCTYPE html>, <html, <head, <body, viewport meta)
  - Zero frontend build-tool / uncompiled framework imports (React/Vue SFC/Vite)
  - Semantic CSS custom properties (:root --tokens) defined in inline <style> or local .css
  - Component handoff boundary annotations (data-component="...")
  - Local stylesheet/script/page href/src links resolve on disk`);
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
  console.error('Error: HTML file or directory required.');
  process.exit(1);
}

const targetPath = path.resolve(targetArg);
if (!fs.existsSync(targetPath)) {
  console.error(`Error: path not found: ${targetPath}`);
  process.exit(1);
}

function collectHtml(p) {
  const st = fs.statSync(p);
  if (st.isFile()) return [p];
  const out = [];
  for (const ent of fs.readdirSync(p, { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(ent.name)) continue;
    const full = path.join(p, ent.name);
    if (ent.isDirectory()) out.push(...collectHtml(full));
    else if (ent.name.endsWith('.html')) out.push(full);
  }
  return out.sort();
}

const findings = [];
function add(severity, rule, file, message) {
  findings.push({ severity, rule, file: path.relative(process.cwd(), file) || path.basename(file), message });
}

const htmlFiles = collectHtml(targetPath);
if (htmlFiles.length === 0) {
  add('error', 'structure/no-html', targetPath, 'No .html files found');
}

const baseDir = fs.statSync(targetPath).isFile() ? path.dirname(targetPath) : targetPath;
const localCssText = fs.existsSync(path.join(baseDir, 'tokens.css'))
  ? fs.readFileSync(path.join(baseDir, 'tokens.css'), 'utf8')
  : '';

for (const file of htmlFiles) {
  const raw = fs.readFileSync(file, 'utf8');
  if (!/<!doctype\s+html>/i.test(raw)) add('warn', 'html/doctype', file, 'Missing <!DOCTYPE html> declaration');
  if (!/<html\b/i.test(raw) || !/<body\b/i.test(raw)) add('error', 'html/skeleton', file, 'Incomplete HTML document structure (missing <html> or <body>)');
  if (!/name=["']viewport["']/i.test(raw)) add('warn', 'html/viewport', file, 'Missing responsive <meta name="viewport"> tag');

  if (/\bimport\s+React\b|\bfrom\s+['"](?:react|vue)['"]|<script\s+setup/i.test(raw)) {
    add('error', 'zero-build/framework-leak', file, 'Found uncompiled React/Vue imports; html-proto deliverables must open directly in browser with zero build step');
  }

  const combinedStyle = raw + '\n' + localCssText;
  if (!/:root\s*\{[\s\S]*?--[a-z0-9-]+\s*:/i.test(combinedStyle)) {
    add('error', 'tokens/missing-css-vars', file, 'Missing semantic :root CSS custom properties (--tokens)');
  }

  const compCount = (raw.match(/\bdata-component=["'][^"']+["']/g) || []).length;
  if (compCount === 0) {
    add('error', 'handoff/missing-data-component', file, 'Missing data-component="..." boundary annotations for engineering handoff');
  }

  // Check local href/src references resolve
  const linkRe = /\b(?:href|src)=["']([^"'#]+)["']/gi;
  let m;
  while ((m = linkRe.exec(raw))) {
    const ref = m[1].trim();
    if (/^(?:https?:|data:|mailto:|tel:|javascript:|\/\/)/i.test(ref)) continue;
    const resolved = path.resolve(path.dirname(file), ref.split('?')[0]);
    if (!fs.existsSync(resolved)) {
      add('error', 'links/broken-local-asset', file, `Broken local reference: ${ref}`);
    }
  }
}

const errors = findings.filter((f) => f.severity === 'error');
const warns = findings.filter((f) => f.severity === 'warn');
const failed = errors.length > 0 || (strictMode && warns.length > 0);

if (jsonMode) {
  console.log(JSON.stringify({ htmlFiles: htmlFiles.length, errors: errors.length, warnings: warns.length, passed: !failed, findings }, null, 2));
} else {
  for (const f of findings) console.log(`[${f.severity.toUpperCase()}] ${f.rule} ${f.file} — ${f.message}`);
  console.log(`\nChecked ${htmlFiles.length} HTML file(s): ${errors.length} error(s), ${warns.length} warning(s) -> ${failed ? 'FAIL' : 'PASS'}`);
}
process.exit(failed ? 1 : 0);
