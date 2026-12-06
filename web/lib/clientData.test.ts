import { describe, expect, it, vi } from "vitest";

import { fetchEngineCatches } from "./clientData";

const reply = (status: number, body: unknown = []) => new Response(JSON.stringify(body), { status });

describe("fetchEngineCatches (#496)", () => {
  it("keys each client's catches by id, fetching each client once from the signed-in route", async () => {
    const asked: string[] = [];
    const got = await fetchEngineCatches(["larkhall", "carter", "larkhall"], async (url) => {
      asked.push(String(url));
      return reply(200, [{ id: `x.${String(url).split("/")[3]}`, severity: "red", title: "t", detail: "d" }]);
    });
    expect(asked).toEqual(["/api/clients/larkhall/catches", "/api/clients/carter/catches"]);
    expect(Object.keys(got)).toEqual(["larkhall", "carter"]);
    expect(got.larkhall[0].id).toBe("x.larkhall");
  });

  it("leaves out a client the engine hasn't run (404), so its case alerts show", async () => {
    expect(await fetchEngineCatches(["new-client"], async () => reply(404, { error: "not run" }))).toEqual({});
  });

  it("throws on any other failure rather than showing no catches", async () => {
    await expect(fetchEngineCatches(["larkhall"], async () => reply(401, { error: "sign in" }))).rejects.toThrow("401");
    await expect(fetchEngineCatches(["larkhall"], async () => reply(503, { error: "x" }))).rejects.toThrow("503");
  });

  it("cancels the unread body on non-200 so the request can settle in the browser", async () => {
    const cancel = vi.fn(async () => undefined);
    await fetchEngineCatches(["new-client"], async () => ({ status: 404, ok: false, body: { cancel } }) as unknown as Response);
    await fetchEngineCatches(["larkhall"], async () => ({ status: 503, ok: false, body: { cancel } }) as unknown as Response).catch(() => {});
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it("never fetches an id the route would refuse", async () => {
    expect(await fetchEngineCatches(["../etc"], async () => { throw new Error("fetched"); })).toEqual({});
  });
});
