'use client';

import { useState, type ChangeEvent } from 'react';
import type { StoryOption } from '@/domain/tutorial-story-options';
import styles from '@/styles/campaign.module.css';

const CUSTOM = '__custom';

interface StoryChoiceFieldProps<Key extends string> {
  field: Key;
  label: string;
  value: string;
  options: readonly StoryOption[];
  maxLength: number;
  onChange: (field: Key, value: string) => void;
}

export function StoryChoiceField<Key extends string>({ field, label, value, options, maxLength, onChange }: StoryChoiceFieldProps<Key>) {
  const [custom, setCustom] = useState(() => value !== '' && !options.some((option) => option.value === value));
  const preset = options.find((option) => option.value === value);
  function handleSelect(event: ChangeEvent<HTMLSelectElement>) {
    const next = event.target.value;
    setCustom(next === CUSTOM);
    // Switching to custom keeps the current text so a pregen answer can be edited.
    if (next !== CUSTOM) onChange(field, next);
  }
  function handleText(event: ChangeEvent<HTMLTextAreaElement>) {
    onChange(field, event.target.value);
  }
  return (
    <>
      <label>{label}
        <select value={custom ? CUSTOM : preset?.value ?? ''} onChange={handleSelect}>
          <option value="">None</option>
          {options.map((option) => <option key={option.label} value={option.value}>{option.label}</option>)}
          <option value={CUSTOM}>Write my own…</option>
        </select>
      </label>
      {custom
        ? <label>{label} (custom)<textarea value={value} onChange={handleText} maxLength={maxLength} rows={3} /></label>
        : preset?.value.includes('\n') && <p className={styles.notes}>{preset.value}</p>}
    </>
  );
}
