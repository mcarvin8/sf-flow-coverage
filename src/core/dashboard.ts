import type { DriftResult } from './drift.js';
import { describeLedgerEvent, formatSnapshotTime } from './history.js';
import { type LedgerFlow, type LedgerSnapshot, salesforceCoveragePercent } from './ledger.js';
import type { LedgerDiff } from './ledgerDiff.js';

/** One org on the dashboard: its snapshots oldest first, their diffs, and drift against source when compared. */
export type DashboardOrg = {
  snapshots: LedgerSnapshot[];
  diffs: LedgerDiff[];
  drift?: DriftResult;
};

export type DashboardOptions = {
  /** Coverage the org must reach to deploy Flows as active, shown as a reference line. */
  threshold: number;
  generatedAt: Date;
  /** What wrote the page, such as `sf-flow-coverage@0.15.0`. */
  tool: string;
  /** Most recent changes listed per org. */
  recentChanges?: number;
};

const html = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pct = (value: number): string => `${Math.round(value * 10) / 10}%`;

/** `Ada, 2026-12-13` for who last activated a Flow version and when, from the Setup Audit Trail. */
function activated(flow: LedgerFlow): string {
  if (!flow.activatedAt) return '';
  const by = flow.activatedBy ?? '';
  const delegate = flow.activatedByDelegate ? ` (${flow.activatedByDelegate} logged in as them)` : '';
  return [`${by}${delegate}`.trim(), flow.activatedAt.slice(0, 10)].filter(Boolean).join(', ');
}

/** Covered of counted Flows as Salesforce counts them: latest inactive versions with a test count on both sides. */
function coveredOf(snapshot: LedgerSnapshot): string {
  const inactive = snapshot.summary.coveredInactiveVersions ?? 0;
  return `${snapshot.summary.coveredFlows + inactive} of ${snapshot.summary.countedFlows + inactive}`;
}

/** A status shown as an icon and a label, so it never relies on color alone. */
function status(kind: 'good' | 'critical' | 'neutral', label: string): string {
  const icon = kind === 'good' ? '✓' : kind === 'critical' ? '✕' : '–';
  return `<span class="status status-${kind}"><span class="status-icon" aria-hidden="true">${icon}</span>${html(label)}</span>`;
}

const CHART = { width: 720, height: 220, left: 44, right: 16, top: 16, bottom: 32 };

/**
 * Coverage over time as an inline SVG line: one series, so no legend; the threshold as a labeled
 * reference line. Points carry their data for the crosshair tooltip.
 */
