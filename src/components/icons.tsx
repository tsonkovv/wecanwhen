// Inline stroke icons (no icon dependency). Decorative: always paired with text labels.
const P = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const IconToday = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>);
export const IconCalendar = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...P}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>);
export const IconAdd = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...P} strokeWidth={2.5}><path d="M12 5v14M5 12h14" /></svg>);
export const IconSpaces = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...P}><rect x="3" y="3" width="8" height="8" rx="2.5" /><rect x="13" y="3" width="8" height="8" rx="2.5" /><rect x="3" y="13" width="8" height="8" rx="2.5" /><rect x="13" y="13" width="8" height="8" rx="2.5" /></svg>);
export const IconBudget = () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M21 9V8a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-1" /><path d="M21 9.2h-5a3.4 3.4 0 0 0 0 6.8h5z" /></svg>);
