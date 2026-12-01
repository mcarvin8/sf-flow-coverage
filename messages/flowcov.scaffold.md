# summary

Generate starter Apex tests for Flows.

# description

Reads each Flow's metadata file from the project and writes an Apex test class named `<Flow>_FlowTest` that runs it: record-triggered Flows get a record built from the trigger object and entry criteria, autolaunched Flows are started with Flow.Interview and their input variables, and platform event Flows publish the event. When a target org is available (--target-org or a default org), the command describes each object the test creates and fills in its required fields, the fields the entry criteria need, and parent records (and their parents) for required lookups. It also reads each object's active validation rules: a record the test saves (the triggering record on insert and on update, parents, and input records) gets the field values that keep a rule from blocking it, and a rule it can't avoid gets a TODO that names it. Required lookup filters (on standard and custom lookups) are met the same way: a parent record the test inserts gets the field values the filter needs. The describe only shows fields you can see, so the command warns about each field a Flow uses that is missing from it, and lists them at the top of the test: if the user who runs tests can't see them either, the Flow can fail with "fields being inaccessible" until a permission set grants access.

Entry criteria are read as one condition, whether they are filters (with AND, OR, or custom logic) or a formula. The command meets one branch of an OR, and handles comparisons with literals, other fields, `$User.Id`, and `TODAY()`; `$Record__Prior` values in update tests; and fields on related records, which it sets on the parent record it inserts.

For record-triggered Flows, the command follows the Flow's elements for the record the test creates, deciding each decision the record settles (including formula resources, and lookups on data the test doesn't create, which find nothing in an Apex test). It asserts the fields the Flow is certain to set and the records it is certain to create. When the Flow is certain to stop the save with a custom error, the test expects that error, and a second test sets the fields that avoid it. For autolaunched Flows, it asserts output variables the Flow is certain to set. What the Flow does only on a decision outcome the command can't predict gets commented-out assertions. The generated tests have TODOs for anything the command can't fill in. The output gives each class's TODO count, and --json lists every TODO with its test method and kind.

Only Apex tests count toward deploying Flows as active, so this command generates Apex, not Flow Builder tests.

Apex tests can't run a screen Flow. For one, the command writes a manual test plan instead: a Markdown checklist, `<Flow>.md` in --test-plan-dir, with one section per path through the Flow's screens, decision outcomes (with their conditions), wait events, and fault paths, for a tester to click through. Each loop's items are followed once, and a Flow with more than 25 paths lists the first 25 and says how many more there are. --uncovered doesn't include screen Flows, since they don't count toward the requirement. Name them with --flow, or use --screen-flows for a plan for every active screen Flow in the project.

# examples

- Generate a test for one Flow:

  <%= config.bin %> <%= command.id %> --flow Account_After_Save

- Generate tests for every active Flow the org has no coverage for:

  <%= config.bin %> <%= command.id %> --uncovered --target-org prod

- Write a manual test plan for a screen Flow:

  <%= config.bin %> <%= command.id %> --flow Case_Intake_Screen

- Write a manual test plan for every active screen Flow in the project:

  <%= config.bin %> <%= command.id %> --screen-flows

- Generate tests for uncovered Flows and test plans for all screen Flows:

  <%= config.bin %> <%= command.id %> --uncovered --screen-flows --target-org prod

- Preview without writing files:

  <%= config.bin %> <%= command.id %> --flow Account_After_Save --dry-run

# flags.target-org.summary

Org used to find uncovered Flows (--uncovered) and to describe objects so generated records set their required fields.

# flags.flow.summary

Flow API name to generate a test for.

# flags.uncovered.summary

Generate tests for every active Flow in the target org that no Apex test runs.

# flags.screen-flows.summary

Write a manual test plan for every active screen Flow in the project.

# flags.screen-flows.description

Finds the screen Flows in the project's Flow metadata files whose status is Active, so it needs no org. Drafts and inactive versions are left out. Combine it with --uncovered to generate Apex tests and test plans in one run, or with --flow to add other Flows. A plan that already exists is kept, since a tester may have checked items off, unless you pass --force.

# flags.project-dir.summary

Salesforce DX project to read Flow metadata from.

# flags.output-dir.summary

Directory to write test classes to. Defaults to the default package directory's main/default/classes.

# flags.test-plan-dir.summary

Directory to write manual test plans for screen Flows to. Defaults to flow-test-plans in --project-dir.

# flags.force.summary

Overwrite test classes and test plans that already exist.

# flags.dry-run.summary

Show what would be generated without writing files.

# error.noInput

Provide --flow, --uncovered, or --screen-flows.

# error.uncoveredNeedsOrg

--uncovered needs --target-org (or a default org) to find uncovered Flows.
