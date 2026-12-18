// Writes docs/import-report.md from seed/raw. Run with: npm run import:report
import { writeFile } from 'node:fs/promises';
import { DateTime } from 'luxon';
import { readRawFiles, REPORT_PATH } from './files.js';
import { importRaw } from './normalize.js';
import { renderReport } from './report.js';

const result = importRaw(await readRawFiles(), DateTime.utc());
await writeFile(REPORT_PATH, renderReport(result));
console.log(`Wrote ${REPORT_PATH} (${String(result.changes.length)} changes)`);
