import Workspace from "../../../components/Workspace";

export default function CaseNotFound() {
  return (
    <Workspace>
      <main className="mx-auto max-w-[960px] px-4 py-4 sm:px-6">
        <section role="alert" className="on-dark card">
          <h1 className="card-title text-alert">Case not found</h1>
          <p className="mt-2 text-body text-muted">No case matches this link. Open a case from the review queue or client list.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/desk" className="btn-ghost min-h-11!">Back to queue</a>
            <a href="/clients" className="btn-ghost min-h-11!">View clients</a>
          </div>
        </section>
      </main>
    </Workspace>
  );
}
