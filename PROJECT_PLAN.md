# Dungeon Crawler Carl Manager — Project Plan

Last updated: December 27, 2026

## Goal

Build a standalone application where users host games as GM or join games as
players, then manage campaign-specific crawlers and run sessions together.
Preserve MVC-style separation. The reusable Nx monorepo remains paused.

## Current requirements

- Authentication opens a primary lobby with Host a Game and Join a Game.
- Both branches offer New Game and Existing Game.
- Hosting creates a campaign and assigns the active account as its GM.
- Each game has a unique Game Code that the GM shares with players.
- Joining validates that code against a game accepting players, adds membership,
  and routes the player to creation for that campaign.
- Reopening a joined game loads its saved crawler without resetting it. If
  creation was interrupted, it resumes creation instead.
- An account may host multiple games and join other games. Roles are per game.
- Players see only their own detailed crawler sheet in a selected game; its GM
  sees everyone. The Party Roster shares only name, number, level and Health percentage.
- One crawler per account per campaign is the initial shared-storage limit.
- Players choose their initial Tutorial stats. Existing stats become GM-controlled
  after creation. Official Human crawlers use ten slots; Constitution determines
  the threshold per slot. Owners can spend level-up stat points only through
  the GM-authorized saferoom advancement workflow on Floor 3 or deeper.
- Owners and the GM can apply damage and healing. Stat edits preserve current
  health, clamp it to a lower maximum, and keep zero health at zero.
- Legacy browser saves are preserved; their import UI was removed in the current
  project. Shared game storage is the active workflow.

The Host / Join requirement replaces the previous single-campaign restriction,
manual GM bootstrap, and player account-ID entry flow. Multiple games are now
part of the active milestone, rather than deferred work.

## Status

| Area | Status |
| --- | --- |
| Standalone Next.js application and MVC organization | Complete |
| Crawler creation, health rules, browser save/load | Working and manually verified |
| Authentication | Signup, confirmation, sign-in, refresh, sign-out, and automated checks verified by the user |
| Campaign domain permissions | Installed and verified in the user's earlier build |
| Shared storage and owner-only visibility | Installed; user reports database setup and hosting work |
| Host / Join lobby and selected-game routing | Installed; checks passed and user reports it works |
| Level 1 Human Tutorial entry | User verified creation, persistence, health, visibility, and independent game instances |
| Saved account writeups | Three slots per account; user verified independence from game progress |
| GM game deletion | User verified deletion; subsequent deleted-game redirect fix reviewed from supplied commit |
| Inventory and equipment | User reports `npm run check` and all manual acceptance checks passed |
| Standard Mana Potions | User reports checks and manual acceptance passed |
| Campaign dashboard and sheet UI | User reports checks and manual acceptance passed |
| Inventory grid and inspector | User reports application checks and manual acceptance passed |
| Equipment bonuses, DR, and Hotlist | User reports application checks and manual acceptance passed |
| Sheet modals, inline editing, derived stats | User reports application checks/manual verification passed; stats Edit/Confirm keys fixed locally |
| Tracked effects and automatic updates | Implemented in 011–012; local/database/browser acceptance pending |
| Collapsible sheet and direct ability management | User reports application/manual verification passed |
| Typed defenses | Implemented in milestone 010; full local/database/browser acceptance pending |
| Learned abilities and advancement marks | Implemented in milestone 008; database execution and full local/browser acceptance pending |
| Effect templates and unified abilities | Implemented in milestone 013; user reports completion |
| Encounter tracker | Compact official Mob phases and optional PvP initiative implemented in 016; database and browser acceptance pending |
| GM-controlled level advancement | Complete; user confirmed migration 015, checks, and working in-app advancement on November 25, 2026 |
| Third Floor Race/Class selection | GM-pushed Floor 3 terminal in 021, reviewed/curated catalog, six personalized AI matches and preserved reconciliation; apply 021 and complete hosted acceptance |
| Modular System AI (Groq) | Implemented in 020 with strict schemas, legal drafts, suggestions and durable request limits; synthetic live provider test passed; hosted/browser acceptance pending |
| AI item drafts in Loot & Inventory Forge | Implemented with source-verified table choices, GM review/edit handoff and shared reward request limits; no new migration; hosted acceptance pending |
| AI encounter drafts | Catalog-backed Mob compositions and private GM briefings implemented; apply 052 after 051 and complete hosted acceptance |
| App-wide Light mode / Dark mode themes | Implemented November 26, 2026; persistent browser preference, synchronized windows, themed dialogs and full local checks |
| GM-pushed Class specialization menus | Implemented in 021 for Floors 6, 9 and 12 with private per-crawler choices and immutable history; GM-authored benefits are applied manually; hosted acceptance pending |
| HUD Phase 1: notifications, banners and floor timers | Complete; user confirmed migration 022 applied and tests check out on November 27, 2026 |
| Safe Room loot and Achievements Codex | Complete; user confirmed migration 023 applied and checks passed on November 27, 2026; later 024 bulk saferoom/UI changes preserved |
| Crawler Menus and Haptic Link | Phase 3 accepted; user confirmed chat works and requested Phase 4 on November 29, 2026; detailed multi-account checklist remains available |
| Exploration Radar | Phase 4 implemented in 026; per-floor abstract grid, GM fog/markers, filtered player reads and optional collapsible minimap; verification below; apply 026 after 025 and complete hosted acceptance |
| AI-assisted dungeon floors | Implemented in 027; GM guidance, bounded eight-room blueprint, connected local layout, preview/empty-map install and conservative Groq budgets; verification below; apply after 026 |
| Dual-scale maps, shared pins and GM co-pilot | Implemented in 028; existing HUD/themes, 330-ft grid, live centered minimap, server-filtered entities, pin ownership, staging/publish/Undo and bounded Edge AI; hosted installation/acceptance pending |
| Syndicate GM Console Phase 1 | Implemented December 3, 2026 in 029; fixed shell, shared Live/Prep and working floor, atomic timer steps/paused Reset and System Broadcast; hosted migration/acceptance pending |
| GM adventurer switching performance | Implemented December 7, 2026; immediate local selection, isolated private record reads, bounded memory cache/prefetch and deferred reference sections; no migration |
| Syndicate GM Console Phase 2 | Complete; user confirmed migration 031 applied and everything checks out on December 7, 2026 |
| Syndicate GM Console Phase 3 | Complete; user confirmed migration 032 applied and everything checks out |
| Syndicate GM Console Phase 4 | Complete; user confirmed migration 033 applied and everything checks out on December 13, 2026 |
| Combat Actions & Targeted Effects | Complete; user confirmed migration 035 applied and everything checks out on December 13, 2026; four bounded official actions with atomic costs/marks/health/effects and private history |
| Dying & Recovery | Complete; user confirmed migration 037 applied and everything checks out on December 13, 2026; Con Mod countdown, recovery, GM reconciliation/corrections and private history |
| Ongoing Damage & Condition Resolution | Complete; user confirmed migration 040 applied and everything checks out on December 14, 2026; reviewed Burned/Blood Trail, legacy reconciliation, free fatal-damage checks and atomic cleanup |
| Rest & Resource Recovery | Complete; user confirmed migration 043 applied and everything checks out on December 14, 2026; reviewed rests/mending, usage/effect reconciliation, overlap protection and private history |
| First Aid & Field Treatment | Complete; user confirmed migration 044 applied and everything checks out on December 14, 2026; standard First Aid ranks 1–4, reviewed bandaging, atomic treatment and owner-filtered history |
| Healing Consumables | Complete; user confirmed migration 047 applied and everything seems to check out on December 16, 2026; inventory/Hotlist use, automatic shared Healing/Mana cooldowns and condition-derived availability |
| Action Economy & Interrupts | Complete; user confirmed migration 048 applied and everything checks out on December 16, 2026; shared Actions, Interrupts, reconciliation and public party tokens |
| Expanded Weapon & Spell Support | Implemented in 049 (December 16, 2026); Club, Longsword, Rapier, Dirt Clod and Frost Scar at reviewed ranks; existing catalogs, Action budgets and receipts preserved; hosted migration/acceptance pending |
| Live combat, declarations & configurable GM traits | Implemented in 050 (December 17, 2026); automatic player combat, masked mobs, telegraphs/reactions, bidirectional damage and quick LIVE trait presets; hosted migration/acceptance pending |

The user confirmed the earlier authentication and lobby builds passed checks and
reported that the game/database flow worked after migrations were applied.
The official rulebooks and character sheet are now the rules reference.

The user confirmed Tutorial data persists, health tracking works, GM/player
visibility is correct, saved writeups create independent Level 1 game crawlers,
and deleting a game preserves account writeups. The deleted-game routing fix
from commit `2d10644703c7c1d8b170fc520e29f581e8568c31` returns missing/inaccessible
games to the lobby with a fixed notice; database errors remain separate.

The user reports the inventory milestone passed application checks and all
manual acceptance tests. Potion automation, the sheet/dashboard redesign, and
equipment/DR/Hotlist have since passed user-reported application/manual checks.
Effect templates and unified abilities are complete by user report. GM-controlled
level advancement is complete: on November 25, 2026, the user confirmed migration
015 and its checks passed and advancement works in the app. Encounter popup and
creature catalog work remains tracked separately in milestone 017. Third Floor
Race/Class selection began in milestone 018 and is expanded in 019–020 below;
hosted migration and GM/player browser acceptance remain pending.

The verified inventory foundation adds 46 domain/service cases,
per-game item quantities/notes, equipped locations and slot limits, explicit
consumable quantity use, and one-time potions for newly created spellcasters.
The new potion/UI update adds 32 further cases. Its source harness passes 334
cases with mocked boundary/view checks. Real application checks, migration 006,
and live SQL/browser acceptance remain pending. See `Docs/POTIONS_UI_SETUP.md`.

## Combat Actions & Targeted Effects (035, December 13, 2026)

The user approved this milestone after accepting Console Phase 4. The official
core PDF in `SourceFiles` was reviewed before implementation, including the actual
Dagger, Fire Fingers and Rootfoot pages. This first set connects the existing
tracker, learned abilities, Hotlist, Health/typed defenses and tracked effects.
The user confirmed migration 035 is applied and everything checks out on
December 13, 2026. This bounded milestone is complete by user report.

| Supported action | Automated scope | Core printed page |
| --- | --- | --- |
| Dagger | Ranks 1–4; melee 5 ft; Dexterity check, 1d4 + Strength Mod Piercing damage | 178 |
| Fire Fingers | Ranks 1–9; melee 5 ft; 3 Mana; Intelligence check/damage; extra d4 from Rank 5 | 205 |
| Tutorial Heal | Rank 1 passive; self only; 2 Mana, restore 2 Health slots, no advancement mark | 206 |
| Rootfoot | Ranks 1–4; 30 ft; official crawler targets up to Size 4; Held for 2 cleanup ticks; 5 Mana for GM-verified Favored Druid pricing, otherwise 6 | 202, 211 |

- [x] Add a deferred **Resolve a supported action** panel inside Combat &
  Initiative, available in Live and Prep. Load only the selected actor; read the
  target when previewing. Keep responsive roster selection, focused record cache,
  lazy retained center tabs and existing quick-control modals intact.
- [x] Require table-resolved rolls, range and GM review of gear, action availability,
  situational modifiers and special conditions. Preview costs, damage, marks and
  effects, then require a separate confirmation. No automatic dice roll or AI call.
- [x] Reuse the existing per-hit DR → resistance → vulnerability/immunity → slot
  conversion. Natural 20 doubles base dice only; Amazing success adds Floor
  damage separately. Cap automation before Dagger Rank 5 and Fire Fingers Rank 10
  introduce additional mechanics. Source references: pp. 79, 93–94, 175–178, 205.
- [x] Enforce official Mob phases and the existing optional PvP initiative group.
  Tutorial Heal also works during crawler-reaction. Prepared Spells require the
  Hotlist; attempted active checks mark normally even on misses. Rootfoot uses
  the existing Held/effect cleanup engine (pp. 81–86, 97, 169, 202, 211).
- [x] Apply Mana, marks, target Health, effects, action receipt and existing
  NPC-death loot staging in one locked/versioned transaction. Reject stale
  actor/target/encounter versions and modified previews. Same-request retries
  cannot spend twice; uncertain acknowledgements retain the frozen request.
- [x] Provide paginated GM history and an explicit player **Combat log** menu.
  Players receive summaries only for actions involving their own adventurers;
  calculations, NPC defenses and GM notes remain protected by GM-only RLS.
- [x] Add reviewed Rootfoot to the GM award catalog without changing the frozen
  Tutorial/018 catalogs or granting abilities to existing crawlers. NPC Health
  Bars reuse shared damage math with explicit GM-reviewed numeric defenses.
- [x] Verify clean local installation through 035 and all 31 SQL suites, including
  owner/GM permissions, Mob/PvP timing, Held expiry, misses, exact retries, stale
  targets and rollback when death-loot staging is full. Verify the 034 → 035
  upgrade leaves counts and complete-row hashes of all 36 existing public
  tables unchanged. No hosted database was modified.
- [x] Verify actual damage, self-healing and Rootfoot preview/confirmation/history
  in a browser using the new components and real RPCs against a disposable local
  database with a test authentication bridge. Inspect Light/Dark and narrow layout.
  This does not replace hosted authentication/Realtime multi-account acceptance.
- [x] Apply `202612130035_combat_actions.sql` and accept the milestone; user
  confirmed installation and everything checks out on December 13, 2026. The
  detailed GM/player checklist remains in `Docs/COMBAT_ACTIONS_SETUP.md`.

GM adjudication remains explicit for action counts, Advantage, escape/Intervene,
special failures, Favor awards, NPC status
conditions, higher-rank upgrades and modified/linked-effect abilities. Existing
Health/effect controls remain available for those cases. Rootfoot never assumes
Favored eligibility from a class name. Concurrent multiple-crawler (034) and
reward-generator work is preserved separately.
Dying timers and further damage to reconciled Dying targets are subsequently
implemented in 037 below.

Verification follow-up, December 13, 2026: the previous reward-test type error is
resolved. On inspection, `src/services/reward-ai-commands.spec.ts` already typed
the box fixture as `GeneratedReward['lootBox'][number]` instead of `as const`;
no further source edit was needed. The full, unmodified `npm run check` chain
passed: 1,506 tests passed, five opt-in provider tests skipped, lint (zero errors,
five existing warnings), application and Edge type checks, and the production
build. No temporary type-check exclusions were used. Unrelated changes and the
existing test correction were preserved.
Database verification covers migration 035; concurrent migration 036 is outside
this milestone. `git diff HEAD --check` passed, and hashes of the five initially
modified unrelated source/README files still match the starting worktree.
See `Docs/COMBAT_ACTIONS_SETUP.md` for installation, source decisions and acceptance.

## Dying & Recovery (037, December 13, 2026)

The user requested implementation after accepting Combat Actions & Targeted
Effects. The official core PDF in `SourceFiles` was reviewed first, including
visual inspection of printed pp. 94 and 97. No new AI call or dependency is added.
The user confirmed migration 037 is applied and everything checks out on
December 13, 2026. This milestone is complete by user report.

Rules decisions: p. 94's prose says Constitution, while p. 86 and the explicit
Dying table on p. 97 both specify **Constitution Modifier**. Use Con Mod from the
saved Enhanced Constitution when Health first drops to zero; later stat changes
do not reset that episode. One received Health slot ends Dying before death.
Each subsequent positive post-defense damage event removes one round, even
below a Health slot threshold; zero damage after DR/resistance/immunity does not.
This damage interpretation and special exceptions remain reviewable through an
explicit GM correction. The initial lethal hit starts the clock without also
subtracting a round for overflow damage.

- [x] Add nullable, versioned survival state without updating existing rows.
  Existing official zero-Health crawlers read **GM review required**, with no
  fabricated remaining time, death, Health change or effect reset.
- [x] Add **Manage Dying & Recovery** to the selected GM record and a deferred
  **Dying & Recovery** desk in Combat & Initiative. A GM reconciles known remaining
  rounds (up to current Con Mod) or explicitly records a prior death. Separate
  preview, confirmation and a private reason are required. Exceptional corrections
  can restore reviewed Health or adjust a countdown; ordinary healing cannot
  resurrect a recorded death.
- [x] Capture new Dying episodes through the shared Health lifecycle, including
  damage from existing controls and supported combat actions. Further damage is
  one tick per hit, not one tick per damage portion. Older Tutorial/loadout damage
  entry points follow the same lifecycle rather than bypassing the clock.
- [x] Advance reconciled encounter participants once when Mob cleanup completes
  or the final optional PvP initiative group wraps. Generic effect ticks do not
  tick survival. Round receipts and encounter versions prevent duplicates.
  Unknown legacy state is skipped; ending an encounter neither heals nor clears
  Dying. Outside encounters, the GM can confirm one elapsed round manually.
- [x] Reuse the existing Health modal for received healing and show countdown
  consequences in damage/combat previews. One or more restored slots clears
  Dying. Recognized active **The Taint** blocks ordinary healing (p. 97).
  Self-casting/Hotlist use at zero Health remains blocked by existing rules.
