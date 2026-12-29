const separators = [',', ';', '\t'];

export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false, delimiter;
  const fail = message => {
    throw new Error(`CSV record ${rows.length + 1}: ${message}`);
  };
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === undefined) fail('missing closing quote');
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
      continue;
    }
    if (!delimiter && separators.includes(c)) delimiter = c;
    const end = c === '\n' || c === '\r' || c === undefined;
    if (end || c === delimiter) {
      row.push(field);
      field = '';
      closed = false;
      if (!end) continue;
      if (c === '\r' && text[i + 1] === '\n') i++;
      if (row.length !== 1 || row[0].trim()) {
        if (rows.length && row.length !== rows[0].length) fail('wrong number of columns');
        rows.push(row);
      }
      row = [];
    } else if (c === '"' && !field && !closed) {
      quoted = true;
    } else if (closed || c === '"') {
      fail('unexpected character around a quote');
    } else {
      field += c;
    }
  }
  return rows;
}

export function crawl(text) {
  const [headers, ...rows] = parseCSV(text);
  if (!rows.length) throw new Error('Expected a header and at least one page');
  const column = (names, required = true) => {
    const hits = headers.flatMap((h, i) =>
      names.includes(h.toLowerCase().trim().replace(/[_\s]+/g, ' ')) ? [i] : []);
    if (hits.length > 1 || (required && !hits.length)) {
      throw new Error(`Expected one ${names.join(' / ')} column`);
    }
    return hits[0];
  };
  const url = column(['url', 'address']);
  const title = column(['title', 'title 1', 'page title']);
  const code = column(['status code', 'http status code'], false) ?? column(['status'], false);
  return rows.map(r => ({
    url: r[url].trim(),
    title: r[title].normalize('NFC').trim().replace(/\s+/gu, ' '),
    ok: code === undefined || /^200(?:\s+OK)?$/i.test(r[code].trim())
  }));
}

export function csv(rows) {
  const quote = value => {
    const safe = /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return rows.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}
