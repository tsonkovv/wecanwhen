"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Icon, type IconName } from "@/components/Icon";
import { actions } from "@/lib/store";
import type { SpaceKind } from "@/lib/domain/entitlements";

const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; tone: string }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", tone: "soft-coral" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", tone: "soft-lime" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", tone: "soft-lilac" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", tone: "soft-sky" },
];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SpaceKind>("couple");
  const [spaceName, setSpaceName] = useState("");
  const [people, setPeople] = useState<string[]>([""]);

  return (
    <div className="onboard">
      <img src="/brand/mark.svg" alt="" width={72} height={60} className="onboard-logo" />
      {step === 0 && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) setStep(1);
          }}
        >
          <h1>Welcome to WeCanWhen</h1>
          <p className="lead">Find time. Make plans. Do life together. Let’s set you up in under a minute.</p>
          <TextInput label="What should we call you?" value={name} onChange={setName} placeholder="Your first name" autoComplete="given-name" hasAutoFocus size="lg" width="100%" />
          <Button type="submit" variant="primary" size="lg" width="100%" label="Continue" isDisabled={!name.trim()} />
          <Button variant="ghost" size="lg" width="100%" label="Just exploring? Try it with demo data" onClick={() => actions.loadDemo(name.trim())} />
        </form>
      )}
      {step === 1 && (
        <div className="stack">
          <h1>Who do you make time for, {name.trim()}?</h1>
          <p className="lead">Create your first shared space. You’ll also get a private personal space.</p>
          <div className="grid-2">
            {kinds.map((k) => (
              <button
                key={k.kind}
                type="button"
                className="kind-card"
                aria-pressed={kind === k.kind}
                onClick={() => {
                  setKind(k.kind);
                  setSpaceName((n) => (n && !kinds.some((x) => x.label === n) ? n : k.label));
                }}
              >
                <span className={`kind-icon ${k.tone}`}><Icon name={k.icon} size={22} /></span>
                <strong>{k.label}</strong>
                <span className="caption">{k.hint}</span>
              </button>
            ))}
          </div>
          <Button variant="primary" size="lg" width="100%" label="Continue" onClick={() => { if (!spaceName) setSpaceName(kinds.find((k) => k.kind === kind)!.label); setStep(2); }} />
          <Button variant="ghost" size="lg" width="100%" label="Skip — just me for now" onClick={() => actions.completeOnboarding(name.trim(), null)} />
        </div>
      )}
      {step === 2 && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            actions.completeOnboarding(name.trim(), { name: spaceName.trim() || "Home", kind, people });
          }}
        >
          <h1>Who’s in it?</h1>
          <p className="lead">Add people by name so you can plan around them. Sending real invite links arrives with accounts.</p>
          <TextInput label="Space name" value={spaceName} onChange={setSpaceName} size="lg" width="100%" />
          {people.map((p, i) => (
            <TextInput
              key={i}
              label={`Person ${i + 1}`}
              value={p}
              placeholder={i === 0 ? (kind === "couple" ? "Partner’s name" : "Name") : "Name"}
              onChange={(v) => setPeople((ps) => ps.map((x, j) => (j === i ? v : x)))}
              size="lg"
              width="100%"
            />
          ))}
          {people.length < 7 && (
            <Button variant="secondary" width="100%" label="Add another person" icon={<Icon name="plus" size={18} />} onClick={() => setPeople((p) => [...p, ""])} />
          )}
          <Button type="submit" variant="primary" size="lg" width="100%" label={`Create ${spaceName.trim() || "space"}`} />
          <Button variant="ghost" width="100%" label="Back" onClick={() => setStep(1)} />
        </form>
      )}
      <p className="caption center">Your data stays on this device. No account, no tracking.</p>
    </div>
  );
}
