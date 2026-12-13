import type { Metadata } from "next";
import { InstallHelp } from "@/components/InstallHelp";
export const metadata: Metadata = { title: "Install" };
export default function InstallPage() {
  return (
    <>
      <header className="page-head">
        <h1>Put WeCanWhen on your home screen</h1>
        <p className="caption">Opens full screen like any app. No app store, no download size, works offline.</p>
      </header>
      <InstallHelp />
    </>
  );
}
