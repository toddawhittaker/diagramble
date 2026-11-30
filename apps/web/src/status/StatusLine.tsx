// The polite live region a view says its sentences in. Each sentence goes into a fresh
// node, so a screen reader hears the same refusal again when it happens twice.
import { useCallback, useState } from "react";

export type StatusMessage = { text: string; count: number };

/** The sentence on show, and a function that says a new one. */
export function useStatusMessage(): [StatusMessage, (text: string) => void] {
  const [message, setMessage] = useState<StatusMessage>({ text: "", count: 0 });
  const say = useCallback((text: string) => setMessage((before) => ({ text, count: before.count + 1 })), []);
  return [message, say];
}

export function StatusLine({ message, className }: { message: StatusMessage; className: string }) {
  return (
    <p className={className} role="status">
      {message.text !== "" && <span key={message.count}>{message.text}</span>}
    </p>
  );
}
