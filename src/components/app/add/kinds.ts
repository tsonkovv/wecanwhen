import type { IconName } from "@/components/Icon";
import type { AddKind } from "./AddForms";
import { isOn, type Feature, type Prefs } from "@/lib/prefs";
import type { TaskKind } from "@/lib/domain/taskDetails";
import { msg } from "@/lib/i18n/msg";

type Hue = "purple" | "green" | "orange" | "blue" | "yellow" | "pink";
export const ADD_KINDS: { k: AddKind; label: string; title: string; hint: string; icon: IconName; hue: Hue; feature?: Feature; /** A row of its own under the six tiles: added a few times a year, not every day. */ wide?: boolean }[] = [
  { k: "event", label: msg("Plan"), title: msg("New plan"), hint: msg("Something to do together"), icon: "calendar", hue: "purple" },
  { k: "task", label: msg("Task"), title: msg("New task"), hint: msg("Something to get done"), icon: "checkCircle", hue: "green" },
  { k: "shopping", label: msg("Shopping"), title: msg("Add to the list"), hint: msg("Things to buy"), icon: "cart", hue: "blue", feature: "shopping" },
  { k: "poll", label: msg("Poll"), title: msg("New poll"), hint: msg("Let everyone vote"), icon: "poll", hue: "orange", feature: "polls" },
  { k: "expense", label: msg("Costs"), title: msg("Add a cost"), hint: msg("Who paid, and for what"), icon: "coins", hue: "yellow", feature: "expenses" },
  { k: "note", label: msg("Note"), title: msg("New note"), hint: msg("Codes, ideas, lists"), icon: "note", hue: "pink", feature: "notes" },
  { k: "reminder", label: msg("Don’t forget"), title: msg("Don’t forget"), hint: msg("Car insurance, check-ups, the passport"), icon: "tag", hue: "purple", wide: true },
];


/** The kinds this person uses (Settings → Features). */
export const visibleKinds = (p: Prefs) => ADD_KINDS.filter((k) => !k.feature || isOn(p, k.feature));

/** Line icons per to-do type, drawn for WeCanWhen (no emoji). */
export const KIND_ICON: Record<TaskKind, IconName> = { vet: "paw", doctor: "health", school: "book", car: "car", home: "home", bills: "wallet", errand: "cart" };
