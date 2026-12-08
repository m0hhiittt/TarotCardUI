import { useState } from "react";
import { chatApi } from "../api";
import type { ReadingPackage } from "../types";
import { inr } from "../util";
import Modal from "./Modal";

export default function PackageReadingModal({ item, onClose, onComplete }: {
  item: ReadingPackage;
  onClose: () => void;
  onComplete: () => void;
}) {
  const [questions, setQuestions] = useState<string[]>(() => Array(item.cardCount).fill(""));
  const [submitted, setSubmitted] = useState(0);
  const [paymentId, setPaymentId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (questions.some((question) => question.trim().length < 5)) {
      setError("Please write at least 5 characters for each question.");
      return;
    }
    setBusy(true);
    setError("");
    let done = submitted;
    try {
      let activePaymentId = paymentId;
      if (activePaymentId === null) {
        const payment = await chatApi.pay();
        if (!payment.simulated) throw new Error("The API did not return a simulated payment.");
        activePaymentId = payment.paymentId;
        setPaymentId(activePaymentId);
      }
      for (let i = submitted; i < item.cardCount; i++) {
        await chatApi.submitReading({ paymentId: activePaymentId, cardKey: item.name.slice(0, 40), question: questions[i].trim() });
        done = i + 1;
        setSubmitted(done);
      }
      onComplete();
    } catch (e) {
      setError(e instanceof Error ? `${e.message} Submitted ${done} of ${item.cardCount}; retry to send the remaining questions.` : "Could not submit your questions. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal wide label={`${item.name} reading`} onClose={onClose}>
      <div className="eyebrow">Your reading · {inr(item.price)}</div>
      <h2 className="mtitle">{item.name}</h2>
      <p className="sub" style={{ margin: "0 0 20px" }}>
        Ask {item.cardCount} {item.cardCount === 1 ? "question" : "questions"} for this reading package. Your questions will be sent to the reader.
      </p>

      <form onSubmit={submit}>
        <div className="package-questions">
          {questions.map((question, i) => (
            <label className="package-question" htmlFor={`package-question-${i}`} key={i}>
              <span>Question {i + 1} of {item.cardCount}</span>
              <textarea id={`package-question-${i}`} rows={3} minLength={5} maxLength={1000} required disabled={busy || i < submitted}
                placeholder="What would you like guidance on?" value={question}
                onChange={(e) => setQuestions((current) => current.map((value, n) => n === i ? e.target.value : value))} />
            </label>
          ))}
        </div>
        {error && <div className="msg err" role="alert">{error}</div>}
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn solid" disabled={busy || submitted === item.cardCount}>{busy ? "Sending questions…" : "Send questions to the reader"}</button>
          <button type="button" className="btn line" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