function coverageChart(org: DashboardOrg, threshold: number, chartId: string): string {
  const { snapshots } = org;
  const times = snapshots.map((s) => Date.parse(s.takenAt));
  const first = times[0];
  const span = times[times.length - 1] - first;
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const x = (time: number): number => CHART.left + (span === 0 ? plotWidth / 2 : ((time - first) / span) * plotWidth);
  const y = (value: number): number => CHART.top + plotHeight - (value / 100) * plotHeight;
  const points = snapshots.map((s, i) => ({ x: x(times[i]), y: y(salesforceCoveragePercent(s.summary)) }));
  // A step line: coverage holds at a snapshot's value until the next snapshot changes it.
  const line = points
    .map((p, i) => (i === 0 ? `M${p.x.toFixed(1)},${p.y.toFixed(1)}` : `H${p.x.toFixed(1)} V${p.y.toFixed(1)}`))
    .join(' ');
  const base = y(0).toFixed(1);
  const area = `${line} L${points[points.length - 1].x.toFixed(1)},${base} L${points[0].x.toFixed(1)},${base} Z`;
  const grid = [0, 25, 50, 75, 100]
    .map(
      (tick) =>
        `<line class="grid" x1="${CHART.left}" x2="${CHART.width - CHART.right}" y1="${y(tick)}" y2="${y(tick)}"/>` +
        `<text class="tick" x="${CHART.left - 8}" y="${y(tick) + 4}" text-anchor="end">${tick}%</text>`,
    )
    .join('');
  const last = points[points.length - 1];
  // Within a day, dates alone would read the same at both ends: label with times.
  const sameDay = span < 24 * 60 * 60 * 1000;
  const axisLabel = (takenAt: string): string =>
    sameDay ? formatSnapshotTime(takenAt).slice(0, 16) : takenAt.slice(0, 10);
  const xLabels = [
    `<text class="tick" x="${CHART.left}" y="${CHART.height - 10}">${html(axisLabel(snapshots[0].takenAt))}</text>`,
    snapshots.length > 1
      ? `<text class="tick" x="${CHART.width - CHART.right}" y="${CHART.height - 10}" text-anchor="end">${html(axisLabel(snapshots[snapshots.length - 1].takenAt))}</text>`
      : '',
  ].join('');
  const data = snapshots.map((s, i) => ({
    x: points[i].x,
    y: points[i].y,
    value: pct(salesforceCoveragePercent(s.summary)),
    when: formatSnapshotTime(s.takenAt),
    trigger: s.trigger,
    commit: s.git?.commit.slice(0, 7) ?? '',
  }));
  return `<figure class="chart" data-chart="${chartId}">
<svg viewBox="0 0 ${CHART.width} ${CHART.height}" role="img" aria-label="Org-wide Flow coverage, as Salesforce calculates it, over ${snapshots.length} snapshots, now ${html(data[data.length - 1].value)}">
${grid}
<line class="threshold" x1="${CHART.left}" x2="${CHART.width - CHART.right}" y1="${y(threshold)}" y2="${y(threshold)}"/>
<text class="threshold-label" x="${CHART.width - CHART.right}" y="${y(threshold) - 6}" text-anchor="end">${threshold}% to deploy as active</text>
<line class="axis" x1="${CHART.left}" x2="${CHART.width - CHART.right}" y1="${base}" y2="${base}"/>
<path class="area" d="${area}"/>
<path class="line" d="${line}"/>
<circle class="end-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4"/>
${xLabels}
<line class="crosshair" x1="0" x2="0" y1="${CHART.top}" y2="${base}" visibility="hidden"/>
<rect class="hit" x="${CHART.left}" y="${CHART.top}" width="${plotWidth}" height="${plotHeight}" fill="transparent" tabindex="0"/>
</svg>
<div class="tooltip" role="status" hidden></div>
<script type="application/json" class="chart-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
</figure>`;
}

/** The chart's values as a table, so nothing depends on hovering. */
function chartTable(snapshots: LedgerSnapshot[]): string {
  const rows = [...snapshots]
    .reverse()
    .map(
      (s) =>
        `<tr><td>${html(formatSnapshotTime(s.takenAt))}</td><td>${html(s.trigger)}</td><td class="num">${pct(salesforceCoveragePercent(s.summary))}</td><td class="num">${coveredOf(s)}</td><td><code>${html(s.git?.commit.slice(0, 7) ?? '')}</code></td></tr>`,
    )
    .join('');
  return `<details><summary>Show the data</summary><table><thead><tr><th>Snapshot</th><th>Trigger</th><th class="num">Coverage</th><th class="num">Covered Flows</th><th>Commit</th></tr></thead><tbody>${rows}</tbody></table></details>`;
}

function tile(label: string, value: string, detail = ''): string {
  return `<div class="tile"><div class="tile-label">${html(label)}</div><div class="tile-value">${value}</div>${detail ? `<div class="tile-detail">${detail}</div>` : ''}</div>`;
}

