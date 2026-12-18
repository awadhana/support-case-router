import { describe, expect, it } from 'vitest';
import { allDay, l1, l2, l3, run } from './test/route-fixtures.js';

describe('route: fallback order (#25, DL-08)', () => {
  it('assigns at the target level first, even when an L3 scores higher', () => {
    const d = run([l1, l2, l3]);
    expect([d.outcome, d.stage, d.winnerAgentId]).toEqual(['ASSIGNED', 'PRIMARY', 'l1']);
  });

  it('falls back to an L3 on shift when nobody at the target level is eligible', () => {
    const d = run([l1, l2, l3], {}, [allDay('l1')]);
    expect([d.outcome, d.stage, d.winnerAgentId]).toEqual(['ASSIGNED', 'L3_FALLBACK', 'l3']);
  });

  it('falls back for criticality 0 the same way as 1-3 (DL-02)', () => {
    const d = run([l1, l3], { criticality: 0 }, [allDay('l1')]);
    expect([d.targetLevel, d.stage, d.winnerAgentId]).toEqual(['L1', 'L3_FALLBACK', 'l3']);
  });

  it('applies the same filters to L3s', () => {
    const d = run([l1, l3], { severity: 1 }, [allDay('l1'), allDay('l3')]);
    expect([d.outcome, d.stage, d.winnerAgentId]).toEqual(['ESCALATED', 'NONE', null]);
  });

  it('escalates when nobody at all is eligible, and never leaves a case unassigned', () => {
    const d = run([]);
    expect([d.outcome, d.stage, d.winnerAgentId]).toEqual(['ESCALATED', 'NONE', null]);
  });

  it('uses criticality, not severity, for the level (DL-01)', () => {
    const d = run([l1, l2], { criticality: 4, severity: 3 });
    expect([d.targetLevel, d.winnerAgentId]).toEqual(['L2', 'l2']);
    expect(run([l1, l2], { criticality: 1, severity: 1 }).targetLevel).toBe('L1');
  });
});
