# Feature: State fire rules layer (TN Fire Act on top of NBC)

## Purpose
In Tamil Nadu, a fire NOC must meet both NBC 2016 and the TN Fire Act / GOs. In other states (for example Karnataka), only NBC applies (Rajagopal, 2 Dec [11:11]). Today the engine knows only NBC.

## Architecture
- **Data model (additive migration 0003)**
  - `nbc_rules.state varchar(60) NULL`: NULL means a national NBC row; `'Tamil Nadu'` means a TN row. `edition` labels the source (for example "TN Fire Act"). Existing rows stay NULL, so they are unchanged.
  - `site_surveys.state varchar(60) NULL`: chosen in step 1 from a fixed list (`INDIAN_STATES`), default `HOME_STATE` = Tamil Nadu. Not copied from the customer (the site can be in another state than the customer's office). NULL (surveys before v4) is read as Tamil Nadu.
- **Engine (`lib/nbc.ts`)**
  - **Decision 2026-12-07 (user): show both, owner picks. No automatic "stricter wins" merge.**
  - `recommend` runs the existing engine (`recommendLayer`) once on NBC rows and, if the survey's state has active rows, once on those rows. The state result is attached as `rec.state = { name, label, rec, differs }`; `label` is the row's source name (edition).
  - `differs` = systems where both layers decide and disagree. Each adds an owner review check; confidence is clear only if both layers are clear and nothing differs.
  - `defaultDecision`: if one layer is undecided, the other's answer is used; if they differ, there is no default, so "Approve as recommended" is hidden and the owner must pick (`fullyDecided`).
  - State rows loaded but none for this occupancy group → info "No <label> rules loaded for <group>. NBC only."
  - Old snapshots have no `state` key and render as NBC only.
- **UI**
  - Survey form step 1: a State field.
  - Survey page: a second section for the state layer; differing systems flagged; owner-decision hints read "NBC: X · TN Fire Act: Y".
  - Print: state figures table, and Basis/Reference lines name both sources. Quotation notes add "As per <label>".
  - Rules page: one section per state and group. Rule form: "Applies in" (blank = NBC, all India) and "Source name"; a state rule must not keep an NBC source name.

## Impact map
| Touches | Risk |
|---|---|
| `db/schema.ts`, `drizzle/0003_*.sql`, `db/migrations.generated.ts` | Migration must be additive; existing Neon data must keep working |
| `lib/nbc.ts` (`matchRules`, `recommend`, types) | Regression in current Residential recommendations, which are covered by `tests/nbc.test.ts` |
| `site-surveys/actions.ts` | Approve/quote flow reads `result`; the snapshot shape grows (backward compatible) |
| `site-surveys/_components/{survey-form,rec-view,rule-form}.tsx`, `[id]/page.tsx`, `[id]/print/page.tsx`, `rules/page.tsx` | UI only |
| `db/seed-v3/nbc.ts` | Unchanged (state NULL). No TN rows are seeded: the real TN Fire Act table is a client input. A marked TEST FIXTURE row lives in `tests/nbc.test.ts` only |
| `content/help/screens/v3-nbc.ts`, `docs/REQUIREMENTS.md` | Help text and a new REQ-068 |

## Edge cases and failure modes
- New survey → state defaults to Tamil Nadu, shown so the user can change it.
- State typed differently ("TN", "tamilnadu") → the state is chosen from a fixed list of Indian states and UTs, not typed freely.
- Several TN rows match → same "more than one row" owner check as NBC today, scoped to the layer.
- NBC undecided (no row) but TN decides → the TN answer becomes the default; owner still reviews.
- Approved surveys keep their stored snapshot; the result is recomputed only when the survey is edited.
- Rule edits are restricted to the owner/admin role (unchanged RBAC).

## Acceptance criteria
1. AC1: A TN survey with an NBC row and a TN row shows both results; the TN section is labelled with the row's source name.
2. AC2: Where NBC and TN differ on a system, nothing is merged: no default, an owner check names the system, approve-as-is is refused until the owner picks.
3. AC3: A Karnataka survey ignores TN rows.
4. AC4: A TN survey with no TN rows loaded shows the info check and NBC results unchanged.
5. AC5: All existing `nbc.test.ts` cases pass unchanged.
6. AC6: An old snapshot without `state` renders on the survey page and print without error.
7. AC7: The migration applies on a fresh PGlite database and on a copy of the v3 schema.
