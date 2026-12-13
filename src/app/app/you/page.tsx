"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useRef, useState } from "react";
import { ThemeControl } from "@/components/ThemeControl";
import { AccountSection } from "@/components/app/AccountSection";
import { Diagnostics } from "@/components/app/Diagnostics";
import { clearErrors } from "@/lib/diagnostics";
import type { Currency } from "@/lib/domain/money";
import { ActionError, actions, useAppState } from "@/lib/store";

export default function YouPage() {
  const s = useAppState()!;
  const [name, setName] = useState(s.profile.name);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([actions.exportJSON()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `wecanwhen-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <header className="page-head">
        <div className="row"><h1>{s.profile.name}</h1><span className="dot lg bg-peri" aria-hidden>{s.profile.name[0]?.toUpperCase()}</span></div>
        <p className="caption">{s.cloud ? "Synced with your account" : "Saved on this device"}</p>
      </header>

      <AccountSection />

      <section className="section">
        <h2>Profile</h2>
        <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { actions.setName(name.trim()); setMsg("Name saved."); } }}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Your name" maxLength={40} />
          <button className="btn small secondary">Save</button>
        </form>
        <label className="field"><span>Default currency for expenses</span>
          <select value={s.profile.currency} onChange={(e) => actions.setCurrency(e.target.value as Currency)}>
            {(["EUR", "CZK", "GBP", "USD"] as const).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </section>

      <section className="section">
        <h2>Appearance</h2>
        <ThemeControl />
      </section>

      <section className="section">
        <h2>App</h2>
        <Link href="/app/install" className="card item"><span className="dot soft-lime"><Icon name="download" size={20} /></span><div className="body"><p>Install on your phone</p><p className="caption">Home screen, full screen, works offline</p></div><span className="trail"><Icon name="arrowRight" size={18} /></span></Link>
        <Link href="/app/pro" className="card item"><span className="dot soft-lilac"><Icon name="star" size={20} /></span><div className="body"><p>WeCanWhen Pro</p><p className="caption">Up to 25 people in one shared space you choose</p></div><span className="trail"><Icon name="arrowRight" size={18} /></span></Link>
        <Link href="/" className="card item"><span className="dot soft-coral"><Icon name="info" size={20} /></span><div className="body"><p>About WeCanWhen</p></div><span className="trail"><Icon name="arrowRight" size={18} /></span></Link>
      </section>

      <section className="section">
        <h2>Your data</h2>
        <p className="caption">{s.cloud ? "Your spaces are kept in your account and on this device. Export a copy any time." : "Everything is stored only on this device, in this browser. Nothing is sent anywhere. Export regularly if you want a backup."}</p>
        <div className="grid-2">
          <button className="btn secondary" onClick={download}>Export backup</button>
          <button className="btn secondary" onClick={() => file.current?.click()}>Restore backup</button>
        </div>
        <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            if (confirm("Replace everything on this device with this backup?")) { actions.importJSON(await f.text()); setMsg("Backup restored."); }
          } catch (x) { setMsg(x instanceof ActionError ? x.message : "That file couldn’t be read."); }
          e.target.value = "";
        }} />
        <button className="btn danger" onClick={() => { if (confirm("Delete all WeCanWhen data from this device? Export a backup first if you might want it.")) { actions.resetAll(); clearErrors(); } }}>
          Delete all data on this device
        </button>
        {msg && <p role="status" className="caption">{msg}</p>}
      </section>

      <Diagnostics />
    </>
  );
}
