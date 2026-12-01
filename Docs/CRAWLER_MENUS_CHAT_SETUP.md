# Crawler Menus and Haptic Link (025)

## Install

Apply **202611270025_crawler_menus_chat.sql** after **024** in the same Supabase
project. Migration 024 is the existing bulk saferoom update; if only 023 has been
applied, apply 024 first. Refresh the app after installation. No environment
variables, provider calls, new packages or account setup are needed.

025 creates empty floor briefing, chat setting, message and read-state tables.
It preserves existing crawler/profile data and versions, advancement/selection
reconciliation, rewards, claim receipts, saferoom status, timers and notifications.
It does not import history, grant rewards, open rooms or enable the action feed.

## Crawler Menus

Open **Crawler Menus** in the existing HUD.

- **Party Roster:** current members' official crawlers, showing only name, crawler
  number, level and Health percentage. Detailed sheets, inventories, skills and
  stories keep their existing owner/GM permissions. Archived prototype crawlers
  and crawlers belonging to departed members do not appear in this summary.
- **Floor Status:** the selected crawler's shared floor timer, published rules
  and discovered saferoom references. The GM can open the existing timer controls;
  players can view the timer. Under **Publish floor status · GM**, enter public
  rules, optionally add/remove discovered saferoom names/notes, then publish.
  Everything in this form is visible to the game. Limit: 30 rooms per floor.
- **Lore & Notes:** the selected, already-authorized crawler's original Trauma,
  Loose Ends, Regret and starting gear notes. These moved from the vertical sheet;
  their saved values are unchanged. Starting gear notes are separate from the
  current inventory. A player cannot select another crawler's private notes.

Publishing a saferoom discovery is a public reference only. Use **Players &
saferoom** for actual access; migration 024's current-floor loot/point-spending
behavior remains in place. Publishing rules never runs game mechanics or calls AI.
Conflicting briefing saves fail safely; reopen the controls to use the latest version.

## Haptic Link

The bottom-right pill starts minimized and shows unread incoming messages. Open
it and choose **Party** or a member under **Conversation**. Party text is visible
to current game members. Whispers are visible only to their sender and recipient:
the GM has no inspection bypass for a player-to-player whisper. The service does
not read emails, account writeups or other players' full crawler sheets for chat.

Compose plain text and press **Send to party** or **Send whisper**. Text is never
rendered as HTML. An unchanged retry reuses its request ID to avoid duplicates;
editing a failed draft creates a new send. Limits: 2,000 characters and 30 sends
per minute per account/game. Errors preserve the draft and provide a refresh action.

Each conversation retains its own unsent draft within the current page. Minimize,
reopen, switch conversations and ordinary live updates preserve it. Changing the
selected crawler/floor in the same game/account also keeps chat mounted. Full
navigation, reload, logout or closing the page clears unsent text; drafts are not
persisted in browser storage. Saved messages survive reconnects and refreshes.

Chat loads 40 messages per page. Use **Older messages** to browse history, then
**Newest messages** to return. Incoming messages do not steal focus or pull a
reader away from older history. Chat updates independently of unfinished sheet
forms, using existing private invalidations and 15-second visible-page recovery.
Hiding chat causes no automatic acknowledgement. An expanded, visible latest
conversation at the bottom acknowledges its received messages; **Mark conversation
read** is also available. Read state is independent per conversation and account;
the server clamps acknowledgements so future arrivals remain unread. Own messages
and action lines do not add unread badges.

Leaving a game revokes access to its chat. Remaining participants can still read
their own whisper history with a departed member; that contact is labeled **left
game** and new sends are disabled. Current members can read the game's Party
history. There is no message editing, deletion, typing indicator, sound or push
notification in this phase.

## Optional party action feed

The GM expands **Party action feed · GM** in Haptic Link and checks **Publish
future action lines**. It starts **off**. This explicitly shares the following
future successful actions with the party:

- Spell names and actual paid Mana costs, including Quick Slot casts.
- Consumed item names and the quantity used, including Quick Slot consumables.
- Platinum, Legendary and Celestial box opening names/tiers. Box contents,
  guide/AI commentary and item receipts are excluded.

