// Loading and error surfaces. Skeletons pulse via opacity only and sit still under reduced motion.
export function Bone({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton rounded-pill bg-ink/10 ${className}`} />;
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden="true" className="on-dark card min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3"><Bone className="h-4 w-40" /><Bone className="h-5 w-9" /></div>
      <div className="grid gap-2">{Array.from({ length: lines }, (_, i) => <Bone key={i} className={`h-3 ${i === lines - 1 ? "w-2/3" : "w-full"}`} />)}</div>
    </div>
  );
}

export function PageSkeleton({ label }: { label: string }) {
  return (
    <main role="status" className="mx-auto grid max-w-6xl grid-cols-1 gap-3 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_288px]">
      <span className="sr-only">{label}</span>
      <div className="flex min-w-0 flex-col gap-3"><CardSkeleton lines={2} /><CardSkeleton lines={5} /><CardSkeleton /></div>
      <div className="flex min-w-0 flex-col gap-3"><CardSkeleton /><CardSkeleton lines={1} /></div>
    </main>
  );
}

export function LoadError({ title, detail, retry }: { title: string; detail?: string; retry?: () => void }) {
  return (
    <main className="mx-auto max-w-[960px] px-4 py-4 sm:px-6">
      <section role="alert" className="on-dark card">
        <h1 className="card-title text-alert">{title}</h1>
        <p className="mt-2 text-body text-muted">Your saved decisions are unchanged. Retry loading this page, or return to the review queue.</p>
        {detail && <p className="mt-2 font-mono text-caption text-muted">{detail}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {retry ? <button type="button" onClick={retry} className="btn-ghost min-h-11!">Retry</button> : <a href="" className="btn-ghost min-h-11!">Retry</a>}
          <a href="/desk" className="btn-ghost min-h-11!">Back to queue</a>
        </div>
      </section>
    </main>
  );
}

/** A firm with nothing here yet: what goes here, and the one thing to do about it. No sample figures. */
export function EmptyState({ id, title, line, action }: { id: string; title: string; line: string; action: { label: string; href: string } }) {
  return (
    <section aria-labelledby={id} className="flex flex-col items-start gap-2 py-2">
      <h2 id={id} className="card-title">{title}</h2>
      <p className="text-body text-muted">{line}</p>
      <a href={action.href} className="btn-light mt-1">{action.label}</a>
    </section>
  );
}
