'use client';
import { dispatchSnapshotSchema,dispatchCommandSchema } from '@/domain/gm-dispatch';
import { usePrivateDesk } from './use-private-desk';
export function useGmDispatch(campaignId:string,changed:()=>void){return usePrivateDesk(campaignId,'dispatch',dispatchSnapshotSchema,dispatchCommandSchema,command=>{if(['send','send-now','map-send'].includes(command.operation))changed();});}