function coverageTiles(org: DashboardOrg, threshold: number): string {
  const latest = org.snapshots[org.snapshots.length - 1];
  const previous = org.snapshots[org.snapshots.length - 2];
  const { summary } = latest;
  const percent = salesforceCoveragePercent(summary);
  const inactive = summary.coveredInactiveVersions ?? 0;
  let delta = '';
  if (previous) {
    const change = Math.round((percent - salesforceCoveragePercent(previous.summary)) * 10) / 10;
    delta =
      change === 0
        ? 'No change since the previous snapshot'
        : `<span class="${change > 0 ? 'up' : 'down'}">${change > 0 ? '▲' : '▼'} ${Math.abs(change)} points</span> since the previous snapshot`;
  }
  const ready =
    percent >= threshold ? status('good', `At or above ${threshold}%`) : status('critical', `Below ${threshold}%`);
  const drift = org.drift
    ? org.drift.drifted
      ? tile(
          'Drift from source',
          status(
            'critical',
            `${org.drift.flows.filter((f) => f.status !== 'matches' && f.status !== 'unknown').length} Flow(s)`,
          ),
          org.drift.against.kind === 'source' && org.drift.against.commit
            ? `Against commit <code>${html(org.drift.against.commit.slice(0, 7))}</code>`
            : '',
        )
      : tile('Drift from source', status('good', 'None'))
    : '';
  return `<div class="tiles">
${tile('Flow coverage', html(pct(percent)), `${ready}${delta ? `<br>${delta}` : ''}`)}
${tile('Covered Flows', coveredOf(latest), inactive > 0 ? `Including ${inactive} latest inactive version(s) with a test, which Salesforce counts` : 'Active Flows that count toward deploy-as-active')}
${tile('Screen Flows', String(summary.screenFlows), 'Active, need testing by hand')}
${tile('Latest snapshot', html(latest.takenAt.slice(0, 10)), `${html(formatSnapshotTime(latest.takenAt).slice(11))}, ${html(latest.trigger)}${latest.git ? `, commit <code>${html(latest.git.commit.slice(0, 7))}</code>` : ''}`)}
${drift}
</div>`;
}

function recentChanges(org: DashboardOrg, limit: number): string {
  const changed = org.diffs
    .filter((d) => d.events.length > 0)
    .slice(-limit)
    .reverse();
  if (changed.length === 0) return '<p class="muted">No changes between snapshots yet.</p>';
  return `<ol class="changes">${changed
    .map(
      (d) =>
        `<li><div class="change-when">${html(formatSnapshotTime(d.to))} · ${html(d.trigger)}${d.commit ? ` · <code>${html(d.commit.slice(0, 7))}</code>` : ''}</div><ul>${d.events
          .map((e) => `<li>${html(describeLedgerEvent(e))}</li>`)
          .join('')}</ul></li>`,
    )
    .join('')}</ol>`;
}

function coverageStatus(flow: LedgerFlow): string {
  if (!flow.counted) return status('neutral', flow.processType === 'Flow' ? 'Screen Flow' : "Doesn't count");
  return flow.covered ? status('good', 'Covered') : status('critical', 'Not covered');
}

function flowTable(org: DashboardOrg): string {
  const latest = org.snapshots[org.snapshots.length - 1];
  const drift = new Map(org.drift?.flows.map((f) => [f.flowName, f.status]) ?? []);
  // Uncovered counted Flows first: they're what needs work.
  const rank = (f: LedgerFlow): number => (f.counted ? (f.covered ? 1 : 0) : 2);
  const flows = [...latest.flows].sort((a, b) => rank(a) - rank(b) || a.flowName.localeCompare(b.flowName));
  const driftLabel = (name: string): string => {
    const value = drift.get(name);
    if (!value) return '';
    if (value === 'matches') return status('good', 'Matches source');
    if (value === 'unknown') return status('neutral', 'Not compared');
    return status('critical', value === 'differs' ? 'Differs from source' : 'No source file');
  };
  const rows = flows
    .map(
      (f) =>
        `<tr><td><code>${html(f.flowName)}</code></td><td>${coverageStatus(f)}</td><td class="num">${f.elementsTotal ? `${f.elementsCovered} of ${f.elementsTotal}` : ''}</td><td class="num">${f.versionNumber ?? ''}</td><td>${html(f.lastModifiedBy ?? '')}</td><td>${html(f.lastModifiedDate?.slice(0, 10) ?? '')}</td><td>${html(activated(f))}</td>${org.drift ? `<td>${driftLabel(f.flowName)}</td>` : ''}</tr>`,
    )
    .join('');
  return `<table><thead><tr><th>Flow</th><th>Coverage</th><th class="num">Elements run</th><th class="num">Version</th><th>Last saved by</th><th>Last saved</th><th>Activated</th>${org.drift ? '<th>Drift</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>`;
}

