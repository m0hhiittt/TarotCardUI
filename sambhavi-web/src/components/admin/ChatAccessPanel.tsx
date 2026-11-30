import { useEffect, useState } from "react";
import { adminApi } from "../../api";
import { useApp } from "../../ctx";
import { useLoad } from "../../hooks";
import { fmtDateTime, inr } from "../../util";
import { Confirm } from "../Modal";
import { TableWrap } from "./Shared";
import type { ChatAccessUser } from "../../types";

const left = (iso: string) => {
  const ms = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z").getTime() - Date.now();
  if (ms <= 0) return "ended";
  const m = Math.ceil(ms / 60000), h = Math.floor(m / 60);
  return h >= 1 ? `${h}h ${m % 60}m left` : `${m} min left`;
};

/** Admin: set the private chat price + access length, see who has access, lock/unlock people, give or end access. */
export default function ChatAccessPanel({ onChanged }: { onChanged: () => void }) {
  const { toast } = useApp();
  const o = useLoad(() => adminApi.chatOverview(), []);
  const data = o.data;
  const [price, setPrice] = useState(""); const [hours, setHours] = useState("");
  const [saving, setSaving] = useState(false); const [err, setErr] = useState("");
  const [lockFor, setLockFor] = useState<ChatAccessUser | null>(null); const [reason, setReason] = useState("");
  const [endFor, setEndFor] = useState<ChatAccessUser | null>(null);

  useEffect(() => { if (data) { setPrice(String(data.settings.price)); setHours(String(data.settings.accessHours)); } }, [data?.settings.price, data?.settings.accessHours]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && !saving) o.reload(); }, 15000); return () => clearInterval(t); }); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = !!data && (Number(price) !== data.settings.price || Number(hours) !== data.settings.accessHours);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const p = Number(price), h = Number(hours);
    if (price.trim() === "" || isNaN(p) || p < 0 || p > 100000) { setErr("Enter a price between ₹0 and ₹1,00,000."); return; }
    if (!Number.isInteger(h) || h < 1 || h > 8760) { setErr("Access length must be a whole number of hours, from 1 to 8760."); return; }
    setSaving(true);
    try { await adminApi.chatSetPrice(p, h); toast("Price updated. Clients see it now."); o.reload(); onChanged(); } catch (e2: any) { setErr(e2.message); } finally { setSaving(false); }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); o.reload(); onChanged(); } catch (e: any) { toast(e.message, "err"); }
  };

  return (
    <div className="access">
      <div className="panel price-panel">
        <h3>Private chat price</h3>
        <p className="sub" style={{ margin: "0 0 16px" }}>What clients pay to open the private chat. Changes show up in every client's “Buy Chat Access” section within a few seconds. Purchases are a manual test: no real payment happens.</p>
        <form className="price-form" onSubmit={save}>
          <label>Price (₹)<input type="number" inputMode="decimal" min={0} max={100000} step="1" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <label>Access lasts (hours)<input type="number" inputMode="numeric" min={1} max={8760} step="1" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
          <button className="btn solid" disabled={saving || !dirty}>{saving ? "Saving…" : "Update price"}</button>
        </form>
        {err && <div className="msg err" role="alert" style={{ marginTop: 12 }}>{err}</div>}
        {data && (
          <div className="price-now">
            <div><span>Current price</span><b>{data.settings.price === 0 ? "Free" : inr(data.settings.price)}</b></div>
            <div><span>Access length</span><b>{data.settings.accessHours} h</b></div>
            <div><span>Test purchases total</span><b>{inr(data.totalCollected)}</b></div>
            <div><span>Last changed</span><b>{fmtDateTime(data.settings.updatedAt)}</b></div>
          </div>
        )}
      </div>

      <h3 className="sec-h">People &amp; access</h3>
      <TableWrap loading={o.loading && !data} error={o.error} empty={data && !data.users.length ? "Nobody has chatted or bought access yet." : undefined}>
        <table className="tbl">
          <thead><tr><th>Client</th><th>Chat</th><th>Private access</th><th>Purchases</th><th>Actions</th></tr></thead>
          <tbody>
            {data?.users.map((u) => (
              <tr key={u.userId}>
                <td data-label="Client"><b>{u.userName}</b><small>{u.email}</small></td>
                <td data-label="Chat">{u.locked ? <span className="st bad" title={u.lockReason ?? ""}>Locked</span> : <span className="st ok">Open</span>}</td>
                <td data-label="Private access">{u.hasAccess && u.accessExpiresAt ? <span className="st ok">Active · {left(u.accessExpiresAt)}</span> : <span className="st">None</span>}</td>
                <td data-label="Purchases">{u.purchases} · {inr(u.totalPaid)}</td>
                <td className="act"><div className="acts">
                  {u.locked ? <button className="btn line sm" onClick={() => act(() => adminApi.chatLock(u.userId, false), "Chat unlocked")}>Unlock</button>
                    : <button className="btn line sm" onClick={() => setLockFor(u)}>Lock</button>}
                  {u.hasAccess ? <button className="btn line sm" onClick={() => setEndFor(u)}>End access</button>
                    : <button className="btn line sm" onClick={() => act(() => adminApi.chatGrant(u.userId, data.settings.accessHours), `Access given for ${data.settings.accessHours} h`)}>Give access</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <h3 className="sec-h">Access sessions</h3>
      <TableWrap loading={o.loading && !data} empty={data && !data.sessions.length ? "No sessions yet. They appear when a client uses Buy Chat Access or you give access." : undefined}>
        <table className="tbl">
          <thead><tr><th>Client</th><th>Source</th><th>Paid</th><th>Started</th><th>Ends</th><th>Status</th></tr></thead>
          <tbody>
            {data?.sessions.map((s) => (
              <tr key={s.id}>
                <td data-label="Client">{s.userName}</td><td data-label="Source">{s.source === "purchase" ? "Test purchase" : "Given by admin"}</td><td data-label="Paid">{s.pricePaid ? inr(s.pricePaid) : "–"}</td>
                <td data-label="Started">{fmtDateTime(s.startsAt)}</td><td data-label="Ends">{fmtDateTime(s.endedAt ?? s.expiresAt)}</td>
                <td data-label="Status">{s.active ? <span className="st ok">Active</span> : <span className="st">{s.endedAt ? "Ended early" : "Expired"}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      {lockFor && (
        <div className="confirm" onMouseDown={(e) => e.target === e.currentTarget && setLockFor(null)}>
          <div className="modal">
            <div className="mtitle">Lock {lockFor.userName.split(" ")[0]}'s chat?</div>
            <p className="sub" style={{ margin: "0 0 14px" }}>They can read but cannot send messages until you unlock them.</p>
            <input maxLength={200} placeholder="Reason shown to the client (optional)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
            <div className="mbtns"><button className="btn line grow" onClick={() => setLockFor(null)}>Cancel</button>
              <button className="btn danger grow" onClick={() => { const u = lockFor; setLockFor(null); setReason(""); act(() => adminApi.chatLock(u.userId, true, reason), "Chat locked"); }}>Lock chat</button></div>
          </div>
        </div>
      )}
      {endFor && <Confirm title="End private access?" text={`${endFor.userName} will not be able to send private messages until they buy access again or you give it.`} action="End access" onNo={() => setEndFor(null)} onYes={() => { const u = endFor; setEndFor(null); act(() => adminApi.chatEndAccess(u.userId), "Access ended"); }} />}
    </div>
  );
}
