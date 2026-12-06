// Fetches the kanji a WaniKani user has learned (Guru or above) via the
// WaniKani API v2 (https://docs.api.wanikani.com). The token is only sent as a
// request header; never log or persist it.

const API_BASE = "https://api.wanikani.com/v2";
// SRS stages 5-9: Guru I, Guru II, Master, Enlightened, Burned.
const LEARNED_STAGES = "5,6,7,8,9";
const SUBJECT_ID_CHUNK = 500;

export type FetchFn = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export type WanikaniErrorKind = "unauthorized" | "network" | "server";

export class WanikaniError extends Error {
  constructor(public kind: WanikaniErrorKind) {
    super(`WaniKani import failed: ${kind}`);
  }
}

interface Collection<T> {
  pages?: { next_url?: string | null };
  data?: { data: T }[];
}

const fetchAllPages = async <T>(
  fetchFn: FetchFn,
  firstUrl: string,
  token: string,
): Promise<T[]> => {
  const items: T[] = [];
  let url: string | null | undefined = firstUrl;
  while (url) {
    let res: Awaited<ReturnType<FetchFn>>;
    try {
      res = await fetchFn(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Wanikani-Revision": "20170710",
        },
      });
    } catch {
      throw new WanikaniError("network");
    }
    if (res.status === 401 || res.status === 403) {
      throw new WanikaniError("unauthorized");
    }
    if (!res.ok) throw new WanikaniError("server");
    const body = (await res.json()) as Collection<T>;
    for (const item of body.data ?? []) items.push(item.data);
    url = body.pages?.next_url;
  }
  return items;
};

/** Returns the characters of all kanji at Guru or above, in WaniKani order. */
export const fetchLearnedWanikaniKanji = async (
  token: string,
  fetchFn: FetchFn,
): Promise<string[]> => {
  const assignments = await fetchAllPages<{ subject_id: number }>(
    fetchFn,
    `${API_BASE}/assignments?subject_types=kanji&srs_stages=${LEARNED_STAGES}`,
    token.trim(),
  );
  const ids = [...new Set(assignments.map((a) => a.subject_id))];

  const characters: string[] = [];
  for (let i = 0; i < ids.length; i += SUBJECT_ID_CHUNK) {
    const chunk = ids.slice(i, i + SUBJECT_ID_CHUNK);
    const subjects = await fetchAllPages<{ characters: string | null }>(
      fetchFn,
      `${API_BASE}/subjects?ids=${chunk.join(",")}`,
      token.trim(),
    );
    for (const s of subjects) {
      if (s.characters) characters.push(s.characters);
    }
  }
  return [...new Set(characters)];
};
