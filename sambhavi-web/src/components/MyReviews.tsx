import { useEffect, useState } from "react";
import { reviewApi } from "../api";
import { useApp } from "../ctx";
import { useLoad } from "../hooks";
import { fmtDate } from "../util";
import { Confirm } from "./Modal";
import type { Review } from "../types";

const DotsIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" />
  </svg>
);
const PencilIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);
const TrashIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

/** The signed-in person's own reviews: a 3-dot menu on each one gives Edit and Delete. */
export default function MyReviews({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const { toast, version, refresh } = useApp();
  const { data, loading, error } = useLoad(() => reviewApi.mine(), [version]);
  const [editing, setEditing] = useState<number | null>(null); const [text, setText] = useState("");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const [del, setDel] = useState<Review | null>(null);
  const [openMenu, setOpenMenu] = useState<number | null>(null);

  // close the menu when clicking anywhere else or pressing Escape
  useEffect(() => {
    if (openMenu === null) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".review-menu-wrap")) setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenMenu(null); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [openMenu]);

  const start = (r: Review) => { setOpenMenu(null); setEditing(r.id); setText(r.message); setMsg(""); };
  const ask = (r: Review) => { setOpenMenu(null); setDel(r); };

  const save = async (r: Review) => {
    if (text.trim().length < 5) return setMsg("Please write at least 5 characters.");
    setBusy(true); setMsg("");
    try { await reviewApi.update(r.id, text.trim()); setEditing(null); toast("Review updated."); refresh(); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!del) return; const r = del; setDel(null);
    try { await reviewApi.remove(r.id); toast("Review deleted."); refresh(); } catch (e: any) { toast(e.message, "err"); }
  };

  if (hideWhenEmpty && (!data || data.length === 0)) return null;
  return (<>
    <div className="list" data-testid="my-reviews">
      {loading && !data && <div className="skeleton" />}
      {error && <div className="msg err">{error}</div>}
      {data?.length === 0 && <p className="empty">You have not written a review yet. You can add one from the Reviews section on the home page.</p>}
      {data?.map((r) => (
        <div className="item" key={r.id}>
          {editing === r.id ? (
            <div style={{ flex: 1, minWidth: 0 }}>
              <textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-label="Edit your review" autoFocus />
              {msg && <div className="msg err">{msg}</div>}
              <div className="row" style={{ marginTop: 8 }}>
                <button type="button" className="btn solid sm" disabled={busy} onClick={() => save(r)}>{busy ? "Saving…" : "Save"}</button>
                <button type="button" className="btn line sm" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </div>
          ) : (<>
            <div style={{ flex: 1, minWidth: 0 }}>
              <span className="tag live">Published</span>
              <div style={{ marginTop: 6, overflowWrap: "anywhere" }}>{r.message}</div>
              <small>{fmtDate(r.createdAt)}</small>
            </div>
            <span className="review-menu-wrap">
              <button
                type="button"
                className={`review-menu-btn${openMenu === r.id ? " open" : ""}`}
                aria-label="Review options"
                aria-haspopup="menu"
                aria-expanded={openMenu === r.id}
                onClick={() => setOpenMenu(openMenu === r.id ? null : r.id)}
              >
                <DotsIcon />
              </button>
              {openMenu === r.id && (
                <div className="review-menu down" role="menu">
                  <button type="button" role="menuitem" onClick={() => start(r)}><PencilIcon /> Edit</button>
                  <button type="button" role="menuitem" className="delete" onClick={() => ask(r)}><TrashIcon /> Delete</button>
                </div>
              )}
            </span>
          </>)}
        </div>
      ))}
    </div>
    {del && <Confirm title="Delete this review?" text="It will be removed from the website for good." action="Delete review" onYes={remove} onNo={() => setDel(null)} />}
  </>);
}