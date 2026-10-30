# Neon project inventory and R9 cleanup — 2026-10-30

## Production authority

The sole authoritative TINDIO business database is Neon project
`divine-sound-41148108`, branch `br-snowy-heart-b5nf6q3n`
(`r6-clean-canonical-20261002`), database `tindio_r6_recovery`.
The workspace `.neon` target and local database URL point there. The live
Vercel `tindiopos` production Data API URL resolves to this branch; its
preview override resolves to the staging branch in the same project.
Production and staging are isolated branches, not data sources to merge.

## Read-only inventory before cleanup

| Project | Purpose | Branches | Business-data finding |
| --- | --- | ---: | --- |
| `divine-sound-41148108` | Canonical production and staging | 4 | Canonical branch: 2 organizations and 1,114 sales |
| `noisy-violet-27747237` | Retained old source and rehearsals | 9 | Retained source: 2 organizations, 0 sales; other rehearsal branches had 0 organizations and sales or no business tables |
| `morning-silence-91604301` | R9 fresh-install certification | 2 | Certification branch had only 65 permission-catalog rows; `main` had no business tables |
| `billowing-night-36088699` | Active temporary TSO proofs | 3 | Synthetic proof organizations, devices, and sales only |

The retained old source's organization, store, register, employee, and product
IDs were all present in the canonical database. Every one of its 103 public
and private tables existed in the canonical database, and none had more rows
than its canonical counterpart. The recorded R8 migration
transferred 561 selected source rows with zero failures. These checks found
no business data requiring a merge; they do not replace a full row-by-row
reconciliation or a backup-retention decision.

## Authorized action and result

The user selected **Delete R9 only** after reviewing the exact project list.
The Neon `delete_project` call for `morning-silence-91604301` succeeded.
A fresh `list_projects` call confirmed these three projects remain:

- `divine-sound-41148108` — canonical production and staging
- `noisy-violet-27747237` — retained old source
- `billowing-night-36088699` — active temporary TSO proof

No data was merged. The canonical project, old source, TSO proof project,
Vercel configuration, and application database URLs were not changed.
Historical R9 certification evidence remains in the repository even though
its temporary Neon project was deleted.
