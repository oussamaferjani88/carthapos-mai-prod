/**
 * The till in three languages: every text it can show exists in English and in Arabic,
 * with the same blanks to fill in. The French text is the key.
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const TILL = path.join(__dirname, '../../pos-template');
const SRC = path.join(TILL, 'src');
const { parse } = createRequire(path.join(TILL, 'package.json'))('@babel/parser');
const read = (file) => JSON.parse(fs.readFileSync(path.join(SRC, file), 'utf8'));
const en = read('electron/i18n/en.json');
const ar = read('electron/i18n/ar.json');

function sources(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!['vendor', 'node_modules'].includes(entry.name)) sources(file, found); }
    else if (/\.(jsx?|cjs)$/.test(entry.name)) found.push(file);
  }
  return found;
}

function keysOf(file) {
  const code = fs.readFileSync(file, 'utf8');
  if (!/\btr\(/.test(code)) return [];
  const keys = [];
  const text = (node) => {
    if (node?.type === 'StringLiteral') keys.push(node.value);
    if (node?.type === 'LogicalExpression') { text(node.left); text(node.right); }
    if (node?.type === 'ConditionalExpression') { text(node.consequent); text(node.alternate); }
  };
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'CallExpression' && node.callee.name === 'tr') text(node.arguments[0]);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  };
  visit(parse(code, { sourceType: 'unambiguous', plugins: ['jsx'] }).program);
  return keys;
}

const blanks = (text) => new Set(text.match(/\{\w+\}/g) || []);

test('every text of the till is translated', () => {
  const missing = [];
  for (const file of sources(SRC)) {
    for (const key of keysOf(file)) if (!(key in en) || !(key in ar)) missing.push(`${path.relative(SRC, file)}: ${key}`);
  }
  expect(missing).toEqual([]);
}, 60000);

test('both dictionaries hold the same texts, none of them empty', () => {
  expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  for (const [key, text] of [...Object.entries(en), ...Object.entries(ar)]) if (key.trim()) expect(text.trim()).not.toBe('');
});

// A plural piece ({v}, {v2}…) may be left out; a blank that the code does not fill would show as « {name} ».
test('a translation has no blank of its own, and loses only the plural pieces', () => {
  const wrong = [];
  for (const [language, texts] of [['en', en], ['ar', ar]]) {
    for (const [key, text] of Object.entries(texts)) {
      const wanted = blanks(key);
      const got = blanks(text);
      for (const one of got) if (!wanted.has(one)) wrong.push(`${language} adds ${one}: ${key}`);
      for (const one of wanted) if (!got.has(one) && !/^\{v\d*\}$/.test(one)) wrong.push(`${language} loses ${one}: ${key}`);
    }
  }
  expect(wrong).toEqual([]);
});

test('the texts kept in French by the till and by a design are translated', () => {
  const file = fs.readFileSync(path.join(SRC, 'lib/savedText.js'), 'utf8');
  const lists = file.slice(0, file.indexOf('export function designBlock'));
  const texts = [...lists.matchAll(/^\s+.*$/gm)].flatMap(([line]) => (/^\s*(\*|\/)/.test(line) ? [] : [...line.matchAll(/'((?:[^'\\]|\\.)*)'|"([^"]*)"/g)]))
    .map((match) => (match[1] ?? match[2]).replace(/\\(.)/g, '$1'));
  expect(texts.length).toBeGreaterThan(60);
  expect(texts.filter((text) => !(text in en) || !(text in ar))).toEqual([]);
});

test('the end of a session is recognised in every language', () => {
  const preload = fs.readFileSync(path.join(TILL, 'public/preload.cjs'), 'utf8');
  const rule = new RegExp(preload.match(/\/(Non authentifi[^/]*)\//)[1]);
  const keys = Object.keys(en).filter((key) => key.startsWith('Non authentifié'));
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) for (const text of [key, en[key], ar[key]]) expect(text).toMatch(rule);
});

test('the main process and the screens give the same text', () => {
  const main = require('../../pos-template/src/electron/i18n/index.cjs');
  const screens = fs.readFileSync(path.join(SRC, 'lib/i18n.js'), 'utf8');
  const listed = [...screens.matchAll(/\{ id: '(\w+)', name:/g)].map((match) => match[1]);
  expect(listed).toEqual(['fr', 'en', 'ar']);
  main.setLanguage('en');
  expect(main.tr('Mot de passe trop court (min 6 car.)')).toBe(en['Mot de passe trop court (min 6 car.)']);
  expect(main.tr('{count} tables choisies.', { count: 3 })).toBe('3 tables chosen.');
  main.setLanguage('fr');
  expect(main.tr('{count} tables choisies.', { count: 3 })).toBe('3 tables choisies.');
});

test('the blocks of a design speak Arabic', () => {
  const leaves = (value, at = '') => (typeof value === 'object' ? Object.entries(value).flatMap(([key, one]) => leaves(one, at ? `${at}.${key}` : key)) : [at]);
  const arabic = read('layout-renderer/i18n/ar.json');
  const frenchFile = sources(path.join(SRC, 'layout-renderer')).length && fs.readdirSync(path.join(SRC, 'vendor/pos-ui'), { recursive: true }).map(String).find((name) => /fr\.json$/.test(name));
  const french = read(`vendor/pos-ui/${frenchFile.replace(/\\/g, '/')}`);
  const has = new Set(leaves(arabic));
  const groups = Object.keys(arabic).filter((group) => group !== 'rbac' && group !== 'palette');
  expect(groups).toEqual(expect.arrayContaining(['widgets', 'chrome']));
  for (const group of groups) expect(leaves(french[group], group).filter((key) => !has.has(key))).toEqual([]);
});

test('the titles of every model of the editor are translated', () => {
  const builder = path.join(TILL, '../frontend/src/features/pos-builder');
  const titles = ['designs', 'templates'].flatMap((folder) => fs.readdirSync(path.join(builder, folder), { recursive: true }).map(String)
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\./.test(name))
    .flatMap((name) => [...fs.readFileSync(path.join(builder, folder, name), 'utf8').matchAll(/\b(?:label|title|subtitle|heading|body):\s*(?:'((?:[^'\\]|\\.)+)'|"([^"]+)")/g)]))
    .map((match) => (match[1] ?? match[2]).replace(/\\(.)/g, '$1'));
  expect(titles.length).toBeGreaterThan(30);
  expect([...new Set(titles)].filter((title) => !(title in en) || !(title in ar))).toEqual([]);
});