- [x] Show distinct review/Dying/dead status in GM roster cards, records and the
  owner HUD. Add owner-filtered survival transitions beside the existing Combat
  log. Raw receipts/private GM reasons remain GM-only through RLS; owners see only
  their own transitions. Status notifications go only to the owner and GM.
- [x] Preserve immediate roster selection, focused record caching and private
  roster invalidations. The new desk fetches one record only on explicit load;
  paginated histories share a bounded, active/visible-only reader. No per-selection
  game fetch, URL navigation or new bulk crawler-record read is introduced.
- [x] Pass the full `npm run check`: **1,537 tests passed, five opt-in provider
  tests skipped**, lint (zero errors, five existing warnings), application/Edge
  type checks and production build. Pass a fresh installation through 037 and
  **all 32 SQL suites**, including permissions, exact retries, stale target/Mana
  rollback, ordinary/legacy damage, recovery, terminal death and Mob/PvP timing.
- [x] Verify the saved-data 036 → 037 upgrade preserves counts and complete-row
  hashes of all **38 existing public tables** (excluding only the added nullable
  column). Existing zero Health stays unreconciled and the new log stays empty.
  Verify actual reconciliation, manual round steps, death and exceptional GM
  recovery in a browser using the actual components/RPCs with disposable local
  fixtures; inspect Light/Dark dialogs and a narrow view. Hosted auth/Realtime
  acceptance is separate. No hosted database or provider account was used.
- [x] Apply `202612130037_dying_recovery.sql` and accept the milestone; user
  confirmed installation and everything checks out on December 13, 2026. The
  detailed GM/player checklist remains in `Docs/DYING_RECOVERY_SETUP.md`.

In-world Action, movement, speech and HUD restrictions are surfaced for GM
adjudication; out-of-character record/chat tools are not globally locked. Special
gear (for example Bernie Boots, p. 217), bespoke survival abilities and revival
remain manual. Rest recovery is subsequently implemented in 043 below.
Reviewed Burned/Blood Trail resolution is subsequently
implemented in 040 below. Existing generic
Dying effect tags are not silently deleted or treated as a second countdown.
Unrelated reward-generator, multiple-crawler and concurrent console changes are
preserved.

## Ongoing Damage & Condition Resolution (040, December 13, 2026)

Implemented after the user accepted Dying & Recovery. Reviewed the official core
PDF in `SourceFiles` first, including visual inspection of printed pp. 86, 96 and
97. This bounded milestone connects tracked effects, typed defenses, Health and
the accepted survival lifecycle. The user confirmed migration 040 is applied and
everything checks out on December 14, 2026. This bounded milestone is complete
by user report. Implementation/testing used no hosted database or AI provider.

| Supported condition | Official damage and ending | Core printed page |
| --- | --- | --- |
| Burned | Non-stacking 1d10 + Floor Fire at round end; ends with combat or after five game minutes; Action plus a resolved Dexterity check can extinguish it | 96–97 |
| Blood Trail | Stackable 1d6 + Floor at round end; bandage or First Aid cures it | 96–97 |

Both bypass DR while retaining applicable typed defenses. Blood Trail has no
specified damage type, so this implementation treats it as untyped. Before a
Debuff would drop a living crawler to zero Health, require the free Constitution
Stat Check vs. **10 + Floor** (p. 96). Success ends that Debuff and avoids its
damage; blank check fields never assume failure. Natural 1/20 follow the existing
Stat Check rules. Each Blood Trail stack is a separate damage event and rescue.

- [x] Add a deferred **Ongoing conditions & reviewed cleanup** desk inside Combat
  & Initiative. Load one selected target for management, or a compact current
  participant snapshot for cleanup, only on explicit request. Preserve instant
  roster selection, focused record caching, retained tabs and existing modals;
  no selection-triggered navigation, inventory/catalog fetch or new polling loop.
- [x] Add/classify/cure through separate preview and confirmation with a private
  GM reason and eligibility review. Existing effects stay unreviewed until a GM
  enrolls them; names alone never execute damage. No backfill, retroactive damage
  or existing row rewrite. Definitions with bespoke stat/defense changes or
  numeric durations stay manual until reviewed in the existing editor; saved
  benefits are never stripped. Definition edits require classification again.
- [x] Preview GM-entered dice, post-defense damage, Health, Dying, Mana clamping
  and duration expiry. Permit the most beneficial order under p. 86 by reordering
  individual hits, the single Dying tick and generic duration expiry. Resolve
  unsupported healing/Regeneration at the table first, then reload fresh state.
- [x] Apply the complete Mob-cleanup/final-PvP-group boundary in one locked,
  versioned transaction. Reuse the existing Health/survival/effect engines and
  private round receipts; prevent duplicate damage, duration or Dying ticks.
  Reject stale or modified previews with complete rollback. Uncertain client
  acknowledgements retain the exact frozen request for safe retry.
- [x] End reviewed Burned when combat ends, optionally in the round transaction;
  Blood Trail persists until cured. GM-confirmed five-minute expiry uses game
  time, never wall-clock guesses. Record resolved Dexterity, bandage, First Aid
  or explicit GM cures for the selected instance; source Actions, healing, marks,
  skill limits and consumable costs remain separately adjudicated. Removal of a
  participant with active enrolled Burned requires cure or manual classification.
- [x] Protect bindings, private reasons and receipts with GM-only RLS. Expose
  bounded owner-filtered history beside the Combat log and send targeted HUD
  results only to the owner/GM. Players cannot submit condition mutations or
  receive other owners' private condition records.
- [x] Pass the full `npm run check`: **1,578 tests passed, five opt-in provider
  tests skipped**, lint (zero errors, five existing warnings), application/Edge
  type checks and production build. Pass a fresh local install through 040 and
  **all 33 SQL suites**, including stacking, DR bypass, Fire immunity/resistance,
  fatal saves, Dying, PvP, expiry order, permissions, retries and stale rollback.
- [x] Verify saved-data upgrade preserves complete-row hashes and counts across
  **all 39 existing public tables**; new condition bindings/history remain empty.
  In a browser, use actual components and real RPCs with disposable local data
  and a fixed test-authentication bridge to verify reconciliation, Blood Trail
  creation, missing-save rejection, reviewed cleanup, combat-end Burned expiry
  and history. Inspect Light/Dark rendering; no browser errors were captured.
- [x] Verification follow-up, December 14, 2026: the six previously reported radar
  failures no longer reproduce. The current `dual-scale-map.tsx` already uses a
  plain named close handler instead of the `useCallback` that the test harness
  did not mock. All **10 radar tests pass**; no additional source/test edit was
  needed. The full, unmodified `npm run check` passes: **1,596 tests passed, five
  opt-in provider tests skipped**, lint (zero errors, five existing warnings),
  application and Edge type checks, and production build. The condition
  implementation and all other project files are unchanged by this follow-up;
  only this plan is updated. `git diff HEAD --check` passes.
- [x] Apply `202612130040_ongoing_conditions.sql` and accept the milestone; user
  confirmed installation and everything checks out on December 14, 2026. The
  detailed GM/player checklist remains in `Docs/ONGOING_CONDITIONS_SETUP.md`.

Scope: official crawler participants, including GM-owned crawlers. NPC conditions,
other Debuffs, out-of-combat damage timing, condition-specific immunities and
bespoke resistance rules remain GM-adjudicated. A cure affects one selected Blood
Trail instance; the GM verifies resource use and how many instances a treatment
covers. No new dependency, environment setting, AI call or automatic die roll.
Unrelated README, crawler-removal and concurrent dungeon/map work is preserved.

## Rest & Resource Recovery (043, December 14, 2026)

Implemented after the user accepted migration 040. Reviewed the official core
PDF in `SourceFiles` first, including visual inspection of printed pp. 94–96 and
192. Ordinary official crawlers, including GM-owned crawlers, use the existing
Health/Mana/effect engines. No dependency, AI request or environment change.
The user confirmed migration 043 is applied and everything checks out on
December 14, 2026. This bounded milestone is complete by user report.

| Recovery | Source-supported result | Core printed page |
| --- | --- | --- |
| Short Rest | Two saferoom hours; +5 Health slots and half maximum Mana, rounded down, capped at full | 94 |
| Long Rest | Eight saferoom hours; full Health/Mana; all reviewed Fatigued instances end | 94, 97 |
| Full day's rest | 30 saferoom hours; full Health/Mana and reviewed long-term major injury recovery | 94, 96 |
| Mending | Each complete unstressed hour outside combat restores 1 Health slot and 5 Mana; no rest-limit resets | 95 |

- [x] Add a deferred **Rest & Resource Recovery** desk inside Combat & Initiative.
  Select and explicitly load one compact crawler snapshot. Preserve immediate
  roster selection, record caching, existing modals and retained tabs; no new
  selection-triggered navigation, catalog/inventory response or background read.
- [x] Require a reviewed game-time anchor before recovery. Reconciliation grants
  nothing retroactively. Resolve explicit, non-overlapping game-minute intervals
  once; never infer offline elapsed time or modify the real-world floor timer.
  Require the existing current-floor saferoom status for rests and GM review of
  uninterrupted time/stress, eligibility and special source exceptions.
- [x] Register/reconcile rest-limited usage without guessing past uses. Missing
  First Aid pairs and unregistered sources stay Unknown. First Aid is one tracked
  treatment per healer/patient pair until the **patient** completes a Short/Long
  Rest (p. 192). Record a table-resolved use separately; no skill check, healing,
  Action, advancement mark or item is invented. Other reviewed limits use explicit
  source, allowance and Short/Long or Long Rest reset definitions.
- [x] Reconcile active effect timing, including **Keep manual**, before recovery.
  Preserve definitions/benefits and require review again after edits. End reviewed
  minor injuries after a Short Rest; Fatigued, long-term minor injuries and major
  injuries after Long Rest; long-term major injuries after 30 hours. Treat the
  full-day rest as satisfying the shorter rest thresholds. No blanket cure,
  generic round tick, external-buff re-selection or reset of all learned abilities.
- [x] Block zero-Health/unreconciled/Dying/dead recovery and active encounter
  participants. Ordinary recovery never revives a crawler or skips a countdown.
  The Taint blocks Health recovery while Mana and reviewed resets remain eligible.
  Recalculate Mana caps after supported effect removal. Bespoke Race/Class/gear
  bonuses, per-day/per-floor limits and source-specific healing remain manual.
- [x] Preview exact Health/Mana, ended effects, usage resets and processed game
  time; separately confirm one atomic, version-checked transaction. Reuse the
  frozen request on uncertain acknowledgement. Reject modified/stale previews,
  changed saferoom/encounter context and reused time without partial application.
  Protect raw ledgers/reasons/receipts with GM-only RLS; expose owner-filtered
  history through the existing Combat log and targeted owner/GM HUD results.
- [x] Pass `npm run check`: **1,621 tests passed, five opt-in provider tests
  skipped**, lint (zero errors, five existing warnings), application/Edge type
  checks and production build. Pass a clean local install through 043 and all
  **34 SQL suites**, including 040 regressions, usage reconciliation, patient vs.
  healer reset, Taint, full-day injury recovery, stale rollback and exact retries.
- [x] Verify saved-data upgrade preserves complete-row hashes and counts across
  **all 41 existing public tables**; all four new rest tables remain empty. Verify
  actual reconciliation, First Aid usage, Short Rest preview/confirmation, saved
  resources/reset and history using actual components and RPCs in a browser with
  disposable local data and a fixed test-authentication bridge. Inspect Light and
  Dark rendering; no browser console errors captured. The local bridge did not
  verify hosted auth/Realtime; subsequent user acceptance is recorded below.
  Preserve unrelated files and the 040 implementation.
- [x] Apply `202612140043_rest_recovery.sql` and accept the milestone; user
  confirmed installation and everything checks out on December 14, 2026. The
  detailed GM/player checklist remains in `Docs/REST_RECOVERY_SETUP.md`.

## First Aid & Field Treatment (044, December 14, 2026)

Implemented after the user accepted Rest & Resource Recovery. Reviewed the
official core PDF in `SourceFiles` before coding, including visual inspection of
printed pp. 60–61, 97, 169, 192 and 216. No new dependency, AI call or environment
setting is required. Migration 043's existing usage remains authoritative.
The user confirmed migration 044 is applied and everything checks out on
December 14, 2026. This bounded milestone is complete by user report.

| Supported treatment | Automated consequences | Core printed page |
| --- | --- | --- |
| Standard learned First Aid, ranks 1–4 | Intelligence Unopposed check; 1/2/3 Health slots for standard/Amazing/critical success, capped at full; one healer/patient use per attempt; eligible advancement mark even on failure | 59–61, 169, 192 |
| Bandage a reviewed Blood Trail | One reviewed consumable and one Action; end one selected active enrolled Blood Trail instance; no Health, Mana, First Aid usage or Skill mark | 86, 97, 216 |

Natural 1 always fails; natural 20 is the highest single success degree. A total
30 or more above Difficulty is still Amazing, not additional healing tiers.
First Aid's default Unopposed Difficulty is 10 + twice the actor's recorded Floor;
the GM can enter a reviewed Difficulty and table-resolved total. Source upgrades
begin at rank 5, so higher ranks and injury treatments remain manual in this set.

- [x] Add a deferred **First Aid & Field Treatment** desk under Combat &
  Initiative. Select actor and patient, then explicitly load one compact pair.
  No query on opening the desk or changing selections, no full catalog/party
  record response, and no change to optimistic roster selection or record caching.
- [x] Reuse saved 043 healer/patient usage. Missing, Unknown, spent or incompatible
  limits cannot pass First Aid validation. Record one resolved treatment even on
  failure, preserving the accepted patient-rest reset. Do not migrate, refill,
  auto-register or infer historical usage; existing GM reconciliation remains
  available in Rest & Resource Recovery.
- [x] Preview Health/survival, usage, marks, bandage quantity, selected cure and
  Action cost, then separately confirm. Reuse the public rest, learned-ability,
  Health, inventory and condition commands inside one locked/versioned
  transaction. Preserve existing marks and cap healing without Mana spending.
  Receipt replay cannot repeat costs, healing or cures. Stale/modified previews
  reject the entire transaction; uncertain acknowledgements keep the exact request.
- [x] Require explicit GM bandage review, storing a definition fingerprint apart
  from the item. Classification changes no quantity or benefits; names do not
  enable automation. Only plain manual consumables without equipment bonuses are
  eligible. Definition edits require review again; quantity/location changes do
  not. A depleted stack disappears through the existing inventory engine.
- [x] Successful First Aid may end one selected enrolled Blood Trail; failure
  cures none. Bandaging also ends only one selected instance. Cures reuse 040's
  review/definition checks and audit path. Other stacks, injuries and unsupported
  conditions remain unchanged. The Taint blocks healing but not a separate cure.
- [x] Allow self-treatment by living actors and received First Aid for reconciled
  Dying patients; one healed slot ends Dying through 037's existing lifecycle.
  Zero-Health actors, unreconciled patients and recorded deaths are rejected.
  In combat, require both participants and the normal Mob crawler-action phase
  or current PvP initiative group; bandages must be in the actor's Hotlist.
  Interrupt healing, physical reach, remaining Actions and special sources stay
  GM-adjudicated. No action counter or random roll is invented.
- [x] Protect raw bandage bindings, receipts and reasons with GM-only RLS. Owners
  get only their participant projection in the existing Combat log: patients
  receive their Health/condition results; healers receive their item/mark results.
  Another player's private vitals or inventory never appear in that projection.
  Send targeted owner/GM HUD events and preserve existing focused invalidations.
- [x] Pass full `npm run check`: **1,651 tests passed, five opt-in provider tests
  skipped**, lint (zero errors, five existing warnings), application/Edge type
  checks and production build. Pass a clean install through 044 and **all 35 SQL
  suites**, including existing 040/043 regressions, Unknown/spent usage, degrees,
  failure marks, received healing/Dying, Taint, Mob/PvP timing, item readiness,
  stale previews and forced downstream-cure rollback after earlier costs/writes.
- [x] Verify the saved-data 043 → 044 upgrade preserves counts and complete-row
  hashes of **all 45 existing public tables**, including spent First Aid and
  Unknown custom usage. New bindings/history stay empty. In a browser with actual
  components and RPCs against disposable local data and fixed test authentication,
  verify First Aid preview/commit, saved usage/marks/healing, one-stack cures,
  bandage review without consumption, bandage use without healing, and filtered
  history. Inspect Light/Dark rendering; no console errors captured. Concurrent
  Health/sheet UI edits are preserved separately.
- [x] Apply `202612140044_field_treatment.sql` and accept the milestone; user
  confirmed installation and everything checks out on December 14, 2026. The
  detailed GM/player checklist remains in `Docs/FIELD_TREATMENT_SETUP.md`.

## Healing Consumables (045-047, updated December 16, 2026)

Complete by user report: migration 047 is applied and everything seems to check
out, confirmed December 16, 2026. Implementation-time checks and the user's
acceptance are recorded separately; the detailed acceptance guide remains available.
045 added the GM desk; 046 connects the same workflow to the existing inventory
item effect, **Use Item**, Hotlist and GM reward fields. The accepted 044 First
Aid/bandages remain intact. A native `healing-five` effect identifies a standard
potion; it does not replace inventory or manufacture supplies. Owners may preview
and confirm their own self-use; GM identification and administration to another
adventurer remain GM-only. Both entry points use the same atomic rules, timing,
versioned preview, safe-retry receipts and private history. 047 removes potion
timing/consciousness attestations and derives eligibility from current state,
with one automatic combat cooldown shared by Healing and Mana Potions.

