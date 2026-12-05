import Workspace from "../../../components/Workspace";

export default function CaseNotFound() {
  return (
    <Workspace>
      <main className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
        <section role="alert" className="on-dark card">
          <h1 className="card-title text-alert">Case not found</h1>
          <p className="mt-2 text-[13px] text-muted">No case has this id. Open one from the client list.</p>
          <a href="/clients" className="btn-ghost mt-3 text-[12px]!">Go to clients</a>
        </section>
      </main>
    </Workspace>
  );
}
