begin;
\ir progression_fixture.sql
reset role;update public.dcc_crawlers set current_segments=4,version=gen_random_uuid() where id=current_setting('dcc_test.pg_id')::uuid;
set local role authenticated;select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_inventory_action(id,version,'add',null,'{"name":"Policy Healing Potion","kind":"consumable","effect":"healing-five","gearSlot":"none","quantity":8,"notes":"Standard five-slot potion"}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select set_config('dcc_test.hp',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.pg_id')::uuid and i->>'name'='Policy Healing Potion'),true);
select set_config('dcc_test.mp',(select i->>'id' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.pg_id')::uuid and i->>'effect'='mana-full'),true);
select public.dcc_loadout_action(id,version,'assign',3,'item',current_setting('dcc_test.mp')) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
select public.dcc_loadout_action(id,version,'assign',4,'item',current_setting('dcc_test.hp')) from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;
create function pg_temp.hs() returns jsonb language sql as $$select public.dcc_healing_snapshot(current_setting('dcc_test.pg_game')::uuid,current_setting('dcc_test.pg_id')::uuid,current_setting('dcc_test.pg_id')::uuid)$$;
create function pg_temp.hc() returns jsonb language sql as $$select jsonb_build_object('requestId',gen_random_uuid(),'actorId',s#>'{actor,id}','actorVersion',s#>'{actor,version}','targetId',s#>'{target,id}','targetVersion',s#>'{target,version}','encounterVersion',s->'encounterVersion','itemId',current_setting('dcc_test.hp'),'operation','heal','reason','Automatic saved-state potion validation.') from(select pg_temp.hs() s) q$$;
create function pg_temp.hp(c jsonb) returns jsonb language sql as $$select public.dcc_healing_preview(current_setting('dcc_test.pg_game')::uuid,c)$$;
create function pg_temp.heal(c jsonb default null,p jsonb default null) returns void language plpgsql as $$declare j jsonb:=coalesce(c,pg_temp.hc());begin perform public.dcc_healing_commit(current_setting('dcc_test.pg_game')::uuid,j,coalesce(p,pg_temp.hp(j)),true);end$$;
create function pg_temp.mana(hotlist boolean default false) returns void language plpgsql as $$declare r public.dcc_crawlers%rowtype;begin select * into r from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;if hotlist then perform public.dcc_loadout_action(r.id,r.version,'use',3);else perform public.dcc_inventory_action(r.id,r.version,'drink-mana',current_setting('dcc_test.mp')::uuid);end if;end$$;
create function pg_temp.drain() returns void language sql as $$select public.dcc_sheet_action(id,version,'mana','{"value":0}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid$$;
create function pg_temp.wound() returns void language sql as $$select public.dcc_sheet_action(id,version,'damage','{"parts":[{"type":"Armor Piercing","amount":10}]}') from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid$$;
create function pg_temp.next(n integer default 1) returns void language plpgsql as $$begin for i in 1..n loop perform public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'next');end loop;end$$;
create function pg_temp.effect(label text,enabled boolean) returns void language plpgsql as $$declare r public.dcc_crawlers%rowtype;ident text;begin
 select * into r from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid;select i->>'id' into ident from jsonb_array_elements(r.tracked_effects) i where i->>'name'=label;
 if ident is null then perform public.dcc_effect_action(r.id,r.version,'add',jsonb_build_object('definition',jsonb_build_object('name',label,'kind','condition','source','Core potion policy fixture','notes','','active',enabled,'remainingRounds',null,'modifiers','{"strength":0,"intelligence":0,"constitution":0,"dexterity":0,"charisma":0}'::jsonb,'defenses','{}'::jsonb)));
 else perform public.dcc_effect_action(r.id,r.version,'toggle',jsonb_build_object('id',ident,'active',enabled));end if;
end$$;
-- No flags or timing restriction outside combat, for either inventory or Hotlist.
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.drain();select pg_temp.mana();select pg_temp.heal();select pg_temp.wound();
select pg_temp.drain();select pg_temp.mana(true);select pg_temp.heal();select pg_temp.wound();
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,slots}'='4','Outside-combat repeat healing failed.');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select pg_temp.pg_assert((select count(*)=0 from public.dcc_potion_round_usage),'Outside combat wrote a round cooldown.');
-- Current actor conditions, not client flags, control both potion types.
do $$declare label text;begin
 foreach label in array array['Unconscious','Asleep','Sleeping','Paralyzed','Enraged','Shocked'] loop
  perform set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);perform pg_temp.effect(label,true);
  perform set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);perform pg_temp.drain();
  perform pg_temp.pg_error('select pg_temp.mana()','22023');perform pg_temp.pg_error('select pg_temp.mana(true)','22023');perform pg_temp.pg_error('select pg_temp.hp(pg_temp.hc()||''{"eligibilityReviewed":true,"timingReviewed":true}'')','22023');
  perform set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);perform pg_temp.effect(label,false);
 end loop;
