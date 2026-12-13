export type { Alert, AlertKind } from './core/alerts.js';
export { ALERT_KINDS, matchAlerts } from './core/alerts.js';
export { apexClassMetaXml, apexTestClassName, generateApexTest } from './core/apexTemplate.js';
export type { FlowDiagramEdge, FlowDiagramGraph, FlowDiagramNode } from './core/coverageDiagram.js';
export { coverageDiagram, diagramGraphFromMetadata, testCoverageDiagram } from './core/coverageDiagram.js';
export type { CoverageFormat } from './core/coverageFormats.js';
export { COVERAGE_FORMATS, formatCoverage } from './core/coverageFormats.js';
export type { DashboardOptions, DashboardOrg } from './core/dashboard.js';
export { dashboardHtml } from './core/dashboard.js';
export type { DeployFlowCoverage, DeployResultCoverage } from './core/deployResult.js';
export { DeployResultCoverageSource, parseDeployResult, readDeployResult } from './core/deployResult.js';
export type { DriftAgainst, DriftFlow, DriftResult, DriftStatus, SourceFlow } from './core/drift.js';
export { driftBetweenOrgs, driftFromSource, driftMarkdown, readSourceFlows } from './core/drift.js';
export type { Exclusion } from './core/exclusions.js';
export { findExclusion, IGNORE_FILE, parseIgnoreFile, readIgnoreFile } from './core/exclusions.js';
export type { DataQuery, MetadataRead } from './core/flowSettings.js';
export { COUNTED_PROCESS_TYPES, DEFAULT_THRESHOLD, isCountedProcessType } from './core/flowTypes.js';
export { parseFlowXml } from './core/flowXml.js';
export type { GateCandidate, GateOptions } from './core/gate.js';
export { collectChangedFlows, evaluateGate } from './core/gate.js';
export { describeAlert, describeLedgerEvent, historyMarkdown } from './core/history.js';
export type {
  FlowVersionAudit,
  LedgerFlow,
  LedgerSnapshot,
  LedgerSummary,
  SnapshotOptions,
  SnapshotTrigger,
} from './core/ledger.js';
export {
  buildSnapshot,
  fingerprintHash,
  fingerprintHashFromXml,
  flowVersionAudit,
  LEDGER_SCHEMA_VERSION,
  ledgerOrgIds,
  readSnapshots,
  SNAPSHOT_TRIGGERS,
  salesforceCoveragePercent,
  snapshotPath,
  writeSnapshot,
} from './core/ledger.js';
export type { LedgerDiff, LedgerEvent, LedgerEventKind } from './core/ledgerDiff.js';
export { diffLedger, diffSnapshots } from './core/ledgerDiff.js';
export type { OutputFormat } from './core/markdown.js';
export { gateMarkdown, OUTPUT_FORMATS, readinessMarkdown } from './core/markdown.js';
export { OrgCoverageSource } from './core/orgCoverageSource.js';
export type { ReadinessOptions } from './core/readiness.js';
export { buildReadinessReport } from './core/readiness.js';
export type { DescribeField, DescribeObject, RequiredFieldMap } from './core/requiredFields.js';
export { requiredFieldValues } from './core/requiredFields.js';
export type { ScaffoldOptions, ScaffoldOrgReaders } from './core/scaffold.js';
export { orgScaffoldReaders, scaffoldTests } from './core/scaffold.js';
export type { TakeSnapshotOptions, TakeSnapshotResult } from './core/takeSnapshot.js';
export { takeSnapshot } from './core/takeSnapshot.js';
export { dataQuery, describeObject, metadataRead, toolingQuery } from './core/toolingQuery.js';
export type {
  FlowCoverageLine,
  FlowFileCoverage,
  FlowFileCoverageOptions,
  FlowFileCoverageReport,
} from './core/transform.js';
export { buildFlowFileCoverage } from './core/transform.js';
export type * from './core/types.js';
