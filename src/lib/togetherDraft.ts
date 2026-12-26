/**
 * Device store for Free Together answers in progress (roadmap A1): leave the page,
 * come back to the same link, carry on. Never leaves the device.
 */
import { draftFor, dropDraft, putDraft, readDrafts, type AnswerDraft } from "@/lib/domain/answerChips";

const KEY = "wcw-together-drafts";

const load = (): AnswerDraft[] => {
  try {
    return readDrafts(localStorage.getItem(KEY), Date.now());
  } catch {
    return [];
  }
};
const save = (list: AnswerDraft[]) => {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {}
};

export const loadDraft = (link: string, about: string | undefined, ideas: string[]): AnswerDraft | null => draftFor(load(), link, about, ideas);
export const saveDraft = (d: AnswerDraft) => save(putDraft(load(), d));
export const clearDraft = (link: string) => save(dropDraft(load(), link));
/** Part of "forget Free Together on this phone". */
export const forgetDrafts = () => save([]);
