import { describe, expect, it } from 'vitest';

import { flowDiagramMarkdown, gateMarkdown, readinessMarkdown } from '../../src/core/markdown.js';
import { ELEMENT_COVERAGE_NOTE } from '../../src/core/readiness.js';
import type { GateResult, ReadinessResult } from '../../src/core/types.js';

const readiness = (overrides: Partial<ReadinessResult> = {}): ReadinessResult => ({
  threshold: 75,
  thresholdAssumed: false,
  totalFlows: 2,
  coveredFlows: 1,
  uncoveredFlows: 1,
  coveragePercent: 50,
  salesforceCoveragePercent: 50,
  coveredInactiveVersions: 0,
  ready: false,
  flowsNeeded: 1,
  processBuilderProcesses: 0,
  warnings: [],
  screenFlows: [],
  flows: [
    {
      flowName: 'Close_Cases',
      processType: 'AutoLaunchedFlow',
      versionNumber: 3,
      covered: false,
      elementCoveragePercent: 0,
      tests: [],
    },
    {
      flowName: 'Account_Sync',
      processType: 'AutoLaunchedFlow',
      versionNumber: 1,
      covered: true,
      elementCoveragePercent: 80,
      tests: [
        { className: 'Account_Test', methodName: 'syncs' },
        { className: 'Account_Test', methodName: 'syncs' },
      ],
    },
  ],
  ...overrides,
});

describe('readinessMarkdown', () => {
  it('reports an org that is not ready, with a table for each kind of Flow', () => {
    expect(readinessMarkdown(readiness())).toBe(`## Flow coverage readiness

**Not ready**: add Apex tests for 1 more Flow(s) to reach 75%.

Flow coverage: **50%** (1 of 2 active Flows and processes have a test). Threshold: 75%.

### Uncovered Flows (1)

| Flow | Type | Version |
| --- | --- | --- |
| \`Close_Cases\` | AutoLaunchedFlow | 3 |

### Covered Flows (1)

| Flow | Element Coverage | Tests |
| --- | --- | --- |
| \`Account_Sync\` | 80% | \`Account_Test.syncs\` |

${ELEMENT_COVERAGE_NOTE}
`);
  });

  it('adds change counts, process types, uncovered elements, warnings, and the setting', () => {
    const markdown = readinessMarkdown(
      readiness({
        ready: true,
        processBuilderProcesses: 1,
        deployAsActive: false,
        isSandbox: false,
        warnings: ['The org has no Flow coverage recorded for any Flow.'],
        flows: [
          {
            flowName: 'Close`Cases',
            processType: 'AutoLaunchedFlow',
            covered: false,
            elementCoveragePercent: 0,
            tests: [],
            changes: 4,
          },
          {
            flowName: 'Old_Process',
            processType: 'Workflow',
            covered: true,
            elementCoveragePercent: 50,
            tests: [{ className: 'Old_Test', methodName: 'runs' }],
            uncoveredElements: [{ name: 'Update_A|B', type: 'recordUpdate' }],
          },
          { flowName: 'Plain', processType: 'AutoLaunchedFlow', covered: true, elementCoveragePercent: 100, tests: [] },
        ],
      }),
    );
    expect(markdown).toContain('**Ready**: the org meets the coverage needed to deploy Flows as active.');
    expect(markdown).toContain('Deploy processes and flows as active is off. The org has the coverage it needs');
    expect(markdown).toContain('> [!WARNING]\n> The org has no Flow coverage recorded for any Flow.\n');
    expect(markdown).toContain('> [!NOTE]\n> 1 of the active Flows are Process Builder processes.');
    expect(markdown).toContain("| `Close'Cases` | AutoLaunchedFlow |  | 4 |");
    expect(markdown).toContain('| Flow | Type | Element Coverage | Uncovered Elements | Tests |');
    expect(markdown).toContain(
      '| `Old_Process` | Process Builder (record change) | 50% | Update_A\\|B (recordUpdate) | `Old_Test.runs` |',
    );
    expect(markdown).toContain('| `Plain` | AutoLaunchedFlow | 100% |  |  |');
  });

  it('warns when the setting is on in production below the threshold, and lists several warnings', () => {
    const markdown = readinessMarkdown(readiness({ deployAsActive: true, isSandbox: false, warnings: ['First.'] }));
    expect(markdown).toContain(
      '> [!WARNING]\n> - First.\n> - Deploy processes and flows as active is on, but coverage is below 75%',
    );
  });

  it('lists screen Flows with how many there are and why they have no coverage', () => {
    const markdown = readinessMarkdown(
      readiness({
        screenFlows: [
          { flowName: 'Intake', flowVersionId: 'v1', versionNumber: 3, changes: 5 },
          { flowName: 'Survey', flowVersionId: 'v2', changes: 0 },
        ],
      }),
    );
    expect(markdown).toContain(
      "### Screen Flows (2)\n\n2 active screen Flow(s) aren't part of the coverage above. Screen Flows don't count",
    );
    expect(markdown).toContain(
      '| Flow | Version | Changes |\n| --- | --- | --- |\n| `Intake` | 3 | 5 |\n| `Survey` |  | 0 |\n',
    );
    expect(readinessMarkdown(readiness({ screenFlows: [{ flowName: 'Intake', flowVersionId: 'v1' }] }))).toContain(
      '| Flow | Version |\n',
    );
  });

  it('adds what screen Flows call, and the subflows no test runs', () => {
    const markdown = readinessMarkdown(
      readiness({
        screenFlows: [
          {
            flowName: 'Intake',
            flowVersionId: 'v1',
            versionNumber: 1,
            callees: {
              subflows: [{ flowName: 'Sub', status: 'uncovered' }],
              apexClasses: [{ className: 'Action', coveragePercent: 80 }],
              logic: [],
            },
          },
        ],
      }),
    );
    expect(markdown).toContain(
      '1 subflow(s) that screen Flows call have no Apex test: Sub. Tests for them cover logic the screen Flows run.\n\n| Flow | Version | Subflows | Invocable Apex |\n',
    );
    expect(markdown).toContain('| `Intake` | 1 | Sub (no test) | Action (80%) |');
  });

  it('reports an org without Flows', () => {
    expect(readinessMarkdown(readiness({ flows: [], totalFlows: 0, coveredFlows: 0, ready: true }))).not.toContain(
      '###',
    );
  });
});

