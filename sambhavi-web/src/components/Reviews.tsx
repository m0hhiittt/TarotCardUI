import { useEffect, useMemo, useRef, useState } from "react";
import { adminApi, reviewApi } from "../api";
import { useLoad } from "../hooks";
import { useApp } from "../ctx";
import { Heading, Reveal } from "./Motion";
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

const PREVIEW_COUNT = 3;

/** The review text, cut to 3 lines. "Read more" appears only when the text really is longer than 3 lines. */
function ReviewText({ message }: { message: string }) {
  const ref = useRef<HTMLQuoteElement>(null);
  const [open, setOpen] = useState(false);
  const [overflow, setOverflow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    let frame = 0;
    let disposed = false;
    // Measure after paint so a long review list does not block the initial render.
    const check = () => {
      if (disposed) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const lineH = parseFloat(getComputedStyle(el).lineHeight) || 30;
        el.classList.remove("clamp3");
        const full = el.scrollHeight;
        el.classList.add("clamp3");
        setOverflow(full > lineH * 3 + 2);
      });
    };
    check();
    let lastW = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== lastW) { lastW = el.clientWidth; check(); } });
    ro.observe(el);
    document.fonts?.ready.then(check).catch(() => { /* ignore */ });
    return () => { disposed = true; cancelAnimationFrame(frame); ro.disconnect(); };
  }, [message, open]);

  return (<>
    <blockquote ref={ref} className={open ? "" : "clamp3"}>{message}</blockquote>
    {(overflow || open) && (
      <button type="button" className="read-more" onClick={() => setOpen((o) => !o)}>
        {open ? "Read less" : "Read more"}
      </button>
    )}
  </>);
}

