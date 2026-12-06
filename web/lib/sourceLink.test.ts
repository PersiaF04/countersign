import { expect, test } from "vitest";
import { SAMPLE_PACK, foreignPack, sourceUrl } from "./sourceLink";

test("sample sources link to the bundled pack; another pack's sources get no link (#297)", () => {
  expect(sourceUrl({ file: "clients/a b.csv", row: 7 })).toMatch(/samples\/keane-keith\/pack\/clients\/a%20b\.csv#L7$/);
  expect([sourceUrl({ file: "x", pack: SAMPLE_PACK }), sourceUrl({ file: "x", pack: "other-1a2b3c4d" })]).toEqual([expect.stringMatching(/x$/), null]);
  expect(sourceUrl({ file_id: "f-1" } as never)).toBeNull();
  expect(foreignPack([{ figures: [{ sources: [{ file: "x", pack: "other-1a2b3c4d" }] }] }])).toBe("other-1a2b3c4d");
  expect(foreignPack({ sources: [{ file: "x" }] })).toBeUndefined();
});