function orgSection(org: DashboardOrg, index: number, options: DashboardOptions): string {
  const latest = org.snapshots[org.snapshots.length - 1];
  const { orgId, isSandbox } = latest.org;
  return `<section id="org-${html(orgId)}" class="org">
<h2><code>${html(orgId)}</code> <span class="muted">${isSandbox === undefined ? '' : isSandbox ? 'Sandbox or scratch org' : 'Production'} · ${org.snapshots.length} snapshot(s)</span></h2>
${coverageTiles(org, options.threshold)}
<h3>Coverage over time</h3>
${coverageChart(org, options.threshold, `org-${index}`)}
${chartTable(org.snapshots)}
<h3>Recent changes</h3>
${recentChanges(org, options.recentChanges ?? 10)}
<h3>Flows</h3>
${flowTable(org)}
</section>`;
}

const STYLE = `
:root { color-scheme: light; --page: #f9f9f9; --surface: #ffffff; --ink: #191919; --ink-2: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --border: rgba(11,11,11,0.10); --series: #257de0;
  --good: #0aac23; --critical: #dc3c3d; --up: #006c10; --down: #dc3c3d; }
@media (prefers-color-scheme: dark) { :root { color-scheme: dark; --page: #0b0b0b; --surface: #191919;
  --ink: #efefef; --ink-2: #9c9c9c; --grid: #303030; --axis: #474747; --border: rgba(255,255,255,0.10);
  --series: #338ced; --up: #53c556; --down: #eb6263; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 1040px; margin: 0 auto; padding: 32px 20px 64px; }
h1 { font-size: 28px; margin: 0 0 4px; } h2 { font-size: 20px; margin: 0 0 16px; } h3 { font-size: 15px; margin: 28px 0 10px; }
.muted, .tile-label, .tile-detail, .tick, .change-when, summary { color: var(--ink-2); }
h2 .muted { font-size: 14px; font-weight: 400; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
nav ul { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
nav a { display: inline-block; padding: 6px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink); text-decoration: none; }
.org { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 24px; margin-top: 24px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.tile { border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
.tile-label { font-size: 13px; } .tile-value { font-size: 26px; font-weight: 600; margin: 2px 0; } .tile-detail { font-size: 13px; }
.up { color: var(--up); } .down { color: var(--down); }
.status { white-space: nowrap; } .status-icon { display: inline-block; width: 1.2em; font-weight: 700; }
.status-good .status-icon { color: var(--good); } .status-critical .status-icon { color: var(--critical); } .status-neutral .status-icon { color: var(--ink-2); }
.chart { position: relative; margin: 0; } .chart svg { width: 100%; height: auto; display: block; }
.grid { stroke: var(--grid); stroke-width: 1; } .axis { stroke: var(--axis); stroke-width: 1; }
.tick, .threshold-label { font-size: 12px; fill: var(--ink-2); font-variant-numeric: tabular-nums; }
.threshold { stroke: var(--ink-2); stroke-width: 1; }
.line { fill: none; stroke: var(--series); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.area { fill: var(--series); fill-opacity: 0.1; } .end-dot { fill: var(--series); stroke: var(--surface); stroke-width: 2; }
.crosshair { stroke: var(--axis); stroke-width: 1; } .hit { cursor: crosshair; outline: none; }
.tooltip { position: absolute; pointer-events: none; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.12); white-space: nowrap; }
.tooltip strong { display: block; font-size: 16px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; } th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--grid); }
th { color: var(--ink-2); font-weight: 500; } .num { text-align: right; font-variant-numeric: tabular-nums; }
details { margin-top: 8px; } summary { cursor: pointer; font-size: 13px; }
.changes { padding-left: 20px; } .changes > li { margin-bottom: 12px; } .changes ul { padding-left: 18px; margin: 4px 0 0; }
footer { margin-top: 32px; font-size: 13px; color: var(--ink-2); }
`;

