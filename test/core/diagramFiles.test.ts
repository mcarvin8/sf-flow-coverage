import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { writeDiagramFiles } from '../../src/core/diagramFiles.js';
import type { GateResult } from '../../src/core/types.js';

describe('writeDiagramFiles', () => {
  let dir: string;

  beforeEach(() => {
    dir = join(mkdtempSync(join(tmpdir(), 'sf-flow-coverage-diagrams-')), 'nested');
  });

  afterEach(() => {
    rmSync(join(dir, '..'), { recursive: true, force: true });
  });

  const result = (): GateResult => ({
    passed: true,
    minElementCoverage: 0,
    warnings: [],
    flows: [
      { flowName: 'Drawn', status: 'pass', reason: '', tests: [], elementCoveragePercent: 50, diagram: 'flowchart TD' },
      { flowName: 'Huge', status: 'pass', reason: '', tests: [], diagramNote: 'Not drawn: 70 elements.' },
      { flowName: 'Plain', status: 'pass', reason: '', tests: [] },
    ],
  });

  it('writes one file per Flow with a diagram, creating the directory, and records each path', async () => {
    const gate = result();
    expect(await writeDiagramFiles(gate, dir)).toBe(2);
    expect(gate.flows.map((f) => f.diagramPath)).toEqual([join(dir, 'Drawn.md'), join(dir, 'Huge.md'), undefined]);
    expect(readFileSync(join(dir, 'Drawn.md'), 'utf8')).toContain('```mermaid\nflowchart TD\n```');
    expect(readFileSync(join(dir, 'Huge.md'), 'utf8')).toContain('Not drawn: 70 elements.');
    expect(existsSync(join(dir, 'Plain.md'))).toBe(false);
  });

  it('writes nothing, and creates no directory, when no Flow has a diagram', async () => {
    const gate = result();
    gate.flows = [gate.flows[2]];
    expect(await writeDiagramFiles(gate, dir)).toBe(0);
    expect(existsSync(dir)).toBe(false);
  });
});
