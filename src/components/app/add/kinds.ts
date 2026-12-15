import type { IconName } from "@/components/Icon";
import type { AddKind } from "./AddForms";
import { isOn, type Feature, type Prefs } from "@/lib/prefs";
import type { TaskKind } from "@/lib/domain/taskDetails";

type Hue = "purple" | "green" | "orange" | "blue" | "yellow" | "pink";
export const ADD_KINDS: { k: AddKind; label: string; title: string; hint: string; icon: IconName; hue: Hue; feature?: Feature }[] = [
  { k: "event", label: "Plan", title: "New plan", hint: "Something to do together", icon: "calendar", hue: "purple" },
  { k: "task", label: "Task", title: "New task", hint: "Something to get done", icon: "checkCircle", hue: "green" },
  { k: "shopping", label: "Shopping", title: "Add to the list", hint: "Things to buy", icon: "cart", hue: "blue", feature: "shopping" },
  { k: "poll", label: "Poll", title: "New poll", hint: "Let everyone vote", icon: "poll", hue: "orange", feature: "polls" },
  { k: "expense", label: "Expense", title: "Split a cost", hint: "Who paid, who owes", icon: "coins", hue: "yellow", feature: "expenses" },
  { k: "note", label: "Note", title: "New note", hint: "Codes, ideas, lists", icon: "note", hue: "pink", feature: "notes" },
];


/** The kinds this person uses (Settings → Features). */
export const visibleKinds = (p: Prefs) => ADD_KINDS.filter((k) => !k.feature || isOn(p, k.feature));

/** Line icons per to-do type, drawn for WeCanWhen (no emoji). */
export const KIND_ICON: Record<TaskKind, IconName> = { vet: "paw", doctor: "health", school: "book", car: "car", home: "home", bills: "wallet", errand: "cart" };
