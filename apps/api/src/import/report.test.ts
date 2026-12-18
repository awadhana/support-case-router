import { readFile } from 'node:fs/promises';
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { readRawFiles, REPORT_PATH } from './files.js';
import { importRaw } from './normalize.js';
import { renderReport } from './report.js';

describe('docs/import-report.md', () => {
  it('matches what the importer produces (run npm run import:report to update)', async () => {
    const expected = renderReport(importRaw(await readRawFiles(), DateTime.utc()));
    const committed = (await readFile(REPORT_PATH, 'utf8')).replace(/\r\n/g, '\n');
    expect(committed).toBe(expected);
  });
});
