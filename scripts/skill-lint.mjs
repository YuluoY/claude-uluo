#!/usr/bin/env node
/**
 * Repository-level offline static linter for Agent Skills (replaces uluo-skill-creator).
 * Zero external dependencies, Node 18+ ESM, model- & harness-agnostic.
 *
 * Usage:
 *   node scripts/skill-lint.mjs                  # lint all custom skills in skills/
 *   node scripts/skill-lint.mjs skills/diagram   # lint one skill directory
 *   node scripts/skill-lint.mjs --json           # machine-readable output
 *   node scripts/skill-lint.mjs --strict         # treat warnings as errors
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CURATED_MANIFEST = path.join(REPO_ROOT, 'curated-upstream.json');

function loadCuratedEntries() {
  if (!fs.existsSync(CURATED_MANIFEST)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(CURATED_MANIFEST, 'utf8'));
    return Array.isArray(parsed.curated) ? parsed.curated : [];
  } catch (err) {
    console.error(`Invalid curated-upstream.json: ${err.message}`);
    process.exit(1);
  }
}

const CURATED_ENTRIES = loadCuratedEntries();
const OPEN_SOURCE_LOCKED = new Set(
  CURATED_ENTRIES.length > 0
    ? CURATED_ENTRIES.map((e) => e.name)
    : ['impeccable', 'skill-creator', 'web-design-guidelines']
);

const PRIVATE_LEAKS = [
  { re: /\bplotvine\b/i, msg: 'Leaked private project name (plotvine)' },
  { re: /YuluoY\/claude-uluo/i, msg: 'Hardcoded personal repo URL in skill' },
  { re: /\buluo-doc-standards\b/i, msg: 'Legacy skill identifier leak (uluo-doc-standards)' },
  { re: /后生们/, msg: 'Single-sample literary overfit patch detected' },
];

const LOCAL_AI_MODELS = [
  { re: /\ben_core_web_sm\b/i, msg: 'Disallowed local NLP model dependency (en_core_web_sm)' },
  { re: /\bfaster[-_]whisper\b/i, msg: 'Disallowed local speech model dependency (faster-whisper)' },
  { re: /\bsentence[-_]transformers\b/i, msg: 'Disallowed local embedding model dependency' },
];

const HARNESS_LOCK_INS = [
  { re: /\bAskUserQuestion\b/, msg: 'Claude-specific tool name hardcoded (AskUserQuestion)' },
  { re: /\bWebSearch\b/, msg: 'Harness-specific tool name hardcoded (WebSearch) — use capability abstraction' },
  { re: /\bWebFetch\b/, msg: 'Harness-specific tool name hardcoded (WebFetch) — use capability abstraction' },
  { re: /\bContext7\b/, msg: 'MCP-specific server name hardcoded (Context7)' },
  { re: /\b(?:firecrawl_extract|brave_llm_context|tavily-search)\b/, msg: 'MCP-specific tool name hardcoded' },
  { re: /npx\s+skills\s+add\b/, msg: 'Runtime external repo download coupling (npx skills add)' },
  { re: /\.agents\/skills\/ui-ux-pro-max/, msg: 'External third-party skill path hardcoded' },
];

function printHelp() {
  console.log(`Usage: node scripts/skill-lint.mjs [target-dir] [--json] [--strict] [--include-locked] [--check-upstream] [--help]

Checks custom skills for cross-model portability and engineering hygiene (curated skills are read from curated-upstream.json):
  - Valid YAML frontmatter (name matches dir, substantive description, negative trigger boundary)
  - Concise SKILL.md (warn > 220 lines, fail > 500 lines)
  - Zero broken local references (references/, scripts/, assets/, genres/, styles/)
  - Syntax & cross-runtime safety (JS node --check, no bare ESM .js without type=module, Python py_compile, python3 usage)
  - Zero private leaks, zero local AI model dependencies, zero harness lock-in, zero .gitignore mutation
  - plugin.json version alignment when present
  - --check-upstream: query upstream npm/GitHub versions for curated skills in curated-upstream.json`);
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n/);
  if (!m) return { fm: {}, body: raw, hasFrontmatter: false };
  const fmRaw = m[1];
  const fm = {};
  let key = null;
  let buf = [];
  for (const line of fmRaw.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kv) {
      if (key) fm[key] = buf.join(' ').trim();
      key = kv[1];
      const val = kv[2].trim();
      buf = ['>-', '>', '|', '|-'].includes(val) ? [] : [val.replace(/^["']|["']$/g, '')];
    } else if (key) {
      buf.push(line.trim());
    }
  }
  if (key) fm[key] = buf.join(' ').trim();
  return { fm, body: raw.slice(m[0].length), hasFrontmatter: true };
}

function walkFiles(dir, exts = null) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '__pycache__', '.git', '.pytest_cache'].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, exts));
    else if (!exts || exts.has(path.extname(ent.name))) out.push(full);
  }
  return out;
}

function checkCommand(bin, args) {
  try {
    execFileSync(bin, args, { stdio: 'pipe' });
    return { ok: true };
  } catch (err) {
    return { ok: false, stderr: String(err.stderr || err.message || '').trim().slice(0, 200) };
  }
}

function lintSkill(skillDir) {
  const name = path.basename(skillDir);
  const errors = [];
  const warnings = [];
  const skillMd = path.join(skillDir, 'SKILL.md');

  if (!fs.existsSync(skillMd)) {
    return { name, path: skillDir, passed: false, errors: ['Missing SKILL.md'], warnings: [] };
  }

  const raw = fs.readFileSync(skillMd, 'utf8');
  const lines = raw.split(/\r?\n/).length;
  const { fm, hasFrontmatter } = parseFrontmatter(raw);

  if (!hasFrontmatter) errors.push('SKILL.md missing YAML frontmatter');
  if (!fm.name) errors.push('Frontmatter missing name');
  else if (fm.name !== name) errors.push(`Frontmatter name "${fm.name}" does not match directory "${name}"`);

  if (!fm.description || fm.description.length < 30) {
    errors.push('Frontmatter description missing or too short (<30 chars)');
  } else {
    const hasNeg = /(do\s+not\s+use|not\s+for|don't\s+use|不适用|不要用于|非.+请|排除|仅用于.+不)/i.test(fm.description);
    if (!hasNeg) warnings.push('Description missing explicit negative trigger boundary (Do NOT use / 不适用)');
    if (fm.description.length > 900) warnings.push(`Description verbose (${fm.description.length} chars; target <= 700)`);
  }

  if (lines > 500) errors.push(`SKILL.md exceeds 500-line ceiling (${lines} lines)`);
  else if (lines > 220) warnings.push(`SKILL.md slightly long (${lines} lines; target <= 200 for fast progressive disclosure)`);

  // Check broken local references in SKILL.md
  const refMatches = new Set(raw.match(/(?:references|scripts|examples|assets|genres|styles|config)\/[A-Za-z0-9_./-]+/g) || []);
  for (const r of refMatches) {
    const cleaned = r.replace(/[.,;:)`"']+$/, '');
    if (/[*<>{}]|\.\.\./.test(cleaned)) continue;
    if (!fs.existsSync(path.join(skillDir, cleaned))) {
      errors.push(`Broken reference in SKILL.md: ${cleaned}`);
    }
  }

  // Check bare `python ` command in SKILL.md
  if (/(?:^|[\s`])python\s+(?:-m\s+|scripts\/|\S+\.py)/m.test(raw)) {
    warnings.push('SKILL.md uses bare `python` instead of `python3` (breaks macOS/Linux defaults)');
  }

  // Check plugin.json sync
  const pluginJson = path.join(skillDir, '.claude-plugin', 'plugin.json');
  if (fs.existsSync(pluginJson)) {
    try {
      const pj = JSON.parse(fs.readFileSync(pluginJson, 'utf8'));
      if (pj.name && pj.name !== name) errors.push(`plugin.json name "${pj.name}" != directory "${name}"`);
      if (fm.version && pj.version && pj.version !== fm.version) {
        errors.push(`Version mismatch: SKILL.md (${fm.version}) != plugin.json (${pj.version})`);
      }
    } catch (e) {
      errors.push(`Invalid plugin.json: ${e.message}`);
    }
  }

  // Check scripts syntax & ESM safety
  const scriptsDir = path.join(skillDir, 'scripts');
  const jsFiles = walkFiles(scriptsDir, new Set(['.js', '.mjs', '.cjs']));
  const pyFiles = walkFiles(scriptsDir, new Set(['.py']));

  let hasEsmPkg = false;
  for (const pkgPath of [path.join(skillDir, 'package.json'), path.join(scriptsDir, 'package.json')]) {
    if (fs.existsSync(pkgPath)) {
      try {
        if (JSON.parse(fs.readFileSync(pkgPath, 'utf8')).type === 'module') hasEsmPkg = true;
      } catch { /* ignore */ }
    }
  }

  for (const f of jsFiles) {
    const rel = path.relative(skillDir, f);
    const syn = checkCommand('node', ['--check', f]);
    if (!syn.ok) errors.push(`JS syntax error in ${rel}: ${syn.stderr}`);
    const txt = fs.readFileSync(f, 'utf8');
    if (f.endsWith('.js') && !hasEsmPkg && /^\s*(?:import\s+.+\s+from\s+|export\s+(?:default|function|const|class|async))/m.test(txt)) {
      errors.push(`ESM syntax in bare .js without package.json type=module: ${rel} (rename to .mjs)`);
    }
    if (/\.gitignore/.test(txt) && /(writeFile|appendFile)/.test(txt)) {
      errors.push(`Script mutates user .gitignore: ${rel}`);
    }
  }

  for (const f of pyFiles) {
    const rel = path.relative(skillDir, f);
    const syn = checkCommand('python3', ['-m', 'py_compile', f]);
    if (!syn.ok) errors.push(`Python syntax error in ${rel}: ${syn.stderr}`);
  }

  // Scan markdown & scripts for leaks, local AI models, and harness lock-in
  const scanFiles = [
    skillMd,
    ...walkFiles(path.join(skillDir, 'references'), new Set(['.md'])),
    ...walkFiles(path.join(skillDir, 'agents'), new Set(['.md'])),
    ...jsFiles,
    ...pyFiles,
  ];
  const reqTxt = path.join(skillDir, 'requirements.txt');
  if (fs.existsSync(reqTxt)) scanFiles.push(reqTxt);

  for (const f of scanFiles) {
    const rel = path.relative(skillDir, f);
    const txt = fs.readFileSync(f, 'utf8');
    for (const { re, msg } of PRIVATE_LEAKS) {
      if (re.test(txt)) errors.push(`${msg} (${rel})`);
    }
    for (const { re, msg } of LOCAL_AI_MODELS) {
      if (re.test(txt)) errors.push(`${msg} (${rel})`);
    }
    for (const { re, msg } of HARNESS_LOCK_INS) {
      if (re.test(txt)) warnings.push(`${msg} (${rel})`);
    }
  }

  return {
    name,
    lines,
    passed: errors.length === 0,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
  };
}

