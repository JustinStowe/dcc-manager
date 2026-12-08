'use client';
import { memo,useState } from 'react';
import { DualScaleMap } from './dual-scale-map';
import { GmMapNotes } from './gm-map-notes';
import type { GmWorkspaceSnapshot } from '@/domain/gm-workspace';
import type { WorkspaceSave } from './gm-loot-forge';
function FloorStage({campaignId,floor,active,authoring,notes,pending,save,onPending,onOpen,onClose}:{campaignId:string;floor:number;active:boolean;authoring:boolean;notes:readonly GmWorkspaceSnapshot['notes'][number][];pending:boolean;save:WorkspaceSave;onPending(value:boolean):void;onOpen():void;onClose():void}){
 const [point,setPoint]=useState<{x:number;y:number}|null>(null);
 return <DualScaleMap campaignId={campaignId} floor={floor} isGm embedded open={active} active={active} onOpen={onOpen} onClose={onClose} prepMode={authoring} showMinimap={false} onPending={onPending} onSelectTile={setPoint} annotations={notes.filter(n=>n.floor===floor)} gmLayer={<GmMapNotes floor={floor} point={point} notes={notes} pending={pending} authoring={authoring} save={save}/>}/>;
}
export const GmFloorStage=memo(FloorStage);
