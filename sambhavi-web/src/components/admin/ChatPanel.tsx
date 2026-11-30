import { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi } from "../../api";
import { useApp } from "../../ctx";
import { fmtDateTime, inr } from "../../util";
import ChatRoom from "../ChatRoom";
import { Confirm } from "../Modal";
import ChatAccessPanel from "./ChatAccessPanel";
import type { Channel, ChatSettings, Conversation } from "../../types";

type View = "inbox" | "access";
type Filter = "all" | Channel;
const key = (r: { userId: string; channel: Channel }) => `${r.userId}:${r.channel}`;
const timeLeft = (iso: string) => {
  const ms = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z").getTime() - Date.now();
  if (ms <= 0) return "ended";
  const m = Math.ceil(ms / 60000), h = Math.floor(m / 60);
  return h >= 1 ? `${h}h ${m % 60}m left` : `${m} min left`;
};

/** The reader's chat area: inbox (Normal + Private conversations) and "Access & pricing". */
export default function ChatPanel({ startUserId }: { startUserId?: string }) {
  const { refreshUnread, toast } = useApp();
  const [view, setView] = useState<View>("inbox");
  const [rooms, setRooms] = useState<Conversation[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState(""); const [selKey, setSelKey] = useState<string | null>(null);
  const [price, setPrice] = useState<ChatSettings | null>(null);
  const [ask, setAsk] = useState<null | "lock" | "unlock" | "delete" | "end">(null);
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false);

  const reloadRooms = useCallback(() => {
    adminApi.chatRooms().then((r) => { setRooms(r); setError(""); }).catch((e) => setError(e.message));
    adminApi.chatOverview().then((o) => setPrice(o.settings)).catch(() => { /* ignore */ });
  }, []);
  useEffect(() => {
    reloadRooms();
    const t = setInterval(() => { if (!document.hidden) reloadRooms(); }, 6000);
    return () => clearInterval(t);
  }, [reloadRooms]);

  // opened from a notification: jump to that client (the conversation with unread messages first)
  useEffect(() => {
    if (startUserId && rooms && !selKey) { const r = rooms.find((x) => x.userId === startUserId); if (r) setSelKey(key(r)); }
  }, [startUserId, rooms]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = useMemo(() => rooms?.find((r) => key(r) === selKey) ?? null, [rooms, selKey]);
  const shown = useMemo(() => (rooms ?? []).filter((r) => filter === "all" || r.channel === filter), [rooms, filter]);
  const count = (c: Filter) => (rooms ?? []).filter((r) => c === "all" || r.channel === c).reduce((n, r) => n + r.unread, 0);

  const activity = useCallback(() => { reloadRooms(); refreshUnread(); }, [reloadRooms, refreshUnread]);
  const uid = sel?.userId, ch = sel?.channel;
  const load = useCallback((afterId?: number) => adminApi.chatThread(uid!, ch!, afterId), [uid, ch]);
  const send = useCallback((p: { body?: string }) => adminApi.chatReply(uid!, ch!, p.body ?? ""), [uid, ch]);
  const clear = useCallback(() => adminApi.chatDelete(uid!, ch!).then(() => { setSelKey(null); }), [uid, ch]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); setAsk(null); setReason(""); reloadRooms(); } catch (e: any) { toast(e.message, "err"); } finally { setBusy(false); }
  };
  const grant = (hours: number) => sel && run(() => adminApi.chatGrant(sel.userId, hours), `Private access given for ${hours} h`);

  const sub = (
    <div className="seg" role="tablist" aria-label="Chat admin">
      <button role="tab" className={view === "inbox" ? "on" : ""} onClick={() => setView("inbox")}>Inbox{count("all") > 0 && <span className="cnt">{count("all")}</span>}</button>
      <button role="tab" className={view === "access" ? "on" : ""} onClick={() => setView("access")}>Access &amp; pricing</button>
      {price && <button className="pricetag" onClick={() => setView("access")} title="Current private chat price. Click to change it.">Private chat: <b>{price.price === 0 ? "Free" : inr(price.price)}</b> / {price.accessHours}h</button>}
    </div>
  );

  if (view === "access") return <div>{sub}<ChatAccessPanel onChanged={reloadRooms} /></div>;

  return (
    <div>
      {sub}
      <div className="chat-admin">
        <div className="rooms">
          <div className="filters" role="group" aria-label="Filter conversations">
            {(["all", "normal", "private"] as Filter[]).map((f) => (
              <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "normal" ? "Normal" : "Private"}{count(f) > 0 && <span className="cnt">{count(f)}</span>}
              </button>
            ))}
          </div>
          {error && <div className="msg err">{error}</div>}
          {!rooms && !error && <><div className="skeleton" /><div className="skeleton" /></>}
          {rooms && shown.length === 0 && <p className="empty">No conversations here yet. When a client writes to you, it appears in this list.</p>}
          {shown.map((r) => (
            <button key={key(r)} className={`room ${selKey === key(r) ? "on" : ""}`} onClick={() => setSelKey(key(r))}>
              <span className="room-top">
                <b>{r.locked && "🔒 "}{r.userName}</b>
                <span className="room-meta"><span className={`tag ${r.channel}`}>{r.channel === "private" ? "Private" : "Normal"}</span>{r.unread > 0 && <span className="cnt">{r.unread}</span>}</span>
              </span>
              <span className="room-last">{r.lastFromReader ? "You: " : ""}{r.lastMessage}</span>
              <small>{fmtDateTime(r.lastAt)}</small>
            </button>
          ))}
        </div>

        <div className="panel thread-panel">
          {!sel ? <p className="empty" style={{ textAlign: "center", padding: "60px 10px" }}>Choose a conversation on the left to read and answer.</p> : (<>
            <div className="thread-head">
              <div>
                <h3>{sel.userName} <span className={`tag ${sel.channel}`}>{sel.channel === "private" ? "Private" : "Normal"}</span></h3>
                <p className="thread-state">
                  {sel.locked ? <span className="st bad">Chat locked{sel.lockReason ? `: ${sel.lockReason}` : ""}</span> : <span className="st ok">Chat open</span>}
                  {sel.hasAccess && sel.accessExpiresAt ? <span className="st ok">Private access · {timeLeft(sel.accessExpiresAt)}</span> : <span className="st">No private access</span>}
                </p>
              </div>
              <div className="thread-actions">
                {sel.locked
                  ? <button className="btn line sm" onClick={() => setAsk("unlock")}>🔓 Unlock chat</button>
                  : <button className="btn line sm" onClick={() => setAsk("lock")}>🔒 Lock chat</button>}
                {sel.hasAccess
                  ? <button className="btn line sm" onClick={() => setAsk("end")}>End access</button>
                  : <button className="btn line sm" onClick={() => grant(price?.accessHours ?? 24)} disabled={busy}>Give access{price ? ` (${price.accessHours}h)` : ""}</button>}
              </div>
            </div>
            <ChatRoom key={key(sel)} asReader load={load} send={send} clear={clear} onActivity={activity}
              placeholder={`Reply to ${sel.userName.split(" ")[0]}…`} empty="No messages."
              clearLabel="Delete chat" clearText="This deletes the whole conversation for you and the client. It cannot be undone." />
          </>)}
        </div>
      </div>

      {sel && ask === "lock" && (
        <div className="confirm" onMouseDown={(e) => e.target === e.currentTarget && setAsk(null)}>
          <div className="modal">
            <div className="mtitle">Lock {sel.userName.split(" ")[0]}'s chat?</div>
            <p className="sub" style={{ margin: "0 0 14px" }}>They can still read messages but cannot send any (normal or private) until you unlock them.</p>
            <input maxLength={200} placeholder="Reason shown to the client (optional)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
            <div className="mbtns"><button className="btn line grow" onClick={() => setAsk(null)}>Cancel</button>
              <button className="btn danger grow" disabled={busy} onClick={() => run(() => adminApi.chatLock(sel.userId, true, reason), "Chat locked")}>Lock chat</button></div>
          </div>
        </div>
      )}
      {sel && ask === "unlock" && <Confirm title="Unlock this chat?" text={`${sel.userName} will be able to send messages again.`} action="Unlock" onNo={() => setAsk(null)} onYes={() => run(() => adminApi.chatLock(sel.userId, false), "Chat unlocked")} />}
      {sel && ask === "end" && <Confirm title="End private access?" text={`${sel.userName} will no longer be able to send private messages until they buy access again or you give it.`} action="End access" onNo={() => setAsk(null)} onYes={() => run(() => adminApi.chatEndAccess(sel.userId), "Private access ended")} />}
    </div>
  );
}
