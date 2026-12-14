"use client";
import { useEffect, useState } from "react";
import { APP_VERSION, clearErrors, diagnosticsReport, readErrors, serviceWorkerVersion } from "@/lib/diagnostics";

/** You → About this version: version, recent on-device errors, copyable report for support. */
export function Diagnostics() {
  const [count, setCount] = useState<number | null>(null);
  const [sw, setSw] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setCount(readErrors().length); // eslint-disable-line react-hooks/set-state-in-effect -- reads localStorage after hydration
    serviceWorkerVersion().then(setSw);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticsReport(sw));
      setMsg("Report copied. Paste it into your message to support.");
    } catch {
      setMsg("Couldn’t copy on this browser.");
    }
  };

  return (
    <section className="section" aria-labelledby="diag-h">
      <h2 id="diag-h">About this version</h2>
      <p className="caption" data-testid="app-version">
        Version {APP_VERSION}
        {count ? ` · ${count} recent ${count === 1 ? "error" : "errors"} logged on this device` : ""}
      </p>
      <p className="caption">If something goes wrong, the app notes the error here, on this device only. Nothing is sent unless you copy the report and send it yourself.</p>
      <div className="grid-2">
        <button className="btn secondary" onClick={copy}>Copy diagnostics</button>
        <button className="btn secondary" disabled={!count} onClick={() => { clearErrors(); setCount(0); setMsg("Error log cleared."); }}>Clear log</button>
      </div>
      {msg && <p role="status" className="caption">{msg}</p>}
    </section>
  );
}
