'use client';
import { createContext } from 'react';
import type { SheetContext } from '@/controllers/use-sheet-mutation';
/** Optional console transport; existing sheets keep their Server Action path. */
export const SheetMutationContext=createContext<null|{save(context:SheetContext,operation:string,payload:Record<string,unknown>):Promise<{error:string|null}>;saved(id:string):void}>(null);
