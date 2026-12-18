import { describe, expect, it } from 'vitest';
import * as mod from './index.js';

// Smoke test: proves TypeScript and Vitest are wired up for this workspace.
// Replaced by real tests as features land.
describe('@scr/routing', () => {
  it('loads', () => {
    expect(mod).toBeTypeOf('object');
  });
});
