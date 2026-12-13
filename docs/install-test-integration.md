# Installation-test integration review

This records the original import. For subsequent report, seed, and diagram changes and current testing results, use [the test checklist](test-database-checklist.md).

Compared on December 13, 2026. Branch: `integrate/install-test`, based on
`5809af3`, the local `main` commit at integration time.

## Imported differences

The source is `Project2-install-test/` inside this repository. Despite being
used as a separate test installation, it contains its own Git metadata. Its
HEAD is `0d9a2ad` (removal of the old test PDF); the other imported changes
were uncommitted there. Source files were copied without edits.

| Change | Files / purpose |
| --- | --- |
| Modified | `project2_er_diagram.py`: replaces the previous diagram generator with a six-page Chen ER diagram covering authentication, requests, quotes, installation, billing, and notation. |
| Added | `project2_er_diagram.pdf`, `project2_er_diagram_chen.pdf`: supplied ER diagram PDFs. |
| Added | `project2_relational_schema.py`, `project2_relational_schema.pdf`: relational schema generator and supplied PDF. |
| Added | `sql/demo-seed.sql`: fictional clients and workflow records for dashboard demonstrations. |
| Added | `docs/demo-data-guide.md`: seed instructions and expected demo results. |
| Removed | `project2_er_diagram_test.pdf`: absent from the source and already deleted in the destination working directory. |

Application JavaScript, HTML, CSS, database schema, package manifests, and
tracked tests match after normalizing line endings. The source's `.git`,
`.env`, virtual environment, dependencies, and editor settings were not imported.
Other pre-existing untracked files in the destination were left untouched and
are not part of this branch's commit.

The integration also adds `.gitattributes` to treat PDFs as binary, preserving
their byte offsets when checking out on Windows, and this review document.

## Verification

- Installed the unchanged lockfile dependencies with `npm ci`.
- `npm test` in a temporary clean copy of the branch files: **2 passed, 0 failed**.
  These tests use a fake database; they do not verify a live MySQL installation.
- Both Python scripts parse and successfully generate PDFs using ReportLab.
  Supplied PDFs were preserved rather than overwritten by the generated checks.
- In the original working directory, `npm test` reports **2 passed, 1 failed**:
  the pre-existing untracked `test/photos.test.js` raises
  `TypeError: install is not a function`. It expects a different export/API
  from the current `lib/photos.js` and is absent from the source installation.
- The seed has not been executed, and existing databases have not been changed.

## Test before merging

From `C:\Project2-Wang-James-github` on `integrate/install-test`:

```powershell
node --test test/auth.test.js
npm.cmd start
```

Start your local database first and check that `.env` selects the database you
intend to test. Open <http://127.0.0.1:3000/login.html> and exercise client and
Anna workflows. See [local setup](../README.md) for installation instructions.

For an independent checkout without the unrelated untracked photo test, run
the following from the repository after this branch is committed. Choose an
unused destination folder:

```powershell
git worktree add --detach ..\Project2-integration-review integrate/install-test
Set-Location ..\Project2-integration-review
npm.cmd ci
npm.cmd test
```

Create that checkout's own `.env` before starting its website. Stop another
copy of the website if it is already using port 3000.

For demo-data testing, use [the demo guide](demo-data-guide.md) from the current
checkout rather than its original hard-coded `C:\Project2-install-test` path.
Initialize a separate `project2_demo_test` database using `schema.sql`,
`sql/auth-schema.sql`, and `products.sql` before importing the seed. The seed
explicitly executes `USE project2_demo_test`, so it switches databases rather
than rejecting a different initially selected database. It deletes and
recreates its fixed demo IDs; use a disposable demo database. Select November
2026 in the monthly sales report to match the guide's historical example.

The original `project2_er_diagram.pdf` and `project2_er_diagram_chen.pdf` differ.
Review both before deciding which to submit; the current ER script defaults
to writing `project2_er_diagram.pdf`.

No merge into `main` or push to a remote was performed.
