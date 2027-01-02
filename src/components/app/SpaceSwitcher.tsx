"use client";
import { actions, type State } from "@/lib/store";
import { tr } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";

export function SpaceSwitcher({ s, includeAll = true }: { s: State; includeAll?: boolean }) {
  return (
    <div className="chips scroll-x" role="group" aria-label={tr("Space")}>
      {includeAll && (
        <button type="button" className="chip" aria-pressed={s.activeSpaceId === null} onClick={() => actions.setActiveSpace(null)}>
          {tr("All spaces")}
        </button>
      )}
      {s.spaces.map((sp) => (
        <button key={sp.id} type="button" className="chip" aria-pressed={s.activeSpaceId === sp.id} onClick={() => actions.setActiveSpace(sp.id)}>
          <span className={`swatch ${accentFor(sp.kind)}`} aria-hidden />
          {spaceLabel(sp)}
        </button>
      ))}
    </div>
  );
}

export function accentFor(kind: string) {
  return kind === "friends" ? "bg-social" : kind === "travel" ? "bg-travel" : kind === "personal" ? "bg-peri" : "bg-shared";
}

export function SpaceSelect({ s, value, onChange, label = tr("Space"), excludePersonal = false }: {
  s: State; value: string; onChange: (id: string) => void; label?: string; excludePersonal?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        {s.spaces.filter((x) => !excludePersonal || x.kind !== "personal").map((sp) => (
          <option key={sp.id} value={sp.id}>{spaceLabel(sp)}</option>
        ))}
      </select>
    </label>
  );
}

/** Default space for new items: active space, else first shared space, else personal. */
export function defaultSpaceId(s: State, preferShared = true) {
  if (s.activeSpaceId) return s.activeSpaceId;
  return (preferShared ? s.spaces.find((x) => x.kind !== "personal") : undefined)?.id ?? s.spaces[0]?.id ?? "";
}
