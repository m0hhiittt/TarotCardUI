import { packageApi } from "../api";
import { useApp } from "../ctx";
import { useLoad } from "../hooks";
import { inr } from "../util";
import type { ReadingPackage } from "../types";
import { useState } from "react";
import PackageReadingModal from "./PackageReadingModal";
import { Heading } from "./Motion";

export default function Packages() {
  const { user, openAuth, openChats, toast } = useApp();
  const { data, loading, error, reload } = useLoad(() => packageApi.list(), []);
  const [selected, setSelected] = useState<ReadingPackage | null>(null);

  const openPackage = (item: ReadingPackage) => {
    if (!user) { openAuth("login", "Log in to start your reading."); return; }
    setSelected(item);
  };

  return (
    <section className="section" id="readings">
      <p className="kicker">Private tarot readings</p>
      <Heading text="Choose the reading that feels right" />
      <p className="sub">Tap a package to enter one question for each card in your reading.</p>

      {loading && !data && <div className="package-grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 220 }} />)}</div>}
      {error && <div className="state err">{error} <button className="btn line sm" style={{ marginLeft: 12 }} onClick={reload}>Retry</button></div>}
      {data?.length === 0 && <div className="state">Reading packages will appear here soon.</div>}
      {data && data.length > 0 && (
        <div className="package-grid">
          {data.map((item) => (
            <article className="pk reading-package" key={item.id} role="button" tabIndex={0}
              onClick={() => openPackage(item)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPackage(item); } }}>
              <div className="mini" aria-hidden><i /><i /><i /></div>
              <h3>{item.name}</h3>
              <p>{item.description || "A personal tarot reading tailored to your question."}</p>
              <div className="package-meta"><span>{item.cardCount} {item.cardCount === 1 ? "card" : "cards"}</span><b>{inr(item.price)}</b></div>
              <span className="package-open-hint">Tap to begin your reading <span aria-hidden>→</span></span>
            </article>
          ))}
        </div>
      )}

      <article className="pk chat-offer">
        <div><h3>Have a question for the reader?</h3><p>Start a private chat to share your question and talk it through.</p></div>
        <button className="btn solid" onClick={() => openChats()}>Start a chat</button>
      </article>
      {selected && <PackageReadingModal item={selected} onClose={() => setSelected(null)} onComplete={() => {
        setSelected(null);
        toast("Your reading was sent to the reader.");
        openChats("normal");
      }} />}
    </section>
  );
}
