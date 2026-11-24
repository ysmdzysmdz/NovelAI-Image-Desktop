import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

/** Keep edits synchronous and protect unsaved text from asynchronous refreshes. */
export function useCommittedText(value: string, onCommit: (draft: string) => void | Promise<unknown>, {
  disabled = false,
  onError,
}: { disabled?: boolean; onError?: (message: string) => void } = {}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const focused = useRef(false);
  const dirty = useRef(false);
  const saving = useRef(false);

  useEffect(() => {
    if (!focused.current && !dirty.current && !saving.current) {
      setDraft(value);
      setError("");
    }
  }, [value, busy]);

  const save = async () => {
    if (saving.current || disabled) return;
    if (!dirty.current || draft === value) {
      dirty.current = false;
      setDraft(value);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await onCommit(draft);
      dirty.current = false;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setError(message);
      onError?.(message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const reset = () => {
    dirty.current = false;
    setDraft(value);
    setError("");
  };
  const inputProps = {
    value: draft,
    disabled,
    readOnly: busy,
    onFocus: () => { focused.current = true; },
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      dirty.current = event.target.value !== value;
      setDraft(event.target.value);
      setError("");
    },
    onBlur: () => { focused.current = false; void save(); },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.currentTarget.blur();
      }
      if (event.key === "Escape") {
        event.preventDefault();
        reset();
      }
    },
  };

  return { draft, error, busy, inputProps, reset };
}
