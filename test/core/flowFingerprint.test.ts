import { describe, expect, it } from 'vitest';

import {
  compareFingerprints,
  type FlowFingerprint,
  fingerprintFromMetadata,
  fingerprintFromXml,
} from '../../src/core/flowFingerprint.js';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<Flow xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>64.0</apiVersion>
    <assignments>
        <name>Set_Status</name>
        <label>Set Status</label>
    </assignments>
    <decisions>
        <name>Is_Big</name>
        <label>Is Big</label>
    </decisions>
    <decisions>
        <name>Has_Owner</name>
        <label>Has Owner</label>
    </decisions>
    <processMetadataValues>
        <name>BuilderType</name>
    </processMetadataValues>
    <processType>AutoLaunchedFlow</processType>
    <start>
        <filterFormula>AND(
  ISPICKVAL({!$Record.Status__c}, "Open"),
  {!$Record.Amount__c} &gt; 5
)</filterFormula>
        <filters>
            <field>Amount__c</field>
            <operator>GreaterThan</operator>
            <value>
                <numberValue>5.0</numberValue>
            </value>
        </filters>
        <filters>
            <field>Is_Active__c</field>
            <operator>EqualTo</operator>
            <value>
                <booleanValue>true</booleanValue>
            </value>
        </filters>
        <filters>
            <field>Owner__c</field>
            <operator>IsNull</operator>
        </filters>
        <object>Order__c</object>
        <recordTriggerType>CreateAndUpdate</recordTriggerType>
        <triggerType>RecordAfterSave</triggerType>
    </start>
    <status>Active</status>
    <variables>
        <name>recordId</name>
        <dataType>String</dataType>
    </variables>