There is one line per successful operation. Existing resource/inventory actions
remain responsible for their normal effects; chat neither spends a second cost
nor regrants benefits. Failed/stale attempts create no line. Historical imports
and enabling the feed produce no replay. Turn it off to stop future lines.
Players may hide action lines locally with **Show action lines**. This affects
presentation only, since the GM has already published those lines to the party.

## Hosted GM/player acceptance

After applying 025, use the GM and two players in separate signed-in sessions.
Use test messages and reviewed test actions appropriate for your game.

1. Check the existing sheet, dashboard/account navigation, encounter launcher,
   inventory, Safe Room and bulk saferoom controls still work. Existing crawler
   stats, resources, Race/Class benefits and rewards must be unchanged.
2. Open Crawler Menus in all sessions. Confirm the four-field party summary, then
   change a crawler's Health/level with existing controls and watch the summary
   update. Players must still have access only to their own detailed sheet.
3. As GM publish a public rule and discovered saferoom. Both players should see
   them; neither player should have publishing controls. The discovery must not
   open actual saferoom access. Open Floor Status's timer controls and verify GM
   edit/pause/resume and player read-only behavior using the existing timer.
4. In Lore & Notes verify each player's saved story/starting gear. The GM sees
   the selected crawler's notes. None of these notes should appear in Party chat
   or another player's summary. Confirm the old permanent story section is gone.
5. Send a Party message and GM↔player whispers. Then send player A↔player B
   whispers: only A and B should see them, with no copy or whisper unread badge
   for the GM. Check a separate game has neither contacts nor messages from this one.
6. Leave a draft, minimize/reopen, switch conversations and return. Receive a
   message while editing a sheet form or chat draft: text/focus should survive.
   Try a failed/offline send and retry; preserve the draft and save one copy of
   an unchanged send. Refresh afterward to verify saved message persistence.
7. Check unread counts while minimized, acknowledge Party and a whisper separately,
   and receive another message afterward. Reading one thread must not clear the
   other. Browse enough test history for **Older messages**, then return to newest.
8. Confirm the action feed starts off. Enable it as GM, use a supported Quick Slot
   Spell/consumable and open a reviewed high-tier test box. Verify one compact
   line per success, original resource changes exactly once, no sealed contents
   in chat and no history replay. Hide action lines locally, then turn the feed off.
9. Check both themes and a narrow phone viewport: minimize chat to reclaim the
   sheet, open each drawer tab and confirm fields remain usable without horizontal
   overflow. Reconnecting should restore saved messages without opening the dock.

## Recorded local verification

`npm run check` passed **1,303 tests** (four optional provider tests skipped),
lint, typecheck and production build. All eighteen isolated SQL suites and the
024→025 preservation fixture passed. Browser preview verified real menus/chat
components with synthetic storage, draft/send recovery, incoming messages without
focus loss, GM/player controls and both themes at desktop/390px sizes. No browser
errors were recorded. Authenticated multi-account/reconnect checks above still
require the hosted environment. No hosted migration or real campaign message was
sent by the assistant. See PROJECT_PLAN.md for the milestone record.

Run fixture SQL only in a disposable test database. The two new rollback suites
are `crawler_menus_chat_permissions.sql` and `chat_history_actions.sql`; all sixteen
earlier suites (including `saferoom_status_permissions.sql`) remain applicable.
For an upgrade check, clone a database with existing data through 024, run
`table_session_upgrade_before.sql`, apply 025, then run
`table_session_upgrade_after.sql`. The before fixture adds synthetic historical
rewards/access in that disposable clone and snapshots every existing project row.
Do not run these fixture scripts against a live game.

Exploration Radar/Map is implemented in 026; see `EXPLORATION_RADAR_SETUP.md`.
Its Safe Room pins and Floor Status discoveries remain separate explicit GM
references; neither changes actual saferoom access. On November 29, 2026, the
user confirmed chat works and requested the exploration phase.
