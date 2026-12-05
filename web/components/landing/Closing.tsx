import Link from "next/link";
import { Reveal } from "./motion";

/** The last screen: one line and the one thing to do next. */
export default function Closing() {
  return (
    <section aria-labelledby="closing-title" className="flex flex-col items-start justify-center border-t border-line py-16 md:min-h-[60svh] md:py-24">
      <Reveal>
        <h2 id="closing-title" className="display-title max-w-2xl text-3xl text-ink sm:text-5xl">Your name on the answer. The books behind every number.</h2>
        <p className="mt-4 max-w-xl text-body-lg text-muted">Open the review desk and work through a real case: a supplier deal, a fake bank change, and a reply waiting for your signature.</p>
        <Link href="/" className="btn-light mt-8 min-h-11 px-4 text-sm">Open the review desk</Link>
      </Reveal>
    </section>
  );
}
