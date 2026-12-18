import { describe, expect, it } from 'vitest';
import { parseCsv, toRecords } from './csv.js';

describe('parseCsv', () => {
  it('handles quoted cells with commas, escaped quotes, empty cells and CRLF', () => {
    const text = 'a,b,c\r\n"x, y",,"say ""hi"""\r\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['x, y', '', 'say "hi"'],
    ]);
  });

  it('rejects an unterminated quote', () => {
    expect(() => parseCsv('a\n"oops')).toThrow(/quoted cell/);
  });
});

describe('toRecords', () => {
  it('rejects a wrong header or a short row', () => {
    expect(() => toRecords([['x']], ['a'])).toThrow(/Unexpected CSV header/);
    expect(() => toRecords([['a', 'b'], ['1']], ['a', 'b'])).toThrow(/row 2 has 1 cells/);
  });
});