/** Moves the crosshair to the nearest snapshot and shows its values, on hover and keyboard focus. */
const SCRIPT = `
for (const figure of document.querySelectorAll('figure[data-chart]')) {
  const svg = figure.querySelector('svg');
  const hit = figure.querySelector('.hit');
  const crosshair = figure.querySelector('.crosshair');
  const tooltip = figure.querySelector('.tooltip');
  const data = JSON.parse(figure.querySelector('.chart-data').textContent);
  let index = data.length - 1;
  const show = (i) => {
    index = i;
    const d = data[i];
    crosshair.setAttribute('x1', d.x); crosshair.setAttribute('x2', d.x); crosshair.setAttribute('visibility', 'visible');
    tooltip.replaceChildren();
    const value = document.createElement('strong'); value.textContent = d.value;
    const when = document.createElement('div'); when.textContent = d.when;
    const how = document.createElement('div'); how.textContent = d.trigger + (d.commit ? ', commit ' + d.commit : '');
    tooltip.append(value, when, how);
    tooltip.hidden = false;
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    const left = Math.min(Math.max(d.x * scale + 12, 0), figure.clientWidth - tooltip.offsetWidth);
    tooltip.style.left = left + 'px'; tooltip.style.top = Math.max(d.y * scale - 40, 0) + 'px';
  };
  const hide = () => { crosshair.setAttribute('visibility', 'hidden'); tooltip.hidden = true; };
  hit.addEventListener('pointermove', (event) => {
    const box = svg.getBoundingClientRect();
    const x = (event.clientX - box.left) * (svg.viewBox.baseVal.width / box.width);
    let nearest = 0;
    data.forEach((d, i) => { if (Math.abs(d.x - x) < Math.abs(data[nearest].x - x)) nearest = i; });
    show(nearest);
  });
  hit.addEventListener('pointerleave', hide);
  hit.addEventListener('focus', () => show(index));
  hit.addEventListener('blur', hide);
  hit.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' && index > 0) show(index - 1);
    if (event.key === 'ArrowRight' && index < data.length - 1) show(index + 1);
  });
}
`;

/** A self-contained HTML page of every org in the ledger: no scripts or styles from elsewhere. */
export function dashboardHtml(orgs: DashboardOrg[], options: DashboardOptions): string {
  const withSnapshots = orgs.filter((org) => org.snapshots.length > 0);
  const nav =
    withSnapshots.length > 1
      ? `<nav aria-label="Orgs"><ul>${withSnapshots
          .map((org) => {
            const latest = org.snapshots[org.snapshots.length - 1];
            return `<li><a href="#org-${html(latest.org.orgId)}"><code>${html(latest.org.orgId)}</code> · ${html(pct(salesforceCoveragePercent(latest.summary)))}</a></li>`;
          })
          .join('')}</ul></nav>`
      : '';
  const body =
    withSnapshots.length > 0
      ? withSnapshots.map((org, i) => orgSection(org, i, options)).join('\n')
      : '<p>The ledger has no snapshots yet. Take one with <code>sf flowcov snapshot</code>.</p>';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flow coverage</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Flow coverage</h1>
<p class="muted">${withSnapshots.length} org(s) in the ledger. Generated ${html(formatSnapshotTime(options.generatedAt.toISOString()))} by ${html(options.tool)}.</p>
${nav}
${body}
<footer>Built from the Flow coverage ledger by <code>sf flowcov dashboard</code>. Coverage is what Salesforce recorded when each snapshot was taken.</footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
