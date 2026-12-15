/**
 * One-tap ideas for a new poll (WCW-069). Questions: what this space asked before,
 * else a few everyday ones. Options: what an earlier poll on the same topic offered,
 * then a short set for the topic the question is about. English words only.
 * Pure: no framework, no storage.
 */
export type PastPoll = { question: string; options: string[]; createdAt?: number };

export const STARTER_QUESTIONS = ["Where should we eat?", "What should we watch?", "What shall we do this weekend?"];

const TOPICS: { words: RegExp; options: string[] }[] = [
  { words: /\b(eat|dinner|lunch|breakfast|brunch|food|order|takeaway|restaurant|cook)\b/i, options: ["Pizza", "Sushi", "Thai", "Burgers", "Cook at home"] },
  { words: /\b(watch|movie|film|series|show|netflix|cinema)\b/i, options: ["Comedy", "Thriller", "Documentary", "Something new", "A rewatch"] },
  { words: /\b(weekend|saturday|sunday|do|plans?|outing)\b/i, options: ["Hike", "Cinema", "Stay in", "See friends", "Day trip"] },
  { words: /\b(trip|holiday|vacation|travel|go away|getaway)\b/i, options: ["Beach", "City break", "Mountains", "Road trip"] },
  { words: /\b(drink|drinks|bar|pub|coffee)\b/i, options: ["Cocktail bar", "Pub", "Wine bar", "Coffee"] },
  { words: /\b(gift|present|birthday)\b/i, options: ["Experience", "Book", "Something homemade", "Chip in together"] },
];

const key = (s: string) => s.trim().toLowerCase();
const words = (s: string) => new Set(key(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3));

/** Up to `max` questions: this space's recent ones first (no repeats), then starters. */
export function questionIdeas(past: PastPoll[], max = 3): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of [...past].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).map((p) => p.question.trim()).concat(STARTER_QUESTIONS)) {
    if (!q || seen.has(key(q))) continue;
    seen.add(key(q));
    out.push(q);
    if (out.length === max) break;
  }
  return out;
}

/**
 * Options worth one tap for this question, minus those already typed: a past poll that
 * shares a word with it (or the same topic) gives its options first, then the topic's own.
 */
export function optionIdeas(question: string, past: PastPoll[], typed: string[], max = 5): string[] {
  const q = question.trim();
  if (!q) return [];
  const topic = TOPICS.find((t) => t.words.test(q));
  const mine = words(q);
  const related = [...past]
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .filter((p) => [...words(p.question)].some((w) => mine.has(w)) || (topic && topic.words.test(p.question)));
  const have = new Set(typed.map(key).filter(Boolean));
  const out: string[] = [];
  for (const o of [...related.flatMap((p) => p.options), ...(topic?.options ?? [])]) {
    const k = key(o);
    if (!k || have.has(k)) continue;
    have.add(k);
    out.push(o.trim());
    if (out.length === max) break;
  }
  return out;
}

/** A question about a date or time: Find time does that job better. */
export const asksForDate = (question: string) => /\b(when|what day|which day|what date|which date|what time)\b/i.test(question);
