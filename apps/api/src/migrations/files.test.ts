import { describe, expect, it } from 'vitest';
import { toMigration } from './files.js';

describe('toMigration', () => {
  it('parses version and name from NNNN_name.sql', () => {
    const m = toMigration(
      '0007_routing_candidates.sql',
      'CREATE TABLE t (x UInt8) ENGINE = Memory',
    );
    expect(m.version).toBe(7);
    expect(m.name).toBe('routing_candidates');
  });

  it('gives CRLF and LF checkouts the same checksum', () => {
    const lf = toMigration('0001_a.sql', 'CREATE TABLE t\n(\n  x UInt8\n)\nENGINE = Memory\n');
    const crlf = toMigration(
      '0001_a.sql',
      'CREATE TABLE t\r\n(\r\n  x UInt8\r\n)\r\nENGINE = Memory\r\n',
    );
    expect(crlf.checksum).toBe(lf.checksum);
    expect(crlf.sql).toBe(lf.sql);
  });

  it('rejects bad file names and empty files', () => {
    expect(() => toMigration('1_agents.sql', 'SELECT 1')).toThrow(/Bad migration file name/);
    expect(() => toMigration('0001_Agents.sql', 'SELECT 1')).toThrow(/Bad migration file name/);
    expect(() => toMigration('0001_agents.sql', '  \n')).toThrow(/empty/);
  });
});
