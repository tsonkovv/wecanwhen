/**
 * Installed app (Home Screen launch) always opens the planner, never the
 * marketing page (WCW-048). Runs inline, before the landing page paints, so
 * there is no flash of the landing page. The manifest already starts at /app;
 * this covers older Home Screen icons and iOS, which keeps the page it was
 * added from.
 */
const boot = `try{var n=navigator;if(matchMedia("(display-mode: standalone)").matches||matchMedia("(display-mode: fullscreen)").matches||n.standalone===true)location.replace("/app"+location.search)}catch(e){}`;

export function StandaloneRedirect() {
  return <script dangerouslySetInnerHTML={{ __html: boot }} />;
}
