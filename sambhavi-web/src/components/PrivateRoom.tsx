import { useCallback, useEffect, useState } from "react";
import { chatApi } from "../api";
import { useApp } from "../ctx";
import type { Channel, ChatAccess, ChatUnread } from "../types";
import { inr } from "../util";
import ChatRoom from "./ChatRoom";

/** "23h 10m left" / "42 min left" */
function left(iso: string, now: number) {
  const ms = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z").getTime() - now;
  if (ms <= 0) return "ended";
  const m = Math.ceil(ms / 60000), h = Math.floor(m / 60);
  return h >= 48 ? `${Math.floor(h / 24)} days left` : h >= 1 ? `${h}h ${m % 60}m left` : `${m} min left`;
}
const hoursLabel = (h: number) => (h % 24 === 0 && h >= 24 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hour${h === 1 ? "" : "s"}`);

/** The client's chat page: Normal chat (free) and Private chat (needs chat access). */
export default function PrivateRoom({ start }: { start: { channel: Channel; key: number } }) {
  const { refreshUnread, setViewing, drawnCard, toast } = useApp();
  const [channel, setChannel] = useState<Channel>(start.channel);
  const [access, setAccess] = useState<ChatAccess | null>(null);
  const [unread, setUnread] = useState<ChatUnread>({ count: 0, normal: 0, private: 0 });
  const [buying, setBuying] = useState(false); const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => setChannel(start.channel), [start.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setViewing(`room:${channel}`); return () => setViewing(""); }, [channel, setViewing]);

  // price, access and lock state: refreshed every few seconds, so a price change by the admin shows up here by itself
  const loadAccess = useCallback(() => {
    chatApi.access().then((a) => { setAccess(a); setErr(""); }).catch((e) => setErr(e.message));
    chatApi.unread().then(setUnread).catch(() => { /* ignore */ });
  }, []);
  useEffect(() => {
    loadAccess();
    const t = setInterval(() => { if (!document.hidden) loadAccess(); }, 5000);
    const c = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [loadAccess]);

  const load = useCallback((afterId?: number) => chatApi.mine(channel, afterId), [channel]);
  const send = useCallback((p: { body?: string; cardKey?: string }) => chatApi.send({ channel, ...p }).then((m) => { loadAccess(); return m; }), [channel, loadAccess]);
  const clear = useCallback(() => chatApi.clear(channel), [channel]);
  const activity = useCallback(() => { refreshUnread(); chatApi.unread().then(setUnread).catch(() => { /* ignore */ }); }, [refreshUnread]);

  const buy = async () => {
    setBuying(true); setErr("");
    try { const a = await chatApi.purchase(); setAccess(a); toast("Test purchase done. Private chat is open."); }
    catch (e: any) { setErr(e.message); loadAccess(); } finally { setBuying(false); }
  };

  const priv = channel === "private";
  const locked = !!access?.locked;
  const needsAccess = priv && !!access && !access.hasAccess;

  const Price = () => access ? (
    <div className="price-box">
      <b>{access.price === 0 ? "Free" : inr(access.price)}</b>
      <span>for {hoursLabel(access.accessHours)} of private access</span>
    </div>
  ) : <div className="skeleton" style={{ width: 200, height: 64, margin: "0 auto" }} />;

  const Paywall = (
    <div className="paywall">
      <div className="pw-ico" aria-hidden>🔒</div>
      <h3>Private chat with Shambhavi</h3>
      <p>A one-to-one space for the questions that are too personal for the open chat. Only you and the reader can see it.</p>
      <ul>
        <li>Visible only to you and the reader</li>
        <li>Ask about love, work and the decisions in between</li>
        <li>Your access stays open for the time shown below</li>
      </ul>
      <Price />
      {err && <div className="msg err" role="alert">{err}</div>}
      <button className="btn solid lg" onClick={buy} disabled={buying || !access || locked}>{buying ? "Opening…" : "Buy Chat Access"}</button>
      <small className="testnote">TEST MODE · no real payment is taken</small>
    </div>
  );

  const BuyBar = (
    <div className="blocked buy">
      <div><b>Your private access has ended</b><span>You can read this conversation. Buy access again to keep writing.</span></div>
      <button className="btn solid sm" onClick={buy} disabled={buying || locked}>{buying ? "…" : `Buy Chat Access${access ? ` · ${access.price === 0 ? "Free" : inr(access.price)}` : ""}`}</button>
    </div>
  );

  const LockBar = (
    <div className="blocked lock" role="alert">
      <div><b>🔒 Your chat is locked</b><span>{access?.lockReason ? `${access.lockReason} · ` : ""}You can read messages, but you cannot send new ones until the reader unlocks it.</span></div>
    </div>
  );

  const blocked = locked ? LockBar : needsAccess ? BuyBar : undefined;

  return (
    <div className="cp">
      <div className="cp-shell">
        <header className="cp-head">
          <span className="cp-av" aria-hidden>S</span>
          <div className="cp-who"><b>Shambhavi</b><small><i className="dot" /> Tarot reader · usually replies within a few hours</small></div>
          {priv && access?.hasAccess && access.expiresAt && <span className="cp-time" title="Your private chat access">⏳ {left(access.expiresAt, now)}</span>}
        </header>

        <div className="cp-tabs" role="tablist" aria-label="Chat type">
          <button role="tab" aria-selected={!priv} className={!priv ? "on" : ""} onClick={() => setChannel("normal")}>
            💬 Normal chat{unread.normal > 0 && channel !== "normal" && <span className="cnt">{unread.normal}</span>}
          </button>
          <button role="tab" aria-selected={priv} className={priv ? "on" : ""} onClick={() => setChannel("private")}>
            🔒 Private chat{unread.private > 0 && channel !== "private" && <span className="cnt">{unread.private}</span>}
          </button>
        </div>
        <p className="cp-note">{priv ? "Private: only you and the reader can read this. Needs chat access." : "Normal: free, for everyday questions and sharing your drawn card."}</p>

        <ChatRoom key={channel} load={load} send={send} clear={clear} onActivity={activity} drawnCard={drawnCard} blocked={blocked}
          placeholder={priv ? "Write your private message…" : "Write a message to Shambhavi…"}
          empty={needsAccess && !locked ? Paywall : "Nothing here yet. Say hello, or send the card you drew on the home page."}
          clearLabel="Clear chat" clearText="Every message in this chat, yours and the reader's, will be deleted for both of you. This cannot be undone." />
      </div>
    </div>
  );
}
