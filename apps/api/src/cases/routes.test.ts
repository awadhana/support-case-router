import { describe, expect, it } from 'vitest';
import { newCaseId } from './routes.js';

describe('newCaseId (DL-24)', () => {
  it('is CASE- plus 6 characters from A-Z and 2-9', () => {
    for (let i = 0; i < 200; i++) expect(newCaseId()).toMatch(/^CASE-[A-Z2-9]{6}$/);
  });
});
