#!/usr/bin/env node
/**
 * color-audit 运行器：把 audit.ts 用项目内的 esbuild 现场打包成 ESM，再在 node 里跑。
 *
 *   node scripts/color-audit/run.mjs
 *   node scripts/color-audit/run.mjs --seed 42 --moods 30 --variations 200
 *   node scripts/color-audit/run.mjs --report out/report.json
 *
 * 依赖：studio 的 devDependencies 里的 esbuild（由 vite 带入，pnpm 布局下从 .pnpm 里找）。
 * 产物：scripts/color-audit/.build/audit.mjs（已 gitignore）+ 本目录 report.json。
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
const reportPath = reportIdx >= 0
  ? path.resolve(process.cwd(), args[reportIdx + 1])
  : path.join(here, 'report.json');
const passthrough = reportIdx >= 0 ? args.filter((_, i) => i !== reportIdx && i !== reportIdx + 1) : args;

const esbuild = require(resolveEsbuild());
const buildDir = path.join(here, '.build');
fs.mkdirSync(buildDir, { recursive: true });
const entry = path.join(buildDir, 'audit.mjs');

esbuild.buildSync({
  entryPoints: [path.join(here, 'audit.ts')],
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
if (res.status !== 0) {
  if (res.stdout) process.stderr.write(res.stdout);
  process.exit(res.status ?? 1);
}

fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, res.stdout, 'utf8');
console.error(`[color-audit] 报告已写入 ${path.relative(studio, reportPath)}`);
