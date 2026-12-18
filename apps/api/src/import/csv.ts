/**
 * Minimal RFC 4180 CSV parser: commas, double-quoted cells, "" as an escaped quote.
 * Enough for the raw export, without adding a dependency.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error('CSV ends inside a quoted cell');
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Turns rows into records keyed by the header, checking every row has the header's width. */
export function toRecords(
  rows: string[][],
  expectedHeader: readonly string[],
): Record<string, string>[] {
  const [header, ...body] = rows;
  if (!header || header.join(',') !== expectedHeader.join(',')) {
    throw new Error(`Unexpected CSV header: ${header?.join(',') ?? '(none)'}`);
  }
  return body.map((cells, i) => {
    if (cells.length !== header.length) {
      throw new Error(
        `CSV row ${String(i + 2)} has ${String(cells.length)} cells, expected ${String(header.length)}`,
      );
    }
    return Object.fromEntries(header.map((h, j) => [h, cells[j] ?? '']));
  });
}
