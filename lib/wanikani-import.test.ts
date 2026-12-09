import { expect, test } from "bun:test";

import {
  fetchLearnedWanikaniKanji,
  WanikaniError,
  type FetchFn,
} from "./wanikani-import";

const json = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test("follows pagination for assignments and subjects, sends auth headers", async () => {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    calls.push({ url, headers: init.headers });
    if (url.includes("/assignments?subject_types")) {
      return json({
        pages: {
          next_url: "https://api.wanikani.com/v2/assignments?page_after_id=2",
        },
        data: [{ data: { subject_id: 440 } }, { data: { subject_id: 441 } }],
      });
    }
    if (url.includes("page_after_id=2")) {
      return json({
        pages: { next_url: null },
        data: [{ data: { subject_id: 442 } }],
      });
    }
    if (url.includes("/subjects?ids=440,441,442")) {
      return json({
        pages: {
          next_url: "https://api.wanikani.com/v2/subjects?page_after_id=441",
        },
        data: [{ data: { characters: "一" } }, { data: { characters: "二" } }],
      });
    }
    return json({
      pages: { next_url: null },
      data: [{ data: { characters: "三" } }],
    });
  };

  expect(await fetchLearnedWanikaniKanji(" tok ", fetchFn)).toEqual([
    "一",
    "二",
    "三",
  ]);
  expect(calls.length).toBe(4);
  expect(calls[0].url).toContain("srs_stages=5,6,7,8,9");
  expect(calls[0].headers).toEqual({
    Authorization: "Bearer tok",
    "Wanikani-Revision": "20170710",
  });
});

test("401 becomes an 'unauthorized' WanikaniError", async () => {
  const fetchFn: FetchFn = async () =>
    json({ error: "Unauthorized. Nice try.", code: 401 }, 401);
  const error = await fetchLearnedWanikaniKanji("bad", fetchFn).catch(
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WanikaniError);
  expect((error as WanikaniError).kind).toBe("unauthorized");
});
