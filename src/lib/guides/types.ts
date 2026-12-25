/**
 * The helpful guides on the website (WCW-240, WCW-D147), in English and Czech only. Each guide
 * is data, so the page, the sitemap, the footer and the tests read the same words.
 * `**bold**` is the only markup in a text.
 */
export type GuideLang = "en" | "cs";

export type Block =
  | { p: string }
  | { ul: string[] }
  | { ol: string[] }
  | { table: { head: string[]; rows: string[][] } };

export interface GuideText {
  slug: string;
  /** For search results. The site adds " · WeCanWhen". */
  title: string;
  description: string;
  h1: string;
  lead: string;
  /** Under the picture: whose week it is. */
  caption: string;
  /** Whose half of a day is whose, left then right. */
  people: [string, string];
  /** Labels over the pictures when there are two weeks. */
  weeks?: string[];
  sections: { h: string; body: Block[] }[];
  /** What the button says, and the section it closes. */
  cta: string;
  own: { h: string; body: string };
  faq: { q: string; a: string }[];
}

export type GuideId = "nights" | "two-two-three" | "share-shifts" | "with-children";
export type Guide = { id: GuideId } & Record<GuideLang, GuideText>;
