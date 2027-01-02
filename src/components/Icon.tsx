/**
 * WeCanWhen line icons: 24 px grid, 1.75 px stroke, round caps and joins,
 * currentColor. Decorative by default (aria-hidden); pair with visible text.
 * Use these instead of emoji (emoji render differently on every device).
 * `data-p` marks a part that moves when the icon's button is used (src/lib/acts.ts); a line that
 * draws itself has pathLength 1.
 */
import type { SVGProps } from "react";

const paths = {
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="3.5" /><path d="M3.5 10h17" /><path data-p="a" d="M8 3v4M16 3v4" /></>,
  calendarCheck: <><rect x="3.5" y="5" width="17" height="15.5" rx="3.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path data-p="t" pathLength={1} d="M9 15l2 2 4-4" /></>,
  check: <path data-p="t" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />,
  checkCircle: <><circle cx="12" cy="12" r="8.5" /><path data-p="t" pathLength={1} d="M8.5 12.2l2.4 2.4 4.8-4.8" /></>,
  users: <><circle cx="9" cy="8.5" r="3.25" /><path d="M3.5 19c.8-3.1 3-4.75 5.5-4.75S13.7 15.9 14.5 19" /><g data-p="b"><circle cx="16.75" cy="9.5" r="2.5" /><path d="M15.5 14.4c2.2-.3 4.2 1 5 3.6" /></g></>,
  heart: <path d="M12 19.5s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z" />,
  home: <><path d="M4 11l8-6.5 8 6.5" /><path d="M6 9.5V19a1 1 0 0 0 1 1h3.5v-5.5h3V20H17a1 1 0 0 0 1-1V9.5" /></>,
  cart: <><path d="M3.5 4.5h2l2 10.5h10l2-7.5H7" /><circle cx="9.5" cy="19" r="1.25" /><circle cx="16.5" cy="19" r="1.25" /></>,
  wallet: <><rect x="3.5" y="6" width="17" height="13" rx="3" /><path d="M3.5 10h17M15.5 14.5h2" /></>,
  coins: <><g data-p="a"><ellipse cx="9" cy="7.5" rx="5" ry="2.5" /><path d="M4 7.5v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4" /></g><path d="M10 16.4c.6 1.2 2.6 2.1 5 2.1 2.8 0 5-1.1 5-2.5v-4c0-1.2-1.6-2.2-3.8-2.4" /></>,
  plane: <path d="M10.5 13.5L4 11l1.5-1.5 7 .5 4-4.2c.9-.9 2.4-1 3 0 .6.6.5 2-.4 2.9L15 12.8l.5 7-1.5 1.5-2.5-6.5-3 2.7v2.2L7 21l-1.2-3.3L2.5 16.5 4 15h2.2z" />,
  utensils: <><path d="M7 3.5v17M4.5 3.5v5a2.5 2.5 0 0 0 5 0v-5" /><path d="M17 20.5v-17c-2 1-3.5 3.5-3.5 7 0 1.4.6 2 1.5 2.5h2" /></>,
  poll: <><rect x="3.5" y="4" width="17" height="16" rx="3.5" /><path data-p="a" d="M8 15.5v-3" /><path data-p="b" d="M12 15.5V8.5" /><path data-p="c" d="M16 15.5v-5" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="3" /><path data-p="a" d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /><path d="M12 14.5v2" /></>,
  shield: <><path d="M12 3.5l7 2.75v5.25c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6.25z" /><path d="M9 12l2.2 2.2L15.5 10" /></>,
  bolt: <path d="M13 3.5L5.5 13.5h6l-1 7 7.5-10h-6z" />,
  /* One bar left: a low-battery day (WCW-260). */
  battery: <><rect x="2.5" y="7" width="16.5" height="10" rx="3" /><path d="M21.5 10.75v2.5" /><path data-p="a" d="M6.5 10.5v3" /></>,
  moon: <path d="M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7z" />,
  sparkles: <><path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z" /><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" /></>,
  layers: <><path d="M12 4l8.5 4.5L12 13 3.5 8.5z" /><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path data-p="a" d="M12 7.5V12l3 2" /></>,
  bell: <><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
  /* A label on a string: long-term reminders (WCW-224). */
  tag: <><path d="M3.5 4.5c5 2.6 12 2.6 17 0" /><g data-p="a"><path d="M12 6.4v3.1" /><path d="M8.5 9.5h7l1.5 2v7.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19v-7.5z" /><path d="M10 14.5h4M10 17h2.5" /></g></>,
  idCard: <><rect x="3.5" y="5.5" width="17" height="13" rx="3" /><circle cx="8.75" cy="10.75" r="1.75" /><path d="M6 15.5c.4-1.4 1.5-2 2.75-2s2.35.6 2.75 2M14 10h3.5M14 13.5h3.5" /></>,
  gift: <><rect x="4.5" y="11" width="15" height="9.5" rx="2" /><path d="M3.5 7.5h17V11h-17zM12 7.5v13" /><path d="M12 7.5S11 3.5 8.75 3.5a2 2 0 0 0 0 4zM12 7.5s1-4 3.25-4a2 2 0 0 1 0 4z" /></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="3" /><path d="M4.5 7.5l7.5 5.5 7.5-5.5" /></>,
  logout: <><path d="M10 4.5H7A1.5 1.5 0 0 0 5.5 6v12A1.5 1.5 0 0 0 7 19.5h3" /><path d="M14 8l4 4-4 4M18 12H9.5" /></>,
  note: <><path d="M6 3.5h8.5L19 8v11.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" /><path d="M14 3.5V8.5h5M8.5 13h7M8.5 16.5h4.5" /></>,
  list: <><path d="M9 7h11M9 12h11M9 17h11" /><circle cx="4.75" cy="7" r=".9" /><circle cx="4.75" cy="12" r=".9" /><circle cx="4.75" cy="17" r=".9" /></>,
  star: <path d="M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6L12 16.6l-5 2.7.9-5.6-4-4 5.6-.8z" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  grip: <><circle cx="9" cy="6.5" r="1.1" /><circle cx="15" cy="6.5" r="1.1" /><circle cx="9" cy="12" r="1.1" /><circle cx="15" cy="12" r="1.1" /><circle cx="9" cy="17.5" r="1.1" /><circle cx="15" cy="17.5" r="1.1" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="3" /><path d="M11 18.5h2" /></>,
  wifiOff: <><path d="M3.5 3.5l17 17" /><path d="M8.5 13.5a5 5 0 0 1 5.5-.8M5 10a10 10 0 0 1 4-2.3M15 7.9A10 10 0 0 1 19 10" /><circle cx="12" cy="17.5" r=".9" /></>,
  ban: <><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  trash: <><path data-p="a" d="M4.5 7h15M9.5 7V4.5h5V7" /><path d="M6.5 7l1 12.5a1 1 0 0 0 1 .9h7a1 1 0 0 0 1-.9l1-12.5" /><path d="M10 11v5.5M14 11v5.5" /></>,
  download: <><path data-p="a" d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19.5h14" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  share: <><path data-p="a" d="M12 3.5v11M8 7.5l4-4 4 4" /><path d="M7 11H6a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18 11h-1" /></>,
  link: <><path data-p="a" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path data-p="b" d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  gear: <><path d="M10.01 5.5L10.24 2.97A9.2 9.2 0 0 1 13.76 2.97L13.99 5.5A6.8 6.8 0 0 1 16.64 7.03L18.94 5.96A9.2 9.2 0 0 1 20.7 9L18.63 10.47A6.8 6.8 0 0 1 18.63 13.53L20.7 15A9.2 9.2 0 0 1 18.94 18.04L16.64 16.97A6.8 6.8 0 0 1 13.99 18.5L13.76 21.03A9.2 9.2 0 0 1 10.24 21.03L10.01 18.5A6.8 6.8 0 0 1 7.36 16.97L5.06 18.04A9.2 9.2 0 0 1 3.3 15L5.37 13.53A6.8 6.8 0 0 1 5.37 10.47L3.3 9A9.2 9.2 0 0 1 5.06 5.96L7.36 7.03A6.8 6.8 0 0 1 10.01 5.5z" /><circle cx="12" cy="12" r="2.9" /></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle data-p="a" cx="15" cy="7" r="2" /><circle data-p="b" cx="9" cy="17" r="2" /></>,
  repeat: <><path d="M17 3.5l3 3-3 3" /><path d="M4 11.5v-1a4 4 0 0 1 4-4h12" /><path d="M7 20.5l-3-3 3-3" /><path d="M20 12.5v1a4 4 0 0 1-4 4H4" /></>,
  undo: <><path d="M9 7L5 11l4 4" /><path d="M5 11h9a5 5 0 010 10h-2" /></>,
  pencil: <><path d="M14.5 5.5l4 4L9 19H5v-4z" /><path d="M12.5 7.5l4 4" /></>,
  upload: <><path data-p="a" d="M12 15V4M7.5 8.5L12 4l4.5 4.5" /><path d="M5 19.5h14" /></>,
  cloud: <path d="M7.5 18.5a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17.5 9a4.75 4.75 0 0 1-.5 9.5z" />,
  camera: <><path d="M4.5 8.5a2 2 0 0 1 2-2h2l1.5-2h4l1.5 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z" /><circle data-p="a" cx="12" cy="13" r="3.5" /></>,
  flag: <path d="M6 20.5V4.5M6 5c3-1.5 5 1.5 8 0s4 0 4 0v8s-1-1.5-4 0-5-1.5-8 0" />,
  sun: <><circle cx="12" cy="12" r="3.5" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  paw: <><circle cx="7" cy="10" r="1.6" /><circle cx="10.5" cy="6.5" r="1.6" /><circle cx="14.5" cy="6.5" r="1.6" /><circle cx="18" cy="10" r="1.6" /><path d="M12.5 11.5c-2.6 0-5 3.4-5 5.6 0 1.7 1.3 2.4 2.6 2.4 1 0 1.6-.5 2.4-.5s1.4.5 2.4.5c1.3 0 2.6-.7 2.6-2.4 0-2.2-2.4-5.6-5-5.6z" /></>,
  health: <><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="M12 8v8M8 12h8" /></>,
  book: <><path d="M12 6.5c-1.8-1.4-4.6-2-7.5-2v13c2.9 0 5.7.6 7.5 2 1.8-1.4 4.6-2 7.5-2v-13c-2.9 0-5.7.6-7.5 2z" /><path d="M12 6.5v13" /></>,
  car: <><path d="M5 16.5v-4l1.8-4.6a1.5 1.5 0 0 1 1.4-.9h7.6a1.5 1.5 0 0 1 1.4.9L19 12.5v4" /><path d="M3.5 16.5h17v2h-17zM5 12.5h14" /><circle cx="8" cy="14.5" r=".6" /><circle cx="16" cy="14.5" r=".6" /></>,
  pin: <><path d="M12 20.5s-6-5.3-6-10.5a6 6 0 0 1 12 0c0 5.2-6 10.5-6 10.5z" /><circle cx="12" cy="10" r="2.25" /></>,
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, title, ...rest }: { name: IconName; size?: number; title?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      data-i={name}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      {...rest}
    >
      {title && <title>{title}</title>}
      {paths[name]}
    </svg>
  );
}
