// @vitest-environment node
// #496: anything under web/public/data is served to anyone, signed in or not, so it may only hold the synthetic
// sample firm. A real firm's engine output goes to COUNTERSIGN_OUT and is read through GET /api/clients/:client/:file.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DATA = path.join("public", "data");
const SAMPLE = path.join("..", "samples", "keane-keith");
const sampleFirm = JSON.parse(fs.readFileSync(path.join(SAMPLE, "firm.json"), "utf8"));
const NOT_CLIENTS = ["cases", "replay"]; // the case manifest and the demo replay

describe("web/public/data", () => {
  it("is the sample firm's", () => expect([sampleFirm.id, sampleFirm.sample]).toEqual(["sample", true]));

  it("holds engine output only for the sample firm's clients", () => {
    const clients = fs.readdirSync(path.join(SAMPLE, "clients"));
    const dirs = fs.readdirSync(DATA, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    expect(dirs.filter((d) => !NOT_CLIENTS.includes(d) && !clients.includes(d))).toEqual([]);
  });

  it("lists only the sample firm's cases", () => {
    const { cases } = JSON.parse(fs.readFileSync(path.join(DATA, "cases", "index.json"), "utf8")) as { cases: { firmId: string }[] };
    expect(cases.filter((c) => c.firmId !== sampleFirm.id)).toEqual([]);
  });
});
