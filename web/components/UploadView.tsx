// Upload screen, read-only (#210): per client, the files the checks were built from and the ones nobody could read.
// Dropping files and saving a bank's column mapping need file storage (#211), so neither is offered as a control.
import type { ClientFiles } from "../lib/upload";

const REPO = "https://github.com/PersiaF04/countersign/blob/main/samples/keane-keith/pack/";
const base = (f: string) => f.split("/").pop();
const link = "underline decoration-line underline-offset-4 hover:text-ink";

function Client({ c }: { c: ClientFiles }) {
  const banks = c.read.filter((f) => f.parser === "bank_csv").length;
  return (
    <section aria-labelledby={`up-${c.id}`} className="on-dark card flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`up-${c.id}`} className="card-title">{c.name}</h2>
        {!c.error && <span className="num text-caption text-muted">Built from {c.read.length} {c.read.length === 1 ? "file" : "files"}</span>}
      </div>
      {c.error ? (
        <p role="alert" className="text-body text-alert">Couldn&apos;t read this client&apos;s file list: {c.error}.</p>
      ) : c.read.length ? (
        <ul className="flex flex-col">
          {c.read.map((f) => (
            <li key={f.file} className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
              <a className={`min-w-0 break-all text-body text-ink ${link}`} href={REPO + encodeURI(f.file)}>{base(f.file)}</a>
              <span className="pill ok">{f.records ? `${f.records} read` : "Read"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-card border border-dashed border-line p-3 text-body text-muted">No files yet. Checks run once a bank statement or chat export is added.</p>
      )}
      {banks > 0 && <p className="text-caption text-muted">Columns: {banks} bank CSV {banks === 1 ? "file uses" : "files use"} the standard reader. Saving a mapping per bank needs file storage (#211).</p>}
      {c.unread.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-body font-medium text-ink">Couldn&apos;t read ({c.unread.length})</h3>
          <ul className="flex flex-col gap-1">
            {c.unread.map((f) => (
              <li key={f.file} className="text-caption text-muted"><span className="break-all text-ink">{base(f.file)}</span>: {f.reason}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function UploadView({ clients }: { clients: ClientFiles[] }) {
  return (
    <>
      <p className="rounded-card border border-dashed border-line p-4 text-center text-body text-muted">
        Dropping files here needs file storage (#211). Until then the engine reads each client&apos;s files from its client.json.
      </p>
      {clients.length ? clients.map((c) => <Client key={c.id} c={c} />) : (
        <p className="on-dark card text-body text-muted">No clients yet. A client appears here once its client.json lists its files.</p>
      )}
    </>
  );
}
