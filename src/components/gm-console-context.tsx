'use client';
import { createContext, useContext, type ReactNode } from 'react';
import styles from '@/styles/gm-console.module.css';
export const GmConsoleContext = createContext<{ authoring: boolean; pending: boolean } | null>(null);
/** Player/creation screens have no console provider and retain their behavior. */
export function GmPrepOnly({ children }: { children: ReactNode }) {
  const console = useContext(GmConsoleContext); return <fieldset className={styles.prepOnly} hidden={!!console && !console.authoring} disabled={!!console && !console.authoring}>{children}</fieldset>;
}
export function GmReferenceRecord({ children, operations }: { children: ReactNode; operations: ReactNode }) {
  const console = useContext(GmConsoleContext), locked = !!console && !console.authoring;
  return <><section className={styles.vitals} aria-label="Live adventurer controls"><p>{locked ? 'Live mode · session vitals stay available. Switch to Prep to edit the reference record.' : 'Session vitals · the full record is editable below.'}</p>{operations}</section><fieldset disabled={locked} className={styles.reference}>{children}</fieldset></>;
}
