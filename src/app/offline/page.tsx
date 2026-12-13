import Link from "next/link";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Offline" };
export default function Offline() {
  return (
    <main className="main">
      <div className="card stack">
        <h1>You’re offline</h1>
        <p>This page isn’t available offline. Your planner is: everything you’ve added is saved on this device.</p>
        <Link href="/app" className="btn">Open my planner</Link>
      </div>
    </main>
  );
}
