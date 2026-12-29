import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { csv, parseCSV } from './csv.mjs';
import { plan } from './redirect-map.mjs';

const read = name => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const list = result => parseCSV(result.files['redirect-map.csv']).slice(1);
const sample = (path, title = 'Visitor hours') => `URL,Title\nhttps://studio.example${path},${title}\n`;
const pair = (from, to) => plan(sample(from), sample(to));

test('studio relaunch: seven of thirteen known moves and no guesses', () => {
  const truth = JSON.parse(read('expected.json'));
  const result = plan(read('old.csv'), read('new.csv'));
  const rows = list(result);
  assert.deepEqual(result.counts, { redirect: 7, keep: 1, review: 17 });
  assert.equal(Object.values(truth).filter(Boolean).length, 13);
  assert.deepEqual(rows.map(r => r[0].split('.example')[1]), Object.keys(truth));
  for (const [url, , action, target] of rows) {
    const source = url.split('.example')[1];
    if (action === 'redirect') assert.equal(target, truth[source]);
    else assert.equal(target, '');
  }
  assert.equal(rows[1][1], 'Screen printing: "Ink and paper"');
  assert.equal(rows[6][4], 'duplicate new title');
  assert.deepEqual(JSON.parse(rows[6][5]), ['https://preview.example/brand/press', 'https://preview.example/media/press']);
  for (const file of ['apache.txt', 'nginx.conf']) {
    assert.doesNotMatch(result.files[file], /preview\.example|\/press|\/path|\/door|\/plan|\/shop\/item/);
    assert.equal(result.files[file].match(/301/g).length, 7);
  }
});

test('one rule per exact path, even when the two slash variants are different pages', () => {
  const old = sample('/work') + 'https://studio.example/work/,Holiday hours\n';
  const after = sample('/visit') + 'https://studio.example/holidays,Holiday hours\n';
  const result = plan(old, after);
  assert.equal(result.counts.redirect, 2);
  assert.equal(result.files['nginx.conf'], 'if ($request_uri = "/work") { return 301 /visit; }\nif ($request_uri = "/work/") { return 301 /holidays; }\n');
  assert.equal(pair('/v.html', '/visit').files['apache.txt'], 'RewriteEngine On\nRewriteCond %{THE_REQUEST} "^[A-Z]+ /v[.]html HTTP/"\nRewriteRule ^v[.]html$ /visit [R=301,END]\n');
});

test('accepts complete crawler exports, BOM, CRLF, multiline quotes and tabs', () => {
  const before = '\uFEFFAddress;Status Code;Status;Title 1;Title 1 Length\r\nhttps://site.example/old;200;OK;"Stone, wood;\r\n""glass""";20\r\n';
  const after = 'Page Title\tURL\tOther\r\n"Stone, wood; ""glass"""\thttps://stage.example/new\t10';
  const [row] = list(plan(before, after));
  assert.deepEqual(row.slice(1, 4), ['Stone, wood; "glass"', 'redirect', '/new']);
  assert.deepEqual(parseCSV(csv([['one', '"two,"', 'three', '']])), [['one', '"two,"', 'three', '']]);
});

test('absent, generic, changed and duplicated titles stay open', () => {
  for (const [a, b] of [['', ''], ['Intro', 'Intro'], ['Early news', 'Early News'], ['Press photos', 'Photo library']]) {
    assert.equal(list(plan(sample('/old', a), sample('/new', b)))[0][2], 'review');
  }
  const duplicates = sample('/old') + 'https://studio.example/other,visitor HOURS';
  assert.equal(plan(duplicates, sample('/new')).counts.review, 2);
  assert.equal(plan(sample('/new'), duplicates).counts.review, 1);
});

test('no redirects for aliases, path swaps, occupied paths or chains', () => {
  const before = sample('/first') + 'https://studio.example/second,Holiday hours';
  for (const path of ['/first', '/third']) {
    const after = sample('/second') + `https://studio.example${path},Holiday hours`;
    assert.equal(plan(before, after).counts.redirect, 0);
  }
  for (const alt of ['/OLD', '/old/', '/%6fld', '/old?foo=1']) {
    const next = sample('/new') + `https://studio.example${alt},Another story`;
    assert.equal(plan(sample('/old'), next).counts.review, 1);
  }
  assert.equal(pair('/same', '/same').counts.keep, 1);
});

test('complex URLs and numeric or language changes produce neither rule', () => {
  for (const path of ['/', '/abc?x=1', '/abc#part', '/abc/../def', '/abc//def', '/a;return', '/$host', '/abc%20def', '/café', '/a(.*)', '/a[b]', '/item-2', '/es/menu']) {
    for (const result of [pair(path, '/other'), pair('/other', path)]) {
      assert.equal(result.counts.review, 1, path);
      assert.equal(result.files['apache.txt'], '');
      assert.equal(result.files['nginx.conf'], '');
    }
  }
});

test('malformed input is rejected rather than silently dropping a page', () => {
  for (const input of [
    'URL,Title\n', 'Address,Title,URL\na,b,c', 'URL,Heading\na,b',
    'URL,Title\na', 'URL,Title\na,"unterminated', 'URL,Title\na,"b"c', 'URL,Title\na,b"c',
    'URL,Title\n/local,title', 'URL,Title\nftp://site.example/,title',
    'URL,Title\nhttps://user@site.example/,title', sample('/one') + 'https://other.example/two,title'
  ]) assert.throws(() => plan(input, sample('/new')));
});

test('spreadsheet formula prefixes are neutralized in the output', () => {
  for (const text of ['=2+3', '+test', '-42', '@cmd']) {
    assert.equal(list(plan(sample('/old', text), sample('/new')))[0][1], "'" + text);
  }
});

test('CLI refuses existing directories and leaves their contents unchanged', t => {
  const folder = mkdtempSync(join(process.cwd(), 'check-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, 'result');
  const run = () => spawnSync(process.execPath, ['redirect-map.mjs', 'fixtures/old.csv', 'fixtures/new.csv', path], {
    cwd: import.meta.dirname, encoding: 'utf8'
  });
  assert.equal(run().status, 0);
  const original = readFileSync(join(path, 'redirect-map.csv'), 'utf8');
  assert.equal(original, plan(read('old.csv'), read('new.csv')).files['redirect-map.csv']);
  assert.equal(run().status, 1);
  assert.equal(readFileSync(join(path, 'redirect-map.csv'), 'utf8'), original);
  mkdirSync(join(path, 'unrelated'));
  assert.match(run().stderr, /already exists/);
});
