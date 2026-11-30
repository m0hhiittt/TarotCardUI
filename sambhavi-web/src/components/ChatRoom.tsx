import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ChatMessage } from "../types";
import { TAROT } from "../tarot";
import { Confirm } from "./Modal";

interface Props {
  /** fetch messages (all, or only newer than afterId) */
  load: (afterId?: number) => Promise<ChatMessage[]>;
  /** send a text, or a drawn card (cardKey) */
  send: (p: { body?: string; cardKey?: string }) => Promise<ChatMessage>;
  /** wipe the conversation */
  clear: () => Promise<void>;
  /** true when the person looking at the screen is the reader (changes which side is "mine") */
  asReader?: boolean;
  placeholder: string;
  /** shown while the conversation is empty (text, or a whole block such as the "Buy Chat Access" panel) */
  empty: ReactNode;
  /** replaces the message box (locked chat, or private chat without access). Hidden while `empty` is showing. */
  blocked?: ReactNode;
  clearLabel: string;
  clearText: string;
  onActivity?: () => void;
  /** the card the visitor drew on the home page: shows a "Send card" button in the message box */
  drawnCard?: string | null;
}

const POLL_MS = 5000;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1);
  return d.toDateString() === t.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

/** A shared tarot card inside the conversation. */
export function CardBubble({ name, text }: { name: string; text: string }) {
  const c = TAROT.find((t) => t.name === name);
  return (
    <div className="cardmsg">
      <div className="cm-card" aria-hidden>{c ? <><small>{c.num}</small><div className="cm-art">{c.art}</div></> : <span>✦</span>}</div>
      <div className="cm-text"><small>Drawn card</small><b>{name}</b><p>{text.replace(new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\.\\s*"), "")}</p></div>
    </div>
  );
}

/** The conversation itself: bubbles, message box, live refresh (polls every few seconds), privacy blur and "clear chat". */
export default function ChatRoom({ load, send, clear, asReader = false, placeholder, empty, blocked, clearLabel, clearText, onActivity, drawnCard }: Props) {
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const [blur, setBlur] = useState(() => { try { return localStorage.getItem("ss_privacy_blur") === "1"; } catch { return false; } });
  const box = useRef<HTMLDivElement>(null); const stick = useRef(true); const lastId = useRef<number | undefined>(undefined);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (!incoming.length) return;
    setMsgs((cur) => { const seen = new Set(cur.map((m) => m.id)); const add = incoming.filter((m) => !seen.has(m.id)); return add.length ? [...cur, ...add] : cur; });
  }, []);
  useEffect(() => { lastId.current = msgs.length ? msgs[msgs.length - 1].id : undefined; }, [msgs]);

  // first load
  useEffect(() => {
    let live = true; setLoading(true); setError(""); setMsgs([]);
    load().then((m) => { if (live) { setMsgs(m); onActivity?.(); } }).catch((e) => live && setError(e.message)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [load, onActivity]);

  // live refresh: only asks for newer messages, and rests while the tab is hidden
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      load(lastId.current).then((m) => { if (m.length) { merge(m); onActivity?.(); } }).catch(() => { /* try again next tick */ });
    }, POLL_MS);
    return () => clearInterval(t);
  }, [load, merge, onActivity]);

  // keep the newest message in view (unless the person scrolled up to read)
  useLayoutEffect(() => { const b = box.current; if (b && stick.current) b.scrollTop = b.scrollHeight; }, [msgs, loading]);

  const deliver = async (p: { body?: string; cardKey?: string }) => {
    if (busy) return false;
    setBusy(true); setError("");
    try { const m = await send(p); stick.current = true; merge([m]); return true; } catch (er: any) { setError(er.message); return false; } finally { setBusy(false); }
  };
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const body = text.trim(); if (!body) return;
    if (await deliver({ body })) setText("");
  };
  const doClear = async () => {
    setAskClear(false);
    try { await clear(); setMsgs([]); onActivity?.(); } catch (er: any) { setError(er.message); }
  };
  const toggleBlur = () => { const v = !blur; setBlur(v); try { localStorage.setItem("ss_privacy_blur", v ? "1" : "0"); } catch { /* ignore */ } };

  const showEmpty = !loading && !msgs.length;
  const hideComposer = showEmpty && !!blocked && typeof empty !== "string";
  let prevDay = "";
  return (
    <div className="chat">
      <div className="chat-bar">
        <button className={`chip ${blur ? "on" : ""}`} onClick={toggleBlur} aria-pressed={blur} title="Blurs the messages until you hover or tap them, so people next to you cannot read them">
          {blur ? "👁 Privacy blur on" : "👁 Privacy blur"}
        </button>
        <button className="chip danger" onClick={() => setAskClear(true)} disabled={!msgs.length}>🗑 {clearLabel}</button>
      </div>

      <div className={`chat-box ${blur ? "blurred" : ""}`} ref={box} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }} aria-live="polite">
        {loading && <><div className="skeleton" /><div className="skeleton" /></>}
        {showEmpty && (typeof empty === "string" ? <p className="empty" style={{ textAlign: "center", padding: "40px 10px", margin: "auto" }}>{empty}</p> : empty)}
        {msgs.map((m) => {
          const d = dayLabel(m.createdAt); const showDay = d !== prevDay; prevDay = d;
          const mine = asReader ? m.fromReader : !m.fromReader;
          return (
            <div key={m.id}>
              {showDay && <div className="daysep"><span>{d}</span></div>}
              <div className={`bubble ${mine ? "mine" : "theirs"} ${m.kind === "card" ? "is-card" : ""}`} tabIndex={0}>
                {m.kind === "card" && m.cardKey ? <CardBubble name={m.cardKey} text={m.body} /> : <p>{m.body}</p>}
                <time>{time(m.createdAt)}</time>
              </div>
            </div>
          );
        })}
      </div>

      {error && <div className="msg err" role="alert" style={{ margin: "10px 0 0" }}>{error}</div>}

      {hideComposer ? null : blocked ? <div className="chat-blocked">{blocked}</div> : (<>
        <form className="chat-send" onSubmit={submit}>
          {!asReader && drawnCard && (
            <button type="button" className="chip card-chip" disabled={busy} onClick={() => deliver({ cardKey: drawnCard })} title="Share the card you drew on the home page">🃏 Send “{drawnCard}”</button>
          )}
          <div className="chat-input">
            <textarea rows={1} maxLength={2000} value={text} placeholder={placeholder} aria-label="Your message"
              onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px"; }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
            <button className="btn solid" disabled={busy || !text.trim()} aria-label="Send message">{busy ? "…" : "Send"}</button>
          </div>
        </form>
        <p className="hint-line">Enter to send · Shift+Enter for a new line{text.length > 1700 ? ` · ${2000 - text.length} characters left` : ""}</p>
      </>)}

      {askClear && <Confirm title={clearLabel + "?"} text={clearText} action="Yes, delete it all" onYes={doClear} onNo={() => setAskClear(false)} />}
    </div>
  );
}