describe('gateMarkdown', () => {
  const gate = (overrides: Partial<GateResult> = {}): GateResult => ({
    passed: false,
    minElementCoverage: 0,
    warnings: [],
    flows: [
      {
        flowName: 'Good',
        status: 'pass',
        reason: 'Covered by 1 test method(s).',
        elementCoveragePercent: 80,
        tests: [],
      },
      { flowName: 'Ghost', status: 'fail', reason: 'Flow not found in the target org.', tests: [] },
    ],
    ...overrides,
  });

  it('reports each Flow in a table', () => {
    expect(gateMarkdown(gate())).toBe(`## Flow coverage gate

**Failed** for 1 of 2 Flow(s). See the Reason column.

| Flow | Result | Element Coverage | Reason |
| --- | --- | --- | --- |
| \`Good\` | PASS | 80% | Covered by 1 test method(s). |
| \`Ghost\` | FAIL |  | Flow not found in the target org. |
`);
  });

  it('adds the minimum element coverage and warnings for Flows and for the run', () => {
    const markdown = gateMarkdown(
      gate({
        passed: true,
        minElementCoverage: 60,
        warnings: ['No Flow coverage at all.'],
        flows: [{ flowName: 'Good', status: 'pass', reason: 'Line one\nline two', tests: [], warnings: ['Stale.'] }],
      }),
    );
    expect(markdown).toContain('**Passed** for 1 Flow(s).\n\nEach Flow needs 60% element coverage.');
    expect(markdown).toContain('| Line one line two |');
    expect(markdown).toContain('> [!WARNING]\n> - `Good`: Stale.\n> - No Flow coverage at all.\n');
  });

  it('notes changed screen Flows that need testing by hand', () => {
    const markdown = gateMarkdown(
      gate({
        passed: true,
        flows: [{ flowName: 'Intake', status: 'review', reason: 'Screen Flow.', tests: [] }],
      }),
    );
    expect(markdown).toContain('| `Intake` | REVIEW |  | Screen Flow. |');
    expect(markdown).toContain(
      "> [!NOTE]\n> 1 changed screen Flow(s) need testing by hand (Result REVIEW). They don't fail the gate.\n",
    );
    expect(gateMarkdown(gate())).not.toContain('[!NOTE]');
  });

  it('adds each coverage diagram in a collapsed section, or the uncovered elements when it was too large', () => {
    const markdown = gateMarkdown(
      gate({
        passed: true,
        flows: [
          {
            flowName: 'Drawn',
            status: 'pass',
            reason: 'Covered.',
            elementCoveragePercent: 50,
            tests: [],
            diagram: 'flowchart TD\n  start(["Start"])',
          },
          {
            flowName: 'Huge',
            status: 'pass',
            reason: 'Covered.',
            tests: [],
            diagramNote: 'Not drawn: 70 elements.',
            uncoveredElements: [{ name: 'X', type: 'decision' }],
          },
          { flowName: 'Noted', status: 'pass', reason: 'Covered.', tests: [], diagramNote: 'Not drawn.' },
        ],
      }),
    );
    expect(markdown).toContain(`### Coverage diagrams

✅ marks elements an Apex test runs and ❌ elements no test runs. Dotted arrows are fault paths.

<details>
<summary><code>Drawn</code>: 50% of elements run</summary>

\`\`\`mermaid
flowchart TD
  start(["Start"])
\`\`\`

</details>

<details>
<summary><code>Huge</code></summary>

Not drawn: 70 elements.

Not run by any test: X (decision).

</details>

<details>
<summary><code>Noted</code></summary>

Not drawn.

</details>
`);
    expect(gateMarkdown(gate())).not.toContain('Coverage diagrams');
  });

  it('says when no Flows changed', () => {
    expect(gateMarkdown(gate({ passed: true, flows: [] }))).toBe(
      '## Flow coverage gate\n\nNo Flows changed. Nothing to check.\n',
    );
  });
});

