# Syndicate GM Console — Phase 1

Apply `supabase/migrations/202612030029_gm_console.sql` after 028, then restart
the updated app. No new dependencies or environment variables are needed. This
phase makes no Groq requests and requires no Edge Function deployment.

## What changes

The verified GM branch of the existing game page opens the fixed console.
Desktop has a persistent top bar, saved party roster, adventurer-record workspace
and System/communications panel. Each panel scrolls independently. At widths of
900px or less, Party / Records / System & comms switches the visible panel.
Both Light and Dark modes remain available under Game & account → Menu and in
existing dialogs. The player page and its HUD retain their layout and permissions.

The left roster is a saved roster, not an online-status list. Connection badges,
full clickable roster vitals and effect chips are Phase 2. The center currently
hosts the existing record; its four new workspace tabs are Phase 4. The right
panel reuses alerts and session tools; presets, the unified staging queue and
embedded communications are Phase 3. Existing Map, Crawler Menus, Safe Room/Loot,
Haptic Link, encounter launcher and game/account controls remain accessible.

## Live / Prep and working floor

- Live is the initial mode. Session Health, Mana and Favor controls reuse the
  existing components above the reference record. Timer/broadcast actions and
  map party movement/fog remain available. The reference record's form controls
  are disabled; its read-only sections can still expand. Use Prep for other
  sheet actions, inventory/Hotlist editing, creation, reward authoring,
  reconciliation, floor briefing publication and map authoring. Later phases
  move operational controls into their dedicated panels.
- Prep reveals the existing authoring tools. Switching modes keeps record forms
  mounted, preserving unfinished drafts in the current page. Reload/navigation
  still clears unsaved drafts. Open dialogs must be finished/closed before using
  the top bar. Live is an interface safety lock, not a new permission role;
  existing commands and RLS remain the authorization boundary.
- Mode and working floor are saved per game, visible only to its GM, and
  synchronized across that account's sessions through private invalidation and
  recovery polling. Reads create no state rows. A missing migration/read error
  locks authoring and provides Refresh. Version checks reject stale writes.
- Working floor selects the GM's map and shared timer. It never edits adventurer
  floors, advances the party, changes saferoom access or awards benefits. Player
  HUD timers stay bound to each adventurer's own floor. Selecting a different
  roster entry does not replace a saved working floor.

## Floor Collapse

Click the countdown to configure a duration with the existing timer form.
Start/Pause and ±5m use the saved timer version; the database calculates the
remaining time from its clock and deadline. Adjustments preserve running/paused
state, clamp at zero and the existing maximum, and pause if subtraction reaches
zero. Zero remains display-only: no damage, movement or collapse automation.

Reset restores the last explicitly configured starting duration **paused**.
Adjustments, pausing/resuming and Clear do not replace that reset duration.
Setting a new duration does. Existing timers retain their exact values, versions
and deadlines during migration; their original starting duration is unknown, so
Reset is disabled until the GM explicitly configures it once. No duration is
guessed from a partially elapsed timer. A rejected stale action leaves the newer
timer intact; use Refresh timer and review before retrying.

## System Broadcast and privacy

System Broadcast uses the existing validated, rate-limited, idempotent manual
notification service. Global announcements now reach all current game members,
including those awaiting adventurer creation, plus the GM. They appear in
existing HUD banners/history. This does not replay earlier events or expose
targeted/private history. Text announcements do not grant achievements, loot,
saferoom access or other benefits.

029 adds GM-only `dcc_gm_console_state` and nullable `reset_seconds` on the
existing floor-state table. Snapshot/action functions enforce verified roles,
campaign boundaries and versions. Console events carry no data in Realtime;
players cannot SELECT the state or call its functions. Timer reads retain current
member access, and only the GM may write. No GM notes, map staging or draft
payloads are added to player-readable records or subscriptions.

User-facing labels are Adventurer Number and Favor. Existing storage identifiers,
historical rows and official catalog text are not rewritten.

## Acceptance

1. Open GM and player accounts on the same game. Verify only the GM receives the
   console. Confirm the player's record, inventory, chat and existing dialogs work.
2. On desktop, scroll the roster, record and alerts separately. The top bar and
   other panels must stay fixed. Check both themes and narrow-screen panel tabs.
3. In Live, open the existing Health modal and verify Damage/Healing and typed
   DR preview. Verify Mana double-click and Favor controls. Confirm authoring is
   locked. Switch to Prep, start a draft, switch Live → Prep and verify retention.
4. Choose another working floor. Confirm selected adventurer floors/resources
   remain unchanged and player timers still show their own floor. Reopen in a
   second GM session and verify saved mode/floor; test reconnect and refresh.
5. Preserve an old timer through migration. Reset must initially be disabled.
   Set 45 minutes, start, add/subtract five minutes, pause/resume, then Reset:
   expect 45 minutes paused. Try the same from stale GM controls; reject without
   overwriting the current timer. Test zero, Clear and a different floor.
6. Broadcast once. Verify current members, including a member without an
   adventurer, receive it. Verify players cannot control timers or fetch console
   state directly. Existing targeted notifications and whispers stay private.

Run `npm run check` for source tests, lint, app/Edge type checks and build.
`supabase/tests/gm_console_permissions.sql` joins the existing 26 regression
suites. Upgrade verification uses a disposable 028 clone:
`gm_console_upgrade_before.sql` → migration 029 → `gm_console_upgrade_after.sql`.
Never run test fixtures against a real campaign. Browser verification uses actual
components with synthetic storage; hosted auth/Realtime acceptance remains for
the configured environment. Final local counts are recorded in PROJECT_PLAN.md.
