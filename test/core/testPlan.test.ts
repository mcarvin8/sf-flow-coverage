import { describe, expect, it } from 'vitest';

import { MAX_PATHS, screenFlowTestPlan } from '../../src/core/testPlan.js';

const flow = (body: string, label = '<label>Intake</label>'): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<Flow xmlns="http://soap.sforce.com/2006/04/metadata">${label}<processType>Flow</processType>${body}</Flow>`;

const to = (name: string): string => `<connector><targetReference>${name}</targetReference></connector>`;

/** The plan's path sections, each as its heading and its lines. */
function sections(markdown: string): Array<{ title: string; lines: string[] }> {
  return markdown
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [title, ...lines] = section.trim().split('\n');
      return { title, lines: lines.filter((line) => line.trim()) };
    });
}

describe('screenFlowTestPlan', () => {
  it('walks screens, decision outcomes and fault paths, with what to enter and why each outcome happens', () => {
    const plan = screenFlowTestPlan(
      'Intake',
      flow(`
        <start>${to('Welcome')}</start>
        <screens>
          <name>Welcome</name><label>Welcome</label>${to('Route')}
          <fields><name>Name</name><fieldText>Customer Name</fieldText><fieldType>InputField</fieldType><isRequired>true</isRequired></fields>
          <fields><name>Info</name><fieldText>Hello</fieldText><fieldType>DisplayText</fieldType></fields>
          <fields>
            <name>Section</name><fieldType>RegionContainer</fieldType>
            <fields><name>Col</name><fieldType>Region</fieldType>
              <fields><name>Kind</name><fieldText>Kind</fieldText><fieldType>RadioButtons</fieldType></fields>
              <fields><name>Notes</name><fieldText>Notes</fieldText><fieldType>LargeTextArea</fieldType></fields>
              <fields><name>Upload</name><extensionName>forceContent:fileUpload</extensionName><fieldType>ComponentInstance</fieldType><isRequired>true</isRequired></fields>
              <fields><name>Phone</name><objectFieldReference>Contact.Phone</objectFieldReference><fieldType>ObjectProvided</fieldType></fields>
            </fields>
          </fields>
        </screens>
        <decisions>
          <name>Route</name><label>Route</label>
          <defaultConnectorLabel>Other</defaultConnectorLabel>
          <rules>
            <name>Big</name><label>Big</label><conditionLogic>and</conditionLogic>
            <conditions><leftValueReference>Amount</leftValueReference><operator>GreaterThan</operator><rightValue><numberValue>100</numberValue></rightValue></conditions>
            <conditions><leftValueReference>Name</leftValueReference><operator>StartsWith</operator><rightValue><stringValue>A</stringValue></rightValue></conditions>
            ${to('Save')}
          </rules>
          <rules>
            <name>Empty</name><label>Empty</label>
            <conditions><leftValueReference>Name</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>true</booleanValue></rightValue></conditions>
          </rules>
        </decisions>
        <recordCreates>
          <name>Save</name><label>Save</label><object>Case</object>${to('Done')}
          <faultConnector><targetReference>Oops</targetReference></faultConnector>
        </recordCreates>
        <screens><name>Done</name><label>Done</label></screens>
        <screens><name>Oops</name><label>Oops</label></screens>`),
    );

    expect(plan.pathCount).toBe(4);
    expect(plan.omittedPaths).toBe(0);
    expect(plan.markdown).toContain('# Test plan: Intake\n');
    expect(plan.markdown).toContain('4 path(s) through its screens');
    const paths = sections(plan.markdown);
    expect(paths.map((p) => p.title)).toEqual([
      'Path 1: Route: Big',
      'Path 2: Route: Big, then Save fails',
      'Path 3: Route: Empty',
      'Path 4: Route: Other',
    ]);
    expect(paths[0].lines).toEqual([
      '- [ ] Screen **Welcome** shows. Check its text and fields.',
      '  - Enter **Customer Name** (required).',
      '  - Choose **Kind**.',
      '  - Enter **Notes**.',
      '  - Use the **forceContent:fileUpload** component (required).',
      '  - Fill in the **Contact.Phone** field.',
      '- [ ] Set up the data so **Route** takes the **Big** outcome.',
      '  - All of: 1. Amount is greater than 100; 2. **Customer Name** starts with "A"',
      '- [ ] **Save** creates Case records. Check the new records.',
      '- [ ] Screen **Done** shows. Check its text and fields.',
      '- [ ] The Flow finishes.',
    ]);
    expect(paths[1].lines.slice(-4)).toEqual([
      '  - All of: 1. Amount is greater than 100; 2. **Customer Name** starts with "A"',
      '- [ ] Make **Save** fail, for example with data a validation rule or required field rejects.',
      '- [ ] Screen **Oops** shows. Check its text and fields.',
      '- [ ] The Flow finishes.',
    ]);
    expect(paths[2].lines).toContain('  - **Customer Name** is empty');
    expect(plan.markdown).not.toContain('Each loop');
    expect(paths[3].lines).toContain('  - None of the other outcomes match.');
  });

  it('describes each kind of element, condition logic, and values', () => {
    const plan = screenFlowTestPlan(
      'Kinds',
      flow(
        `
        <startElementReference>Lookup</startElementReference>
        <recordLookups><name>Lookup</name><label>Lookup</label><object>Account</object>${to('Update')}
          <faultConnector><targetReference>Update</targetReference></faultConnector></recordLookups>
        <recordUpdates><name>Update</name><label>Update</label><inputReference>acct</inputReference>${to('Remove')}</recordUpdates>
        <recordDeletes><name>Remove</name><label>Remove</label>${to('Make')}
          <faultConnector><targetReference>Make</targetReference></faultConnector></recordDeletes>
        <recordCreates><name>Make</name><label>Make</label>${to('Sub')}</recordCreates>
        <subflows><name>Sub</name><label>Sub</label><flowName>Child</flowName>${to('Act')}</subflows>
        <actionCalls><name>Act</name><label>Act</label><actionName>Notify</actionName><actionType>emailAlert</actionType>${to('Plain')}
          <faultConnector><targetReference>Plain</targetReference></faultConnector></actionCalls>
        <actionCalls><name>Plain</name><label>Plain</label>${to('Plugin')}</actionCalls>
        <apexPluginCalls><name>Plugin</name><label>Plugin</label><apexClass>OldPlugin</apexClass>${to('Set')}</apexPluginCalls>
        <assignments><name>Set</name><label>Set</label>${to('Pause')}</assignments>
        <waits><name>Pause</name><label>Pause</label>
          <waitEvents><name>Ready</name><label>Ready</label>${to('Stop')}</waitEvents>
        </waits>
        <customErrors><name>Stop</name><label>Stop</label>${to('Check')}</customErrors>
        <decisions><name>Check</name><label>Check</label>
          <rules><name>Any</name><label>Any</label><conditionLogic>or</conditionLogic>
            <conditions><leftValueReference>A</leftValueReference><operator>EqualTo</operator><rightValue><elementReference>B</elementReference></rightValue></conditions>
            <conditions><leftValueReference>C</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>false</booleanValue></rightValue></conditions>
          </rules>
          <rules><name>Custom</name><label>Custom</label><conditionLogic>1 AND (2 OR 3)</conditionLogic>
            <conditions><leftValueReference>D</leftValueReference><operator>Weird</operator></conditions>
            <conditions><leftValueReference>E</leftValueReference><operator>WasSet</operator><rightValue><booleanValue>true</booleanValue></rightValue></conditions>
            <conditions><operator>EqualTo</operator><rightValue><dateValue>2026-01-01</dateValue></rightValue></conditions>
          </rules>
          <rules><name>NoValue</name><label>NoValue</label>
            <conditions><leftValueReference>F</leftValueReference><operator>EqualTo</operator><rightValue><other>x</other></rightValue></conditions>
          </rules>
        </decisions>`,
        '',
      ),
    );
    const text = plan.markdown;
    expect(text).toContain('# Test plan: Kinds');
    for (const line of [
      '**Lookup** gets Account records. Check it finds the ones you expect.',
      'Make **Lookup** fail, for example as a user without access to the object.',
      '**Update** updates acct records. Check the changed fields.',
      "**Remove** deletes records. Check they're gone.",
      "Make **Remove** fail, for example by deleting a record the user can't delete.",
      '**Make** creates records. Check the new records.',
      '**Sub** runs the subflow **Child**.',
      '**Act** runs the emailAlert action **Notify**. Check its result.',
      'Make **Act** fail, for example with input it rejects.',
      '**Plain** runs the action. Check its result.',
      '**Plugin** runs the Apex plugin **OldPlugin**. Check its result.',
      '**Set** runs.',
      'Resume **Pause** with **Ready**.',
      'Let **Pause** take its default path.',
      '**Stop** shows an error. Check the message.',
      '  - Any of: 1. A equals {!B}; 2. C is not empty',
      '  - Conditions (1 AND (2 OR 3)): 1. D Weird nothing; 2. E was set: true; 3. ? equals 2026-01-01',
      '  - F equals a value',
    ]) {
      expect(text).toContain(line);
    }
  });

  it('describes Get Records results and their fields in words a tester knows', () => {
    const plan = screenFlowTestPlan(
      'Lookups',
      flow(`
        <start>${to('One')}</start>
        <recordLookups><name>One</name><label>Get Account</label><object>Account</object><getFirstRecordOnly>true</getFirstRecordOnly>${to('Many')}</recordLookups>
        <recordLookups><name>Many</name><label>Get Cases</label><object>Case</object>${to('Bare')}</recordLookups>
        <recordLookups><name>Bare</name><label>Get Any</label><getFirstRecordOnly>true</getFirstRecordOnly>${to('Check')}</recordLookups>
        <recordLookups><label>No name</label></recordLookups>
        <decisions><name>Check</name><label>Check</label>
          <rules><name>R</name><label>R</label><conditionLogic>and</conditionLogic>
            <conditions><leftValueReference>One</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>false</booleanValue></rightValue></conditions>
            <conditions><leftValueReference>Many</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>true</booleanValue></rightValue></conditions>
            <conditions><leftValueReference>Many</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>false</booleanValue></rightValue></conditions>
            <conditions><leftValueReference>Bare</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>true</booleanValue></rightValue></conditions>
            <conditions><leftValueReference>One.Industry</leftValueReference><operator>EqualTo</operator><rightValue><stringValue>Tech</stringValue></rightValue></conditions>
            <conditions><leftValueReference>Bare.Name</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>false</booleanValue></rightValue></conditions>
            <conditions><leftValueReference>One.Owner.Name</leftValueReference><operator>EqualTo</operator><rightValue><stringValue>Al</stringValue></rightValue></conditions>
          </rules>
        </decisions>
        <screens><name>S</name><label>S</label>
          <fields><name>Pick</name><fieldText>Pick one</fieldText><fieldType>DropdownBox</fieldType></fields>
          <fields><name>Shown</name><fieldText>Hi</fieldText><fieldType>DisplayText</fieldType></fields>
          <fields><name>Unlabeled</name><fieldType>InputField</fieldType></fields>
        </screens>`),
    );
    expect(plan.markdown).toContain(
      [
        '  - All of: 1. **Get Account** finds an Account record',
        '2. **Get Cases** finds no Case records',
        '3. **Get Cases** finds Case records',
        '4. **Get Any** finds no record',
        '5. the Account\'s Industry (from **Get Account**) equals "Tech"',
        "6. the record's Name (from **Get Any**) is not empty",
        '7. the Account\'s Owner.Name (from **Get Account**) equals "Al"',
      ].join('; '),
    );
  });

  it('spells out the default outcome of a one-condition decision as its opposite', () => {
    const decision = (name: string, condition: string): string =>
      `<decisions><name>${name}</name><label>${name}</label><defaultConnectorLabel>Else</defaultConnectorLabel>
        <rules><name>Yes</name><label>Yes</label><conditions>${condition}</conditions></rules></decisions>`;
    const chain = (conditions: string[]): string =>
      `<start>${to('D0')}</start>` +
      conditions
        .map((condition, i) =>
          decision(`D${i}`, condition).replace(
            '<defaultConnectorLabel>',
            `<defaultConnector><targetReference>D${i + 1}</targetReference></defaultConnector><defaultConnectorLabel>`,
          ),
        )
        .join('');
    const plan = screenFlowTestPlan(
      'Opposites',
      flow(
        chain([
          '<leftValueReference>A</leftValueReference><operator>EqualTo</operator><rightValue><stringValue>x</stringValue></rightValue>',
          '<leftValueReference>B</leftValueReference><operator>GreaterThan</operator><rightValue><numberValue>5</numberValue></rightValue>',
          '<leftValueReference>C</leftValueReference><operator>IsNull</operator><rightValue><booleanValue>true</booleanValue></rightValue>',
          '<leftValueReference>E</leftValueReference><operator>Contains</operator><rightValue><stringValue>y</stringValue></rightValue>',
        ]),
      ),
    );
    const last = sections(plan.markdown).at(-1)?.lines ?? [];
    expect(last.filter((line) => line.startsWith('  - '))).toEqual([
      '  - A does not equal "x"',
      '  - B is at most 5',
      '  - C is not empty',
      '  - None of the other outcomes match.',
    ]);
  });

  it('says a Get Records that keeps the first record gets one record', () => {
    const plan = screenFlowTestPlan(
      'One',
      flow(`
        <start>${to('Case')}</start>
        <recordLookups><name>Case</name><label>Get Case</label><object>Case</object><getFirstRecordOnly>true</getFirstRecordOnly>${to('Any')}</recordLookups>
        <recordLookups><name>Any</name><label>Get Any</label><getFirstRecordOnly>true</getFirstRecordOnly></recordLookups>`),
    );
    expect(plan.markdown).toContain('- [ ] **Get Case** gets a Case record. Check it finds the one you expect.');
    expect(plan.markdown).toContain('- [ ] **Get Any** gets a record. Check it finds the one you expect.');
  });

  it('follows a loop body once, and ends a path that goes back to a screen', () => {
    const plan = screenFlowTestPlan(
      'Loops',
      flow(`
        <start>${to('Ask')}</start>
        <screens><name>Ask</name><label>Ask</label>${to('Each')}</screens>
        <loops><name>Each</name><label>Each</label><collectionReference>rows</collectionReference>
          <nextValueConnector><targetReference>Tally</targetReference></nextValueConnector>
          <noMoreValuesConnector><targetReference>Again</targetReference></noMoreValuesConnector>
        </loops>
        <assignments><name>Tally</name><label>Tally</label>${to('Each')}</assignments>
        <decisions><name>Again</name><label>Again</label><defaultConnectorLabel>Done</defaultConnectorLabel>
          <rules><name>Retry</name><label>Retry</label>${to('Ask')}</rules>
        </decisions>`),
    );
    expect(plan.markdown).toContain('Each loop is followed once with several items and once with none.');
    const paths = sections(plan.markdown);
    expect(paths.map((p) => p.title)).toEqual([
      'Path 1: Each with items, then Again: Retry',
      'Path 2: Each with items, then Again: Done',
      'Path 3: Each with no items, then Again: Retry',
      'Path 4: Each with no items, then Again: Done',
    ]);
    expect(paths[0].lines).toEqual([
      '- [ ] Screen **Ask** shows. Check its text and fields.',
      '- [ ] Loop **Each** goes through rows.',
      '- [ ] Give **Each** several items.',
      '- [ ] **Tally** runs.',
      '- [ ] Set up the data so **Again** takes the **Retry** outcome.',
      '- [ ] The Flow goes back to **Ask**.',
    ]);
    expect(paths[3].lines).toContain('- [ ] Give **Each** no items.');
  });

  it('lists the first paths of a large Flow and counts the rest, up to a cap', () => {
    const decisions = (count: number): string =>
      Array.from(
        { length: count },
        (_, i) =>
          `<decisions><name>D${i}</name><label>D${i}</label><defaultConnector><targetReference>D${i + 1}</targetReference></defaultConnector><rules><name>R</name><label>R</label>${to(`D${i + 1}`)}</rules></decisions>`,
      ).join('');

    const five = screenFlowTestPlan('Big', flow(`<start>${to('D0')}</start>${decisions(5)}`));
    expect(five.pathCount).toBe(MAX_PATHS);
    expect(five.omittedPaths).toBe(32 - MAX_PATHS);
    expect(five.markdown).toContain(`${32 - MAX_PATHS} more path(s) aren't listed.`);

    const huge = screenFlowTestPlan('Huge', flow(`<start>${to('D0')}</start>${decisions(12)}`));
    expect(huge.markdown).toContain('At least 1000 path(s)');
    expect(huge.markdown).toContain(`At least ${1000 - MAX_PATHS} more path(s) aren't listed.`);
  });

  it('plans a Flow with no elements, falls back to the API name, and refuses other files', () => {
    const plan = screenFlowTestPlan('Empty', flow('', ''));
    expect(plan.markdown).toContain('# Test plan: Empty');
    expect(sections(plan.markdown)).toEqual([
      { title: 'Path 1: straight through', lines: ['- [ ] The Flow finishes.'] },
    ]);
    expect(screenFlowTestPlan('Dangling', flow(`<start>${to('Gone')}</start>`)).pathCount).toBe(1);
    expect(() => screenFlowTestPlan('Nope', '<CustomObject/>')).toThrow('Nope is not a Flow metadata file.');
  });
});
