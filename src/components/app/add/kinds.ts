import type { IconName } from "@/components/Icon";
import type { AddKind } from "./AddForms";

type Hue = "purple" | "green" | "orange" | "blue" | "yellow" | "pink";
export const ADD_KINDS: { k: AddKind; label: string; title: string; hint: string; icon: IconName; hue: Hue }[] = [
  { k: "event", label: "Plan", title: "New plan", hint: "Something to do together", icon: "calendar", hue: "purple" },
  { k: "task", label: "Task", title: "New task", hint: "Something to get done", icon: "checkCircle", hue: "green" },
  { k: "shopping", label: "Shopping", title: "Add to the list", hint: "Things to buy", icon: "cart", hue: "blue" },
  { k: "poll", label: "Poll", title: "New poll", hint: "Let everyone vote", icon: "poll", hue: "orange" },
  { k: "expense", label: "Expense", title: "Split a cost", hint: "Who paid, who owes", icon: "coins", hue: "yellow" },
  { k: "note", label: "Note", title: "New note", hint: "Codes, ideas, lists", icon: "note", hue: "pink" },
];