Official rules reviewed in `SourceFiles/carl_rpg_core_rulebook_digital_hi-res_081226.pdf`
(printed pages; PDF index is two pages later): p. 99 defines single-use potions,
conscious/unimpaired Hotlist use, an Action to drink or pour into a nearby party
member, Healing Interrupts, a free moment outside combat, and no more than one
potion every other combat round. Faster consumption causes 15-second Potion
Sickness / Poison, which remains a manual ruling here. Pp. 117 and 216 specify
**five Health slots** for a standard Healing Potion. The Healing Interrupt timing
is before Mob damage in the crawler-reaction phase. Existing survival/Taint rules
continue to apply. Good, Gold Standard, pet and bespoke potions are not automated.

- [x] Add pure typed previews and a compact explicit actor/recipient read. A
  conscious positive-Health actor may use their own potion or administer it to a
  nearby adventurer. Preview heals five slots capped at ten, spends one unit,
  and shows a real Dying episode ending. Refuse full Health, The Taint, recorded
  death and unreconciled zero Health without spending inventory. Deliberate waste
  and exceptional rulings stay manual.
- [x] Require GM review of existing plain consumables, independently of
  their names. Definition fingerprints exclude quantity/location; edited notes,
  kind, effect or bonuses need review again. Reject linked self-effect items and
  prevent dual bandage/potion classification through either workflow. Removing
  classification changes no quantities, benefits, Health, effects or usage.
  Migration 045 backfills nothing and adds no supplies or rest eligibility.
- [x] In combat require Hotlist readiness, both encounter participants and normal
  Mob crawler-action, pre-damage crawler-reaction Healing Interrupt, or the actor's
  current optional PvP initiative group. Show one Action; require GM verification
  of remaining Actions and physical reach. Derive actor availability automatically.
  Outside their combat,
  require a free moment. Out-of-turn PvP Interrupts remain manual.
- [x] In 047, replace timing checkboxes with a recipient/encounter round ledger
  shared by Healing Potions and both inventory/Hotlist Mana use. A potion in
  round 1 blocks either type in rounds 1 and 2 and permits round 3. Outside that
  adventurer's active combat, skip cooldown enforcement and record no round use.
  Preserve known active-encounter Healing receipts when installing the ledger;
  legacy Mana consumption had no history, so round tracking begins at installation.
  Manual/custom potion uses without an identified supported effect remain manual.
- [x] Derive potion availability from Health/survival and active tracked conditions
  (Core pp. 94, 97, 99; Unconscious examples pp. 417, 501). Dying/dead/unknown zero
  Health, Unconscious/asleep, Paralyzed, Enraged and unresolved Shocked block the
  actor's potion Action. Ignore inactive/expired effects. Stunned, Held, fatigue,
  injuries, low positive Health and low Mana do not invent unconsciousness or a
  blanket potion prohibition. The book provides no separate impairment score.
  Shocked ends after forfeiting its Action through the existing condition controls;
  source-specific waking and duration rules remain with their tracked effect.
- [x] Remove consciousness and timing checkboxes in the GM desk, inventory and
  Hotlist. Healing self-use loads current state and immediately previews; a single
  confirm button applies it, without another attestation checkbox. Preserve a
  pending/uncertain decision against background record replacement. Mana's normal
  Action timing, Hotlist readiness, impairment and cooldown are enforced server-side.
  The GM still identifies standard potions and adjudicates untracked physical reach
  and available Actions; ordinary timing no longer needs player certification.
- [x] Commit inventory and Health together under campaign/encounter/ordered
  crawler locks, recompute the exact versioned preview and store a safe-retry
  receipt. Simulated downstream healing failure rolls back item spending. Reusing
  an unchanged confirmed request cannot heal/spend twice; changed or stale
  requests fail. Preserve final-unit cleanup through the existing crawler
  inventory validation and Hotlist triggers. Retry uncertain acknowledgements without recreating the request.
- [x] Keep raw bindings, full receipts and private reasons GM-only under RLS.
  Owners can load only their own self-use pair and get their own history projection: actor inventory, recipient
  Health/survival, or both for self-use. Target private HUD notifications and
  existing invalidations; no party-wide private payload. Defer the desk and its
  reads, load only an explicitly requested pair, and preserve record caching,
  optimistic roster selection and stable game-level state.
- [x] Add `healing-five` to inventory item validation, GM Add Item / identified
  effect controls, shared GM loot fields and reward displays. The player inventory
  **Use Item** and prepared Hotlist slot mount one shared potion control with no
  eager reads. Do not use generic Consume for native Healing Potions; direct
  legacy consumption is rejected instead of silently spending without healing.
- [x] Identify GM-added/rewarded native potions and refresh review when the GM
  explicitly re-identifies an edited definition. Owners cannot grant new native
  Healing Potions or classify them; GM-authored reward claims preserve their
  existing reviewed authority. Other-owner/cross-patient snapshots and writes,
  private notes and full receipts remain inaccessible to players.
- [x] Migration 046 promotes only unchanged, explicitly reviewed 045 definitions
  to the native effect and updates their matching fingerprints. No name matching,
  grants, quantity reset or re-review of stale definitions. A saved-data upgrade
  checks all **49 existing public tables**: only the intended crawler effect/
  version and binding metadata change; all 47 unrelated tables are identical.
  Item IDs, quantities, order, notes, bonuses, Hotlist references, Health, usage,
  rest state and earlier receipts are preserved. The earlier 044 to 045 test also
  preserved all 47 then-existing public tables without backfill.
- [x] `npm run check` passes **1,708 tests**, with five opt-in tests skipped,
  zero lint errors/five pre-existing warnings, application/Edge type checks and
  production build. Fresh installation through 047 and all **38 SQL suites** pass,
  including real owner self-use, review permissions, native reward claim, repeat
  protection, full Health, edited-definition refusal, combat timing and final-unit
  Hotlist cleanup. Shared-round tests cover Mana-to-Healing and Healing-to-Mana
  blocking, unrestricted out-of-combat use, condition-specific prohibitions and
  rollback if the cooldown write fails. Update the old linked-manual-item fixture to test an actual
  manual tonic, since an identified native potion correctly rejects linking.
- [x] Initial 045 browser checks with actual components/RPCs and disposable data
  verified non-consuming classification, quantity 2 to 1 / Health 4 to 9, private history
  and Light/Dark rendering. These historical checks do not claim verification of
  the new 046 inventory UI. The browser access host was unavailable for the 046
  attempt; component/view tests passed. The user subsequently reported migration
  047 installed and everything checking out; this does not imply that every
  individual multi-account/reconnect scenario was independently observed by the agent.
- [x] Verify the 046-to-047 saved-data upgrade preserves complete-row counts and
  hashes in **all 49 existing public tables**. The new ledger backfills the known
  current-encounter Healing round only. No inventory, Health, condition, usage,
  classification or earlier receipt is rewritten. Preserve prior 046 work and
  unrelated changes; do not modify already prepared 045/046 migrations.
- [x] Apply `202612160047_potion_cooldowns_and_availability.sql` and accept the
  milestone; user confirmed installation and everything seems to check out on
  December 16, 2026. The inventory/Hotlist, multi-account and reconnect checklist
  remains in `Docs/HEALING_CONSUMABLES_SETUP.md`.

## Action Economy & Interrupts (048, December 16, 2026)

Complete; user confirmed migration 048 is installed and everything checks out
on December 16, 2026.
The official Core Rulebook under `SourceFiles` was reviewed before implementation:
pp. 63-64 establish two Actions and public tokens, pp. 80-82 establish shared
Interrupt costs and cleanup resets, p. 94 preserves unspent Actions during Dying,
and p. 97 defines Shocked/Paralyzed/Enraged. Potion, First Aid and bandage costs
retain their verified source rules. No new rolls or impairment score are invented.

- [x] Add a per-encounter/crawler round budget, Evade declaration and version, with
  GM-only raw state/receipt tables under RLS. Public party projections contain
  only names, remaining counts and Evade declarations; private actor data and
  commands remain owner/GM-only. History is owner-filtered and excludes GM notes.
- [x] Seed existing active participants as Unknown without rewriting crawlers,
  usage, inventory, potion cooldowns or earlier receipts. GM preview/confirmation
  reconciles verified remaining Actions and Evade status. New encounters begin
  with two; late arrivals stay Unknown. Removing/re-adding does not refill them.
- [x] Reset participating budgets after actual cleanup/new-round advancement and
  clear Evade once. Phase changes/PvP next-group changes do not refill the pool.
  Preserve the stored remainder at zero Health; received healing enables the
  remaining Actions without granting more. Inactive/outside-combat participants
  have no combat-budget debit; applicable actor-condition restrictions still apply.
- [x] Integrate one-Action costs with supported combat actions, Healing/Mana Potions,
  First Aid attempts, bandages, legacy spell casts and Hotlist Use/Ready. Reuse the
  installed resource/effect commands with private nested-call accounting: a Hotlist
  Heal or bandage treatment charges once. Replays, stale commands and failed
  transactions cannot double debit or partially apply resources. Preserve existing
  permission/conflict checks before checking the new budget.
- [x] Add basic one-Action Evade declarations in Mob reaction, covering separate
  table-resolved Checks against incoming Attacks that round. Add Shocked forfeiture
  that spends one available Action and ends Shocked atomically. Unconscious,
  Paralyzed, zero Health and Enraged restrictions are enforced. Record other
  resolved Attack/Move/Retrieve/Other Actions manually; a free Step is not another Move.
- [x] Keep source-specific free Evades, bonus Actions, broader Interrupts and
  out-of-turn PvP reactions as GM rulings/future supported workflows. Hotlist
  reference assignment, equipment bookkeeping and direct Health/Mana corrections
  do not guess a physical Action. Do not manually record an automatic cost twice.
- [x] Add a compact Actions pane to Combat & Initiative and player sheets near the
  Hotlist. Reuse private-desk reads, edit guards, retry-safe reviewed decisions and
  bounded history. Pause inactive/hidden reads. The GM records pane does not mount
  this reader; preserve optimistic selection, cached records and stable game state.
- [x] `npm run check` passes 1,734 tests (five opt-in checks skipped), lint with
  zero errors/five existing warnings, type checks and production build. Fresh
  installation through 048 and all 39 SQL suites pass. Independent combat-test
  scenarios now start new rounds while retaining their resource/rollback checks.
- [x] Verify 047 -> 048 preserves complete-row hashes/counts in all 50 existing
  public tables. New active counters are Unknown and history empty; historical
  potion receipt replay leaves data/counters unchanged. Prior migrations and
  unrelated changes are preserved. Browser access was unavailable during the local
  attempt; the user subsequently confirmed installation and acceptance.
- [x] Apply `202612160048_action_economy.sql` after 047 and accept the milestone;
  user confirmed installation and everything checks out on December 16, 2026.
  The detailed checklist remains in `Docs/ACTION_ECONOMY_SETUP.md`.

## Expanded Weapon & Spell Support (049, December 16, 2026)

Implemented locally; hosted migration and GM/player acceptance remain pending.
Reviewed the official Core Rulebook PDF directly, including rendered pages, before
implementation: printed p. 178 for weapons and pp. 204-205 for the added Spells.
This is the first bounded expansion, rather than full catalog execution.

| Added action | Supported ranks | Damage / range | Upgrade boundary |
| --- | --- | --- | --- |
| Club | 1-9 | 1d6 + Strength Mod Bludgeoning; melee | Rank 5 adds 1d6; Rank 10 Woozy deferred |
| Longsword | 1-14 | 1d8 + Strength Mod Slashing; melee | Ranks 5 and 10 each add 1d8; Rank 15 Evade buff deferred |
| Rapier | 1-9 | 1d6 + Dexterity Mod Piercing; melee | Rank 5 adds 1d6; Rank 10 Evade buff deferred |
| Dirt Clod | 1-9 | 1d2 + Intelligence Mod Bludgeoning; 100 feet; 1 Mana | Rank 5 adds 2d2; Rank 10 Woozy deferred |
| Frost Scar | 1-4 | 1d4 + Intelligence Mod Ice; melee; 2 Mana | Rank 5 healing restriction and subsequent conditions deferred |

- [x] Add a typed, data-driven combat registry for existing and new supported
  actions, with SQL/browser parity coverage. Use the entry's die size, rank
  upgrades, damage Stat, damage type and range throughout preview, UI and commit.
  Keep Critical base-dice doubling and Amazing Floor damage in existing rules.
- [x] Reuse catalog awards and learned records as saved. No abilities are awarded,
  ranks reduced, Hotlists rewritten or custom definitions normalized by migration.
  Existing standard definitions at supported ranks become eligible automatically;
  the GM awards missing abilities explicitly and prepares Spells in the Hotlist.
- [x] Extend the accepted combat dispatcher with migration 049 after 048. Retain
  GM-only resolution, version checks, exact receipt retries, atomic Mana/marks/
  typed damage, Dying transitions, staged NPC loot and the outer shared Action
  transaction. Classify new attack Spells on existing cast/Hotlist paths correctly
  under Enraged, without double charging nested Actions.
- [x] Refuse higher-rank secondary upgrades in this resolver before spending
  anything. Preserve table resolution and existing resource-only cast/Hotlist
  workflows; using those does not automatically damage a target. Do not use both
  workflows for the same attempt. Equipment access, situational prerequisites,
  line of sight, Advantage, special failures and Favor remain GM-reviewed.
- [x] Update only the existing Combat & Initiative action pane and pure helpers;
  add no record readers, subscriptions, global navigation or roster mounts.
  Retain cached adventurer switching and the established preview/confirmation UI.
- [x] `npm run check`: 1,761 tests passed, five opt-in tests skipped; lint has zero
  errors/five existing warnings; type checks and production build pass. Fresh
  installation through 049 and all 40 SQL regression suites pass. Tests cover
  rank/dice boundaries, range, Rapier's damage Stat, typed immunity on commit,
  Mana/marks, preview purity, exact retries, private history and nested Action costs.
- [x] A saved-data 048 -> 049 upgrade preserves complete-row hashes/counts in all
  52 public tables, including Action counters and history. Replaying five stored
  combat receipts changes no rows. Earlier migrations and unrelated work remain
  intact. Interactive browser/multi-account acceptance has not been run locally.
- [ ] Apply `202612160049_expanded_weapons_spells.sql` after 048, then complete
  `Docs/EXPANDED_WEAPONS_SPELLS_SETUP.md`, including saved abilities, higher-rank
  boundaries, new damage types, NPC loot staging and independent account checks.

Next proposed milestone after acceptance: **Injuries & Advanced Treatment**.
Further weapon/spell batches can add reviewed secondary effects, Armor-Piercing
Dagger ranks and ranged weapon ammunition/cooldowns on the same foundations.

## Live combat, declarations & configurable GM traits (050, December 17, 2026)

The user approved the audited integration plan and required traits to support
more than melee-hit logic with easy application during LIVE gameplay. Implemented
locally; hosted migration and GM/player acceptance remain pending.

- [x] Extend existing encounter/GM settings, rather than create a second encounter
  engine. Add reviewed numeric mob DR, slot threshold, typed defenses, incoming
  traits and a separately authored public description. Existing profiles remain
  unreviewed; no text DR, slot value, traits or public stat excerpts are guessed.
- [x] Add an automatically displayed player combat pane above the retained sheet,
  showing live owned-crawler vitals, current phase/PvP group, public mob names/descriptions and qualitative
  damage tiers. SQL builds an explicit public projection; no mob Health numbers,
  percentages, DR, bonuses, catalog IDs, traits, private notes or raw stat blocks
  enter player responses. Missing Health remains Unknown, not healthy or defeated.
- [x] Add owned-crawler Action/reaction declarations with target, learned attack
  ability/Spell and short note. Lock intent, not resource expenditure. Server-side
  ownership/participation/phase/window checks prevent late or cross-game commands.
  The first unanswered addressed reaction is selected automatically. Pass is free;
  GM-confirmed Evade uses existing once-per-round declarations and Action costs.
- [x] Add GM telegraphs for one or more crawler targets. Publishing opens the shared
  crawler-reaction phase; declarations appear alongside each telegraph. Settle
  reactions, close the window and resolve each target independently, including
  Miss/Negated. Phase/round changes close stale windows and prevent stale spends.
- [x] Reuse the existing damage-entry/breakdown components and pure typed calculator
  across Health and combat. Extract the accepted SQL sheet math into a private
  shared per-hit helper used by ordinary sheet/Dying damage and the new previews.
  Preserve per-type DR, Armor Piercing, resistance/vulnerability/immunity, per-hit
  slot rounding, Dying/recovery, and transactional staged loot on NPC death.
- [x] Add source-linked, previewed, GM-confirmed damage in both directions. Outgoing
  declared attempts spend one Action and eligible learned Mana/marks once, including
  misses. Incoming damage spends no crawler Action. Explicit overrides require a
  private reason. Exact receipts, locked versions and downstream failure rollback
  protect Health/resources. Link a matching existing supported-combat receipt
  instead of charging or applying an already-resolved attempt again.
