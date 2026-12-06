"use client";
// The desk's one button: kind picks the level, busy shows a spinner, reason disables it and says why.
import { useId, type ButtonHTMLAttributes } from "react";

const KIND = { primary: "btn-light", secondary: "btn-ghost", tertiary: "btn-text", danger: "btn-danger" } as const;
type Props = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof KIND; busy?: boolean; reason?: string };

export default function Button({ kind = "secondary", busy = false, reason, onClick, className = "", type = "button", ...rest }: Props) {
  const id = useId();
  const why = busy ? undefined : reason, off = busy || !!why;
  return (
    <>
      <button {...rest} type={type} className={`${KIND[kind]} ${className}`} data-reason={why} aria-busy={busy || undefined}
        aria-disabled={off || undefined} aria-describedby={why ? id : undefined} onClick={off ? undefined : onClick} />
      {why && <span id={id} className="sr-only">{why}</span>}
    </>
  );
}
