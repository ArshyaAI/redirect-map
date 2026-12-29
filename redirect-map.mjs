import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crawl, csv } from './csv.mjs';

const key = path => path.normalize('NFC').toLowerCase().replace(/\/+/g, '/');
const alternate = path => path.endsWith('/') ? path.slice(0, -1) : path + '/';
const occupied = (map, path) => map.has(path) || map.has(alternate(path));

function index(text) {
  const pages = crawl(text);
  const byTitle = new Map(), byPath = new Map();
  let origin;
  for (const [i, page] of pages.entries()) {
    const { url, title } = page;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    if (!parsed || !/^https?:\/\/[^/\\?#\s]+(?:[/?#]|$)/i.test(url)
        || parsed.username || parsed.password || /[\x00-\x1f\\]/.test(url)) {
      throw new Error(`Record ${i + 2}: expected an absolute HTTP(S) URL without credentials`);
    }
    origin ??= parsed.origin;
    if (origin !== parsed.origin) throw new Error(`Record ${i + 2}: mixed origins in one crawl`);
    const raw = url.slice(url.indexOf('//') + 2).replace(/^[^/?#]+/, '') || '/';
    page.path = parsed.pathname;
    page.simple = raw === page.path && /^\/[a-zA-Z0-9._~/-]+$/.test(raw)
      && !raw.includes('//') && !raw.split('/').some(s => s === '.' || s === '..');
    let path;
    try {
      path = decodeURIComponent(page.path);
    } catch {
      throw new Error(`Record ${i + 2}: invalid path encoding`);
    }
    page.key = key(path);
    byPath.set(page.key, (byPath.get(page.key) ?? 0) + 1);
    if (title) {
      const name = title.toLowerCase();
      if (!byTitle.has(name)) byTitle.set(name, []);
      byTitle.get(name).push(page);
    }
  }
  return { pages, byPath, byTitle };
}

const locale = path => path.split('/')[1].match(/^[a-z]{2}(?:-[a-z]{2})?$/i)?.[0];
const numbers = path => path.match(/[0-9]+/g)?.join(':');

function decide(page, matches, old, next) {
  const open = reason => ['review', '', reason];
  if (!page.ok) return open('old status not 200');
  if (!page.title) return open('missing title');
  if (old.byPath.get(page.key) > 1) return open('multiple old rows for path');
  if (old.byTitle.get(page.title.toLowerCase()).length > 1) return open('duplicate old title');
  if (!matches.length) return open('no matching title');
  if (matches.length > 1) return open('duplicate new title');
  const target = matches[0];
  if (next.byPath.get(target.key) > 1) return open('multiple new rows for path');
  if (!target.ok) return open('new status not 200');
  if (page.title !== target.title) return open('title case changed');
  if (!page.simple || !target.simple) return open('root, parameters or complex path');
  if (page.path === target.path) return ['keep', '', 'same path and title'];
  if (occupied(next.byPath, page.key)) return open('old path still present');
  if (occupied(old.byPath, target.key)) return open('destination was an old path');
  if (locale(page.path) !== locale(target.path)) return open('possible locale change');
  if (numbers(page.path) !== numbers(target.path)) return open('path numbers changed');
  if ((page.title.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) < 2) return open('short title');
  return ['redirect', target.path, 'unique title'];
}

export function plan(before, after) {
  const old = index(before), next = index(after);
  const rows = [['old_url', 'title', 'action', 'target_path', 'reason', 'candidate_urls']];
  const apache = ['RewriteEngine On'], nginx = [];
  const counts = { redirect: 0, keep: 0, review: 0 };
  let candidateCount = 0;
  for (const page of old.pages) {
    const matches = next.byTitle.get(page.title.toLowerCase()) ?? [];
    candidateCount += matches.length;
    if (candidateCount > 500_000) throw new Error('Over 500,000 candidate pairs. Check repeated titles.');
    const [action, target, reason] = decide(page, matches, old, next);
    rows.push([page.url, page.title, action, target, reason, JSON.stringify(matches.map(m => m.url))]);
    counts[action]++;
    if (!target) continue;
    const pattern = page.path.slice(1).replaceAll('.', '[.]');
    apache.push(`RewriteCond %{THE_REQUEST} "^[A-Z]+ /${pattern} HTTP/"`, `RewriteRule ^${pattern}$ ${target} [R=301,END]`);
    nginx.push(`if ($request_uri = "${page.path}") { return 301 ${target}; }`);
  }
  return {
    counts,
    files: {
      'redirect-map.csv': csv(rows),
      'apache.txt': counts.redirect ? apache.join('\n') + '\n' : '',
      'nginx.conf': nginx.length ? nginx.join('\n') + '\n' : ''
    }
  };
}

const entry = process.argv[1];
if (entry && existsSync(entry) && import.meta.url === pathToFileURL(realpathSync(entry)).href) {
  try {
    const [before, after, out = 'redirects'] = process.argv.slice(2);
    if (!after || process.argv.length > 5 || before === '--help') {
      console.log('Usage: node redirect-map.mjs old.csv new.csv [new-output-directory]');
      process.exitCode = before === '--help' ? 0 : 1;
    } else {
      const read = path => new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
      const { counts, files } = plan(read(before), read(after));
      mkdirSync(out);
      for (const [name, data] of Object.entries(files)) writeFileSync(join(out, name), data, { flag: 'wx' });
      console.log(`${counts.redirect} redirects, ${counts.keep} unchanged, ${counts.review} to review. See ${out}/redirect-map.csv`);
    }
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'Output already exists. Choose a new directory.' : error.message);
    process.exitCode = 1;
  }
}