async function checkUpstream(jsonOutput) {
  const rows = [];
  for (const item of CURATED_ENTRIES) {
    const row = {
      name: item.name,
      pinned: item.pinnedCommit ? `${item.pinnedVersion} (${item.pinnedCommit.slice(0, 7)})` : item.pinnedVersion,
      strategy: item.checkStrategy,
      latest: null,
      status: 'manual',
    };
    try {
      if (item.checkStrategy === 'npm' && item.npmPackage) {
        const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(item.npmPackage)}/latest`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        row.latest = data.version;
        row.status = data.version === item.pinnedVersion ? 'up-to-date' : 'update-available';
      } else if (item.checkStrategy === 'github-commit' && item.githubRepo) {
        const branch = item.branch || 'main';
        const res = await fetch(`https://api.github.com/repos/${item.githubRepo}/commits/${branch}`, {
          headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'claude-uluo-skill-lint' },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        row.latest = String(data.sha || '').slice(0, 7);
        row.status = data.sha === item.pinnedCommit ? 'up-to-date' : 'update-available';
      }
    } catch (err) {
      row.status = `error: ${err.message}`;
    }
    rows.push(row);
  }
  if (jsonOutput) {
    console.log(JSON.stringify({ manifest: 'curated-upstream.json', curated: rows }, null, 2));
  } else {
    console.log('=== Curated Upstream Check (curated-upstream.json) ===');
    for (const r of rows) {
      const icon = r.status === 'up-to-date' ? '✓' : r.status === 'update-available' ? '↑' : '-';
      const latestText = r.latest ? ` | latest: ${r.latest}` : '';
      console.log(`${icon} ${r.name}: pinned ${r.pinned}${latestText} [${r.status}]`);
    }
  }
  process.exit(0);
}

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  printHelp();
  process.exit(0);
}