- [x] Add reusable incoming trait presets: segment cap with margin bypass, DR bonus,
  and post-defense damage scaling, each scoped to any/melee/ranged/Spell hits.
  Save named presets through ordinary fields; apply/remove directly on live mob
  cards without Prep mode or JSON. Show rule values and calculation notes. The
  default cap bypasses strictly above margin 10 as requested; it is an explicit GM
  rule, not an automatically inferred official Goblin trait.
- [x] Apply attached profiles/traits in the earlier supported-action NPC resolver
  as well, so that changing entry points cannot bypass a cap. Preserve existing
  resource-only cast/Hotlist workflows and earlier 035/048/049 receipts. Linked
  self-effect Spells and unsupported secondary effects retain their existing
  workflows; the raw-damage form does not invent Check, dice or Favor outcomes.
- [x] Reuse per-user private Realtime with narrow combat invalidations, reconnect/
  visibility resync and bounded polling. Live phases/vitals update independently of dirty
  drafts. Declaration-only invalidations do not reload the broad GM workspace. No extra game navigation, subscriptions or GM record-pane reads are added.
  Hidden GM combat tabs pause reads; frozen review versions and retained uncertain
  commands survive refreshes safely. Successful retries complete their original
  form cleanup, including when the encounter has since ended.
- [x] `npm run check`: 1,793 tests pass, five opt-in tests skipped; lint has zero
  errors/five existing warnings; type checks and production build pass. A fresh
  installation through 050 and all 41 SQL suites pass. Coverage includes public
  projection/RLS, member-only invalidations, owned declarations, Evade, per-target
  resolution, cap boundaries, general traits, typed damage, stale/retry decisions,
  nested costs, forced-debit rollback and linking supported-action receipts.
- [x] A saved-data 049 -> 050 upgrade preserves existing fields/counts across all
  52 public tables; only the two intended GM settings columns are added. Five
  historical combat receipts replay without changing rows or Action counters.
  New decision/preset tables start empty and profiles remain unreviewed. Prior
  migrations, disclosure layout corrections and unrelated changes are preserved.
- [ ] Apply `202612170050_live_combat.sql` after 049 and complete
  `Docs/LIVE_COMBAT_SETUP.md`, including hosted multi-account Realtime, Network
  payload inspection, targeting, live trait application and both themes/screens.
  Interactive browser verification was attempted; the browser host is unavailable.

## Proposed development sequence after 044

This is a recommended sequence, not an implementation approval or a promise of
fixed migration numbers. Review official rules before each rules milestone and
keep the initial supported set small. Continue preserving saved data, GM rulings,
private projections and fast adventurer switching throughout.

| Order | Milestone | Intended result |
| --- | --- | --- |
| 1 — complete | Healing Consumables | User accepted 047; standard potion review, inventory/Hotlist use, atomic quantity/Health updates, automatic cooldowns and saved stacks preserved |
| 2 - complete | Action Economy & Interrupts | User accepted 048; shared Action/Interrupt budgets, official round resets and existing encounter reconciliation |
| 3 - implemented; acceptance pending | Expanded Weapon & Spell Support | 049 adds Club, Longsword, Rapier, Dirt Clod and Frost Scar at reviewed ranks, reusing Action costs, damage, marks and saved catalogs |
| 4 | Injuries & Advanced Treatment | Extend reviewed injury management and higher-rank First Aid with verified treatment times/cures and existing rest interactions; preserve legacy injuries without retroactive escalation |
| 5 | Session Reliability & Recovery | Strengthen multi-account Realtime, reconnect/retry behaviour, responsive layouts and performance; review existing export/recovery tools and add tested campaign backup/recovery where needed |

The order prioritizes a common consumable workflow, then shared Action timing
before adding broader combat automation. Advanced treatment builds on those
foundations. A dedicated reliability milestone exercises the combined session
loop; ordinary checks and regression coverage continue during every milestone.

## Syndicate GM Console Phase 4 (033, December 8, 2026)

The user accepted migration 032 and Phase 3, then requested Center Stage Tabs.
The implementation extends the current console, encounter tracker, map services,
inventory/gear commands and reviewed dispatcher. No package, environment setting,
new AI prompt or automatic Popularity formula is introduced.

- [x] Add accessible keyboard-operated Floor Map, Combat & Initiative, Loot &
  Inventory Forge and Views & Sponsors tabs alongside Adventurer records and GM
  tools. Default to records; mount heavy tabs on first use and retain visited
  panes/drafts. Preserve the separate encounter launcher and existing GM tools.
- [x] Preserve local roster selection, native `?crawler=` History, record cache,
  hover/focus prefetch, skeletons and existing Health/Mana/Favor controls. Selecting
  a different adventurer returns to records after the edit guard permits it.
  Memoized heavy desks receive stable save callbacks and no selected-crawler
  dependency. Workspace reads stay inactive until a workspace tab is opened and
  pause when records/tools are active. No selection-triggered game navigation.
- [x] Embed the existing shared map with party/entity movement, hidden entities,
  pins, staged AI patches and Undo. Add bounded 1×1, 3×3 and 5×5 reveal/hide brushes
  with clipped bounds, one transaction and one Undo step. Store separate private
  GM trap/note annotations, capped at 200 per game, rather than putting private
  text into a shared entity note. Player map projections contain no private notes.
- [x] Reuse the encounter view, official Mob phases, optional PvP initiative,
  creature catalog and HP editing. Add explicitly GM-authored Mobs/Bosses/Hunters
  with Health Bar slots and DR references. Existing player Health dialogs retain
  damage types, Armor Piercing and DR math. DR references do not invent a second
  damage calculator. Load the catalog picker on expansion.
- [x] Arm a reviewed reward for an adversary while alive, freezing its recipients.
  The first positive-HP→zero transition stages one private draft, including writes
  from the separate encounter window. It never sends a reward automatically.
  Revive/death and request retries cannot duplicate staging. A full queue rolls
  back the whole HP write; reviewed Send/claim stays in the existing dispatcher.
- [x] Add a GM library capped at 200 reviewed item definitions, with text, rarity
  and cursed/sentient filters. Reuse item fields and validators from reward forms.
  Assign immediately to a reviewed official inventory through existing inventory
  and gear-bonus commands, or append to a version-checked pending box. Preserve
  item notes/bonuses; library labels stay GM references and grant no abilities.
- [x] Track per-adventurer Viewers, Followers, Favorites and private sponsor notes,
  capped at 100 records. Missing counts remain Unknown; focused +/− controls
  change verified counts by one. Counts never calculate the official Popularity
  stat or grant sponsorship rewards (Core Rulebook, Popularity discussion p. 279).
- [x] Protect new tables/RPCs with GM checks, RLS and denied direct writes. Use
  private payload-free invalidations and bounded polling, stale-version checks,
  retry receipts and locally cleared form guards. Share the private-read controller
  with the accepted dispatcher; retain errors after failed writes, clear private
  snapshots on denied reads and ignore reads older than a write. Keep server-owned
  actions and player-facing services authoritative.
- [x] Preserve pre-existing README, encounter-launcher, campaign styling, GM-tools
  and Race/Class layout changes. Capture the starting diff in an ignored local
  verification file; do not stage, commit or reset unrelated files.
- [x] Verify all 30 current SQL suites against a release clone, including private
  reads/writes, bonus-preserving assignment, retries, stale review, queue-capacity
  rollback, brush Undo and once-only loot staging. An existing-data 032→033 clone
  preserves identical row counts/data fingerprints in all 32 existing public tables.
- [x] User confirmed migration 033 applied and everything checks out on December
  13, 2026. Phase 4 is complete by user report; the detailed desktop/mobile and
  multi-account acceptance checklist remains available. Implementation-time
  automated checks and user-reported acceptance are recorded separately.

`npm run check` passed 1,461 tests (four opt-in checks skipped), lint with no errors
(one existing roster-quick-controls warning), app/Edge type checks and the production
build. Clean installation through 033 and all 30 SQL suites passed using a new
disposable database. The expanded `scripts/check-database.ps1` checks the legacy
018→020 fixture at its own upgrade boundary, before later columns are introduced.
An additional historical `potion_permissions.sql` fixture fails at line 101 with
“Mana is already full” on both the unchanged 032 baseline and 033; this is outside
the current regression set and was not rewritten. No hosted data, secrets or
provider quota were used. See `Docs/GM_CONSOLE_SETUP.md` for setup/acceptance.

## Syndicate GM Console Phase 3 (032, December 7, 2026)

The user confirmed migration 031 and Phase 2 acceptance, then requested presets,
dispatcher, staging and comms/log. The implementation extends the existing HUD,
Safe Room reward service, reviewed map patches and Haptic Link; it adds no new
Groq calls, dependency or alternate reward/inventory system.

- [x] Add one-click text-only Quick Snark buttons and up to 20 saved, per-game
  GM presets. Notifications never grant achievements, boxes, Favor or saferoom
  access. Prep exposes preset/composer editing; reviewed deliveries stay available
  in Live. Existing System Broadcast remains accessible.
- [x] Dispatch notifications to one adventurer or current game members, and
  achievements/linked boxes to one adventurer or a frozen list of current official
  party recipients. Reuse the existing reward/item form and validated tier list,
  sealed-box, vote-lock, historical-reward and single Earth-incentive rules.
- [x] Persist pending drafts in GM-only RLS tables. Stage without publication,
  preview recipients/contents, edit with version checks, discard or explicitly
  review and Send. Stable delivery IDs and transactional row/advisory locks make
  retries safe; party deliveries roll back entirely if any recipient fails.
  Reward items still enter inventory only through the existing claim workflow.
- [x] Merge existing pending AI map patches into the queue without duplicating
  staging storage. Preview terrain/entities, movement, reveal and explored-tile
  permissions. Edit descriptions, tile/entity copy and reminders; publish/discard
  through the existing map service and Undo. Geometry/regeneration remains in
  the existing floor-map tools. Stale patches cannot be silently rebased.
- [x] Add private dispatch-only invalidations and bounded snapshots: 50 pending /
  recent dispatch rows, 20 presets and 30 newest map drafts. Keep older maps
  accessible in their floor tools. Private staging does not refresh every record.
- [x] Embed the existing party/whisper Haptic Link in Comms, preserving drafts,
  history, retry IDs and action-line controls. Hidden Comms does not mark messages
  read. GM whispers retain sender/recipient privacy; no access to other players'
  private conversations is added. The player floating chat remains unchanged.
- [x] Reuse HUD history/read receipts in Log with category/text filters per page
  and existing older-page navigation. Keep visited drawer panels mounted, protect
  dirty/frozen queue editors from incoming reads, and reset approval checkboxes
  when the reviewed version changes. Block working-floor changes during drafts.
- [x] Preserve the optimistic roster/cache and concurrent GM-tools/Race-Class
  layout changes. Keep the shell fixed while focusing long forms; desktop and
  390px drawer checks passed with synthetic transport. A roster selection DOM
  commit measured 7.5ms in that local preview; this is not a hosted paint benchmark.
- [x] Pass all 29 isolated SQL suites. Verify private reads/writes, stale versions,
  retry-safe notifications/rewards, failed-party rollback, sealed contents and
  existing map publishing. A disposable existing-data 031→032 clone retained
  identical row counts/data fingerprints in all 30 existing public tables.
- [x] User confirmed migration 032 applied and everything checks out, then
  requested Phase 4. The detailed multi-account checklist remains available.

`npm run check` passed: 1,442 tests passed and four skipped, lint with no errors
(one existing warning in `roster-quick-controls.tsx`), application/Edge type checks
and the production build. `git diff --check` passed. No hosted writes,
environment secrets, provider quota or automatic reward grants were used. See
`Docs/GM_CONSOLE_SETUP.md` for installation and acceptance. Phase 4 now integrates
Map, Combat, Loot Forge and Views/Sponsors; combat loot uses this reward contract.

## Syndicate GM Console Phase 2 (031, December 7, 2026)

The user accepted the adventurer-switching performance work and requested the
live roster and quick controls. Implementation keeps the existing record cache,
native History navigation, fixed shell, player HUD and version-checked rules.

- [x] Separate each card's selection link from its quick controls. Show Adventurer
  Number, ten-segment HP, Mana/current maximum, Favor and active effect chips.
  No separate Constitution entry or duplicate resource calculator is added.
- [x] Open the existing Health Damage/Healing and Favor modals for any adventurer
  without changing selection. Reuse double-click/Enter/blur/Escape Mana editing.
  Load one target record through the existing cache and freeze its opening
  version so incoming updates cannot overwrite an edit. Effects open the existing
  read-only summary on demand; full effect authoring remains in the record.
- [x] Add a compact GM-only snapshot, structurally shared/memoized cards and
  scoped record invalidation. Vital writes reuse `executeSheetCommand` and the
  existing database write port through an authenticated GM endpoint. They do not
  run a game-wide Server Action/revalidation. Other authoring/player paths retain
  their existing actions and refresh behavior.
- [x] Add private `roster` invalidations for GM vital/effect updates. Preserve
  normal owner updates, structural/game invalidations and recovery polling.
  Invalidate only changed record versions; retain other cached adventurers.
- [x] Show Online / Reconnecting / Offline / Not connected yet from authenticated
  server-owned heartbeats. Store only one last-seen timestamp per game/account;
  accept no supplied identity. Send every 25 seconds, throttle duplicate tabs to
  15 seconds, become stale at 45 seconds and offline at 90 seconds. Browser sleep
  or connectivity loss may take up to that timeout to appear. Existing data is
  never backfilled with an invented online status.
- [x] Protect the roster/presence table and snapshot using RLS and verified GM
  checks. Players can heartbeat only their current memberships, cannot read the
  GM feed/presence rows, and receive no GM effect/record data through Realtime.
- [x] Keep selection feedback urgent with an optimistic roster highlight and
  transition the record render. Retain edit/dialog guards, modified links and
  Back/Forward. Local instrumented DOM commits were 3.6–6.2ms with 14 synthetic
  adventurers and 800ms record reads; these are not hosted paint benchmarks.
- [x] Browser-check desktop and 390px panel controls, Live/Prep availability,
  existing Health tabs, healing, Mana save, Favor use, effect details and themes.
  Synthetic transport was used; hosted auth/Realtime is a separate acceptance step.
- [x] Verify migration 031 and all 27 previous SQL regression suites (28 total).
  Upgrade a disposable existing-data 029 clone through 030/031 and verify all 29
  previous public tables retain identical row counts and data fingerprints.
  Verify vital invalidations go only to the GM's private roster listener while
  owners and structural changes retain existing game updates.
- [x] User confirmed migration 031 applied and everything checks out, and
  requested Phase 3 on December 7, 2026.

`npm run check` passed 1,428 tests (four opt-in provider checks skipped), lint,
app/Edge type checks and the production build. `git diff --check` passed.
All 28 isolated SQL suites and the existing-data upgrade verification passed.
No existing
crawler, advancement, inventory, selection, map, timer or encounter data is
rewritten. Unrelated changes, including the concurrent `.gitignore` edits, are
preserved. Phase 3 presets, dispatcher, reviewed staging and comms/log are now
implemented in 032 and accepted by the user after installation.
See `Docs/GM_CONSOLE_SETUP.md` for installation and the acceptance checklist.

## GM adventurer switching performance (December 7, 2026)

Diagnosis was reported before edits. Roster links used blocking Next navigation
with prefetch disabled; the active highlight came from the completed server
response. A populated GM page made eleven Supabase queries/RPCs after auth,
largely in sequence, including every full crawler, membership, templates,
advancement history, saferoom access, encounter, host settings, profiles, console
and HUD. Vitals, inventory and learned abilities already occupied the same crawler
row, so these were not separate per-stat query waterfalls. Closed sheet sections
still mounted their tables/forms and the GM ability catalog. Individual hosted
query timings were not measured; these are verified code paths, not an attribution
of the reported 3–5 seconds to one database call.

- [x] Select locally and update `?crawler=` through native History without an RSC
  navigation. Preserve normal modified-click links, deep links and Back/Forward.
- [x] Keep game-level console/HUD/roster/server content mounted. A focused,
  authenticated GM-only GET checks the campaign owner and uses existing RLS;
  after that check, only the chosen crawler, its history and saferoom access are
  read concurrently. Responses are private/no-store and include Server-Timing.
- [x] Reuse existing restoration/validation, Health/Mana/Favor controls, writes,
  version checks and realtime invalidation. Parallelize independent workspace
  queries and host/profile reads; ordinary mutation/player callers stay compatible.
- [x] Add an account/game-scoped eight-record memory LRU with 30-second freshness,
  bounded hover/focus prefetch, deduplicated requests, abort/late-response guards,
  retry and stale-while-refresh display. No new dependency or persistent storage.
- [x] Keep skeleton/errors inside the record pane. Mount the reference sheet after
  vitals, inventory near the viewport, and heavy closed sections/catalog on first
  expansion. Protect pending edits/dialogs from switching and background responses.
  Reconcile selection when a real game refresh adds/removes roster entries.
- [x] Exercise cache invalidation, eviction, races, access revocation, request
  bounds, focused-query scoping/concurrency and endpoint authorization in tests.
