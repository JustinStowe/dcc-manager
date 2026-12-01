Current UI: migration 028 supersedes the original radar/generator screen below.
See [Map & Minimap setup](DUAL_SCALE_MAP_SETUP.md) for installation and current
GM/player controls. This document preserves 026/027 history and budget details.

# Exploration Radar Minimap (026)

## Installation and existing data

Apply `supabase/migrations/202611290026_exploration_radar.sql` after **025** in
the same Supabase project, then refresh the application. No configuration,
environment variables, AI calls or packages are needed. Existing crawler/profile
data and versions, Race/Class benefits, rewards, saferoom access, timers, alerts,
chat messages/whispers and read receipts are unchanged. No maps, discoveries or
markers are imported automatically. Existing crawlers need no reconciliation.

## GM workflow

1. Select a crawler in the existing dashboard. **Map** follows that crawler's
   current floor, as the HUD timer does. With no selected crawler it uses Floor 1.
2. Open **Map**. For a new floor choose **8 × 8** or **12 × 12**, then **Create
   floor map**. All cells start hidden. Each cell is an abstract room, corridor
   or intersection; columns A–L and rows 1–12 provide table references.
3. With **Reveal / hide** selected, click a cell once to toggle fog. Hidden cells
   have a dashed, dimmed treatment. The GM sees prepared hidden markers; players
   receive none of their data. Hiding a cell again removes it from player reads
   while keeping the GM's marker and note for later use.
4. Choose **Safe Room**, **Stairwell**, **Mob / Boss**, **NPC** or **Party**, then
   click a cell. Enter an optional public label (80 characters) and note (500),
   then **Save marker**. The editor explicitly states whether the marker will be
   public immediately or stay under fog. The palette uses symbols as well as
   color; the current theme controls contrast. Only one marker occupies a cell.
5. Choose **Inspect** to read a prepared marker. To change/remove it, choose its
   marker tool and click the cell; **Remove marker** clears its label/note without
   changing visibility. **Cancel marker edit** leaves the map unchanged.
6. **Expand to 12 × 12** grows an 8×8 map without changing any existing position,
   marker, note or discovery. Shrinking/resetting is unavailable, preserving work.
   Floor maps persist separately when crawlers change floor and later return.

Saving is immediate and version-checked. During a marker edit, the other map
tools/cells are locked so another selection cannot silently discard the draft.
A remote save does not replace the editor's opening version or text. A stale
save fails: keep/copy the draft, **Refresh radar**, cancel the edit, reopen the
cell and review the latest state before applying the intended change. A failed
network request preserves the draft; a committed request with a lost response
can safely fail stale on retry rather than repeat a fog toggle. Closing an
unpinned map or navigating away discards unsaved marker edits; a pinned map keeps
its current draft when closed and reopened on the same floor. Successful saves wait for a fresh map read before
allowing another edit. Maps use the existing private invalidation channel plus
15-second visible-page recovery; sheet forms are not refreshed or replaced.

## Player workflow and minimap

Players open **Map** to view revealed cells. Hidden cells appear as identical
unexplored placeholders, with no marker metadata, notes or hidden-cell count
returned by the server. Click a revealed marker for its compact public detail
card. Players have no creation, fog, palette, removal or expansion controls.
Arrow keys navigate available cells; ordinary live updates do not move focus.

**Pin minimap** is available to each person. It adds a minimized bottom-left
**Radar · Floor N** pill, opposite Haptic Link. Click to show/hide the compact
thumbnail; use **Open radar** for readable marker details or GM edits. **Unpin
minimap** removes it. The thumbnail is a non-interactive overview; its cell grid
does not add dozens of tiny keyboard targets. Pinning stays local to the current
floor/page and is not stored as a shared game setting. Unpinned, closed maps make
no background map reads. The optional widgets can both be minimized on phones.

Radar only records GM-authored references. Party pins do not move crawlers or
start encounters. Safe Room pins do not open saferoom access, authorize points,
claim rewards or populate Floor Status discoveries. Use the existing controls
for those actions. This phase adds no tactical distances, automated movement,
token rules, map-image uploads or AI generation.

AI-assisted room/layout creation is added separately by 027 below; the original
026 migration and its manual workflow remain supported.

## Hosted acceptance

After applying 026, use the GM plus two player accounts in separate sessions.

1. Confirm existing sheets, inventory, saferoom controls, selection menus, timers,
   alerts and chat remain usable and retain their saved values.