</Flow>
`;

/** The same Flow as the Tooling API returns it: typed values, nulls, empty lists, other order. */
const METADATA = {
  apiVersion: 64,
  actionCalls: [],
  assignments: [{ name: 'Set_Status', label: 'Set Status', locationX: 0 }],
  decisions: [
    { name: 'Has_Owner', label: 'Has Owner' },
    { name: 'Is_Big', label: 'Is Big' },
  ],
  environments: ['Default'],
  processMetadataValues: [{ name: 'BuilderType' }, { name: 'CanvasMode' }],
  processType: 'AutoLaunchedFlow',
  recordUpdates: [],
  start: {
    filterFormula: 'AND( ISPICKVAL({!$Record.Status__c}, "Open"), {!$Record.Amount__c} > 5 )',
    filterLogic: 'and',
    filters: [
      { field: 'Is_Active__c', operator: 'EqualTo', value: { booleanValue: true, stringValue: null } },
      { field: 'Amount__c', operator: 'GreaterThan', value: { numberValue: 5, stringValue: null } },
      { field: 'Owner__c', operator: 'IsNull', value: null },
    ],
    object: 'Order__c',
    recordTriggerType: 'CreateAndUpdate',
    triggerType: 'RecordAfterSave',
  },
  status: 'Active',
  triggerOrder: null,
  variables: [{ name: 'recordId', dataType: 'String' }],
};

const empty = (overrides: Partial<FlowFingerprint> = {}): FlowFingerprint => ({
  filters: [],
  elements: [],
  ...overrides,
});

describe('fingerprintFromXml and fingerprintFromMetadata', () => {
  it('fingerprint the same Flow the same way from source and from the Tooling API', () => {
    const fromXml = fingerprintFromXml(XML);
    expect(fromXml).toMatchObject({
      processType: 'AutoLaunchedFlow',
      triggerType: 'RecordAfterSave',
      recordTriggerType: 'CreateAndUpdate',
      object: 'Order__c',
      filters: ['Amount__c GreaterThan 5', 'Is_Active__c EqualTo true', 'Owner__c IsNull'],
      filterFormula: 'AND( ISPICKVAL({!$Record.Status__c}, "Open"), {!$Record.Amount__c} > 5 )',
      elements: ['assignments:Set_Status', 'decisions:Has_Owner', 'decisions:Is_Big', 'variables:recordId'],
    });
    expect(fingerprintFromMetadata(METADATA)).toEqual(fromXml);
    expect(compareFingerprints(fromXml, fingerprintFromMetadata(METADATA))).toEqual([]);
  });

  it('reads other filter value types and skips unnamed elements', () => {
    const fingerprint = fingerprintFromMetadata({
      start: {
        filters: [
          { field: 'A', operator: 'EqualTo', value: { stringValue: '  ', dateValue: '2026-01-31' } },
          { field: 'B', operator: 'EqualTo', value: { numberValue: 'n/a' } },
          { field: 'C', operator: 'EqualTo', value: { elementReference: 'var' } },
          'not a filter',
        ],
      },
      decisions: [{ label: 'No name' }, { name: '' }, null],
      screens: 'not a list',
    });
    expect(fingerprint).toMatchObject(empty({ filters: ['A EqualTo 2026-01-31', 'B EqualTo n/a', 'C EqualTo var'] }));
  });

  it('fingerprints missing metadata as empty', () => {
    expect(fingerprintFromMetadata(null)).toMatchObject(empty());
    expect(fingerprintFromMetadata({ start: { filters: [{}] } })).toMatchObject(empty({ filters: [''] }));
  });

  it('rejects content that is not a Flow', () => {
    expect(() => fingerprintFromXml('<CustomObject/>')).toThrow(/no <Flow> root element/);
  });
});

describe('compareFingerprints', () => {
  it('names each difference', () => {
    const source = empty({
      processType: 'AutoLaunchedFlow',
      triggerType: 'RecordAfterSave',
      object: 'Account',
      elements: ['decisions:A', 'decisions:B'],
    });
    const org = empty({ processType: 'AutoLaunchedFlow', object: 'Contact', elements: ['decisions:A', 'loops:C'] });
    expect(compareFingerprints(source, org)).toEqual([
      'triggerType is RecordAfterSave in source but none in the org',
      'object is Account in source but Contact in the org',
      'only in source: decisions:B',
      'only in the org: loops:C',
    ]);
  });

  it('reports changed entry criteria', () => {
    expect(compareFingerprints(empty({ filters: ['A EqualTo 1'] }), empty({ filters: ['A EqualTo 2'] }))).toEqual([
      'start entry criteria differ',
    ]);
    expect(compareFingerprints(empty({ filterFormula: 'x' }), empty())).toEqual(['start entry criteria differ']);
  });

  it('lists a repeated element name once', () => {
    expect(compareFingerprints(empty({ elements: ['loops:L', 'loops:L'] }), empty())).toEqual([
      'only in source: loops:L',
    ]);
  });

  it('shortens long element lists', () => {
    const elements = Array.from({ length: 7 }, (_, i) => `assignments:A${i}`);
    expect(compareFingerprints(empty({ elements }), empty())).toEqual([
      'only in source: assignments:A0, assignments:A1, assignments:A2, assignments:A3, assignments:A4 and 2 more',
    ]);
  });
});

describe('fingerprints of element content', () => {
  /** A record-triggered Flow as Flow Builder saves it. */
  const BODY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Flow xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>64.0</apiVersion>
    <environments>Default</environments>
    <label>Close Check</label>
    <decisions>
        <name>Too_Big</name>
        <label>Too Big</label>
        <locationX>176</locationX>
        <locationY>323</locationY>
        <defaultConnectorLabel>Default Outcome</defaultConnectorLabel>
        <rules>
            <name>Big</name>
            <conditionLogic>and</conditionLogic>
            <conditions>
                <leftValueReference>$Record.Amount__c</leftValueReference>
                <operator>GreaterThan</operator>
                <rightValue>
                    <numberValue>5.0</numberValue>
                </rightValue>
            </conditions>
            <connector>
                <targetReference>Get_Items</targetReference>
            </connector>
            <label>Big</label>
        </rules>
    </decisions>
    <processMetadataValues>
        <name>CanvasMode</name>
        <value>
            <stringValue>AUTO_LAYOUT_CANVAS</stringValue>
        </value>
    </processMetadataValues>
    <processType>AutoLaunchedFlow</processType>
    <recordLookups>
        <name>Get_Items</name>
        <label>Get Items</label>
        <assignNullValuesIfNoRecordsFound>false</assignNullValuesIfNoRecordsFound>
        <filterLogic>and</filterLogic>
        <filters>
            <field>Is_Done__c</field>
            <operator>EqualTo</operator>
            <value>
                <booleanValue>false</booleanValue>
            </value>
        </filters>
        <getFirstRecordOnly>true</getFirstRecordOnly>
        <object>Item__c</object>
        <queriedFields>Id</queriedFields>
        <storeOutputAutomatically>true</storeOutputAutomatically>
    </recordLookups>
    <start>
        <connector>
            <targetReference>Too_Big</targetReference>
        </connector>
        <filters>
            <field>Status__c</field>
            <operator>EqualTo</operator>
            <value>
                <stringValue>Closed</stringValue>
            </value>
        </filters>
        <object>Job__c</object>
        <recordTriggerType>Update</recordTriggerType>
        <triggerType>RecordAfterSave</triggerType>
    </start>
    <status>Active</status>
</Flow>
`;

  /** The same version as the Tooling API returns it, with an end element and its connectors. */
  const bodyMetadata = () => ({
    apiVersion: 64,
    environments: ['Default'],
    label: 'Close Check',
    decisions: [
      {
        name: 'Too_Big',
        label: 'Too Big',
        description: null,
        locationX: 0,
        locationY: 0,
        defaultConnector: { targetReference: 'END_ELEMENT_1', isGoTo: null },
        defaultConnectorLabel: 'Default Outcome',
        rules: [
          {
            name: 'Big',
            label: 'Big',
            conditionLogic: 'and',
            conditions: [
              {
                leftValueReference: '$Record.Amount__c',
                operator: 'GreaterThan',
                rightValue: { numberValue: 5, stringValue: null, booleanValue: null },
              },
            ],
            connector: { targetReference: 'Get_Items', isGoTo: false },
            doesRequireRecordChangedToMeetCriteria: false,
          },
        ],
      },
    ],
    ends: [{ name: 'END_ELEMENT_1', label: null }],
    processMetadataValues: [],
    processType: 'AutoLaunchedFlow',
    recordLookups: [
      {
        name: 'Get_Items',
        label: 'Get Items',
        assignNullValuesIfNoRecordsFound: false,
        connector: { targetReference: 'END_ELEMENT_1' },
        filterLogic: 'and',
        filters: [{ field: 'Is_Done__c', operator: 'EqualTo', value: { booleanValue: false } }],
        getFirstRecordOnly: true,
        object: 'Item__c',
        outputAssignments: [],
        queriedFields: ['Id'],
        storeOutputAutomatically: true,
      },
    ],
    start: {
      connector: { targetReference: 'Too_Big' },
      filterLogic: 'and',
      filters: [{ field: 'Status__c', operator: 'EqualTo', value: { stringValue: 'Closed' } }],
      object: 'Job__c',
      recordTriggerType: 'Update',
      scheduledPaths: [],
      triggerType: 'RecordAfterSave',
    },
    status: 'Active',
    triggerOrder: null,
  });

  const differences = (xml: string, metadata: Record<string, unknown> = bodyMetadata()) =>
    compareFingerprints(fingerprintFromXml(xml), fingerprintFromMetadata(metadata));

  it('matches a version whose only differences are how each side writes it', () => {
    expect(differences(BODY_XML)).toEqual([]);
    expect(fingerprintFromXml(BODY_XML).properties).toEqual({ apiVersion: '"64"', label: '"Close Check"' });
  });

  it('names elements whose content changed', () => {
    expect(differences(BODY_XML.replace('<numberValue>5.0</numberValue>', '<numberValue>10</numberValue>'))).toEqual([
      'changed: decisions:Too_Big',
    ]);
    expect(
      differences(BODY_XML.replace('<queriedFields>Id</queriedFields>', '<queriedFields>Name</queriedFields>')),
    ).toEqual(['changed: recordLookups:Get_Items']);
    // A connector the org leads to an end element is a real connector in source.
    expect(
      differences(
        BODY_XML.replace(
          '<getFirstRecordOnly>',
          '<connector><targetReference>Too_Big</targetReference></connector><getFirstRecordOnly>',
        ),
      ),
    ).toEqual(['changed: recordLookups:Get_Items']);
  });

  it('notices changes to the start element and to Flow properties', () => {
    const metadata = bodyMetadata();
    metadata.start.scheduledPaths = [{ name: 'Later', offsetNumber: 1, offsetUnit: 'Days' }] as never;
    expect(differences(BODY_XML, metadata)).toEqual(['the start element differs']);
    expect(
      differences(BODY_XML, { ...bodyMetadata(), start: { ...bodyMetadata().start, filterLogic: '1 OR 2' } }),
    ).toEqual(['the start element differs']);
    expect(
      differences(
        BODY_XML.replace(
          '<label>Close Check</label>',
          '<label>Close Check v2</label><runInMode>SystemModeWithoutSharing</runInMode>',
        ),
      ),
    ).toEqual(['Flow properties differ: label, runInMode']);
    // Flow Builder's settings and the default environment and run mode don't count.
    expect(
      differences(BODY_XML.replace('<environments>Default</environments>', '<runInMode>DefaultMode</runInMode>'), {
        ...bodyMetadata(),
        processMetadataValues: [{ name: 'BuilderType', value: { stringValue: 'LightningFlowBuilder' } }],
      }),
    ).toEqual([]);
  });

  it('compares only what both fingerprints have', () => {
    const full = fingerprintFromXml(BODY_XML);
    expect(
      compareFingerprints(full, empty({ ...full, bodies: undefined, start: undefined, properties: undefined })),
    ).toEqual([]);
  });
});

