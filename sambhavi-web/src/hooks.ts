import { useCallback, useEffect, useRef, useState } from "react";

export function useFinePointer() {
  const [v, setV] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
    setV(m.matches);
    const f = () => setV(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f);
  }, []);
  return v;
}

/** Loads data from the API: { data, loading, error, reload } */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const reload = useCallback(() => {
    const id = ++requestId.current;
    setLoading(true); setError("");
    fn().then((value) => { if (id === requestId.current) setData(value); })
      .catch((e) => { if (id === requestId.current) setError(e?.message ?? "Failed to load"); })
      .finally(() => { if (id === requestId.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); return () => { requestId.current++; }; }, [reload]);
  return { data, loading, error, reload, setData };
}
