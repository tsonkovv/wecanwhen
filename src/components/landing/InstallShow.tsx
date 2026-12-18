"use client";
import { InstallDemo } from "@/components/install/InstallDemo";
import { useSiteT } from "@/components/landing/SiteLang";

/**
 * "Put it on your Home Screen" on the website (WCW-131, Plamen chose a section on
 * the page + in the app): the played Safari demo, short copy beside it. Plays once
 * when it scrolls into view; the first frame is a finished picture, so it is never
 * blank. The installed app never sees it: StandaloneRedirect sends it to /app.
 */
export function InstallShow() {
  const { t } = useSiteT();
  return (
    <section id="install" className="lp-section lp-install">
      <div className="lp-install-copy">
        <h2>{t("Put it on your Home Screen")}</h2>
        <p>{t("No app store. Three taps on an iPhone:")}</p>
        <ol className="lp-install-steps">
          <li>{t("Open wecanwhen.app in Safari.")}</li>
          <li>{t("Tap Share, then Add to Home Screen.")}</li>
          <li>{t("Tap Add. It opens full screen, like any app.")}</li>
        </ol>
        <p className="lp-install-android">{t("Android: in Chrome, tap ⋮ then Install app.")}</p>
      </div>
      <InstallDemo
        text={{
          steps: [
            t("In Safari, tap ⋯ or Share (the square with an arrow)."),
            t("Tap Share if needed, then Add to Home Screen."),
            t("Keep Open as Web App on and tap Add."),
          ],
          addToHome: t("Add to Home Screen"),
          add: t("Add"),
          webApp: t("Open as Web App"),
          landed: t("There it is, on your Home Screen. Open it from there."),
          again: t("Play again"),
          stepLabel: (n) => t("Step {n}", { n }),
          stage: t("Show the next step"),
          list: t("How to add it"),
        }}
      />
    </section>
  );
}
