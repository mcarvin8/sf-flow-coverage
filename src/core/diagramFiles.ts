import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { flowDiagramMarkdown, hasCoverageDiagram } from './markdown.js';
import type { GateResult } from './types.js';

/**
 * Writes each coverage diagram the gate drew to `<dir>/<Flow>.md` and records the path on the
 * Flow's result. Files are overwritten; others in the directory are left alone. Returns the
 * number of files written.
 */
export async function writeDiagramFiles(result: GateResult, dir: string): Promise<number> {
  const flows = result.flows.filter(hasCoverageDiagram);
  if (flows.length === 0) return 0;
  await mkdir(dir, { recursive: true });
  for (const flow of flows) {
    const path = join(dir, `${flow.flowName}.md`);
    await writeFile(path, flowDiagramMarkdown(flow), 'utf8');
    flow.diagramPath = path;
  }
  return flows.length;
}
