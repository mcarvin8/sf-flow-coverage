# How `sf flowcov scaffold` builds tests

`sf flowcov scaffold` reads each Flow's `.flow-meta.xml` from your project and writes an Apex test class, `<Flow>_FlowTest.cls`, to your default package directory's `main/default/classes` folder (or `--output-dir`). This page describes what goes into those tests. For the flags, see `sf flowcov scaffold --help` or the [command reference](../README.md#sf-flowcov-scaffold).

- [Tests by Flow type](#tests-by-flow-type)
- [Entry criteria](#entry-criteria)
- [Data from the target org](#data-from-the-target-org)
- [Assertions](#assertions)
- [TODOs](#todos)
- [Screen Flows: manual test plans](#screen-flows-manual-test-plans)

## Tests by Flow type

| Flow type | Generated test |
| --- | --- |
| Record-triggered (create, update, delete) | Builds a record of the trigger object that meets the entry criteria, inserts, updates, or deletes it, and asserts what the Flow does. Create-and-update Flows get one test method for each. |
| Autolaunched (no trigger) | Starts the Flow with `Flow.Interview.createInterview`, with a placeholder for every input variable, and asserts the output variables it is certain to set. Each text input gets a different placeholder, so a Flow that splits one input on another doesn't loop until the CPU limit. Each input a Send Email action sends to gets an address. Each Delete Records element that finds records by filters gets a matching record inserted first. |
| Platform event | Publishes the event and delivers it with `Test.getEventBus().deliver()`. |
| Schedule-triggered | Starts the Flow directly, since Apex tests can't fire the schedule. A schedule-triggered Flow with an object runs with an empty `$Record` when started from Apex, so its test gets a TODO suggesting the logic move into an autolaunched subflow that takes the record as an input. |
| Process Builder | A placeholder test to fill in, with a note that Salesforce no longer supports Process Builder. |
| Screen Flow | No Apex test, since Apex can't run a Flow with screens. See [manual test plans](#screen-flows-manual-test-plans). |

## Entry criteria

Entry criteria are read as one condition, whether they are filters (with AND, OR, or custom logic such as `1 OR (2 AND 3)`) or a formula. The command meets one branch of an `OR`, `IF`, or `CASE`.

It handles:

- Every filter operator.
- Comparisons with literals, other fields, the Flow's constants and formula resources, and custom labels (`$Label`).
- Fields of the running user, their profile, and the org (`$User`, `$Profile`, `$Organization`).
- `TODAY()`, `NOW()`, and `DATE()`.
- `$Record__Prior` and `PRIORVALUE` in update tests.
- `TEXT`, `LEN`, `UPPER`, `LOWER`, `TRIM`, and `VALUE` of a field. For example, `LEN({!$Record.Name}) > 3` gets a name four characters long.
- Fields on related records, such as `{!$Record.Account__r.Type}` or `{!$Record.Contact__r.Account.Type}`, up to five relationships away. They're set on the parent records the test inserts, each one looking up the next.
- Hierarchy custom settings read through `$Setup`, such as a switch that turns the Flow on. The test inserts the setting's org-wide default with the values the criteria need, since a test sees no custom setting records it doesn't insert.

## Data from the target org

With a target org (`--target-org` or your default org), the command describes each object the test creates, so the test's records can be saved. Without an org, only common standard objects (Account, Contact, Opportunity, and so on) get required fields.

### Required fields and parent records

The test fills in required fields: text, numbers, dates, and the default picklist value. It meets "is not null" criteria by giving those fields a value.

Required lookups get a parent record the test inserts, up to five levels of parents deep. Some lookups use what the org already has instead:

- the running user and their profile
- the standard price book
- the default business hours
- one of the object's record types
- a public group or role, which the test inserts as the running user to keep setup records out of the test's own transaction

A required lookup it can't fill gets a TODO that says why. For example, two objects that each require the other can't both be saved first.

### Validation rules and lookup filters

The command reads each object's active validation rules. Every record the test saves gets the field values that keep a rule from blocking it, such as the status a rule exempts. When a rule needs a lookup filled, the command also describes the object it points to, so the test can insert a parent record for it. A rule it can't avoid gets a TODO that names it.

Required lookup filters, on standard and custom lookup fields, work the same way: the parent records the test inserts get the field values the filter needs.

### Record types

When the record's restricted picklist values aren't allowed by the running user's default record type, the test uses a record type that allows them. The command reads each record type's picklist values from the UI API. A record type the user can't use gets a TODO.

### Email recipients

Record fields that a Send Email action or an email alert sends to get a test address, or the running user for user lookups, so the email doesn't fail with "0 recipients".

### Fields you can't see

The describe only shows fields the user running the command can see. The command warns about each field a Flow reads or writes that's missing from it, and lists them in a TODO at the top of the test. If the user who runs tests can't see those fields either, the Flow can fail with "Operation failed due to fields being inaccessible". Grant access with a permission set assigned to that user.

### Approval processes

When a Flow submits its record for approval and other automation in the project (another Flow, or a Process Builder process) submits the same object's records when they're created, the test gets a TODO that names it. The record may already be in an approval process, so the submit fails with `ALREADY_IN_PROCESS`.

The update test of any Flow gets the same kind of TODO when other automation submits the object's records both when they're created and when they're updated, since the test's update then submits a record its insert already submitted.

## Assertions

For record-triggered Flows, the command follows the Flow's elements for the record the test creates, deciding each decision the record settles. That includes:

- formula resources
- checkbox defaults
- picklist defaults on objects without record types
- lookups on data the test doesn't create, which find nothing in an Apex test

It asserts the fields the Flow is certain to set and the records it is certain to create. When the Flow is certain to block the save with a custom error, the test expects that error, and a second test sets the fields that avoid it. What the Flow does only on a decision outcome it can't predict gets commented-out assertions.

## TODOs

Every generated test has TODOs for anything it couldn't fill in, such as entry criteria it couldn't meet and assertions it couldn't work out. Expect some generated tests to fail until you fill these in: a failure from the Flow's own validation still shows the Flow ran.

The command says how many TODOs each class has. `--json` lists them for each class, with the test method, the kind (such as `validation rule` or `lookup filter`), and the text, so a script or a coding agent can work through them. The [flowcov-fix-tests skill](../README.md#ai-coding-agent-skill) does that.

Existing classes aren't overwritten unless you pass `--force`.

## Screen Flows: manual test plans

Apex tests can't run a screen Flow, so for one, `scaffold` writes a manual test plan instead of a test class: `flow-test-plans/<Flow>.md` in the project, or `--test-plan-dir`. It goes outside your package directories so deployments ignore it.

The plan has one checklist per path through the Flow, covering each decision outcome with its conditions, each wait event, and each fault path. Each step says what to enter on a screen or what to check after an element runs. Conditions name screen inputs by their labels and Get Records results by what they find, such as "**Get Account** finds an Account record".

Each loop is followed once with several items and once with none. A Flow with more than 25 paths lists the first 25 and says how many more there are.

`--uncovered` only includes Flows that count toward the requirement. Name screen Flows with `--flow`, or pass `--screen-flows` for a plan for every active screen Flow in the project, read from its Flow files without an org.
