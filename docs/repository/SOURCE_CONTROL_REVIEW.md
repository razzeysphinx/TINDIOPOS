# Source control review

Checkpoint date: 2026-12-03 (Asia/Shanghai).
Branch: `TINDIO-PREPRODUCTION`. HEAD: `b35b1ae`.
Status: review preparation complete; application integration and release audit remain incomplete.

## Inventory and preservation

The starting working tree contained 874 pending paths: 504 tracked changes or
deletions and 370 untracked files. Nothing was staged. The earlier audit-start
snapshot already contained 397 pending paths, so this working tree combines
existing station/mobile work with subsequent audit and provider-retirement changes.
The snapshot alone cannot establish authorship of overlapping edits.

Seventy untracked files under `work/` are local SQL extracts, generators and proof
snapshots. No application, package script, database, test or CI dependency on that
directory was found. The directory is now ignored and preserved on disk. This
reduced the pending count to 804 before adding this report. No source files were
discarded, no commits were made, and no remote push was performed.

All 79 SQL test files deleted from `supabase/tests/database/` have corresponding
files under `database/tests/`. Their contents match HEAD after normalizing CRLF
to LF. Forty-three differ at the byte level solely because of line endings.
The protected historical database archive has no pending changes.

## Review groups

The following counts describe the 804 paths before this report was added. Exact
path lists are retained locally in `.audit/source-control-review-groups.json`.
That ignored evidence file is not shipped with a clone.

| Review group | Paths | Treatment |
| --- | ---: | --- |
| Application runtime and shared contracts | 476 | Review Web, Backend, Mobile and shared contracts together; provider imports and station behavior cross these boundaries. |
| Database, tests, scripts and CI | 308 | Preserve migration order, pair test moves with consumer updates, and verify remaining certification portability. |
| Workspace configuration and dependencies | 9 | Keep manifests, lockfile, TypeScript configuration and environment examples consistent with runtime changes. |
| Documentation | 7 | Reconcile current architecture, migration and release evidence. Historical checkpoints remain explicitly historical. |
| Branding assets and handover | 4 | Preserve as a separate existing-work group; technical checks do not establish brand approval. |

These are review units, not a claim that each can form a working standalone
commit. The application, migration and dependency changes share dependencies.
After the remaining focused integration gates pass, commit those together if
splitting them would produce a broken intermediate checkout. Keep branding and
the final documentation update separate where their references permit it.
Suggested integration subject: `refactor: consolidate station runtime on Neon`.
Its body must describe migrations 0060–0083, the PostgreSQL test move, provider
retirement, and verification limits. Do not label this checkpoint production-ready.

## Security and generated files

Pending text files were checked for private-key headers, credential-bearing
PostgreSQL URLs and common provider-token formats. Matches were limited to
documented local disposable database credentials and synthetic example/test URLs.
No live credential match was identified by that limited pattern scan. This is
not a complete secret scan of Git history.

Local environment files, audit evidence, generated Mobile bundles, dependencies
and build output remain excluded through the existing ignore rules. The new
`/work/` rule excludes the identified local scratch files without deleting them.

## Focused verification

The canonical-install checks passed all five cases, including manifest integrity
and historical archive preservation. The initial repository check exposed an
obsolete assertion requiring retired certification commands in the PostgreSQL
workflow. Its contract now requires the actual baseline execution steps and the
explicit full-certification blocker. The J4 CI decision and check were reconciled
with the same scope. All ten repository-structure and J4 CI checks then passed.
The working-tree whitespace check passed. No broad application suite was rerun
for this housekeeping and certification-contract update.

## Return to the master directive

Continue Phase 11 and Phase 12 with the remaining certification and integration
gaps. Use focused checks for changed boundaries; avoid repeating full suites
without a new failure or material code change.

1. Reconcile retired-provider assumptions in the static certification catalogue
   and complete provider-independent database certification runners. A full green
   certification result is not currently established.
2. Resolve the independent Backend deployment target and station backend URL.
   The current Web deployment does not establish independent Backend delivery.
3. Verify signed-in behavior on the current Web release and checkout/reconciliation
   in an isolated environment. Production merchant transactions require deliberate
   owner participation and must not be created merely for test coverage.
4. Complete the independent final audit, reconcile the handover, and prepare the
   final commit review. GitHub push remains subject to explicit owner approval.

The three deferred Neon branches remain unchanged. External Supabase project
deletion and recovery-branch restoration remain separate operations. Existing
deployment, migration and credential-containment evidence is described in
`SYSTEM_AUDIT_HANDOVER.md` and `DATABASE_CREDENTIAL_CONTAINMENT.md`.
