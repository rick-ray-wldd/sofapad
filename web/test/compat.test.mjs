// The oldest Safari the phone page loads in (review 4): every script in web/js and style.css is scanned for syntax and
// built-ins newer than MIN_SAFARI. One feature past it can stop a whole module from parsing, and with it pairing.
// A static scan, not a run in that Safari: the page is tried on iOS 27 only. Keep docs/DEVELOPMENT.md and the
// README in step with MIN_SAFARI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIN_SAFARI = 14.1;   // iOS / iPadOS 14.5
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');

// [what, first Safari with it, pattern]
const JS = [
  ['regex lookbehind (?<= (?<!', 16.4, /\(\?<[=!]/],
  ['class static block', 16.4, /\bstatic\s*\{/],
  ['String isWellFormed / toWellFormed', 16.4, /\.(isWellFormed|toWellFormed)\(/],
  ['Array.fromAsync', 16.4, /Array\.fromAsync/],
  ['Object.groupBy / Map.groupBy', 17.4, /\b(Object|Map)\.groupBy\(/],
  ['Promise.withResolvers', 17.4, /Promise\.withResolvers/],
  ['toSorted / toReversed / toSpliced', 16, /\.(toSorted|toReversed|toSpliced)\(/],
  ['AbortSignal.timeout', 16, /AbortSignal\.timeout/],
  ['Object.hasOwn', 15.4, /Object\.hasOwn\(/],
  ['structuredClone', 15.4, /\bstructuredClone\(/],
  ['Array / String .at()', 15.4, /\.at\(/],
  ['findLast / findLastIndex', 15.4, /\.findLast(Index)?\(/],
  ['crypto.randomUUID', 15.4, /randomUUID\(/],
  ['private class member', 15, /^\s*(static\s+)?#[A-Za-z_]\w*\s*[=(;]/m],
  ['top-level await', 15, /^await\b/m],
  ['logical assignment ??= ||= &&=', 14, /\?\?=|\|\|=|&&=/],
];
const CSS = [
  ['CSS nesting', 17.2, /^\s*&/m],
  ['color-mix()', 16.2, /color-mix\(/],
  ['@container', 16, /@container/],
  [':has()', 15.4, /:has\(/],
  ['@layer', 15.4, /@layer\b/],
  [':focus-visible', 15.4, /:focus-visible/],
  ['accent-color', 15.4, /accent-color/],
  ['aspect-ratio', 15, /aspect-ratio/],
  ['flex gap', 14.1, /\bgap:/],
  ['inset', 14.1, /\binset:/],
];
// newer, but only an extra where it is known: ignored by an older Safari, nothing breaks
const OPTIONAL_CSS = [
  ['overscroll-behavior', 16, /overscroll-behavior/],
  ['dvh (inside @supports, over a 100vh default)', 15.4, /@supports \(height: 100dvh\)/],
];

const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"])\/\/.*$/gm, '$1');
const scripts = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? scripts(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);

function tooNew(text, table) {
  return table.filter(([, v, re]) => v > MIN_SAFARI && re.test(text)).map(([what, v]) => `${what} (Safari ${v})`);
}

test(`every script in web/js runs in Safari ${MIN_SAFARI}`, () => {
  const found = [];
  for (const f of scripts(join(WEB, 'js'))) {
    for (const x of tooNew(noComments(readFileSync(f, 'utf8')), JS)) found.push(`${f.slice(WEB.length + 1)}: ${x}`);
  }
  assert.deepEqual(found, []);
});

test(`style.css needs nothing past Safari ${MIN_SAFARI} (newer extras only where they are optional)`, () => {
  const css = noComments(readFileSync(join(WEB, 'style.css'), 'utf8'));
  assert.deepEqual(tooNew(css, CSS), []);
  const dvh = css.split('\n').filter((l) => /\d(dvh|svh|lvh)\b/.test(l) && !/@supports \(height: 100dvh\)/.test(l));
  assert.deepEqual(dvh, [], 'dvh only inside @supports');
  assert.ok(OPTIONAL_CSS.length);
});

test('a lone surrogate is still found without a lookbehind', async () => {
  const { hasLoneSurrogate } = await import('../js/quick.js');
  assert.equal(hasLoneSurrogate('ok 😀'), false);
  assert.equal(hasLoneSurrogate('a\uD800b'), true);
  assert.equal(hasLoneSurrogate('a\uDC00'), true);
  assert.equal(hasLoneSurrogate('\uD83D'), true);
  assert.equal(hasLoneSurrogate(''), false);
});
