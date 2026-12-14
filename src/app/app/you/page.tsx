"use client";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useRef, useState } from "react";
import { ThemeControl } from "@/components/ThemeControl";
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
        <div className="row"><h1>{s.profile.name}</h1><Avatar name={s.profile.name} size="lg" tooltip={false} /></div>
        <p className="caption">Saved on this device</p>
      </header>

      <section className="section">
        <h2>Profile</h2>
        <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { actions.setName(name.trim()); setMsg("Name saved."); } }}>
          <TextInput label="Your name" isLabelHidden value={name} onChange={setName} width="100%" />
          <Button label="Save" variant="secondary" size="sm" type="submit" />
        </form>
        <Selector label="Default currency for expenses" width="100%" value={s.profile.currency} onChange={(v) => v && actions.setCurrency(v as Currency)} options={["EUR", "CZK", "GBP", "USD"]} />
      </section>

      <section className="section">
        <h2>Appearance</h2>
        <ThemeControl />
      </section>

      <section className="section">
        <h2>App</h2>
        <Link href="/app/install" className="card item"><span className="dot soft-lime"><Icon name="download" size={20} /></span><div className="body"><p>Install on your phone</p><p className="caption">Home screen, full screen, works offline</p></div><span className="trail"><Icon name="arrowRight" size={18} /></span></Link>
        <Link href="/app/pro" className="card item"><span className="dot soft-lilac"><Icon name="star" size={20} /></span><div className="body"><p>WeCanWhen Pro</p><p className="caption">Coming later, for one shared space you choose</p></div><span className="trail"><Icon name="arrowRight" size={18} /></span></Link>
        <Link href="/" className="card item"><span className="dot soft-coral"><Icon name="info" size={20} /></span><div className="body"><p>About WeCanWhen</p></div><span className="trail"><Icon name="arrowRight" size={18} /></span></Link>
      </section>

      <section className="section">
        <h2>Your data</h2>
        <p className="caption">Everything is stored only on this device, in this browser. Nothing is sent anywhere. Export regularly if you want a backup.</p>
        <div className="grid-2">
          <Button label="Export backup" variant="secondary" size="md" onClick={download} />
          <Button label="Restore backup" variant="secondary" size="md" onClick={() => file.current?.click()} />
        </div>
        <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            if (confirm("Replace everything on this device with this backup?")) { actions.importJSON(await f.text()); setMsg("Backup restored."); }
          } catch (x) { setMsg(x instanceof ActionError ? x.message : "That file couldn’t be read."); }
          e.target.value = "";
        }} />
        <Button label="Delete all data on this device" variant="destructive" size="md" onClick={() => confirm("Delete all WeCanWhen data from this device? Export a backup first if you might want it.") && actions.resetAll()} />
        {msg && <p role="status" className="caption">{msg}</p>}
      </section>
    </>
  );
}
