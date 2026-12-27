import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { workspaceSnapshotSchema,type WorkspaceCommand } from '@/domain/gm-workspace';
import { DispatchError } from './supabase-gm-dispatch';
function fail(e:{code?:string}){throw new DispatchError(e.code==='42501'?403:e.code==='40001'?409:e.code==='54000'?429:400,e.code==='PGRST202'?'Workspace tools unavailable. Apply migration 033.':e.code==='42501'?'GM access required.':e.code==='40001'?'This record changed. Refresh and review before trying again.':'Check the fields, recipients and available queue space. This attempt made no changes.');}
export async function readGmWorkspace(game:string){const db=createClient(await cookies()),{data,error}=await db.rpc('dcc_gm_workspace_snapshot',{p_campaign_id:game});if(error)fail(error);workspaceSnapshotSchema.parse(data);return data;}
export async function writeGmWorkspace(game:string,command:WorkspaceCommand){const db=createClient(await cookies()),{error}=await db.rpc('dcc_gm_workspace_action',{p_campaign_id:game,p_command:command});if(error){if(command.operation==='encounter-populate'&&(error.code==='PGRST202'||error.code==='22023'))throw new DispatchError(400,'Encounter not loaded. Apply migration 052, then check that this is round 1 of a fresh Mob tracker with no adversaries, the same party size and valid catalog groups.');fail(error);}}
