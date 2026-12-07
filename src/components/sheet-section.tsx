import type { ReactNode } from 'react';
import styles from '@/styles/sheet-section.module.css';
import { DeferredDetails } from './deferred-details';

export function SheetSection({title,children,defer=false}:{title:string;children:ReactNode;defer?:boolean}){
  if(defer)return <DeferredDetails className={styles.section} summary={<summary className={styles.heading}><h3>{title}</h3><span className={styles.indicator} aria-hidden="true" /></summary>}><div className={styles.body}>{children}</div></DeferredDetails>;
  return <details className={styles.section}><summary className={styles.heading}><h3>{title}</h3><span className={styles.indicator} aria-hidden="true" /></summary><div className={styles.body}>{children}</div></details>;
}
