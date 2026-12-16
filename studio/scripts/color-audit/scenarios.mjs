#!/usr/bin/env node
/**
 * 使用场景回归运行器：把 scenarios.ts 打包成 ESM 后跑，结果写 scenarios.json。
 *
 *   node scripts/color-audit/scenarios.mjs
 *   node scripts/color-audit/scenarios.mjs --scope moods|pool|panel|all [--mood <id>]
 *   node scripts/color-audit/scenarios.mjs --seed 42 --report out/scenarios.json
 */
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(here, '../..');
const require = createRequire(path.join(studio, 'package.json'));

function resolveEsbuild() {
  try {
    return require.resolve('esbuild');
  } catch {
    const pnpm = path.join(studio, 'node_modules', '.pnpm');
    if (!fs.existsSync(pnpm)) throw new Error('找不到 esbuild：先 pnpm install');
    const dir = fs.readdirSync(pnpm).filter((d) => d.startsWith('esbuild@')).sort().pop();
    if (!dir) throw new Error('找不到 esbuild：先 pnpm install');
    return path.join(pnpm, dir, 'node_modules', 'esbuild');
  }
}

const args = process.argv.slice(2);
const reportIdx = args.indexOf('--report');
const hasExplicitReport = reportIdx >= 0;
const reportPath = hasExplicitReport
  ? path.resolve(process.cwd(), args[reportIdx + 1])
  : path.join(here, 'scenarios.json');
const passthrough = hasExplicitReport ? args.filter((_, i) => i !== reportIdx && i !== reportIdx + 1) : args;

const esbuild = require(resolveEsbuild());
const buildDir = path.join(here, '.build');
fs.mkdirSync(buildDir, { recursive: true });
const entry = path.join(buildDir, 'scenarios.mjs');

esbuild.buildSync({
  entryPoints: [path.join(here, 'scenarios.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: entry,
  logLevel: 'warning',
});

const res = spawnSync(process.execPath, [entry, ...passthrough], {
  cwd: studio,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});

if (res.stderr) process.stderr.write(res.stderr);
if (res.status !== 0 && !res.stdout) {
  process.exit(res.status ?? 1);
}

const parsed = JSON.parse(res.stdout);
const shouldWriteReport = hasExplicitReport || parsed.scope === 'all';
if (shouldWriteReport) {
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, res.stdout);
}
console.log(
  `[scenarios:${parsed.scope ?? 'all'}] ${parsed.pass}/${parsed.total} 通过` +
    (shouldWriteReport ? ` · 已写入 ${path.relative(studio, reportPath)}` : ' · 仅子集体检，未覆盖 scenarios.json'),
);
for (const row of parsed.rows) {
  console.log(`${row.verdict === 'PASS' ? 'PASS' : 'FAIL'}  ${row.id}  ${row.title}`);
  console.log(`      ${JSON.stringify(row.measured)}`);
}
process.exit(res.status ?? 0);
