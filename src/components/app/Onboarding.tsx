"use client";
import { useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { actions } from "@/lib/store";
import { cloudEnabled } from "@/lib/cloud/client";
import { AccountSection } from "./AccountSection";
import type { SpaceKind } from "@/lib/domain/entitlements";

const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; tone: string }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", tone: "soft-coral" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", tone: "soft-lime" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", tone: "soft-lilac" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", tone: "soft-sky" },
];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [signIn, setSignIn] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SpaceKind>("couple");
  const [spaceName, setSpaceName] = useState("");
  const [people, setPeople] = useState<string[]>([""]);

  return (
    <div className="onboard">
      <img src="/brand/mark.svg" alt="" width={72} height={60} className="onboard-logo" />
      <div className="progress" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of 3`}>
        {[0, 1, 2].map((i) => <i key={i} className={i <= step ? "on" : undefined} />)}
      </div>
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
          <label className="field">
            <span>What should we call you?</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" autoComplete="given-name" maxLength={40} required />
          </label>
          <button className="btn block" disabled={!name.trim()}>Continue</button>
          <button type="button" className="btn ghost block" onClick={() => actions.loadDemo(name.trim())}>
            Just exploring? Try it with demo data
          </button>
          {cloudEnabled && !signIn && (
            <button type="button" className="btn ghost block" onClick={() => setSignIn(true)}>Already have an account? Sign in</button>
          )}
        </form>
      )}
      {step === 0 && signIn && <AccountSection />}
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
          <button className="btn block" onClick={() => { if (!spaceName) setSpaceName(kinds.find((k) => k.kind === kind)!.label); setStep(2); }}>Continue</button>
          <button type="button" className="btn ghost block" onClick={() => actions.completeOnboarding(name.trim(), null)}>Skip — just me for now</button>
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
          <label className="field">
            <span>Space name</span>
            <input value={spaceName} onChange={(e) => setSpaceName(e.target.value)} maxLength={40} required />
          </label>
          {people.map((p, i) => (
            <label key={i} className="field">
              <span>Person {i + 1}</span>
              <input
                value={p}
                placeholder={i === 0 ? (kind === "couple" ? "Partner’s name" : "Name") : "Name"}
                onChange={(e) => setPeople((ps) => ps.map((x, j) => (j === i ? e.target.value : x)))}
                maxLength={40}
              />
            </label>
          ))}
          {people.length < 7 && (
            <button type="button" className="btn secondary" onClick={() => setPeople((p) => [...p, ""])}>+ Add another person</button>
          )}
          <button className="btn block">Create {spaceName.trim() || "space"}</button>
          <button type="button" className="btn ghost" onClick={() => setStep(1)}>Back</button>
        </form>
      )}
      <p className="caption center">Your data stays on this device. No account, no tracking.</p>
    </div>
  );
}