export default function Reviews() {
  const { user, isAdmin, openAuth, toast, version, refresh } = useApp();
  const { data, loading, error, reload } = useLoad(() => reviewApi.publicList(), [version]);
  // my own reviews: this is the call that already worked, so ownership is decided from it
  const { data: mine } = useLoad(() => (user ? reviewApi.mine() : Promise.resolve([] as Review[])), [version, user?.id]);
  const myIds = useMemo(() => new Set((mine ?? []).map((r) => r.id)), [mine]);

  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<number | null>(null); const [editText, setEditText] = useState(""); const [editMsg, setEditMsg] = useState("");
  const [deleting, setDeleting] = useState<Review | null>(null);
  const [openMenu, setOpenMenu] = useState<number | null>(null);
  const [removed, setRemoved] = useState<number[]>([]);   // deleted reviews disappear at once

  const reviews = (data ?? []).filter((r) => !removed.includes(r.id));
  const shown = showAll ? reviews : reviews.slice(0, PREVIEW_COUNT);
  const isMine = (r: Review) => myIds.has(r.id) || (!!user && r.userId === user.id);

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return openAuth("login", "Log in to share your review.");
    if (text.trim().length < 5) return setMsg("Please write at least 5 characters.");
    setBusy(true); setMsg("");
    try {
      await reviewApi.create(text.trim());
      setText(""); refresh();
      toast("Thank you! Your review is live.");
    } catch (er: any) { setMsg(er.message); } finally { setBusy(false); }
  };

  const startEdit = (r: Review) => { setOpenMenu(null); setEditing(r.id); setEditText(r.message); setEditMsg(""); };
  const askDelete = (r: Review) => { setOpenMenu(null); setDeleting(r); };

  const saveEdit = async (r: Review) => {
    if (editText.trim().length < 5) return setEditMsg("Please write at least 5 characters.");
    setBusy(true); setEditMsg("");
    try { await reviewApi.update(r.id, editText.trim()); setEditing(null); toast("Review updated."); refresh(); }
    catch (er: any) { setEditMsg(er.message); } finally { setBusy(false); }
  };

  const removeReview = async () => {
    if (!deleting) return;
    const r = deleting;
    setDeleting(null);
    setRemoved((ids) => [...ids, r.id]);
    try {
      // your own review: the call that already worked. Someone else's (admin only): the admin endpoint.
      if (isMine(r)) await reviewApi.remove(r.id);
      else await adminApi.deleteReview(r.id);
      toast("Review deleted."); refresh();
    } catch (er: any) {
      console.error("Delete review failed", er);
      setRemoved((ids) => ids.filter((id) => id !== r.id));   // bring it back if the server refused
      toast(er?.message || "Could not delete the review.", "err");
    }
  };

  return (
    <section className="section" id="reviews">
      <p className="kicker">Kind words</p>
      <Heading text="What people say after their reading" />
      {loading && !data && <div className="notes">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 150 }} />)}</div>}
      {error && <div className="state err">{error} <button className="btn line sm" style={{ marginLeft: 12 }} onClick={reload}>Retry</button></div>}
      {data && reviews.length === 0 && <div className="state">No reviews yet. Be the first to share yours below.</div>}
      {reviews.length > 0 && (
        <div className="notes">
          {shown.map((r, i) => {
            const mineReview = !!user && isMine(r);
            const canEdit = mineReview;                      // only the author edits
            const canDelete = mineReview || isAdmin;         // the author, or an admin
            const hasMenu = !!user && (canEdit || canDelete) && editing !== r.id;
            return (
              <Reveal key={r.id} delay={(i % 3) * .08}>
                <figure className={`note${hasMenu ? " has-menu" : ""}${openMenu === r.id ? " menu-open" : ""}`}>
                  <span className="qm">“</span>
                  {hasMenu && (
                    <span className="review-menu-wrap corner">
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
                        <div className="review-menu side" role="menu">
                          {canEdit && <button type="button" role="menuitem" onClick={() => startEdit(r)}><PencilIcon /> Edit</button>}
                          {canDelete && <button type="button" role="menuitem" className="delete" onClick={() => askDelete(r)}><TrashIcon /> Delete</button>}
                        </div>
                      )}
                    </span>
                  )}
                  {editing === r.id ? (
                    <div className="public-review-edit">
                      <textarea rows={4} maxLength={1000} value={editText} onChange={(e) => setEditText(e.target.value)} aria-label="Edit your review" autoFocus />
                      {editMsg && <div className="msg err">{editMsg}</div>}
                      <div className="row">
                        <button type="button" className="btn solid sm" disabled={busy} onClick={() => saveEdit(r)}>{busy ? "Saving…" : "Save"}</button>
                        <button type="button" className="btn line sm" onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : <ReviewText message={r.message} />}
                  <figcaption><span>— {r.userName}</span></figcaption>
                </figure>
              </Reveal>
            );
          })}
        </div>
      )}
      {reviews.length > PREVIEW_COUNT && (
        <div className="reviews-more">
          <button type="button" className="btn line sm" onClick={() => setShowAll((s) => !s)}>
            {showAll ? "Show fewer reviews" : `Show more reviews (${reviews.length - PREVIEW_COUNT})`}
          </button>
        </div>
      )}
      <Reveal>
        <form className="write" onSubmit={submit}>
          <label className="mlabel" htmlFor="rv">Share your experience</label>
          <textarea id="rv" rows={4} maxLength={1000} placeholder={user ? "Write your message…" : "Log in to write a review…"} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => !user && openAuth("login", "Log in to share your review.")} />
          {msg && <div className="msg err">{msg}</div>}
          <div className="row" style={{ alignItems: "center" }}>
            <button className="btn solid" disabled={busy}>{busy ? "Sending…" : "Post review"}</button>
            <span className="hint">{isAdmin ? "Reviews go live immediately." : "Your review goes live right away. You can edit or delete it any time."}</span>
          </div>
        </form>
      </Reveal>
      {deleting && <Confirm title="Delete this review?" text="It will be removed from the website for good." action="Delete review" onYes={removeReview} onNo={() => setDeleting(null)} />}
    </section>
  );
}
