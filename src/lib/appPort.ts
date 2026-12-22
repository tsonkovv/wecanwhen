/**
 * The message port Chrome hands the page when it runs inside our Android app (WCW-208).
 * It arrives once per page load, often before React, so APP_PORT_BOOT is inlined in the
 * root layout. No "use client": the layout reads the string on the server.
 */
const PORT_EVENT = "wcw-app-port";

/** Only a message from our own origin can hand over the port: that is the origin Chrome gives the verified app. */
export const APP_PORT_BOOT = `addEventListener("message",function(e){if(e.origin===location.origin&&e.ports&&e.ports[0]){window.__wcwAppPort=e.ports[0];dispatchEvent(new Event("${PORT_EVENT}"))}})`;

export const appPort = (): MessagePort | undefined => (window as Window & { __wcwAppPort?: MessagePort }).__wcwAppPort;

export function onAppPort(f: () => void): () => void {
  window.addEventListener(PORT_EVENT, f);
  return () => window.removeEventListener(PORT_EVENT, f);
}