describe('coverage diagrams in their own files', () => {
  const gate: GateResult = {
    passed: true,
    minElementCoverage: 0,
    warnings: [],
    flows: [
      { flowName: 'Drawn', status: 'pass', reason: 'Covered.', tests: [], diagram: 'flowchart TD' },
      { flowName: 'Huge', status: 'pass', reason: 'Covered.', tests: [], diagramNote: 'Not drawn.' },
      { flowName: 'Plain', status: 'pass', reason: 'Covered.', tests: [] },
    ],
  };

  it('names the directory in the report instead of drawing the diagrams', () => {
    const markdown = gateMarkdown(gate, { diagramDir: 'coverage/diagrams' });
    expect(markdown).toContain(
      '### Coverage diagrams\n\nCoverage diagrams for 2 Flow(s) are in `coverage/diagrams`, one file per Flow: `Drawn`, `Huge`.\n',
    );
    expect(markdown).not.toContain('```mermaid');
    expect(gateMarkdown(gate)).toContain('```mermaid');
  });

  it('writes one Flow as a document of its own, with its coverage when known', () => {
    expect(
      flowDiagramMarkdown({
        flowName: 'Drawn',
        status: 'pass',
        reason: '',
        tests: [],
        elementCoveragePercent: 66.7,
        diagram: 'flowchart TD',
      }),
    ).toBe(`# Coverage diagram: \`Drawn\`

66.7% of elements run by Apex tests.

✅ marks elements an Apex test runs and ❌ elements no test runs. Dotted arrows are fault paths.

\`\`\`mermaid
flowchart TD
\`\`\`
`);
    const huge = flowDiagramMarkdown({
      flowName: 'Huge',
      status: 'pass',
      reason: '',
      tests: [],
      diagramNote: 'Not drawn: 70 elements.',
      uncoveredElements: [{ name: 'X', type: 'decision' }],
    });
    expect(huge).not.toContain('by Apex tests.');
    expect(huge).toContain('Not drawn: 70 elements.\n\nNot run by any test: X (decision).\n');
  });
});
