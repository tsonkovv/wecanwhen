import { KIND_LABEL, type TaskKind } from "./domain/taskDetails";
import { tr, trc } from "./i18n";

/**
 * A task kind in the app's language (WCW-099). "Home" also names the home
 * screen in Settings, so the kind goes through the same "space" context as the
 * household space kind (cs Domov, pl Dom, uk Дім, bg Дом).
 */
export const taskKindText = (k: TaskKind): string => (k === "home" ? trc("space", "Home") : tr(KIND_LABEL[k]));
