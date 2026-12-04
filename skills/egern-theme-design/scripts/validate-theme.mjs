#!/usr/bin/env node
/**
 * validate-theme.mjs — zero-dependency Egern 15-key theme validator.
 *
 * Usage:
 *   node skills/egern-theme-design/scripts/validate-theme.mjs <theme.json>
 *
 * Structural checks are blocking (exit 1). WCAG contrast checks report
 * PASS / WARN / FAIL and only FAIL (ratio < 3.0) makes the run exit 1.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const ALL_KEYS = [
  'groupedBackground',
  'background',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
  'tabBarBackground',
  'accent',
  'blue',
  'green',
  'orange',
  'purple',
  'red',
  'cyan',
  'indigo',
  'teal',
  'yellow',
];

const STRUCTURE_KEYS = [
  'groupedBackground',
  'background',
  'secondaryGroupedBackground',
  'tertiaryGroupedBackground',
  'tabBarBackground',
];

const NULLABLE_KEYS = new Set(['tabBarBackground']);
const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const structureProblems = [];
const notes = [];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseHex(value) {
  if (typeof value !== 'string') return null;
  const match = HEX_RE.exec(value);
  if (!match) return null;
  let body = match[1];
  if (body.length === 3) {
    body = body
      .split('')
      .map((char) => char + char)
      .join('');
  }
  return [0, 2, 4].map((index) => Number.parseInt(body.slice(index, index + 2), 16) / 255);
}

function toLinear(channel) {
  return channel <= 0.04045
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground, background) {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rate(ratio) {
  if (ratio >= 4.5) return 'PASS';
  if (ratio >= 3.0) return 'WARN';
  return 'FAIL';
}

function pad(value, width) {
  return String(value).padEnd(width, ' ');
}

function printHeader(label) {
  console.log(`\n${label}`);
  console.log('-'.repeat(label.length));
}

function main() {
  const target = process.argv[2];
  if (!target) {
    console.error('Usage: node validate-theme.mjs <theme.json>');
    process.exit(1);
  }

  const absolutePath = resolve(target);
  console.log('Egern theme validation');
  console.log(`File: ${absolutePath}`);

  let raw;
  try {
    raw = readFileSync(absolutePath, 'utf8');
  } catch (error) {
    console.error(`\nFAIL  Cannot read file: ${error.message}`);
    process.exit(1);
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (error) {
    console.error(`\nFAIL  Invalid JSON: ${error.message}`);
    process.exit(1);
  }

  if (!isPlainObject(parsed)) {
    console.error('\nFAIL  Top level must be a JSON object.');
    process.exit(1);
  }

  if (typeof parsed.name !== 'string' || parsed.name.trim().length === 0) {
    structureProblems.push('name must be a non-empty string.');
  }
  console.log(`Name: ${typeof parsed.name === 'string' ? JSON.stringify(parsed.name) : '<missing>'}`);

  if (!isPlainObject(parsed.colors)) {
    structureProblems.push('colors must be an object containing exactly 15 tokens.');
  } else {
    const actualKeys = Object.keys(parsed.colors);
    const missing = ALL_KEYS.filter((key) => !(key in parsed.colors));
    const extra = actualKeys.filter((key) => !ALL_KEYS.includes(key));

    if (actualKeys.length !== ALL_KEYS.length) {
      structureProblems.push(
        `colors must have exactly ${ALL_KEYS.length} keys (found ${actualKeys.length}).`,
      );
    }
    if (missing.length > 0) {
      structureProblems.push(`Missing color keys: ${missing.join(', ')}.`);
    }
    if (extra.length > 0) {
      structureProblems.push(`Unexpected color keys: ${extra.join(', ')}.`);
    }

    for (const key of ALL_KEYS) {
      const entry = parsed.colors[key];
      if (entry === undefined) continue;
      if (!isPlainObject(entry)) {
        structureProblems.push(`colors.${key} must be an object with light and dark.`);
        continue;
      }
      for (const mode of ['light', 'dark']) {
        if (!(mode in entry)) {
          structureProblems.push(`colors.${key}.${mode} is missing.`);
          continue;
        }
        const value = entry[mode];
        if (value === null) {
          if (!NULLABLE_KEYS.has(key)) {
            structureProblems.push(
              `colors.${key}.${mode} may not be null (only tabBarBackground can be null).`,
            );
          }
          continue;
        }
        if (typeof value !== 'string' || !HEX_RE.test(value)) {
          structureProblems.push(
            `colors.${key}.${mode} must be a 3- or 6-digit HEX string (got ${JSON.stringify(value)}).`,
          );
        }
      }
      const extraModes = Object.keys(entry).filter((mode) => !['light', 'dark'].includes(mode));
      if (extraModes.length > 0) {
        structureProblems.push(
          `colors.${key} has unexpected fields: ${extraModes.join(', ')}.`,
        );
      }
    }
  }

  const extraRoot = Object.keys(parsed).filter((key) => !['name', 'colors'].includes(key));
  if (extraRoot.length > 0) {
    structureProblems.push(`Unexpected top-level keys: ${extraRoot.join(', ')}.`);
  }

  printHeader('Structure');
  if (structureProblems.length === 0) {
    console.log('PASS  JSON object, non-empty name, exactly 15 keys, valid HEX, null rules OK.');
  } else {
    for (const problem of structureProblems) {
      console.log(`FAIL  ${problem}`);
    }
    console.log('\nResult: FAIL (structural errors, exit 1)');
    process.exit(1);
  }

  const colors = parsed.colors;
  const black = parseHex('#000000');
  const white = parseHex('#FFFFFF');
  const rows = [];

  for (const key of STRUCTURE_KEYS) {
    const entry = colors[key];
    for (const mode of ['light', 'dark']) {
      const value = entry[mode];
      if (value === null) {
        notes.push(`${mode} ${key} is null (platform default material; contrast skipped).`);
        continue;
      }
      const rgb = parseHex(value);
      const reference = mode === 'light' ? black : white;
      const referenceLabel = mode === 'light' ? '#000000' : '#FFFFFF';
      const ratio = contrastRatio(rgb, reference);
      rows.push({
        label: `${mode} ${key}`,
        value,
        reference: referenceLabel,
        ratio,
        status: rate(ratio),
      });
    }
  }

  for (const mode of ['light', 'dark']) {
    const value = colors.accent[mode];
    const rgb = parseHex(value);
    const ratio = contrastRatio(rgb, white);
    rows.push({
      label: `${mode} accent`,
      value,
      reference: '#FFFFFF',
      ratio,
      status: rate(ratio),
    });
  }

  printHeader('Contrast (WCAG 2.1)');
  for (const row of rows) {
    console.log(
      `${pad(row.status, 4)}  ${pad(row.label, 34)} ${pad(row.value, 9)} vs ${pad(
        row.reference,
        8,
      )} ${row.ratio.toFixed(2)}:1`,
    );
  }
  for (const note of notes) {
    console.log(`INFO  ${note}`);
  }
  console.log('\nThresholds: PASS >= 4.5:1, WARN >= 3.0:1, FAIL < 3.0:1.');

  const contrastFailed = rows.some((row) => row.status === 'FAIL');
  if (contrastFailed) {
    console.log('\nResult: FAIL (contrast below 3.0:1, exit 1)');
    process.exit(1);
  }

  const warned = rows.some((row) => row.status === 'WARN');
  console.log(`\nResult: ${warned ? 'PASS with warnings' : 'PASS'} (exit 0)`);
}

main();
