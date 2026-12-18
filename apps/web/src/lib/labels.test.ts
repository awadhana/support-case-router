import { describe, expect, it } from 'vitest';
import { criticalityLabel, levelLabel, outcomeLabel, severityLabel } from './labels.js';

describe('labels: every status is readable as text', () => {
  it('names severities, levels and outcomes', () => {
    expect([1, 2, 3].map(severityLabel)).toEqual(['Sev-1', 'Sev-2', 'Sev-3']);
    expect(['L1', 'L2', 'L3'].map(levelLabel)).toEqual(['L1', 'L2', 'L3']);
    expect(['ASSIGNED', 'ESCALATED', 'NOT_ROUTED', null].map(outcomeLabel)).toEqual([
      'Assigned',
      'Escalated',
      'Not routed',
      'Not routed',
    ]);
  });

  it('shows criticality 0 as not specified', () => {
    expect([0, null, 1, 5].map(criticalityLabel)).toEqual([
      'Not specified',
      'Not specified',
      'Criticality 1',
      'Criticality 5',
    ]);
  });
});
