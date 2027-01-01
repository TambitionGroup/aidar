// One change that a person sends from a page, and what came of it.
import { useState } from "react";
import type { Method, Versioned } from "./api.ts";
import { useApp } from "./parts.tsx";
import type { Refused } from "./sheet.tsx";
import type { Question } from "./store.ts";

export function useStep<Receipt>(shown: Question) {
  const { store, state } = useApp();
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const off = busy || !state.online;
  const clear = () => {
    setReceipt(null);
    setRefused(null);
  };
  return {
    ...{ off, receipt, refused, clear },
    /** The receipt, or null when nothing was sent or the service did not take it. */
    async act(path: string, body: object | undefined, way?: Method | Versioned): Promise<Receipt | null> {
      if (off) return null;
      setBusy(true);
      clear();
      const sent = await store.send<Receipt>(path, body, shown, way);
      setBusy(false);
      if (!sent) return null;
      if ("failure" in sent) {
        setRefused(sent);
        return null;
      }
      setReceipt(sent.value);
      return sent.value;
    },
  };
}
