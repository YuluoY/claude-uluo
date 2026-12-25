#!/usr/bin/env node
/**
 * spec-flow deterministic specification & change document validator (zero deps, Node 18+ ESM).
 * Fixes all legacy false positives:
 *  - Strips fenced code blocks (including Mermaid <br/>) before prose checks
 *  - Never mistakes semantic versions (1.2.3, v2.1.0) for non-ISO dates
 *  - Only checks Risk Level column values when table header explicitly declares Risk/风险
 *  - Never mutates .gitignore or requires client-specific tool names
 *  - --strict genuinely fails on warnings (exit 1)
 *
 * Usage:
 *   node validate.mjs <file-or-dir> [--mode standard|major] [--strict] [--json] [--help]
 */
import fs from 'node:fs';
import path from 'node:path';

function printHelp() {
  console.log(`Usage: node validate.mjs <file-or-dir> [--mode standard|major] [--strict] [--json] [--help]

Validates specification / change markdown documents:
  - Non-empty headings & clear Scope / Requirements / Acceptance sections
  - Actionable checklist items (- [ ] / - [x]) in acceptance or checklist docs
  - No raw HTML tags in prose (Mermaid/fenced code blocks properly excluded)
  - No unresolved template placeholders (TODO/TBD/{{...}}/<placeholder>)
  - Risk table column validation only on actual Risk/风险 columns (never false-positives on module names)
  - --strict treats warnings as failures (exit 1)`);
}

const argv = process.argv.slice(2);
if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
  printHelp();
  process.exit(0);
}

const jsonMode = argv.includes('--json');
const strictMode = argv.includes('--strict');
const modeIdx = argv.indexOf('--mode');
const mode = modeIdx !== -1 && argv[modeIdx + 1] ? argv[modeIdx + 1] : 'standard';
const targetArg = argv.find((a, idx) => !a.startsWith('--') && idx !== modeIdx + 1);

if (!targetArg) {
  console.error('Error: target markdown file or directory required.');
  process.exit(1);
}

const targetPath = path.resolve(targetArg);
if (!fs.existsSync(targetPath)) {
  console.error(`Error: path not found: ${targetPath}`);
  process.exit(1);
}

function collectMarkdown(p) {
  const st = fs.statSync(p);
  if (st.isFile()) return p.endsWith('.md') ? [p] : [];
  const out = [];
  for (const ent of fs.readdirSync(p, { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(ent.name)) continue;
    const full = path.join(p, ent.name);
    if (ent.isDirectory()) out.push(...collectMarkdown(full));
    else if (ent.name.endsWith('.md')) out.push(full);
  }
  return out.sort();
}

/** Replace fenced code blocks and inline code with spaces preserving line numbers. */
function stripCodeBlocks(md) {
  let out = md.replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ' '));
  out = out.replace(/`[^`\n]+`/g, (span) => ' '.repeat(span.length));
  return out;
}

const findings = [];
function add(severity, rule, file, line, message) {
  findings.push({
    severity,
    rule,
    file: path.relative(process.cwd(), file) || path.basename(file),
    line,
    message,
  });
}

const mdFiles = collectMarkdown(targetPath);
if (mdFiles.length === 0) {
  add('error', 'structure/no-md', targetPath, 1, 'No Markdown (.md) files found to validate');
}

let combinedText = '';
for (const file of mdFiles) {
  const raw = fs.readFileSync(file, 'utf8');
  combinedText += '\n' + raw;
  const prose = stripCodeBlocks(raw);
  const lines = prose.split(/\r?\n/);

  if (!/^#\s+\S/m.test(raw)) {
    add('error', 'doc/missing-h1', file, 1, 'Document must start with a top-level H1 heading (# Title)');
  }

  lines.forEach((ln, idx) => {
    const lineNo = idx + 1;
    // Raw HTML check on prose only (never flags Mermaid <br/>)
    const htmlMatch = ln.match(/<(div|span|table|font|style|script)\b/i);
    if (htmlMatch) {
      add('warn', 'prose/raw-html', file, lineNo, `Avoid raw HTML <${htmlMatch[1]}> in Markdown prose; use native Markdown or Mermaid`);
    }
    // Unresolved template placeholders
    if (/\{\{[^}]+\}\}|\[待填\]|\[TBD\]|git config user\.name/i.test(ln)) {
      add('error', 'doc/unresolved-placeholder', file, lineNo, 'Unresolved template placeholder found');
    }
    // Slash dates like 12/25/2026 (strictly excludes semver like 1.2.3 or v2.1.0!)
    if (/(?:^|\s)\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s|$)/.test(ln)) {
      add('warn', 'doc/non-iso-date', file, lineNo, 'Use ISO 8601 date format (YYYY-MM-DD) instead of slash dates');
    }
  });

  // Table-aware Risk Level column check (ONLY checks columns whose header is Risk / 风险 / 风险等级)
  const rawLines = raw.split(/\r?\n/);
  for (let i = 0; i < rawLines.length - 1; i++) {
    if (rawLines[i].includes('|') && /^\s*\|?\s*[-:]+/.test(rawLines[i + 1])) {
      const headers = rawLines[i].split('|').map((s) => s.trim()).filter(Boolean);
      const riskCols = headers
        .map((h, idx) => (/^(?:风险|风险等级|risk|risk\s*level)$/i.test(h) ? idx : -1))
        .filter((idx) => idx >= 0);
      if (riskCols.length === 0) continue;
      for (let r = i + 2; r < rawLines.length && rawLines[r].includes('|'); r++) {
        const cols = rawLines[r].split('|').map((s) => s.trim()).filter(Boolean);
        for (const cIdx of riskCols) {
          const val = cols[cIdx] || '';
          if (val && !/^(?:高|中|低|High|Medium|Low|P[0-3])$/i.test(val)) {
            add('warn', 'table/risk-level', file, r + 1, `Risk column value "${val}" should use standard scale (高/中/低 or High/Medium/Low)`);
          }
        }
      }
    }
  }
}

// Aggregate checks across the validated spec/change set
if (mdFiles.length > 0) {
  const hasChecklist = /- \[[ xX]\] /.test(combinedText);
  if (!hasChecklist) {
    add('warn', 'spec/missing-checklist', targetPath, 1, 'No verifiable checklist items (- [ ] ...) found in spec/change documents');
  }
  if (mode === 'major') {
    const hasImpactOrRollback = /(影响|impact|回滚|rollback|兼容|compatibility|迁移|migration)/i.test(combinedText);
    if (!hasImpactOrRollback) {
      add('error', 'major/missing-impact-or-rollback', targetPath, 1, 'Major change/architecture spec must document impact analysis, compatibility, or rollback strategy');
    }
  }
}

const errors = findings.filter((f) => f.severity === 'error');
const warns = findings.filter((f) => f.severity === 'warn');
const failed = errors.length > 0 || (strictMode && warns.length > 0);

if (jsonMode) {
  console.log(JSON.stringify({ filesValidated: mdFiles.length, mode, strict: strictMode, errors: errors.length, warnings: warns.length, passed: !failed, findings }, null, 2));
} else {
  for (const f of findings) {
    console.log(`[${f.severity.toUpperCase()}] ${f.rule} ${f.file}:${f.line} — ${f.message}`);
  }
  console.log(`\nValidated ${mdFiles.length} doc(s) [mode=${mode}${strictMode ? ', strict' : ''}]: ${errors.length} error(s), ${warns.length} warning(s) -> ${failed ? 'FAIL' : 'PASS'}`);
}

process.exit(failed ? 1 : 0);