2. As GM create an 8×8 map. Both players should see unexplored cells with no edit
   controls. Prepare a hidden Mob/Boss with a distinctive label/note: players must
   see no trace of that content in their map response or direct table reads.
3. Reveal that cell. Players should see its marker and click for the public card.
   Hide it again: their marker/card must disappear after the live read. The GM's
   prepared content should remain. Confirm the other player's private sheet and
   chat remain private throughout.
4. Place the other marker types and edit/remove one. Visibility must stay as set.
   A Safe Room pin must not open actual saferoom access, add stat points, award
   loot or add a separate Floor Status discovery.
5. Open two GM sessions on the same map. Begin a marker draft in one; save another
   edit in the other. The draft must survive the live read and its stale save must
   fail. Cancel/reopen using the newest state, review and save successfully.
6. Expand the map to 12×12. Check old discoveries/markers stay at their coordinates
   and an outer cell such as L12 can be marked/revealed. Change floor with existing
   controls: the new floor starts without a map; returning restores this floor.
   Another game must not show either floor's map.
7. Pin the minimap as GM/player, close Map, expand/collapse the thumbnail and use
   Open radar. Check chat and sheet inputs remain usable. An ordinary incoming
   map update must preserve an unfinished sheet form and its focus.
8. Check Light and Dark mode, desktop and phone, keyboard cell navigation, and
   reconnect/refresh. Saved discoveries should persist; map polling should stop
   when it is closed and unpinned. Removing game membership must revoke map reads.

## Verification and isolated fixtures

`npm run check` passed **1,328 tests** (four optional provider tests skipped),
lint, typecheck and production build. Browser checks verified real components
with synthetic storage: setup/expansion, marker reveal/details, stale edits with
preserved drafts, keyboard/focus behavior, minimap/chat placement and both themes
at desktop/390px sizes, without horizontal overflow or browser errors. The full
milestone record is in PROJECT_PLAN.md. Twenty isolated SQL suites passed,
including `exploration_permissions.sql` and
`exploration_rules.sql` plus the previous eighteen regressions. The new suites
cover direct RLS/RPC fog privacy, membership/game boundaries, forged writes,
stale versions, bounded data, expansion/removal and absence of gameplay effects.

For upgrade checks only, clone a test database through 025 containing existing
data, run `exploration_upgrade_before.sql`, apply 026, then run
`exploration_upgrade_after.sql`. The before fixture adds synthetic Party/Whisper
history and read state, then snapshots every existing public project row. The
after fixture verifies all old rows/versions are identical and new map tables
are empty. Never run fixture scripts against the hosted game database.

Browser preview uses the real components with synthetic storage. Authenticated
hosted acceptance remains necessary; the assistant has not applied 026 to the
hosted project or modified a real game's map.

## AI-assisted floor creation (027)

Apply `supabase/migrations/202611290027_floor_ai.sql` **after 026**. The migration
preserves existing rows and map versions; it creates no floor or provider request.
Use the existing `GROQ_API_KEY` and `GROQ_MODEL`. Optional `GROQ_FLOOR_MODEL`
overrides the model for this generator only; it must support strict JSON-schema
output. The default remains `openai/gpt-oss-20b`. Never expose the API key through
a `NEXT_PUBLIC_` variable. No dependency changes are required.

Open **Map → Generate floor · System AI · GM**. Guidance is optional: enter a
short theme, inhabitants, hazards or mood, or leave it blank for a surprise. The
limit is 400 characters and 800 UTF-8 bytes; emoji/non-Latin text may need to be
shorter. Select 8×8/12×12 for an uncreated map; an existing empty map keeps its size.
Press **Generate floor preview** once. Generation is explicit and server-authorized
for the current GM only. It never runs on arrival, opening Map, live refresh or
player navigation.

The model returns a small eight-room blueprint, including an entry, exit and at
least one Safe Room, with bounded labels and descriptive notes. Local code creates
the connected orthogonal layout. The map remains an abstract room/zone aid; the
AI does not specify combat stats, loot, official rules or rewards. Only floor
number and GM guidance are sent, together with the compact generator instructions
and response schema. Crawler profiles/story, inventory, catalogs, PDFs and existing
hidden map data are excluded. GM guidance is treated as theme data, not authority
to bypass validation or reveal cells.

