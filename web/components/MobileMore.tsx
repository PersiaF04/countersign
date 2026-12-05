"use client";

import { useEffect, useRef, useState } from "react";

// Phones only (below md): clamps long content to `clamp` (a literal max-md:max-h-* class) with a
// Show more / Show less toggle. At md and up the clamp and toggle never apply.
export default function MobileMore({ clamp, children }: { clamp: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const check = () => setOver(i.offsetHeight > o.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);

  const shut = !open && over;
  return (
    <>
      <div ref={outer} onFocus={() => shut && setOpen(true)} className={open ? "" : `${clamp} max-md:overflow-hidden ${shut ? "max-md:[mask-image:linear-gradient(to_bottom,#000_65%,transparent)]" : ""}`}>
        <div ref={inner}>{children}</div>
      </div>
      {(open || over) && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="btn-ghost mt-2 w-full md:hidden">
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}
