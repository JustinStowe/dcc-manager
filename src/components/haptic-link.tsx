'use client';
import { v4 as uuidv4 } from 'uuid';
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type UIEvent } from 'react';
import { changeChat, readChat } from '@/app/campaign/table-session-actions';
import { useSessionRead } from '@/controllers/use-session-read';
import { announceFormSaved } from '@/controllers/live-edit-guard';
import { chatThreadKey, shouldReadConversation, type ChatCommand, type ChatQuery } from '@/domain/table-session';
import styles from '@/styles/table-session.module.css';

export function HapticLink({ campaignId, userId, isGm,embedded=false,active=true }: { campaignId: string; userId: string; isGm: boolean;embedded?:boolean;active?:boolean }) {
  const [expanded, setExpanded] = useState(embedded), [query, setQuery] = useState<ChatQuery>({ partnerId: null, includeActions: true });
  const [drafts, setDrafts] = useState<Record<string, string>>({}), [pending, setPending] = useState(false), [error, setError] = useState<string | null>(null);
  const [atLatest, setAtLatest] = useState(true);
  const requests = useRef<Record<string, { id: string; body: string }>>({}), locked = useRef(false), acknowledged = useRef(''), list = useRef<HTMLOListElement>(null), lastPage = useRef('');
  const panelId = useId(), queryKey = JSON.stringify(query), thread = chatThreadKey(query.partnerId), draft = drafts[thread] ?? '';
  const read = useCallback(() => readChat(campaignId, JSON.parse(queryKey)), [campaignId, queryKey]);
  const state = useSessionRead(`${campaignId}:${queryKey}`, read), snapshot = state.snapshot;
  const refresh = state.refresh;
  const previous = state.previous?.selfId === userId ? state.previous : null;
  const contacts = snapshot?.contacts ?? previous?.contacts ?? [], unread = snapshot?.unread ?? previous?.unread;
  const peer = contacts.find(c => c.userId === query.partnerId), writable = !query.partnerId || peer?.active === true;
  const head = snapshot?.head ?? '0', threadUnread = snapshot?.threadUnread ?? 0;
  useEffect(() => {
    if (!shouldReadConversation(expanded && active && atLatest, query.before, document.visibilityState === 'visible', threadUnread)) return;
    const key = `${thread}:${head}`; if (acknowledged.current === key) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      acknowledged.current = key;
      void changeChat(campaignId, { operation: 'read', partnerId: query.partnerId, through: head }).then(result => { if (result.error && acknowledged.current === key) acknowledged.current = ''; if (!disposed) { if (result.error) setError(result.error); else refresh(); } }).catch(() => { if (acknowledged.current === key) acknowledged.current = ''; if (!disposed) setError('Read acknowledgement could not reconnect. Your draft is preserved.'); });
    }, 250);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [campaignId, expanded, active, atLatest, query.before, query.partnerId, thread, head, threadUnread, refresh, snapshot]);
  useEffect(() => {
    const box = list.current; if (!box || !expanded || !snapshot) return;
    const page = `${thread}:${query.before ?? 'latest'}`;
    if (lastPage.current !== page) box.scrollTop = query.before ? 0 : box.scrollHeight;
    else if (!query.before && atLatest) box.scrollTop = box.scrollHeight;
    lastPage.current = page;
  }, [expanded, snapshot, thread, query.before, atLatest]);
  async function act(command: ChatCommand) {
    if (locked.current) return false;
    locked.current = true; setPending(true); setError(null);
    try { const result = await changeChat(campaignId, command); if (result.error) { setError(result.error); return false; } state.refresh(); return true; }
    catch { setError('Message could not be saved. Your draft is preserved.'); return false; }
    finally { locked.current = false; setPending(false); }
  }
  function toggle() { setExpanded(value => !value); }
  function minimize() { setExpanded(false); }
  function keyboard(event: KeyboardEvent<HTMLElement>) { if (event.key === 'Escape'&&!embedded) { event.stopPropagation(); minimize(); } }
  function recipient(event: ChangeEvent<HTMLSelectElement>) { const partnerId = event.target.value || null; setAtLatest(true); setQuery(q => ({ ...q, partnerId, before: undefined })); }
  function edit(event: ChangeEvent<HTMLTextAreaElement>) { const value = event.target.value; setDrafts(current => ({ ...current, [thread]: value })); }
  function actions(event: ChangeEvent<HTMLInputElement>) { const includeActions = event.target.checked; setQuery(q => ({ ...q, includeActions, before: undefined })); setAtLatest(true); }
  function older() { if (snapshot?.messages.length) { const before = snapshot.messages.at(-1)!.sequence; setAtLatest(false); setQuery(q => ({ ...q, before })); } }
  function newest() { setAtLatest(true); setQuery(q => ({ ...q, before: undefined })); if (list.current) list.current.scrollTop = list.current.scrollHeight; }
  function scroll(event: UIEvent<HTMLOListElement>) { const box = event.currentTarget; setAtLatest(box.scrollHeight - box.clientHeight - box.scrollTop < 32); }
  async function markRead() { if (snapshot) await act({ operation: 'read', partnerId: query.partnerId, through: snapshot.head }); }
  async function feed(event: ChangeEvent<HTMLInputElement>) { if (snapshot) await act({ operation: 'settings', actionFeed: event.target.checked, version: snapshot.settings.version }); }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!draft.trim() || !snapshot || !writable) return;
    const form = event.currentTarget, body = draft;
    // Retry an unchanged message safely. An edited draft is a new message, even
    // when the previous acknowledgement was lost after the database committed.
    if (requests.current[thread]?.body !== body) requests.current[thread] = { id: uuidv4(), body };
    if (await act({ operation: 'send', requestId: requests.current[thread].id, recipientId: query.partnerId, body })) {
      delete requests.current[thread]; setDrafts(current => current[thread] === body ? { ...current, [thread]: '' } : current);
      announceFormSaved(form); newest();
    }
  }
  const partyUnread = Math.max(0, (unread ?? 0) - contacts.reduce((sum, c) => sum + c.unread, 0));
  return <aside className={embedded?`${styles.hapticDock} ${styles.embeddedChat}`:styles.hapticDock} aria-label="Haptic Link" onKeyDown={keyboard}>
    <div id={panelId} hidden={!expanded} className={styles.chatPanel}>
      <header className={styles.chatHeading}><h2>Haptic Link</h2>{!embedded&&<button type="button" onClick={minimize}>Minimize</button>}</header>
      <fieldset disabled={pending} className={styles.chatFields}>
        <label>Conversation<select value={query.partnerId ?? ''} onChange={recipient}><option value="">Party{partyUnread ? ` · ${partyUnread} unread` : ''}</option>{contacts.map(c => <option key={c.userId} value={c.userId}>{c.name}{c.active ? '' : ' · left game'}{c.unread ? ` · ${c.unread} unread` : ''}</option>)}</select></label>
        <p className={styles.privacy}>{query.partnerId ? 'Private whisper · sender and recipient only' : 'Party · visible to this game'}</p>
        {!query.partnerId && <label className={styles.check}><input type="checkbox" checked={query.includeActions} onChange={actions} /> Show action lines</label>}
        <div className={styles.chatActions}>{snapshot?.hasMore && <button type="button" onClick={older}>Older messages</button>}{(query.before || !atLatest) && <button type="button" onClick={newest}>Newest messages</button>}{threadUnread > 0 && <button type="button" onClick={markRead}>Mark conversation read</button>}</div>
      </fieldset>
      <ol className={styles.messages} ref={list} onScroll={scroll} aria-label="Conversation messages">{snapshot ? [...snapshot.messages].reverse().map(m => <li key={m.sequence} data-kind={m.kind} data-self={m.senderId === userId}><div><strong>{m.kind === 'action' ? 'System' : m.senderId === userId ? query.partnerId ? `You → ${m.recipient}` : 'You' : m.sender}</strong><time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleTimeString('en-US', { timeZone: 'UTC' })} UTC</time></div><p>{m.body}</p></li>) : <li>Loading conversation…</li>}{snapshot && !snapshot.messages.length && <li>No messages in this conversation yet.</li>}</ol>
      {(error || state.error) && <p role="alert" className={styles.chatError}>{error || state.error} <button type="button" onClick={state.refresh}>Refresh chat</button></p>}
      <form onSubmit={send} aria-label="Send Haptic Link message"><fieldset disabled={pending} className={styles.chatFields}><label>{query.partnerId ? 'Whisper' : 'Party message'}<textarea value={draft} onChange={edit} maxLength={2000} rows={3} required /></label>{!writable && <p>This member left the game. Existing whispers remain available to you; new messages are disabled.</p>}<button type="submit" disabled={!snapshot || !writable || !draft.trim()}>{pending ? 'Sending…' : query.partnerId ? 'Send whisper' : 'Send to party'}</button></fieldset></form>
      {isGm && <details className={styles.feedSettings}><summary>Party action feed · GM</summary><label className={styles.check}><input type="checkbox" disabled={pending || !snapshot} checked={snapshot?.settings.actionFeed ?? false} onChange={feed} /> Publish future action lines</label><p>Shares Spell names and paid Mana costs, used consumable names and Platinum-or-higher box openings with the party. Contents, personal notes and whispers stay private. Off by default; no replay.</p></details>}
    </div>
    {!embedded&&<button type="button" className={styles.chatPill} aria-expanded={expanded} aria-controls={panelId} onClick={toggle}>Haptic Link <span>{unread === undefined ? '…' : unread > 99 ? '99+' : unread} unread</span></button>}
  </aside>;
}
