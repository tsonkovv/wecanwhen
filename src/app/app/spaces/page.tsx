"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/app/Modal";
import { accentFor } from "@/components/app/SpaceSwitcher";
import { canCreateSharedSpace, memberCap, PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";
import { ActionError, actions, ownedSharedCount, useAppState } from "@/lib/store";

const kindLabel: Record<SpaceKind, string> = { personal: "Personal", couple: "Couple", household: "Home", family: "Family", friends: "Friends", travel: "Trip", custom: "Custom" };

export default function SpacesPage() {
  const s = useAppState()!;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SpaceKind>("friends");
  const [people, setPeople] = useState("");
  const [err, setErr] = useState("");
  const owned = ownedSharedCount(s);
  const gate = canCreateSharedSpace(owned);

  return (
    <>
      <header className="page-head">
        <div className="row">
          <h1>Spaces</h1>
          <button className="btn small" onClick={() => setOpen(true)} disabled={!gate.allowed}>+ New</button>
        </div>
        <p className="caption">Each space is private. Nothing moves between spaces.</p>
      </header>
      <ul className="list">
        {s.spaces.map((sp) => {
          const openItems = s.tasks.filter((t) => t.spaceId === sp.id && !t.done).length + s.shopping.filter((t) => t.spaceId === sp.id && !t.done).length;
          return (
            <li key={sp.id}>
              <Link href={`/app/space?id=${sp.id}`} className="card item">
                <span className={`dot ${accentFor(sp.kind)}`} aria-hidden>{sp.name[0]?.toUpperCase()}</span>
                <div className="body">
                  <p>{sp.name}</p>
                  <p className="caption">
                    {kindLabel[sp.kind]} · {sp.kind === "personal" ? "only you" : `${sp.members.length} people`}
                    {openItems ? ` · ${openItems} open` : ""}
                  </p>
                </div>
                <span className="avatars" aria-hidden>
                  {sp.members.slice(0, 4).map((m) => <i key={m.id}>{m.name[0]?.toUpperCase()}</i>)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="caption">
        You own {owned} of {PLAN_LIMITS.free.ownedSharedSpaces} shared spaces included in Free, with up to {memberCap(false)} people each.
        {!gate.allowed && " Delete one to create another."}
      </p>

      <Modal open={open} onClose={() => setOpen(false)} title="New shared space">
        <form className="stack" onSubmit={(e) => {
          e.preventDefault();
          try {
            const id = actions.createSpace(name, kind, people.split(/\n|,/));
            setOpen(false); setName(""); setPeople(""); setErr("");
            router.push(`/app/space?id=${id}`);
          } catch (x) { setErr(x instanceof ActionError ? x.message : "Couldn’t create the space."); }
        }}>
          <div className="chips">
            {(["couple", "household", "family", "friends", "travel", "custom"] as SpaceKind[]).map((k) => (
              <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{kindLabel[k]}</button>
            ))}
          </div>
          <label className="field"><span>Name</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="Thursday crew" /></label>
          <label className="field"><span>People (comma-separated, optional)</span><input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="Sam, Noor, Eli" /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn block">Create space</button>
        </form>
      </Modal>
    </>
  );
}