const jsonMode = argv.includes('--json');
if (argv.includes('--check-upstream')) {
  await checkUpstream(jsonMode);
}
const strictMode = argv.includes('--strict');
const includeLocked = argv.includes('--include-locked');
const targets = argv.filter((a) => !a.startsWith('--'));

let dirs = [];
if (targets.length > 0) {
  dirs = targets.map((t) => path.resolve(t));
} else {
  const skillsRoot = path.join(REPO_ROOT, 'skills');
  dirs = fs.readdirSync(skillsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .filter((d) => includeLocked || !OPEN_SOURCE_LOCKED.has(d.name))
    .map((d) => path.join(skillsRoot, d.name))
    .sort();
}

const results = dirs.map(lintSkill);
const failed = results.filter((r) => !r.passed || (strictMode && r.warnings.length > 0));

if (jsonMode) {
  console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2));
} else {
  for (const r of results) {
    const ok = r.passed && (!strictMode || r.warnings.length === 0);
    console.log(`${ok ? '✓' : '✗'} ${r.name} (${r.lines}L) — ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
    for (const e of r.errors) console.log(`    [ERROR] ${e}`);
    for (const w of r.warnings) console.log(`    [WARN ] ${w}`);
  }
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed${strictMode ? ' (strict)' : ''}`);
}

process.exit(failed.length > 0 ? 1 : 0);