- [x] Browser-check actual components with 14 synthetic adventurers and a 1,000ms
  HTTP delay: isolated loading, cached return, focus-prefetch, rapid clicks,
  Back/Forward, existing Health dialog, deferred catalog and retained dirty drafts.
  Four instrumented selection DOM commits were 24.7–31.2ms; cached/prefetched
  vitals were present in that commit. These local development observations are
  not a hosted network/paint benchmark. Background-tab frame timers are throttled.
- [x] User confirmed that everything checks out and approved moving on to
  Phase 2. The detailed authenticated multi-client checklist remains available.

No database migration, hosted writes, environment changes or Groq calls are
needed. Unrelated encounter/migration 030 and README edits are preserved.
`npm run check` passed 1,408 tests (four opt-in provider checks skipped), lint,
app/Edge type checks and the production build. `git diff --check` passed. See
`Docs/GM_CONSOLE_SETUP.md` for the cache contract and acceptance steps. The four
GM Console phases remain scoped as previously planned.

## Syndicate GM Console Phase 1 (029, December 3, 2026)

The user approved the four-phase integration plan and requested Phase 1 only.
The HTML mockup supplies interaction/layout references; its demo calculations,
items, floor names and local state are not imported as game rules.

- [x] GM-only fixed desktop shell with independent roster, record and System
  panel scrolling; persistent top bar; narrow-screen panel switching; both themes.
- [x] Persist per-game Live/Prep mode and working floor with GM-only RLS,
  verified actions, stale-version rejection, private live invalidation and recovery.
  Working-floor selection never changes adventurer floors or benefits.
- [x] Live locks record/authoring controls while existing session Health/Mana/Favor,
  timers, broadcasts, encounter launcher and map movement/fog remain available.
  Prep reveals the existing authoring tools. Drafts stay mounted across mode changes.
- [x] Reuse existing timer storage, server deadlines, HUD reads and controls.
  Add atomic ±5m steps and Reset to the last configured duration, paused. Preserve
  old timers exactly and require an explicit duration before enabling their Reset.
- [x] Reuse System Broadcast with current-member delivery, including accounts
  awaiting adventurer creation. Preserve targeted/private event and chat privacy.
- [x] Keep existing Map, Crawler Menus, Safe Room/Loot, chat, sheet and account
  tools accessible. Use Adventurer Number and Favor in live UI/validation messages.
  Storage identifiers, official catalog text and historical records are preserved.
- [x] Verify final 029 migration with 27 isolated SQL suites and an existing-data
  028→029 upgrade clone, preserving all previous rows, versions and deadlines.
- [x] Browser-check actual components with synthetic storage: fixed desktop
  regions, both themes, 390px panel navigation, Live/Prep, retained drafts,
  existing Health modal, floor isolation, timer controls, broadcasts and GM windows.
- [ ] Apply 029 after 028 and complete real GM/player auth/Realtime acceptance.
- [x] Phase 2: live roster, segmented clickable vitals and effect chips implemented
  in 031; local verification and hosted acceptance tracked above.
- [x] Phase 3: presets, dispatcher, reviewed staging queue and embedded comms/log
  implemented in 032; local verification and hosted acceptance tracked above.
- [x] Phase 4: integrated Map, Combat, Loot Forge and Views/Sponsors complete;
  user confirmed migration 033 and acceptance on December 13, 2026.

Application verification: `npm run check` passed 1,384 tests (four opt-in provider
checks skipped), lint, app and Edge type checks, and production build. The final
27-suite database run and 028→029 upgrade clone passed. No hosted data,
environment secrets or Groq quota were used. No new dependencies were installed.
See `Docs/GM_CONSOLE_SETUP.md` for installation, behavior and acceptance steps.

## Dual-scale Map & Minimap / GM co-pilot (028, November 29, 2026)

The user confirmed extending existing campaign/radar tables. The supplied HTML
mockup is an interaction reference: implementation retains the existing HUD,
character sheet, Light/Dark modes, dialogs and verified per-game roles. This
supersedes the original 026 palette/minimap and 027 generator screen. The 027
bounded blueprint endpoint remains compatible; its allowance ledger also serves
the Edge co-pilot.

- [x] Extend floor metadata and normalized cells with a 330-ft grid, default
  16×16 configurable 8–32 per axis, party coordinates and reveal radius.
- [x] Always-accessible centered 9×9 minimap, compass/pips, nearby-pin toggle,
  responsive collapse, full map and editing-aware M shortcut.
- [x] GM movement/step pad, auto-reveal, fog/terrain tools, live entities/stealth
  and bounded Undo that excludes shared pins.
- [x] Shared explored-tile pins with server author/time, shared clearing,
  owner/GM editing/deletion, idempotent creation and version checks.
- [x] RLS and snapshots withhold hidden terrain/entities, distant mobs and GM
  staging. Reuse private Realtime invalidation plus focus/online/poll recovery;
  protect optimistic writes from older reads and cross-floor save responses.
- [x] Add JWT/GM-verified `ai-map-copilot` Edge Function, compact authoritative
  local context, strict schemas, fixed bounds and reviewed stage/publish/discard.
  Generated terrain stays hidden; explored replacement requires explicit GM
  permission. Tile/entity/destination previews are GM-only. AI cannot write pins.
- [x] Parse exact 330-ft movement and simple hidden-mob commands without Groq.
  Other prompts use one capped call, no retries, cached drafts and the shared
  027 cooldown/day limits. Missing keys and 429s retain manual editing/prompts.
- [x] Preserve old floor sizes, versions, coordinates, fog and notes; relocate
  legacy Mob/NPC markers into filtered entities and archive original markers.
  Preserve advancement/selection/reward/chat records and all unrelated changes.
- [ ] Apply missing 026 → 027 → 028 migrations to the configured hosted project.
- [ ] Set separate Edge secrets, deploy the function and run real GM/player
  Realtime/reconnect and configured Groq acceptance.

Verification: 26 isolated database suites passed, including map privacy/bounds,
pin ownership/idempotency, pin-independent Undo, staging/explored protection and
all prior selection/resource/reward/HUD/chat regressions. The 027→028 upgrade
check preserves every existing project row/version except the documented marker
relocation, retaining original marker rows privately. New tests exercise Edge
JWT/GM rejection, bounded requests, zero-call commands, strict validation,
cooldowns/cache, optimistic rollback and stale/cross-floor responses. Browser
checks using actual components/hooks with synthetic storage/provider responses
covered desktop and 390px layouts, both themes, movement, hidden player data,
staging/approval, shared pins across windows and M access. A duplicate editor key
found during pin entry was fixed and covered by a regression case. `npm run check`
passed 1,368 tests (four opt-in provider cases skipped), lint, app and Edge
TypeScript checks, and production build. Undo also refuses to strand shared pins
outside restored map dimensions; the final 26-suite run and upgrade clone passed.
No hosted writes or live
Groq requests were made. See `Docs/DUAL_SCALE_MAP_SETUP.md`.

## AI-assisted dungeon floors (027, November 29, 2026)

Historical 027 screen/workflow; the active UI is replaced by 028 above.

- Added **Map → Generate floor · System AI · GM** with optional short guidance and
  8×8/12×12 preview. Groq describes eight rooms; local typed code places distinct
  anchors and joins them with orthogonal zones. The entry, exit and at least one
  Safe Room are validated. No crawler story, inventory, catalog or sourcebook PDF
  is transmitted. The response contains no automated stats, loot or rule grants.
- Added a generic Room marker and visible GM-only mapped-zone dots for hidden
  connectors. Players continue to receive identical unknown placeholders for
  all hidden cells, including generated room/connector metadata.
- Generation makes no map changes. A separate explicit Apply installs the whole
  connected layout atomically, with every cell hidden, only on a nonexistent or
  empty version-matched floor map. Existing prepared/revealed cells cannot be
  replaced. Stale/invalid/disconnected installs fail without partial rows. Title
  and overview are retained in the entry marker's note; other notes remain editable.
- Reused Groq SDK/strict Zod schemas with a one-attempt purpose policy, 1,600 output
  tokens and a UTF-8 byte-based prompt/schema allowance including framing headroom.
  The full estimated request must fit a 6,000-token reservation. Existing AI
  purposes retain their original repair policy. There is no automatic retry,
  background generation, model fallback or higher-tier fallback.
- Added durable shared reservations: one new floor request/minute across games,
  20 per rolling 24 hours, a 24-hour identical-draft cache, persisted provider
  cooldowns and coordinated quiet time with crawler AI. Pending requests block
  competing floor work for up to five minutes before lease recovery. Budget
  accounting charges at least 6,000 per floor attempt, including failures, and at
  least 5,000 per crawler AI attempt or its actual usage when greater. Once floor
  generation is active that day, both paths enforce a conservative 160,000-token
  rolling-day envelope. Cache hits create no new reservation/provider request.
- The safeguards target the configured default strict model's published free
  profile, not a guarantee about all Groq organization usage. Other applications,
  deployments, account-specific/model limits or provider accounting can still
  cause 429 responses; the UI honors Retry-After, keeps guidance/earlier preview
  and leaves manual maps available. GROQ_FLOOR_MODEL optionally overrides GROQ_MODEL.
- Migration 027 preserves every existing row/version, map cell, crawler benefit,
  reward and private chat/read state. It adds empty AI history, checked budgets
  and atomic installation. The API key stays server-side and .env.local is untouched.

Verification: application checks passed 1,348 tests (four opt-in provider cases
skipped), lint, typecheck and production build. All 22 isolated SQL suites passed,
including AI budgets/privacy, connected hidden installation and previous map,
selection, resource, reward, HUD and chat regressions. Final budget checks and
upgrade verification preserved all earlier rows and prepared maps. Browser preview with
synthetic AI/storage verified guidance, 429 cooldown, twelve-column preview,
separate installation, player fog, existing-map protection and both themes/390px
layout. No live Groq calls or real campaign writes were made. Apply 027 after 026;
see `Docs/EXPLORATION_RADAR_SETUP.md` for setup and acceptance.

## Exploration Radar Phase 4 (026, November 29, 2026)

The user confirmed chat works after the compatibility fix and approved moving
to Phase 4. The existing sheet, HUD, Safe Room, GM selection controls and Haptic
Link remain in place.

- Enabled **Map** in the HUD. Each floor has an optional 8×8 or 12×12 abstract
  room/corridor/intersection grid, initially absent. The GM explicitly creates it;
  every cell starts hidden. Expanding 8×8 to 12×12 preserves all existing cells,
  visibility and notes. Shrinking/resetting is intentionally unavailable.
- GM Reveal / hide is one click per cell. The marker palette supports Safe Room,
  Stairwell, Mob/Boss, NPC and Party, with an optional public label/note. A marker
  can be prepared under fog without revealing it. Removing a marker keeps cell
  visibility. Keyboard arrows navigate cells; explicit selection brings the
  marker editor/details into view without moving focus during ordinary live reads.
- Players have read-only access to revealed cells and marker details. Hidden
  records, types, labels and notes are filtered in both SQL snapshots and direct
  table RLS, including after a revealed cell is hidden again. The GM can inspect
  prepared hidden markers. Current membership and selected-game boundaries apply.
- Added optional Pin minimap, a minimized bottom-left pill and compact thumbnail
  opposite Haptic Link. Open radar provides the full interactive view. Pinning is
  local to the current floor/page; closed, unpinned maps do not poll. Reads reuse
  private payload-free invalidation and visible-page recovery without page refresh.
- Every write checks current GM role and the opening map version. Concurrent/stale
  edits fail without overwriting newer work; failed marker drafts remain in place.
  Controls stay locked until a fresh read replaces the just-saved version. Marker
  edits keep their opening version through background refreshes.
- Map markers grant no saferoom access, advancement, loot, movement, combat state
  or automatic Floor Status briefing entries. Existing briefings remain explicit
  published references. This is an abstract table aid; no tactical ranges, tokens,
  movement tracking, automated discovery or AI generation were introduced.
- Migration 026 creates empty map/cell tables and checked functions only. An
  isolated 025→026 upgrade preserved every existing public project row, including
  crawler/profile JSON and versions, reconciliation/benefits, rewards/receipts,
  timers, notification reads, Party messages, private whispers and chat reads.

Verification: `npm run check` passed **1,328 tests** (four opt-in provider cases
skipped), lint, typecheck and production build. All twenty isolated SQL suites
passed, including two new exploration suites and all eighteen previous regressions.
The upgrade fixture passed. Browser preview with real components and synthetic
storage verified creation/expansion, hidden marker preparation, reveal/player
details, stale-save rejection with draft preservation, explicit-selection focus,
keyboard navigation, minimap/chat placement and both themes at desktop/390px sizes.
The final 12-column phone map has no horizontal overflow, and no browser errors
were recorded. Hosted migration and authenticated GM/player acceptance remain
pending. Apply 026 after 025; see `Docs/EXPLORATION_RADAR_SETUP.md`.

## Haptic Link browser compatibility fix (November 29, 2026)

The player chat send path called `crypto.randomUUID()` directly, which is not
available in some browser contexts, including HTTP sessions over a local network.
Replaced direct calls in chat, GM broadcasts, discovered-room creation and Safe
Room awards with the already-installed `uuid` v4 generator. It uses secure random
bytes when the native UUID API is unavailable, matching existing crawler creation.
Unchanged chat retries retain their request ID and drafts survive failed sends.
No database migration, new dependency or configuration change is required; the
user's pending `next.config.mjs` edit is preserved.

Regression checks exercise both Party and Whisper sends with `randomUUID` absent,
including valid v4 request IDs, draft preservation and the same ID on retry.
Verification: `npm run check` passed **1,305 tests** (four optional provider cases
skipped), lint, typecheck and production build. No database behavior changed.

## Crawler Menus and Haptic Link Phase 3 (025, November 27, 2026)

Phase 2 is complete by user confirmation: migration 023 is applied and checks
passed. The latest committed UI and 024 bulk saferoom behavior are preserved.

- Enabled the Crawler Menus drawer with Party Roster, Floor Status and Lore & Notes.
  An explicit membership-checked projection shares only active official crawlers'
  names, crawler numbers, levels and Health percentages; detailed crawler RLS is
  unchanged. Original story/starting gear notes moved out of the vertical sheet
  and remain available only for the already-authorized selected crawler.
- Added GM-published rules and up to 30 discovered saferoom references per floor,
  with stale-version checks. All briefing text is explicitly public to the game;
  discovery grants no saferoom access, stat points or rewards. Floor Status reuses
  the existing server timer and GM edit/pause/resume controls.
- Added a minimized Haptic Link dock, Party messages and GM/player or player/player
  whispers. Whispers belong to their sender and recipient only, with no GM
  inspection bypass. Contacts never expose emails or full crawler profiles.
  Departed members lose access; remaining participants retain their own whisper
  history, with the departed contact read-only.
- Added 40-message history pages, independent per-conversation read watermarks,
  unread badges and safe retries. Server cursors prevent a read acknowledgement
  from hiding later arrivals. Sends are limited to 30 per minute/account/game.
  Drafts survive minimizing, conversation changes, ordinary live updates and send
  failures within the current page. Reload/navigation clears unsent drafts.
- Reused existing private invalidation plus independent visible-page recovery
  polling, without replacing sheet forms or stealing focus. Chat stays mounted
  across selected crawler/floor changes within the same game/account. Both themes,
  mobile layout and existing guarded sheet refresh remain supported.
- Added a GM-controlled, default-off public action feed. Successful Spell casts
  and consumable uses, including Quick Slots, publish one canonical compact line;
  Platinum/Legendary/Celestial openings publish their name/tier without contents.
  Original actions still own resource effects; failed/stale attempts create no
  line and enabling the feed never replays old actions.
- Migration 025 adds only session tables/functions and action hooks. An isolated
  024→025 upgrade preserved every existing public project row, including complete
  crawler/profile JSON and versions, progression/reconciliation, rewards/receipts,
  saferoom access, timers, notifications and read states. New tables start empty.
  No Groq calls or new dependencies were added. Exploration Radar remains Phase 4.

Verification: `npm run check` passed **1,303 cases** (four opt-in provider cases
skipped), lint, typecheck and production build. All eighteen isolated SQL suites
passed, including the two new session suites, 024 saferoom checks and the fifteen
previous regression suites. The upgrade fixture passed. Browser preview with real
components and synthetic storage verified roster/story tabs, GM briefing saves,
player read-only floor/timer controls, Party/whisper drafts, minimize/switch/send
recovery, non-interrupting live messages, the opt-in feed control and both themes
at desktop/390px sizes. A phone scrollbar overflow was corrected and rechecked;
no browser errors were recorded. Hosted migration and authenticated GM/two-player
acceptance were pending at implementation. On November 29 the user confirmed chat
works and requested Phase 4. The full checklist remains in `Docs/CRAWLER_MENUS_CHAT_SETUP.md`.

## Safe Room Phase 2 (023, November 27, 2026)

Phase 1 is complete by user confirmation: migration 022 is applied and its tests
check out. The next approved phase adds the Safe Room terminal through the HUD,
keeping the existing character sheet and its single inventory as the main workspace.

