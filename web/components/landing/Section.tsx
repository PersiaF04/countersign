import { Reveal } from "./motion";

/** One landing screen: a short eyebrow, a heading, a line of copy, then the section's own content. */
export default function Section({ id, eyebrow, title, lede, children }: {
  id: string; eyebrow: string; title: string; lede?: string; children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col justify-center border-t border-line py-16 md:min-h-[80svh] md:py-24">
      <Reveal>
        <p className="text-caption font-medium uppercase tracking-wide text-muted">{eyebrow}</p>
        <h2 id={`${id}-title`} className="display-title mt-2 max-w-2xl text-3xl text-ink sm:text-4xl">{title}</h2>
        {lede && <p className="mt-4 max-w-xl text-body-lg text-muted">{lede}</p>}
      </Reveal>
      <div className="mt-10 min-w-0">{children}</div>
    </section>
  );
}
