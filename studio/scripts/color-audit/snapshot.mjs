#!/usr/bin/env node
/**
 * 快照运行器：把 snapshot.ts 打包后执行，输出写到 --out 指定的文件。
 *   node scripts/color-audit/snapshot.mjs --out before.json
 *   node scripts/color-audit/snapshot.mjs --out after.json
 *   diff before.json after.json   # 纯重构应完全一致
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
    const dir = fs.readdirSync(pnpm).filter((d) => d.startsWith('esbuild@')).sort().pop();
    if (!dir) throw new Error('找不到 esbuild：先 pnpm install');
    return path.join(pnpm, dir, 'node_modules', 'esbuild');
  }
}

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outPath = outIdx >= 0 ? path.resolve(process.cwd(), args[outIdx + 1]) : path.join(here, 'snapshot.json');

const esbuild = require(resolveEsbuild());
const buildDir = path.join(here, '.build');
fs.mkdirSync(buildDir, { recursive: true });
const entry = path.join(buildDir, 'snapshot.mjs');
esbuild.buildSync({
  entryPoints: [path.join(here, 'snapshot.ts')],
  bundle: true, platform: 'node', format: 'esm', target: 'node20',
  outfile: entry, logLevel: 'warning',
});

const res = spawnSync(process.execPath, [entry], { cwd: studio, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (res.status !== 0) {
  process.stderr.write(res.stderr || res.stdout || '');
  process.exit(res.status ?? 1);
}
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, res.stdout, 'utf8');
console.error(`[snapshot] 已写入 ${path.relative(studio, outPath)}（${res.stdout.length} 字节）`);