- Added six named/color-coded box tiers, tier filters, Hide Claimed, a short
  reduced-motion-aware unsealing animation, individual Claim and atomic Claim All.
  The HUD badge counts the owner's unopened boxes (all visible game boxes for GM).
- Added a compact GM award form for achievements, boxes or a linked pair, with
  reviewed item quantities/equipment bonuses/potion effects, flavor/commentary,
  an optional existing source achievement and GM-released audience vote locks.
  Tier/category defaults survive repeat awards; completed submissions clear content.
- GM confirms saferoom access per crawler/current floor, independently of level-up
  point authorization. Opening and claiming both require access; floor changes
  revoke it, including leaving and returning to the same floor. Sealed contents
  are hidden by database policies and the checked snapshot, not just by the UI.
- Claims append stored entries to the existing inventory using permanent receipt
  IDs. Existing stacks are not merged or replayed. Retry, concurrent/stale request,
  consumed/deleted-item and capacity cases cannot duplicate loot. Full Claim All
  failures change nothing. Claiming never equips gear, refills resources or awards
  stats, ranks, levels or Favor; unsupported mechanics remain explicit GM rulings.
- Added searchable/paginated achievement history with Floor 1/2/3/4+ and Unread/
  With Box filters, per-account read state, watermark-safe Mark All Read and linked
  box/card jumps that also work outside the current queue filters. Real awards
  integrate with Phase 1 notifications; historical imports avoid a new gold banner.
- Added Record Past Reward without inventory changes. The existing 019 Earth
  incentive decision stays intact; a separate once-only fulfillment review blocks
  duplicate boxes and records previously fulfilled manual rewards. Skill Potion
  ranks remain GM-applied through the existing controls after checking old benefits.
- Added migration 023 and isolated privacy, query/capacity and upgrade fixtures.
  No old crawler/profile data or Phase 1 timers/logs are rewritten, no rewards are
  auto-imported and no AI calls or dependencies were added. Story/party/chat and
  Exploration Radar remain the approved later phases.

Verification: `npm run check` passes 1,271 cases (four opt-in provider cases skipped),
lint, typecheck and production build. Fifteen isolated SQL suites passed, including
all thirteen Phase 1 regressions and the two new Safe Room suites. An actual
022→023 upgrade preserved complete crawler/profile rows, versions, existing timers,
notifications and recipient read states. Browser preview used real components and
synthetic storage to verify access, reveal/claim, existing inventory integration,
player vote locks, GM linked awards, Codex search/read/deep links, both themes and
390px phone layout. The user subsequently confirmed 023 applied and checks passed
on November 27, 2026, and approved moving to Phase 3. Detailed multi-account
acceptance remains available in `Docs/SAFE_ROOM_SETUP.md`.

## HUD Phase 1 (022, November 27, 2026)

The approved HUD/Safe Room roadmap keeps the character sheet as the primary
workspace. Phase 1 adds a sticky, themed game HUD, private notifications and GM
floor timers. Loot/achievements follow in Phase 2; the roster/story drawer and
Haptic Link in Phase 3; abstract exploration maps in Phase 4. Future HUD buttons
are visibly unavailable until their corresponding phase is implemented.

- Wrapped the existing game view without replacing its sheet, encounter,
  inventory, advancement or pushed Race/Class/specialization controls.
- Added GM broadcasts to All Crawlers or one crawler, with System AI,
  Achievement, Floor Alert and Loot categories. All Crawlers means current crawler
  owners plus the GM; targeted alerts are visible only to that owner and the GM.
- Persisted a private, cursor-paginated alert history with account-specific read
  state, unread badges, individual acknowledgement and watermark-safe Mark All Read.
  Repeating a broadcast request does not duplicate it; GM broadcasts are limited
  to 20 per minute per game. Text is rendered as text, not HTML.
- Added short, dismissible live banners and gold Achievement announcements.
  Initial/reconnected history is restored silently. Alerts are notifications only;
  achievement records and reward grants are intentionally Phase 2 work.
- Added automatic private owner/GM alerts for changed positive saferoom stat-point
  authorizations, successfully resolved marked-Skill advancement attempts (including
  held ranks), and an official crawler crossing from at least 30% to below 30% Health.
  Repeated low-health saves or simply unmarking a Skill do not create alerts.
- Added per-floor timers (1–18), initially unset, with GM edit/start/pause/resume/
  clear and stale-version protection. Shared server deadlines survive navigation,
  refresh and disconnected clients. Expiry clamps at zero and leaves collapse to
  the GM; no crawler state is changed by a timer.
- Reused private 012 invalidation signals. The HUD has an independent read queue
  and 15-second recovery polling, so badges/banners can update without refreshing
  or replacing an unfinished sheet form. Modern browsers show nonmodal banners
  above sheet dialogs; fixed banners remain the fallback. Existing sheet refresh
  guards stay in place. No AI provider calls or dependencies were added.

Verification: 1,243 source tests passed (four optional provider tests skipped),
plus lint, typecheck and production build. Thirteen isolated SQL suites passed,
including HUD permissions, automatic events, pagination/rate limits, existing
inventory/effects/advancement/selection/encounter behavior and private helper ACLs.
An isolated 021→022 upgrade preserved complete crawler/profile rows and versions,
and created no unsolicited alerts or timers. Browser preview with real components
and synthetic storage verified GM broadcasts, unread/read controls, timer actions,
player read-only controls, draft preservation and both themes at desktop/mobile
sizes. The user subsequently confirmed migration 022 applied and tests check out
on November 27, 2026, and accepted moving to Phase 2.

Apply migration 022 after 021. See `Docs/HUD_NOTIFICATIONS_SETUP.md` for setup and
the GM/player acceptance checklist. Existing crawler data needs no reconciliation.

## GM-pushed milestone menus (021, November 26, 2026)

- Removed the permanent Race/Class section from the character sheet. GM preparation
  and push/withdraw controls live in the collapsed game-level selection desk.
- GM pushes private, persistent menus to ready crawlers on Floor 3, 6, 9 or 12.
  No automatic floor movement or unsolicited migration delivery occurs. Current
  edits are protected by existing private live-refresh guards; offline players
  receive pending menus when they return.
- Floor 3 pushes preserve curated 018/019 offers, or authorize the reviewed catalog
  when no curated offers exist. Atomic catalog confirmation uses the existing
  checked benefit engine, retains prerequisite/reward/GM-override rules, and cannot
  leave temporary offers behind after failure. Completed grants never repeat.
- Pushed player terminals automatically request three distinct Race and three
  distinct Class matches. Stats, trained Skills, backgrounds and complete trauma,
  regret and loose-ends fields inform matching. Missing facts stay unknown. The
  server validates compatible IDs and previews legal benefits before recommending;
  catalog context is compacted for Groq's free-tier request limits without dropping
  crawler story fields. Provider failures preserve manual selection.
- Later specialization menus contain one to three GM-authored names/benefit rulings.
  Choosing records immutable per-floor history and displays the latest specialization
  in the sheet identity. Apply these benefits with existing GM controls after review;
  no universal specialization budget/grants were found in the supplied books, so
  Race/Class grants, resources and point balances are never silently reapplied.
- Added migration 021, private per-crawler delivery state, owner/GM checked RPCs,
  stale-version guards, withdrawal/floor expiry and existing-data upgrade fixtures.

Verification: `npm run check` passed 1,218 tests, lint, typecheck and production
build (four opt-in live cases skipped). Twelve isolated SQL suites passed, and
an actual 020→021 upgrade preserved existing crawler fields/versions and writeups.
The three original live Groq synthetic cases passed; the separate
`npm run test:ai:selection` passed the new combined six-match schema. An initial
oversized full-catalog request was fixed by compacting catalog summaries; a later
provider rate limit was respected before retrying. Desktop/mobile browser preview
verified real components with synthetic data/AI and saving disabled. Apply 021 and
run authenticated GM/player acceptance before marking this milestone complete.
See `Docs/SELECTION_MENUS_SETUP.md` for workflow, rulings and acceptance checks.

## App-wide themes (November 26, 2026)

- Light mode is the default and follows the original main-app light/printed-sheet
  appearance. Dark mode extends the Floor 3 dark, cyan/amber appearance
  throughout the app. Race & Class now follows the same global choice.
- Added Appearance controls to the root layout, sheet dialogs and encounter
  dialog. Both choices are keyboard accessible and expose their selected state.
  Switching does not navigate, save crawler data or reset open forms/drafts.
- A validated `dcc-theme` cookie saves the preference for one year on this
  browser/site. The async root layout reads it before rendering to avoid a
  wrong-theme first paint. Preferences do not require a login or database change.
  Open tabs/encounter windows on the same origin synchronize via BroadcastChannel;
  unsupported browsers can still switch locally and restore on page load.
- Shared semantic CSS variables cover auth, lobby, creation, sheets, inventory,
  Hotlist, effect/ability controls, encounter dialogs/popups and Floor 3. Tailwind
  inventory/Hotlist colors use the same variables. Health indicators retain their
  meaningful red-to-green colors; printing uses a light palette in either theme.
- Reused existing components and server actions. No crawler records, progression
  grants, credentials, migrations or unrelated behavior are changed.

Verification: `npm run check` passed 1,191 tests (three opt-in live AI tests
skipped), lint, typecheck and production build. Theme preference tests cover
unknown/missing values, the two supported choices and HTTP/HTTPS cookie settings.
Browser checks verified live login/signup switching, refresh/navigation persistence,
cross-tab updates, and preserved inventory search/selection allocation drafts.
A local fixture rendered the real sheet, inventory, Hotlist, Floor 3 and encounter
components with synthetic data and all saving disabled; desktop/mobile appearance
checks do not constitute authenticated game-save acceptance.

## Completed milestone: GM-controlled level advancement (015)

Completed November 25, 2026, based on the user's confirmation that migration 015
and the checks passed and advancement works in the app. The earlier automated
verification results below remain the implementation's recorded evidence.

Rules reviewed directly from the supplied Core Rulebook (printed pp. 128, 135,
169–171) and Crawlers & Customization (pp. 42–44). Level awards and Skill/Spell
rank advancement are separate. The official level cap is 250; each level gained
after Level 1 earns three stat points. Tutorial points wait until Floor 3 or
deeper and a saferoom. Third Floor points can be allocated before race/class
prerequisite checks.

- [x] Add GM-only, version-checked level awards with source/reason and immediate
      level recording; leave pending points separate from current stats.
- [x] Require one-time GM reconciliation for every existing crawler, preserving
      current stats/resources and explicitly recording already applied points.
      Preserve legacy over-cap levels until an explicit reviewed correction.
- [x] Start new crawlers at Level 1 with zero spent points and no reconciliation.
- [x] Add fixed-point saferoom authorization, revocation and automatic closure
      when Floor changes. Additional awards never silently expand authorization.
- [x] Let owners or the GM atomically allocate authorized points to Unenhanced
      stats, derive Enhanced through gear/effects, and preserve current resources.
- [x] Retire the direct Level metadata edit; preserve GM base-stat corrections.
- [x] Record durable owner/GM-visible award, allocation and eligibility history.
- [x] Gate Human level-gain Favor behind explicit GM confirmation of Third Floor
      Human race selection; apply only to future gains, with no retroactive award.
- [x] Add domain, permission-boundary, UI and database assertions, including stale
      writes, overspending, game/writeup isolation and derived-stat rollback.
- [x] Pass `npm run check`: 855 tests across 52 files, ESLint, route/type
      generation, TypeScript, and the Next.js production build.
- [x] Apply 001–015 in isolated PostgreSQL and verify the actual 014→015 upgrade
      preserves existing crawler fields/resources, over-cap levels and writeups,
      changes versions, and marks existing crawlers for reconciliation.
- [x] Pass eight SQL suites: advancement, templates, effects/live, encounters,
      sheet controls, equipment/Hotlist, learned abilities and typed defenses.
- [x] Apply migration 015 and pass its database checks (user reported).
- [x] Verify advancement works in the app and accept the milestone (user reported).

Migration: `supabase/migrations/202611240015_level_advancement.sql`, after 001–014.
Acceptance: `supabase/tests/level_advancement_permissions.sql` and the milestone
015 workflow in `README.md`. No dependencies or account writeups change.
Full race/class selection, automatic grinding/reward dice and retroactive level
corrections remain outside this milestone. Reconciliation is an explicit one-time
baseline review; ordinary GM stat corrections do not alter spent-point balances.

Local SQL verification used minimal Supabase-compatible auth fixtures and a
stubbed realtime sender; hosted migration/checks and working in-app advancement
were subsequently confirmed by the user. This completion record does not claim
that every individual two-account, mobile, or WebSocket scenario was separately
observed. Existing SQL regression checks now read private saved writeups as their
owning player; the sheet regression uses checked level awards after 015.
Lint excludes the temporary `tmp/` directory so historical scratch dependencies
cannot interfere with application checks. Unrelated encounter changes are preserved.

## Foundation milestone: Third Floor Race/Class selection (018)

Reviewed the official Core Rulebook directly: printed pp. 128–129 (selection,
prerequisites and Rank 10 selection bonus cap), 131, 135, 140–142, 150, 152–153
(supported Races/Classes and Earth-only restrictions), and each granted ability's
entry. Printed Earth icons on pp. 150 and 152 were visually checked. Rank 16+
benefits remain subject to the existing Sixth Floor rule; this starter catalog
does not grant Rank-20 exceptions. Encounter/catalog work remains separate.

- [x] Add five reviewed Races: Human, Amazonian, Crocodilian, Igneous and Pterolykos.
- [x] Add four reviewed Classes: Boring Ol’ Fighter, Pit Fighter, Blizzardmancer
      and Monster Truck Driver. Fighter includes bounded Weapon/support choices.
- [x] Let the GM offer up to three eligible pairs on Floor 3 or deeper and revoke
      offers. Floor changes close unselected offers. The owner or GM selects an
      offered pair, with prerequisites and compatibility rechecked before grants.
- [x] Preview actual stat/rank changes and apply supported stat, learned-ability,
      DR and typed-defense benefits once, atomically and with version checks.
      Cap new rank bonuses at 10 without reducing already-earned higher ranks.
- [x] Persist Race/Class identity, size and movement. Show source references and
      explicit reminders for conditional/passive benefits requiring table play.
- [x] Require GM benefit reconciliation for every existing crawler. Confirm no
      prior grants, or record an already-applied identity without reapplying any
      bonuses. Other manually established identities/movement can be recorded.
- [x] Preserve existing Human Favor confirmation until review, then derive future
      level-gain Favor from selected Human identity. Retire the independent toggle.
- [x] Preserve health, clamp Mana only when its maximum falls, and preserve spent
      advancement points, valid equipment/links, account writeups and other games.
- [x] Add owner/GM-visible selection history and domain/service/UI/SQL assertions.
- [x] Pass application checks: 897 tests across 56 files, lint, route/type
      generation, TypeScript and production build.
- [x] Apply 001–018 in isolated PostgreSQL and verify an actual 017→018 upgrade
      preserves existing stats, resources, Human confirmation and saved writeups,
      while marking existing crawlers for review and invalidating stale versions.
- [x] Pass nine SQL suites: selection, advancement, templates, effects/live,
      encounters, sheet controls, equipment/Hotlist, abilities and typed defenses.
- [ ] Apply migration 018 to the hosted database and run its rollback assertions.
- [ ] Verify authenticated GM/player desktop/mobile acceptance from `README.md`.

Migration: `supabase/migrations/202611250018_third_floor_selection.sql`, after
001–017. Assertions: `supabase/tests/third_floor_permissions.sql`. Local SQL tests
use minimal compatible auth fixtures and a stubbed realtime sender; hosted
Supabase/WebSocket and real browser acceptance are not claimed.

This implements the proposed starter catalog, not every published Race/Class.
Passive Skill effects (including Dodge Evade bonuses), special marking conditions,
damage, flight, cooldowns, special Actions, loot, coupons and other conditional
benefits remain table-adjudicated and are identified in the selection UI. Prior
partially applied benefits must be completed/corrected with GM tools before
recording them as already applied. Selection/review is one-time; later respecs and
expanded catalogs are future work. No dependencies were added.

## Current milestone: complete Floor 3 rules and modular System AI (019–020)

Discovery completed November 25, 2026. See `FLOOR3_SYSTEM_AI_PLAN.md` for the
codebase audit, official source references, premade index, custom point-buy costs
and detriments, reconciliation design, additive schema plan and Groq architecture.
The user approved all six recommended interpretations and the integration on
November 25, 2026. Implementation expands milestone 018; hosted acceptance has
not yet been reported. Setup and manual acceptance steps are in `README.md`.

- [x] Audit existing Supabase, domain, Server Action, state and UI conventions.
- [x] Verify Core selection/build rules and document rules/model ambiguities.
- [x] Propose an integration that preserves existing advancement and benefits.
- [x] Adopt Core p. 128's flexible order with a guided Race → Class UI; keep
      authorized level spending before/after selection. The optional minimum
      assistant appears only for explicitly defined numerical Unenhanced minima.
- [x] Ingest all 30 Races and 52 Classes, fixed grants, choices, explicit
      prerequisites, Earth symbols, split points and Rank-20 permissions.
- [x] Add pure typed custom-build costs/refunds, separate 25/30 budgets, maximum
      five usable detriment BP each, discarded leftovers and five Passive ranks.
