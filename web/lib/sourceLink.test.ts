import { expect, test } from "vitest";
import { SAMPLE_PACK, foreignFiles, sourceUrl } from "./sourceLink";

test("sample sources link to the bundled pack; another pack's sources get no link (#297)", () => {
  expect(sourceUrl({ file: "clients/a b.csv", row: 7 })).toMatch(/samples\/keane-keith\/pack\/clients\/a%20b\.csv#L7$/);
  expect([sourceUrl({ file: "x", pack: SAMPLE_PACK }), sourceUrl({ file: "x", pack: "other-1a2b3c4d" })]).toEqual([expect.stringMatching(/x$/), null]);
  expect(foreignFiles([{ sources: [{ file: "x", pack: "other-1a2b3c4d" }, { file: "y" }, { file: "z", pack: SAMPLE_PACK }] }])).toEqual(["x"]);
});
