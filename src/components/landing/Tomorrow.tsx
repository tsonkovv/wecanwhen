"use client";
import { useSyncExternalStore } from "react";

const never = () => () => {};
/** "Thu 24 Dec · ", written the way the app writes a day (fmtDayShort). */
const dayOf = (tag: string) => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short" }).format(d)} · `;
};

/**
 * Tomorrow's date on the drawn card, so it is never last week's. The page is built once and read
 * for weeks, so only the browser knows the day: the small script fills it in before the first
 * paint, and React then keeps it (moving here from another page, there is no script to run).
 */
export function Tomorrow({ tag }: { tag: string }) {
  const day = useSyncExternalStore(never, () => dayOf(tag), () => "");
  const js = `try{var d=new Date();d.setDate(d.getDate()+1);document.currentScript.previousElementSibling.textContent=new Intl.DateTimeFormat(${JSON.stringify(tag)},{weekday:"short",day:"numeric",month:"short"}).format(d)+" · "}catch(e){}`;
  return (
    <>
      <span suppressHydrationWarning>{day}</span>
      <script dangerouslySetInnerHTML={{ __html: js }} />
    </>
  );
}
