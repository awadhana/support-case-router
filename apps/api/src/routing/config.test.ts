import { describe, expect, it } from 'vitest';
import { canonicalJson, routingConfig } from './config.js';

describe('routing config (DL-30)', () => {
  it('writes canonical JSON with sorted keys', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it('hashes the live rules with SHA-256 and passes them to the engine', () => {
    const { config, json } = routingConfig();
    expect(json).toBe('{"emeaL1Sev2CutoffMinute":900}');
    expect(config.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(config.emeaL1Sev2CutoffMinute).toBe(900);
  });

  it('changes the hash when a rule changes', () => {
    const off = routingConfig({ emeaL1Sev2CutoffMinute: 16 * 60 });
    expect(off.config.hash).not.toBe(routingConfig().config.hash);
  });
});
