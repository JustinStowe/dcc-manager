param(
    [Parameter(Mandatory = $true)][string]$TestDatabase,
    [int]$Port = 55439
)
# Only an isolated local PostgreSQL server. Creates a NEW database; never drops
# or resets an existing database. Auth/realtime below are local test doubles.
$ErrorActionPreference = 'Stop'
if ($TestDatabase -notmatch '^dcc_test_[a-z0-9_]+$') { throw 'Use a new database name starting with dcc_test_.' }
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$connection = @('-h', '127.0.0.1', '-p', "$Port", '-U', 'postgres', '-v', 'ON_ERROR_STOP=1')
$result = & psql @connection -d postgres -c "create database $TestDatabase;" 2>&1
if ($LASTEXITCODE -ne 0) { throw ($result -join "`n") }
function Invoke-TestSql([string]$RelativePath) {
    $filePath = Join-Path $projectRoot $RelativePath
    $output = & psql @connection -d $TestDatabase -f $filePath 2>&1
    if ($LASTEXITCODE -ne 0) { throw (($output | Select-Object -Last 22) -join "`n") }
    Write-Output "PASS $RelativePath"
}
Invoke-TestSql 'scripts/test-database-bootstrap.sql'
foreach ($migration in (Get-ChildItem (Join-Path $projectRoot 'supabase/migrations') -Filter '*.sql' | Sort-Object Name)) {
    if ($migration.Name -match '0019_') { Invoke-TestSql 'supabase/tests/progression_upgrade_before.sql' }
    Invoke-TestSql "supabase/migrations/$($migration.Name)"
    # This fixture compares the 018 row shape with 019/020. Later migrations add
    # intentional columns, so verify and clean it up at its own upgrade boundary.
    if ($migration.Name -match '0020_') { Invoke-TestSql 'supabase/tests/progression_upgrade_after.sql' }
}
foreach ($suite in @(
    'progression_rules',
    'progression_permissions',
    'system_ai_permissions',
    'third_floor_permissions',
    'level_advancement_permissions',
    'effect_templates_permissions',
    'effects_live_permissions',
    'encounter_permissions',
    'sheet_controls_permissions',
    'equipment_hotlist_permissions',
    'learned_skills_permissions',
    'typed_defenses_permissions',
    'selection_delivery_permissions',
    'hud_notifications_permissions',
    'safe_room_permissions',
    'safe_room_queries',
    'saferoom_status_permissions',
    'crawler_menus_chat_permissions',
    'chat_history_actions',
    'exploration_permissions',
    'exploration_rules',
    'floor_ai_permissions',
    'floor_layout_install',
    'dual_map_permissions',
    'shared_map_pins',
    'map_copilot_staging',
    'gm_console_permissions',
    'gm_roster_permissions',
    'gm_dispatch_permissions',
    'gm_workspace_permissions',
    'combat_actions_permissions',
    'dying_recovery',
    'ongoing_conditions',
    'rest_recovery',
    'field_treatment',
    'healing_consumables',
    'inventory_healing_potions',
    'potion_policy',
    'action_economy',
    'expanded_weapons_spells',
    'live_combat',
    'monster_numbering',
    'encounter_generator',
    'bulk_map_terrain'
)) {
    Invoke-TestSql "supabase/tests/$suite.sql"
}