- [x] Keep unknown evidence distinct from unmet requirements; add GM verification,
      optional identity policy, explicit budget/prerequisite/rank waivers and reasons.
- [x] Add a single GM-reviewed Earth incentive decision; never auto-issue rewards.
- [x] Preserve 015/018 balances, records and selections; support identity-only
      reconciliation and individual already-applied benefits without replay.
- [x] Add checked, atomic SQL persistence, immutable selected definitions,
      equipment-inclusive Stat caps, inherited Primal benefits and history.
- [x] Add server-only Groq orchestration, purpose-specific schemas/prompts, Zod,
      semantic validation/one repair, durable budgets and a 429 countdown UI.
- [x] Pass a real strict-schema connection test and the complete Zod custom-build
      smoke test with the configured Groq account, using synthetic data only.
- [x] Complete the final application and fresh-database verification below.
- [x] Apply migrations 019 then 020 to the hosted database (user confirmed).
- [ ] Complete authenticated GM/player, responsive UI and live refresh acceptance.

Final verification on November 25, 2026:

- `npm run check` passed: 1,130 tests across 61 files, ESLint, Next.js route/type
  generation, TypeScript and the production build. The opt-in provider test is
  the single skipped test/file in this normal offline chain.
- `npm run test:ai` passed the real strict-schema custom-build test with the
  configured Groq account and synthetic data only. The returned build also passed
  the point-buy engine; no real crawler history was sent during verification.
- The clean local database runner applied 001–020, exercised the actual 018→020
  upgrade with selected/unreviewed crawlers, and preserved complete pre-existing
  rows/versions, advancement balances, resources and account writeups.
- All 12 applicable SQL suites passed: progression rules, progression permissions,
  AI usage permissions, Third Floor selection, advancement, templates, effects/live,
  encounters, sheet controls, equipment/Hotlist, learned abilities and defenses.
- Tests include partial legacy Human Favor preservation, zero-rank detriments,
  combined allocation rollback, separate split pools, explicit GM rank waivers,
  custom/bespoke persistence, inherited Primal benefits, equipment-inclusive caps,
  unknown evidence, cooldowns, stale/repeated writes and game/owner isolation.
- `git diff --check` and whitespace inspection of new files passed. The isolated
  PostgreSQL server was stopped after verification. Local auth/realtime fixtures
  were simulated; hosted migrations, WebSocket delivery and authenticated browser
  acceptance were not performed during implementation. The user subsequently
  confirmed migrations 019 and 020 are applied; browser acceptance remains pending.

Migration 019 extends the existing crawler JSON aggregate for evidence, approved
definitions, offers, reward review and immutable selection provenance; it keeps
the 018 identity/Favor projection. Migration 020 adds the RLS-protected generation
and durable usage records. This preserves the existing character data layer.

Acceptance fix: System AI request origins

The user encountered "Open System AI from your game" when generating a custom
Class. The API compared the browser's public origin with Next.js's potentially
rewritten internal URL, rejecting valid LAN/proxy requests before Groq ran.
The shared validator now uses the public Host/forwarding headers and protocol,
while rejecting foreign origins, malformed authorities, missing origins and
cross-site browser fetch metadata. Authentication and crawler permissions remain
required. No database migration or provider configuration change is needed.

Verification: `npm run check` passed 1,162 tests across 63 files, lint, typecheck
and production build; the optional provider smoke test remains skipped in this
offline chain. The 32 new tests cover the origin validator and actual API boundary,
including custom Class requests from both configured LAN hosts, HTTPS forwarding,
cross-site rejection, sign-in requirements and preserved 429 responses. An HTTP
probe against the running local app passed the LAN origin check and reached the
expected signed-out 401; a foreign origin received 403. Authenticated browser
generation still needs the user's acceptance retry.

Acceptance fix: Groq generated-output validation

The user's Groq dashboard identified `json_validate_failed`: a recommendation's
commentary contained 570 characters against the 500-character cap. The adapter
had incorrectly treated every HTTP 400 as an unavailable/unsupported model.
Generated-output validation now has its own error classification and one bounded
repair attempt, shared with local JSON/Zod and mechanical validation. Genuine
credential/model errors and rate limits remain separate and are not auto-retried.
The 500-character commentary and 400-character reason schema caps are unchanged;
prompts target 300 and 240 characters respectively to leave headroom. The prompt
cache revision was advanced. Provider diagnostics log only numeric status and
known error codes, never raw messages, failed generations, notes or API keys.

Verification: `npm run check` passed 1,177 tests across 64 files, lint, typecheck
and production build. The three opt-in live tests are skipped in that offline
chain; `npm run test:ai` separately passed all three with synthetic data: custom
Race, custom Class and class recommendations with the original length caps.
Regression cases cover the exact 570-character failure, safe SDK error parsing,
one shared retry budget, unchanged strict provider schemas, and preserved 429
handling. No model/environment change or database migration is required. The
authenticated acceptance retry remains pending.

Floor 3 selection terminal redesign (November 25, 2026)

The supplied `dungeon_crawler_world_floor_3_race_class_selection_terminal.html`
is the visual reference for the selection screen. Its sample crawlers, simulated
bonuses and mandatory automatic stat allocation are not rules sources. The app
continues to use the verified Core catalog and approved flexible p. 128 ruling.

- Added a wide, dark terminal with cyan/amber accents, responsive panels and a
  guided Race → Class → Stats → Present flow. Other sheet dialogs keep their
  existing appearance.
- Replaced catalog dropdowns with searchable, alphabetized lists, Earth/GM-menu/
  real AI recommendation filters, source pages, stat pills and benefit inspectors.
  All 30 premade Races and 52 Classes, plus approved custom entries, remain available.
- Added the crawler's actual name/level and a persistent desktop summary of the
  browsed identity, selected GM offer, Unenhanced preview and authorized points.
  Browsing an unoffered pair clears the selected offer; it cannot authorize a build.
- Added manual authorized-point allocation to the Stats stage using the existing
  atomic selection operation. Zero allocation is omitted. Whole-number/budget
  limits, optional numerical-minimum assistant, GM-only per-benefit reconciliation,
  immutable selections and opening-version checks remain enforced.
- Kept custom drafts, GM menu/overrides, evidence, incentive decisions and System AI
  within the terminal. Custom generator fields appear only for custom-build requests;
  generated builds open the appropriate Race/Class editor stage for review.
- Added an explicit final presentation of choices, point spending, skipped benefits
  and GM waivers before the once-only confirmation. No schema/migration is needed.

Verification: `npm run check` passed 1,188 tests (three opt-in live AI tests skipped),
lint, typecheck and production build. Eleven new interaction regressions cover
final-step gating, offer authorization, allocation persistence/reset/validation,
zero-point omission, GM reconciliation visibility and saved identities. Browser
preview checks used synthetic crawler data with saving disabled: catalog search,
unoffered-pair protection, stat allocation/final preview, over-budget blocking,
and desktop/390px phone layouts. Signed-in GM/player saves against the hosted game
still need user acceptance. The earlier reported missing runtime Groq configuration
remains a separate open acceptance issue; this UI change does not verify credentials.

Dependencies: `groq-sdk`, `zod`, and `server-only`. The existing `.env.local` and
credentials are untouched. The default model is `openai/gpt-oss-20b`, configurable
with `GROQ_MODEL`; unsupported models do not silently fall back to another tier.
Standard app launchers and the opt-in provider runner use the OS certificate
store with TLS verification enabled; this was necessary for the local connection.

Full ingestion corrected the discovery's cross-page assignments: Smush 5 belongs
to Sasquatch and the mandatory Patron choice to Poet Laureate. Santero and
Herbalist have Earth symbols despite no individual box bullet. The printed
Dungeon Dad purchases total 36 BP against a 32 BP budget; the engine enforces
the printed costs and requires an explicit GM ruling for that exact build.
Paladin's repeated Charisma bonus, its undefined Protective Shell casting entry,
and City Elf's conflicting reassignment amount are preserved/documented without
inventing rules. Conditional/passive combat effects and rewards remain manual;
see `README.md` for the precise automation limits and acceptance checklist.

## Current milestone: encounter popup and creature catalog (017)

The GM encounter tracker opens in a popup. A searchable catalog contains 304
stat blocks from the supplied Core Rulebook, Game Master's Toolkit, and Par for
the Course PDFs. Newly added monsters retain a catalog reference and
encounter-specific remaining Health Bar slots. Their Manage area shows the
stat block excerpt and source page, with a bounded health editor. Existing
free-text monsters can attach an official entry. Migration 017 validates
catalog selections and health changes in the database. Apply it after 016 and
run the encounter SQL assertions. Automated damage and attacks remain future
combat work.

## Previous milestone: encounters and turns (014, corrected in 016)

One GM-managed encounter per campaign tracks official crawlers and named
monsters in a compact list. Standard Mob combat follows declaration, reaction,
resolution, crawler action and Clean up phases without initiative. Optional PvP
records d20 + Dex totals each round, marks ties simultaneously, and requires
fresh rolls after each round. A completed round advances active timed effects
once for participating crawlers in the same transaction. GM-only reads and
version-checked writes preserve per-game permissions. Migration 016 converts
existing encounter rosters from the former numeric order to Mob phases;
monster attacks, targeting and damage remain future work. Apply 016
and run the updated SQL assertions and browser checks in `README.md`.

## Previous milestone: effect templates and unified abilities (013)

The user reports completion of reusable GM effect templates, self-effect links
for eligible Spells and consumables, and the unified ability list. See
`Docs/TEMPLATES_ABILITIES_SETUP.md` for its acceptance workflow.

## Previous milestone: tracked effects and automatic updates (011–012)

GM-managed named effects carry sources, visible notes, active stat modifiers,
typed-defense flags and optional manual round countdowns. Existing modifiers
and base defenses are preserved in the migration. Private per-account
invalidation notifications refresh authorized server snapshots, with batching,
reconnect/fallback resync and automatic-refresh edit protection. See
`Docs/EFFECTS_LIVE_SETUP.md` for migration and two-account acceptance.

The user reports the collapsible sections and direct ability-management UI
passed application and manual checks. Their stats button-key and LAN-origin
fixes are preserved by excluding those files from this overlay.

## Previous milestone: typed defenses (010)

GMs manage effective per-type resistance, vulnerability and immunity. Players
see the saved defenses. The Health modal previews the ordered calculation and
Apply uses version-checked server data. Existing neutral defense behavior and
untyped Armor Piercing remain. Source conditions and associated status effects
still require GM adjudication. The user's stats Edit/Confirm key fix remains
untouched. See `Docs/TYPED_DEFENSES_SETUP.md`.

## Previous milestone: sheet controls (009)

Health and Favor modals replace the previous control sections. Version-checked
inline edits enforce per-game roles. Only Unenhanced stats are editable by the
GM; Enhanced scores derive from active signed modifiers and equipped gear.
Existing non-gear adjustments migrate to explicit sources. GM level/floor
metadata persists without automatically granting level-up or class benefits.
See `Docs/SHEET_CONTROLS_SETUP.md` for installation and acceptance.

## Previous milestone: learned abilities (008)

Add per-game learned Skills, Attacks, Damage Effects, and Spells with current
ranks, governing-stat Check references, descriptions and reviewed Mana costs.
Players mark their own eligible abilities; the GM awards abilities, edits
ranks/definitions, and records advancement rolls. Marks clear after success or
failure. Current Spell records supply Hotlist choices and atomic Mana/mark
updates. Protected Tutorial Heal stays rank 1. See
`Docs/LEARNED_ABILITIES_SETUP.md` for installation and acceptance.

The latest submitted lobby/profile controls and removal of the legacy import
flow are preserved. Earlier milestone sections below retain their historical
verification notes. The user's latest report confirms 007 application and
manual checks; 008 live database, build, and browser checks remain pending.

## Roadmap

| Phase | Scope | Outcome | Status |
| --- | --- | --- | --- |
| 1. Foundation | Standalone project, MVC structure, health rules, local saves, checks | Create and track a crawler locally | Complete |
| 2. Lobby, accounts, and shared games | Authentication, Host/Join, codes, per-game roles, ownership, database storage, conflict handling | Host or join games and resume the correct shared crawler from another device | Installed; user reports working |
| 3. Complete crawler sheets | Human Tutorial entry, official stats/health/Mana/Favor/numbering first; remaining sheet sections afterward | Create and play a game-specific crawler using official rules | Human entry verified; full Core Race/Class selection and custom builds implemented in 019; broader starting-creation modes remain |
| 4. Skills and spells | Catalogs, assignments, descriptions, usage rules | Manage crawler abilities during play | Learned abilities and self-effect links implemented; broader execution remains |
| 5. Inventory, equipment, and effects | Item definitions, owned instances, equipment, traits, supported calculations | Award and manage equipment and its effects | Inventory, equipment, tracked effects and templates implemented; standard Healing Consumables through 047 complete by user report |
| 6. Encounters and combat | Monsters, encounter setup, initiative, turns, health, statuses | Run combat from a GM dashboard | Combat actions, Dying/recovery, Burned/Blood Trail, rest, First Aid, Healing Consumables and Action economy complete; five additional weapon/Spell actions implemented in 049 pending acceptance; advanced treatment remains proposed |
| 7. Achievements, rewards, and progression | Awards, loot, history, controlled level-up | Award rewards and apply eligible progression | Advancement complete in 015; selection, verified evidence and modular System AI implemented in 019–020 pending hosted/browser acceptance; wider rewards remain |
| 8. Release readiness | Usability, mobile layout, export/recovery, hosting, broader checks | Use the application reliably for regular sessions | Planned |

Detailed game rules must be settled before implementing each feature's
calculations. The original design establishes the broader scope but does not
settle all mechanics.

## Phase 2 checklist

### Verified foundation

- [x] Separate pure game rules from controllers, views, and adapters.
- [x] Preserve health tracking and local saves.
- [x] Add campaign ownership and post-creation stat permissions.
- [x] Select and configure Supabase authentication.
- [x] Add and verify signup, confirmation, sign-in, sign-out, and session refresh.
- [x] Decide visibility: players see their own crawler; the GM sees all.

### Shared-game implementation

These items describe implemented code, not completed deployment verification.

- [x] Add shared campaign, membership, crawler, and version storage.
- [x] Add row policies and checked write functions.
- [x] Reject stale health/stat updates instead of silently overwriting data.
- [x] Add an explicit browser-save import that preserves the original.
- [x] Add Host / Join lobby branches with New / Existing options.
- [x] Create hosted games and their Game Codes through the signed-in account.
- [x] Join games by code, with duplicate membership handled idempotently.
- [x] List hosted and joined games separately for each account.
- [x] Load the selected game's data and resolve its role independently.
- [x] Route new members to creation and existing crawlers to their sheet.
- [x] Add GM control to pause/open new joins without removing existing access.
- [x] Preserve existing campaigns and assign them codes through migration.
- [x] Supply database assertions and multi-session acceptance checks.

### Prior milestone verification

The user reported that the application checks passed and the database/game flow
worked after the migrations were applied. Continue using the multi-session edge
case checklist in LOBBY_SETUP.md as appropriate; those cases should not be
assumed individually observed from a general success report.

The next update is the Human Tutorial entry below.

## Current milestone: Level 1 Human Tutorial entry

The user selected Level 1 Tutorial entry first and supplied the official sheet,
Core Rulebook, and Rules for Survival. The prototype's original modifier/health
arithmetic differed from the published system. Official records now use a tagged
ruleset; old records remain prototypes until a reviewed conversion.

Implemented in the new update:

- [x] Standard array 2/3/4/5/6 or one saved, server-generated roll in fixed stat order.
- [x] Separate Unenhanced and Enhanced stats and official modifier thresholds.
- [x] Forty-eight Human background categories, stage ranks, and duplicate rejection.
- [x] Starting combat choice, prescribed hand-to-hand effect where applicable, and Heal.
- [x] Ten-slot health, per-hit damage thresholds, direct slot healing, and atomic Heal.
- [x] Mana maximum based on Enhanced Intelligence and bounded spending/recovery.
- [x] Human starting AI Favor, owner spending, GM awards, and GM-only stat corrections.
- [x] Unique per-campaign Crawler Numbers beginning at 500,000 and GM correction.
- [x] Human identity, optional pronouns/story/gear notes, and Level 1/Floor 1 defaults.
- [x] Explicit GM review/conversion, archived prototype rows, and zero-health preservation.
- [x] New application tests, SQL assertions, and installation/acceptance instructions.

Remaining before marking the update verified:

- [ ] Apply only migration 202611090003_tutorial_entry.sql to the existing database.
- [ ] Run tutorial_entry_permissions.sql and confirm the transaction rolls back successfully.
- [ ] Run npm run check; expect 251 tests, lint, typecheck, and production build.
- [ ] Check both stat methods, creation, numbering, health, Heal, Mana, Favor, and roles.
- [ ] Check reviewed prototype conversion, stale updates, and mobile layout.

See TUTORIAL_SETUP.md and TUTORIAL_RULES.md. Starting gear is currently notes;
consumable quantities now have explicit inventory tracking. Attack execution and
automatic potion effects remain future work.
Animal entry, Third Floor starting creation, catalogs from additional books,
portraits and broader progression remain future work. Rest recovery is complete
in 043. Dying-round
countdowns are implemented in 037. GM-controlled
level advancement is implemented in 015; tracked effects and typed defenses have
their own later milestones above.