describe('fingerprints of screen fields', () => {
  /** A screen Flow saved at API 62.0, which can't hold styleProperties. */
  const SCREEN_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Flow xmlns="http://soap.sforce.com/2006/04/metadata">
    <apiVersion>62.0</apiVersion>
    <label>Intake</label>
    <processType>Flow</processType>
    <screens>
        <name>Details</name>
        <label>Details</label>
        <fields>
            <name>Company</name>
            <dataType>String</dataType>
            <fieldText>Company</fieldText>
            <fieldType>InputField</fieldType>
            <isRequired>true</isRequired>
        </fields>
    </screens>
    <status>Active</status>
</Flow>
`;

  const value = (stringValue: string) => ({ stringValue, numberValue: null, booleanValue: null });

  /** The same version from the Tooling API, which adds the field's default styles. */
  const screenMetadata = (style: Record<string, unknown>) => ({
    apiVersion: 62,
    label: 'Intake',
    processType: 'Flow',
    screens: [
      {
        name: 'Details',
        label: 'Details',
        fields: [
          {
            name: 'Company',
            dataType: 'String',
            fieldText: 'Company',
            fieldType: 'InputField',
            isRequired: true,
            styleProperties: { styleSettings: null, ...style },
          },
        ],
      },
    ],
    status: 'Active',
  });

  const differences = (xml: string, style: Record<string, unknown>) =>
    compareFingerprints(fingerprintFromXml(xml), fingerprintFromMetadata(screenMetadata(style)));

  it('matches a field whose styles the org reports only as their defaults', () => {
    expect(differences(SCREEN_XML, { verticalAlignment: value('top'), width: value('12') })).toEqual([]);
  });

  it('matches a field whose source writes the default styles out', () => {
    const xml = SCREEN_XML.replace(
      '</isRequired>',
      `</isRequired>
            <styleProperties>
                <verticalAlignment>
                    <stringValue>top</stringValue>
                </verticalAlignment>
                <width>
                    <stringValue>12</stringValue>
                </width>
            </styleProperties>`,
    );
    expect(differences(xml, { verticalAlignment: value('top'), width: value('12') })).toEqual([]);
  });

  it('names a field whose styles changed from the defaults', () => {
    expect(differences(SCREEN_XML, { verticalAlignment: value('top'), width: value('6') })).toEqual([
      'changed: screens:Details',
    ]);
    expect(differences(SCREEN_XML, { verticalAlignment: value('bottom'), width: value('12') })).toEqual([
      'changed: screens:Details',
    ]);
  });
});