end$$;
select pg_temp.pg_assert((select i->>'quantity'='6' from public.dcc_crawlers c,jsonb_array_elements(c.inventory) i where c.id=current_setting('dcc_test.pg_id')::uuid and i->>'id'=current_setting('dcc_test.hp')),'Impaired use spent Healing Potions.');
do $$declare label text;begin
 foreach label in array array['Stunned','Held','Fatigued','Blinded','Muted','Staggered','Sepsis','Shit-Faced','Take Down','Woozy'] loop perform pg_temp.effect(label,true);perform pg_temp.pg_assert(pg_temp.hs()#>'{actor,availability,impaired}'='false','A penalty-only condition was treated as unconsciousness/impairment.');end loop;
end$$;
-- Enter combat: Mana has normal Action timing; Healing retains its Interrupt.
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,null,'start',null,null,null,'mob');
select public.dcc_encounter_add_crawlers(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),array[current_setting('dcc_test.pg_id')::uuid]);
select pg_temp.next();
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.mana()','22023');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);select pg_temp.next(2);
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select set_config('dcc_test.command',pg_temp.hc()::text,true);select set_config('dcc_test.preview',pg_temp.hp(current_setting('dcc_test.command')::jsonb)::text,true);
-- A failed cooldown write must roll back the preceding Mana consumption too.
reset role;
create function pg_temp.reject_potion_record() returns trigger language plpgsql as $$begin raise exception 'Simulated ledger rejection' using errcode='22023';end$$;
create trigger reject_potion_record before insert or update on public.dcc_potion_round_usage for each row execute function pg_temp.reject_potion_record();
set local role authenticated;
select set_config('dcc_test.mana_before',(select inventory::text from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),true);
select pg_temp.pg_error('select pg_temp.mana(true)','22023');
select pg_temp.pg_assert((select inventory::text=current_setting('dcc_test.mana_before') and tutorial_profile->>'mana'='0' from public.dcc_crawlers where id=current_setting('dcc_test.pg_id')::uuid),'Failed ledger write partially consumed/restored Mana.');
reset role;drop trigger reject_potion_record on public.dcc_potion_round_usage;set local role authenticated;
select pg_temp.mana(true); -- round 1, Hotlist consumption
select pg_temp.pg_error('select pg_temp.heal(current_setting(''dcc_test.command'')::jsonb,current_setting(''dcc_test.preview'')::jsonb)','40001');
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');select pg_temp.drain();select pg_temp.pg_error('select pg_temp.mana()','22023');
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,lastPotionRound}'='1','Mana Hotlist use was not recorded in shared cooldown.');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);select pg_temp.next(5);
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.pg_error('select pg_temp.hp(pg_temp.hc())','22023');select pg_temp.pg_error('select pg_temp.mana()','22023');
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);select pg_temp.next(5);
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.heal(); -- round 3, Healing blocks Mana as well
select pg_temp.pg_error('select pg_temp.mana()','22023');
select pg_temp.pg_assert(pg_temp.hs()#>>'{target,lastPotionRound}'='3','Healing did not update shared cooldown.');
-- Ending combat ignores the old round gate immediately, but preserves the record.
select set_config('request.jwt.claim.sub','c1911111-1111-4111-8111-111111111111',true);
select public.dcc_encounter_action(current_setting('dcc_test.pg_game')::uuid,(select version from public.dcc_encounters where campaign_id=current_setting('dcc_test.pg_game')::uuid),'end');
select set_config('request.jwt.claim.sub','c1922222-2222-4222-8222-222222222222',true);
select pg_temp.mana();select pg_temp.wound();select pg_temp.heal();
select pg_temp.pg_assert(pg_temp.hs()#>'{target,lastPotionRound}'='null','Ended encounter still restricts potions.');
-- Owners cannot forge or erase the cooldown to bypass a known round.
select pg_temp.pg_error('delete from public.dcc_potion_round_usage','42501');
select pg_temp.pg_error('select dcc_private.record_potion(current_setting(''dcc_test.pg_game'')::uuid,current_setting(''dcc_test.pg_id'')::uuid)','42501');
select pg_temp.pg_assert((select count(*)=0 from public.dcc_potion_round_usage),'Owner read raw GM cooldown data.');
rollback;
