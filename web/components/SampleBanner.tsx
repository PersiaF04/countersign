import Link from "next/link";
import { FIRM, IS_SAMPLE_FIRM, SAMPLE_DATA_LABEL } from "../lib/firm";

export default function SampleBanner() {
  if (!IS_SAMPLE_FIRM) return null;
  return (
    <div
      role="region"
      data-sample-banner
      aria-label={SAMPLE_DATA_LABEL}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-amber-line bg-paper px-3 py-2 text-caption text-ink sm:px-4 lg:h-(--ws-banner) lg:flex-nowrap lg:py-0"
    >
      <p className="flex flex-wrap items-center gap-2">
        <span className="pill pending">{SAMPLE_DATA_LABEL}</span>
        <span className="text-muted">
          Viewing the sample firm (<span className="text-ink">{FIRM}</span>). Synthetic files only.
        </span>
      </p>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center text-caption font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink sm:min-h-0"
      >
        Exit sample
      </Link>
    </div>
  );
}