## Architecture

| Layer | Responsibility |
| --- | --- |
| Views | Screen markup, bindings, display conditions |
| Controllers | Named user actions and presentation state |
| Domain | Pure rules, validation, ownership, visibility |
| Services | Application commands, routing decisions, persistence contracts |
| Adapters | Supabase and browser storage implementations |
| Routes/server actions | Resolve verified identity and selected-game boundaries |
| Database | Row visibility, membership checks, constrained and versioned writes |

`@/` resolves to `src`. Keep styles in CSS files and game calculations independent
of React and external services. Browser-provided user IDs, GM flags, and campaign
snapshots are not authorization. Database writes enforce the current account's
actual role even when called directly through the Data API.

## Delivery workflow

1. Define gameplay rules and permissions relevant to the feature.
2. Implement domain/application behavior and meaningful tests.
3. Connect storage, controllers, and presentation.
4. Run the project's automated checks.
5. Run applicable database and manual multi-session checks.
6. Update this plan with actual implementation and verification status.

For each implementation, include installation steps, completed verification,
and checks that still require the user's environment. Edit project files directly.

## Open work and decisions

- Remaining sheet sections and later creation modes, using the supplied books.
- Membership removal, ownership transfer, game archiving, code rotation, and
  crawler deletion behavior.
- Private live refresh is implemented; continue testing reconnect behavior and
  version checks across multiple sessions.
- Hosting provider and deployment configuration. Supabase is selected for auth
  and PostgreSQL storage.
- Detailed skill, spell, effect, inventory, combat, reward, and progression rules.

Game Codes currently act as invitations for signed-in, confirmed accounts while
joining is open; there is no separate approval queue. The GM refreshes the game
view to see new arrivals. Reusable monorepo extraction remains deferred.

## Current inventory milestone

- [x] Keep items on campaign crawler instances, separate from account writeups.
- [x] Track item names, quantities, types, notes, and equipment locations.
- [x] Enforce clothing/holding slots, two-handed conflicts, and accessory limits.
- [x] Allow owners and the campaign GM to manage visible crawler inventories.
- [x] Share row locks and version checks with health/Mana/stat changes.
- [x] Seed five Mana Potions only on new spellcaster insertion.
- [x] Preserve existing gear notes and avoid refilling existing crawlers.
- [x] Apply the inventory update and complete its manual acceptance (user reported).
- [x] Pass the inventory milestone’s local test/lint/typecheck/build chain (user reported).
- [x] Complete the inventory manual acceptance checklist (user reported).
- [ ] Add item catalogs, Hotlist/Spell entries, currencies, and controlled transfers.
- [ ] Automate supported equipment/potion effects and combat timing.

## Current potion and UI milestone

- [x] Spend one identified Standard Mana Potion and restore Mana atomically.
- [x] Reject full Mana, Dying, unsupported items, unauthorized users, and stale saves.
- [x] Keep custom consumables manual and require GM classification of existing effects.
- [x] Preserve quantities and legacy manual items during migration; never refill stacks.
- [x] Add a GM crawler selector and keep player selection within their visible list.
- [x] Reorganize the sheet around official identity, attributes, health, and resource areas.
- [x] Preserve existing tracker, inventory, deletion, and correction controls.
- [ ] Apply migration 006 and pass potion/inventory database assertions.
- [ ] Pass the real local `npm run check` chain for this update.
- [ ] Verify dashboard selection, potion use, and desktop/mobile layouts in the browser.
- [ ] Add equipment bonuses, DR, Buffs, and other supported item effects next.

## Current inventory UX update

The user verified the potion/sheet update, then requested a cleaner two-column
inventory. The new client component uses Tailwind, a fixed equipment panel,
a five-to-eight-column stored-item grid, and one selected inspector. Search,
type filtering, and pagination keep larger inventories manageable. Existing
server actions remain authoritative for saving, equipment, potions, and removal.

- [x] Add the reusable InventorySystem component and requested UI types.
- [x] Adapt existing items while preserving two-handed slots and accessory limits.
- [x] Keep remaining copies of equipped stacks visible without duplicating data.
- [x] Mount only the selected inspector/action form.
- [x] Preserve existing potion, edit, equip, drop, add, and GM classification actions.
- [x] Pass 342 source cases plus stateful mocked UI checks.
- [ ] Install Tailwind/PostCSS and pass the real local check chain.
- [ ] Verify responsive layout, navigation, and all existing action flows in the browser.

See `Docs/INVENTORY_GRID_SETUP.md`. No new database migration is required.

## Current equipment and quick-slot milestone

The user verified the inventory grid and requested equipment calculations and
quick slots together. The new loadout keeps reviewed baseline stats separate
from effective equipped totals. Gear definitions and non-gear DR are GM-only.
A ten-slot Hotlist stores references and supports existing Mana/Heal effects,
atomic held-item swaps, and manual preparation of the known Attack Spell.

- [x] Preserve prior stats/resources and existing definitions during migration.
- [x] Apply equipped flat attributes, DR, and Evade once per entry.
- [x] Keep stored/prepared gear inactive; preserve health and clamp Mana on lower maxima.
- [x] Review old manual baseline values and equipment definitions atomically.
- [x] Provide raw-DR and final-net damage paths without double subtraction.
- [x] Add ten quick slots with assignment, movement, replacement, clearing, and cleanup.
- [x] Reuse atomic potion/Heal actions and ready held gear in one save.
- [x] Preserve inventory grid, role permissions, writeup isolation, and stale-write protection.
- [x] Pass 389 source cases plus mocked boundaries and UI-state checks.
- [ ] Apply migration 007 and pass the supplied equipment/Hotlist SQL assertions.
- [ ] Pass the real local check chain and browser/multi-account acceptance.
- [ ] Add conditional effects, broader spell execution, and a turn/timing engine later.

See `Docs/EQUIPMENT_HOTLIST_SETUP.md` for the reviewed baseline workflow and limits.

## Disclosure layout correction (December 16, 2026)

- Replace the inherited horizontal flex layout on native disclosures with block
  flow, so click headers stay above expanded content throughout both themes.
  Keep native disclosure markers for plain summaries and existing custom sheet
  indicators. Allow long content to wrap and disclosures to shrink in grid panes.
- Keep each encounter participant's name, initiative and Manage label together
  in one stable summary above its controls. Opening no longer moves Manage from
  the right-hand column onto a new left-aligned row. On narrow screens, initiative
  wraps beneath the name while Manage remains at the upper right.
- Scope participant card styling to direct list children so nested list items do
  not inherit the card/grid layout. Preserve deferred mounting, saved drafts,
  record caching, rules, migrations and unrelated weapon/Spell work.
- Verification: `npm run check` passes 1,761 tests (five opt-in tests skipped),
  type checks and production build; lint has zero errors/five existing warnings.
  `git diff --check` passes. Interactive visual verification was attempted but
  the browser access host is unavailable. No database migration is needed.

## Stable encounter monster numbering (051, December 27, 2026)

- [x] Number every monster from its first addition, including single types:
  Goblin 1, Goblin 2, Goblin 3, Bad Llama 1. Catalog and GM-authored additions
  share one transactional allocator, so all GM/player views use the stored label.
- [x] Keep labels stable through Health changes, defeat, phase updates and removal.
  Removed numbers are not reused for new participants in that encounter. A fresh
  encounter restarts numbering. Crawlers are not renamed. Custom numeric names
  remain base names (Unit 7 becomes Unit 7 1); no trailing digits are guessed away.
- [x] Add a private allocation table/trigger in migration 051. Label existing
  active monsters once, invalidate pending encounter previews, and retain IDs,
  ordering, Health, target links, traits, loot and immutable historical receipts.
  Keep inactive encounter/history records unchanged. Bound generated labels to
  the existing display-name length, including UTF-16 surrogate pairs.
- [x] `npm run check` passes 1,793 tests, type checks and production build; lint
  has zero errors/five existing warnings. All 42 database suites pass, including
  numbering, removal, custom monsters, player projections and fresh encounters.
  Update the earlier catalog test to expect the numbered label when 051 is present.
  A saved 050 -> 051 audit checks all 56 public tables, allowing only encounter
  names/version to change; five historical combat receipts replay unchanged.
- [ ] Apply `202612270051_monster_numbering.sql` after 050. See
  `Docs/MONSTER_NUMBERING_SETUP.md` for the short live acceptance checklist.

## Rules-constrained AI Forge item drafts (December 27, 2026)

- [x] Review the official core book's equipment rules and item-generation tables:
  printed pp. 98, 219–220, Tables 38–41. Isolate tier selection counts, Stat/Skill
  ranges, family/slot restrictions and conservative duplicate-target handling
  in typed, pure rules helpers. These enforce a reviewed subset of the book's
  guidelines; unique powers and discretionary mechanics stay GM-authored.
- [x] Add GM-only Groq item drafting in Prep → Loot & Inventory Forge, with a
  chosen loot origin tier, family, slot and optional theme. Strict model output
  selects only approved targets/values. Preview, explicit GM review and the
  existing editable library form precede saving or assignment. Keep old manual
  items, saved inventory, pending boxes and unrelated numbering work intact.
- [x] Automate equipped flat Stat bonuses and clothing +1 DR through the existing
  fields. Mark Skill bonuses and acquisition-fixed percentage Stat bonuses as
  manual in both preview and persistent item notes; never mutate trained ranks
  or freeze a reusable library entry against the wrong recipient. Exclude
  invented spells, damage, curses, sentience and other unreviewed powers.
- [x] Reuse the shared reward request lease, existing Groq SDK and server-only
  configuration, with optional `GROQ_FORGE_MODEL`. One item/click, compact
  context, at most 800 output tokens, one provider attempt and no hidden retry.
  Keep previous drafts/inputs on failure, respect cooldowns and cancel abandoned
  requests. Preserve lazy GM tabs and roster caching; local AI preview forms
  do not leave the shared Realtime edit guard permanently dirty.
- [x] `npm run check`: 1,824 tests pass (five opt-in tests skipped), including
  31 new rules/service/route/controller/UI cases; TypeScript and production
  build pass. Lint has zero errors and the five existing warnings.
- [ ] Complete hosted Groq and browser acceptance using
  `Docs/AI_FORGE_SETUP.md`. No new migration is required. Automated provider
  tests use mocks; no real AI request or hosted database write was made.

## Catalog-backed AI encounter drafts (052, December 27, 2026)

- [x] Review Toolkit p. 14 / PDF p. 18 Table 3 and Core p. 254 / PDF p. 256.
  Support published 2–7-crawler Mob counts for Weak, Moderate, Strong and the
  Overwhelming minimum. Treat these as starting guidance, without inventing CR,
  XP budgets, floor-to-Level scaling or a mathematical balance guarantee.
- [x] Add Prep → Combat & Initiative AI drafting with party size, strength,
  catalog Level preference and optional theme. A compact 12-Mob shortlist and
  strict output produce at most three groups plus nonmechanical GM setup/tactics.
  Validate all IDs/counts server-side; no invented stats, abilities, loot or maps.
- [x] Preview/edit compositions before explicit review and one atomic load into
  a fresh round-1 Mob tracker containing the reviewed number of crawlers. Reject
  occupied/PvP/later-phase encounters and stale versions. Preserve review edits,
  freeze uncertain retries and deduplicate successful request replays.
- [x] In 052, delegate additions to existing encounter actions and 051 numbering;
  keep source Health and existing crawlers unchanged. Store the briefing behind
  private-schema permissions/RLS and expose it only in GM workspace snapshots.
  Player projections and Realtime receive no private setup/tactics.
- [x] Share reward/Forge leases and a reusable client draft lifecycle. One bounded
  provider attempt, 1,000 output-token maximum, no hidden retry/fallback. Keep
  lazy tabs, record caching, manual controls and local edit guards intact. Optional
  `GROQ_ENCOUNTER_MODEL` falls back to the existing configured strict-schema model.
- [x] `npm run check` passes 1,857 tests (five opt-in skips), TypeScript and
  production build; lint has zero errors/five existing warnings. All 43 database
  suites plus upgrade checks pass in a new isolated local database. A forced
  second-insertion failure rolls back the batch, numbering and briefing; receipt
  retries do not duplicate Mobs and player permission/projection checks pass.
- [ ] Apply `202612270052_encounter_generator.sql` after 051, then complete
  `Docs/ENCOUNTER_GENERATOR_SETUP.md` hosted/browser acceptance. No hosted database
  or real Groq request was used during implementation.

## Map wall and floor readability (December 27, 2026)

- [x] Replace the separate-card appearance with connected square terrain cells.
  Draw walls as solid masonry, hall/room floors as continuous open space, streets
  with a separate fill and unknown cells with diagonal hatching. Add thick edges
  facing known walls/map limits and dashed edges facing unknown terrain. Existing
  maps use `hall` for corridors and room interiors; do not invent a stored room
  classification or rewrite terrain to distinguish them.
- [x] Keep fog independent of terrain: GMs retain readable layouts and receive F
  badges/dashed minimap corners for player-hidden tiles. Preserve the minimap
  window as its own dashed frame, selection/focus/staging indicators, entities,
  tags, shared pins, context menus and keyboard navigation. Remove distracting
  per-tile window highlights. Share the terrain palette/legend across full map,
  live minimap and legacy radar in Light and Dark mode.
- [x] Compute outlines through one indexed lookup. Never infer player wall edges
  from hidden cells, absent cells or published-landmark surroundings. Keep GM
  staging previews separate from the live minimap and retain legacy explored
  tiles/markers. Saved maps, movement, fog rules, database schemas, record caches
  and unrelated encounter-generator work are unchanged.
- [x] Visually inspect rendered sample maps in Light and Dark mode using isolated
  headless-browser fixtures; verify connected rooms/halls, wall contrast, streets,
  unknown space, fog badges and minimap consistency. No signed-in app data or
  hosted database was accessed. No migration is needed for this map update.
- [x] `npm run check` passes 1,866 tests (five opt-in skips), TypeScript and the
  production build; lint has zero errors/five existing warnings. Nine new cases
  cover terrain outlines, legacy maps, staging, player fog boundaries and rendered
  full-map/minimap behavior. `git diff --check` passes. Interactive acceptance on
  the user's saved maps remains to be confirmed.

## Multi-cell terrain editing (053, December 27, 2026)

- [x] Add a Prep-only Select cells tool with click/tap toggling, Shift-click and
  mouse/pen-drag rectangles, Select all/Clear and keyboard equivalents. Show an
  additive selection preview, count, high-contrast outlines/checkmarks and
  accessible pressed states in both themes. Preserve touch scrolling, existing
  single-cell tools, context menus and keyboard navigation.
- [x] Add bulk assignment for all existing terrain types through one versioned
  map operation. Preserve fog, public labels/notes, modern/legacy metadata, GM
  notes, entities and pins. Explicit terrain overrides old marker classification.
  Keep publication only when valid for the new landmark type; never auto-publish
  new landmarks, grant saferoom access or issue rewards.
- [x] Scope selection to the game/floor and capture its original map version.
  Retain selection on failure/conflict; block Apply until the GM reviews a changed
  version. Clear after success without affecting a different floor's selection.
  Keep selection local, with no per-cell saves or game-wide refetches.
- [x] In 053, validate all 1–1,024 unique points and permissions before one atomic
  upsert. Write one Undo checkpoint and reuse existing Realtime, locking, history
  limits and dispatcher operations. Installing the migration changes no saved
  map data. Keep encounter-generator and wall/floor readability work intact.
- [x] `npm run check` passes 1,880 tests (five opt-in skips), TypeScript and the
  production build; lint has zero errors/five existing warnings. All 44 database
  suites plus upgrade checks pass in an isolated local database. Batch assertions
  cover bounds/duplicates/stale writes, player denial, metadata/fog preservation,
  large selections and single-step Undo. Inspect rendered Light/Dark selection
  fixtures; temporary visual test code is removed. Both staged and unstaged
  `git diff --check` checks pass.
- [ ] Apply `202612270053_bulk_map_terrain.sql` after 052 and complete the saved-map
  acceptance checklist in `Docs/BULK_MAP_TERRAIN_SETUP.md`. No hosted database,
  private browser session or AI provider was accessed during development.

## Bulk map save feedback and stale preview correction (December 27, 2026)

- Show successful/failed bulk saves and the server error beside Apply, rather
  than only above the map. Catch interrupted saves and retain the selection.
  Distinguish an uninstalled 053 operation from invalid selection input.
- Keep bulk selection on saved terrain. Only current-version GM AI drafts may
  overlay the ordinary full map; stale tile/entity/party previews remain in the
  review list but no longer cover later manual saves. Players receive no drafts.
- Add regression coverage for rejected/thrown saves, missing-migration/conflict
  errors and saved terrain obscured by stale/current selection-mode previews.
  No migration or database change is introduced by this correction. The reported
  hosted save error still needs its exact message/migration status to confirm
  whether another failure remains.
- Verification: `npm run check` passes 1,884 tests (five opt-in skips), lint with
  zero errors/five existing warnings, TypeScript and production build.
