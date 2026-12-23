"use client";
import { useState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import styles from "./support.module.css";
export function SubmitButton({ children, secondary = false, disabled = false }: { children: React.ReactNode; disabled?: boolean; secondary?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending || disabled} className={secondary ? styles.secondary : styles.primary}>{pending ? "Spremanje…" : children}</button>;
}

export function ConfirmDeleteButton({ action, itemName }: { action: () => Promise<void>; itemName: string }) {
  return <form action={action} onSubmit={event => {
    if (!window.confirm(`Obrisati uputu „${itemName}”? Ova se radnja ne može poništiti.`)) event.preventDefault();
  }}>
    <SubmitButton secondary>Obriši uputu</SubmitButton>
  </form>;
}
export function ReplyComposer({ action, suggestion, disabled }: { action: (data: FormData) => Promise<void>; suggestion: string | null; disabled: boolean }) {
  const [text, setText] = useState("");
  return <form action={action} className={styles.composer}>
    {suggestion && !disabled && <details><summary>Prijedlog odgovora</summary><p className={styles.pre}>{suggestion}</p><button type="button" className={styles.secondary} onClick={() => setText(suggestion)}>Upotrijebi prijedlog</button></details>}
    <label htmlFor="reply">Vaš odgovor</label>
    <textarea id="reply" name="replyText" placeholder="Napišite poruku gostu…" rows={3} required maxLength={4096} value={text} onChange={e => setText(e.target.value)} disabled={disabled} />
    <div className={styles.row}><small>Slanjem preuzimate razgovor od asistenta.</small><SubmitButton disabled={disabled || !text.trim()}>Pošalji poruku</SubmitButton></div>
    {disabled && <p role="status">Odgovaranje je dostupno nakon nove poruke gosta. Prošlo je više od 24 sata ili broj gosta nije dostupan.</p>}
  </form>;
}

export function MessageHistory({ children, latest }: { children: React.ReactNode; latest: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if(ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [latest]);
  return <div ref={ref} className={styles.messages}>{children}</div>;
}