Review the preview and room list. **Apply hidden floor to empty map** is a separate
save. All rooms and connectors are installed together, hidden, with a version
check. An existing floor with any cell records cannot be replaced; this includes
GM preparation under fog. A stale/invalid/disconnected install changes nothing.
No shrink/reset is performed. Use a new/empty floor for generation, and edit an
installed layout with the normal palette/fog controls. Generic Room markers use
**R**; prepared unmarked zones show a dimmed dot to the GM. Players still receive
no hidden-cell metadata. Title and overview are saved in the entry marker's note.

### Conservative Groq allowance

The generator uses one provider request per uncached attempt, with SDK retries
disabled and no model repair retry. It caps output at 1,600 tokens and rejects
oversized serialized prompt/schema text using its UTF-8 byte length plus framing
headroom. The estimated complete request must fit 6,000 tokens. A request also
has the existing 25-second provider timeout. A malformed or invalid response is
reported without silently issuing a second paid/quota-consuming request.

Across this database/deployment, reservations enforce:

- One new floor attempt per minute across games, and at most 20 in a rolling
  24-hour window. Failed/time-out attempts still reserve their full allowance.
- A 24-hour cache for identical floor/size/guidance/model/prompt-version inputs.
  Cache hits do not call Groq or create a new reservation. The local successful
  preview remains available while the Generate button cools down.
- A shared quiet minute before/after floor work relative to crawler AI. In-flight
  requests keep that protection for up to five minutes, allowing abandoned lease
  recovery. Other crawler AI retains its existing validation/cache/repair rules.
- A conservative rolling-day cost of at least 6,000 tokens per floor attempt and
  at least 5,000 per crawler AI attempt, using actual counts when greater. Once
  floor work has been used in that window, both reservation paths stop before a
  new reservation would exceed the shared 160,000-token daily envelope.
- Persisted provider cooldowns, reflected through HTTP 429/Retry-After. The UI
  disables generation during the indicated wait and retains guidance and any
  earlier preview. There is no automatic resend, fallback model or tier upgrade.

These are application safeguards, not a promise of unused provider quota. Groq's
published free profile for `openai/gpt-oss-20b` currently lists 8,000 TPM, 200,000
TPD, 30 RPM and 1,000 RPD. Exact limits can differ by organization/model, and usage
in another app or deployment using the same organization is outside this ledger.
Check the organization's current Limits page when configuring a different model.
See [Groq rate limits](https://console.groq.com/docs/rate-limits) and
[structured output support](https://console.groq.com/docs/structured-outputs).
The allowance deliberately leaves headroom for the default profile; 429 handling
and manual editing remain necessary. No provider requests are made by installation
or the default automated tests.

### AI floor acceptance and verification

1. As GM, generate with brief guidance on an empty floor. Inspect all eight rooms
   and connectors before Apply. Confirm no real map changed during generation.
2. Apply once; verify every cell starts hidden. A player must see an unexplored
   grid, no generator controls, and no room/connector notes until you reveal them.
3. Edit a room and toggle fog normally. Confirm no saferoom access, stat points,
   loot, crawler movement or Floor Status briefing was awarded automatically.
4. Prepare/reveal any cell on another map. Generate a preview there and confirm
   Apply is disabled. In two GM sessions, change an empty map after a preview;
   its stale Apply must fail and preserve the preview/newer map.
5. Reuse identical guidance after the local cooldown: expect a cached draft with
   no new provider call. Simultaneous fresh attempts must not bypass shared caps.
   Check 429 feedback preserves guidance and never retries in the background.
6. Verify missing/invalid Groq configuration leaves manual maps available. Check
   both themes, phone layout and the existing Race/Class AI workflow after the
   shared floor cooldown expires. Do not repeatedly call the live provider to test
   limits; use isolated SQL/synthetic tests instead.

Local application checks passed 1,348 tests (four optional provider cases skipped),
lint, typecheck and production build. The two new isolated suites are
`floor_ai_permissions.sql` and `floor_layout_install.sql`, bringing the regression
run to 22 suites. `floor_ai_fixture.sql` supplies synthetic data only. For an upgrade
check, clone an existing 026 test database, run `floor_ai_upgrade_before.sql`, apply
027, then run `floor_ai_upgrade_after.sql`. Existing prepared cells and every old
project row/version must remain identical. Run fixtures only in disposable test
databases. Browser verification uses synthetic provider/storage responses; no
live Groq allowance was consumed. Live hosted acceptance remains pending.

