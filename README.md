# sf-flow-coverage site (GitHub Pages)

This branch is the site at <https://mcarvin8.github.io/sf-flow-coverage/>. It is not part of
sf-flow-coverage's source and has no history in common with `main`.

- `index.html`: the home page. The version and download count come from npm when the page loads.
- `coverage/`: how Salesforce calculates Flow coverage for deploy-as-active.
- `ci/`: the GitHub Actions workflows in `docs/ci` on `main`, and SonarQube setup.
- `assets/site.css`: shared styles, based on the aplint site's.
- `assets/flow-coverage-formula.svg`: copied from `docs/` on `main`.
- `assets/og.png`: the link preview image, drawn from `assets/og.html` (see the comment in it).

The pages are written by hand. The full command reference stays in the README on `main`, which
oclif generates from the commands, so the site links to it instead of copying it. Edit these
pages when a feature ships or a workflow in `docs/ci` changes.
