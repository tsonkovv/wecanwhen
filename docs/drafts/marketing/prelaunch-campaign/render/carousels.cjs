// Copy for carousels C1–C5. Single source: render-carousels.cjs draws the PNGs from this,
// and 04-carousels.md quotes the same text. All names, times and amounts are fictional.
// Status: "released" = in the 0.3.x early preview (one phone). "concept" = not built.

const R = { status: "released", text: "Early preview · works on one phone today" };
const C = (text) => ({ status: "concept", text });

module.exports = [
  {
    id: "C1",
    title: "Signs your relationship runs on a shift rota",
    audience: "Couples on different shifts",
    slides: [
      { type: "cover", kicker: "For couples on different shifts", headline: "Signs your relationship runs on a shift rota", swipe: true },
      { type: "text", n: "1", headline: "You say “good morning” at 19:00.", body: "And mean it." },
      { type: "text", n: "2", headline: "Your most romantic message this week was a sticky note.", note: "Asleep. Love u. Milk??" },
      { type: "text", n: "3", headline: "You know their rota better than your own.", body: "Earlies, lates, nights, that one random Wednesday." },
      { type: "text", n: "4", headline: "“Date night” is a 40\u2011minute lunch on a Thursday.", body: "Honestly? Elite." },
      {
        type: "ui", headline: "Find the hours you’re both actually awake.",
        ui: { kind: "findtime", days: ["Wed", "Thu", "Fri"], rows: [
          { name: "Alex", cells: ["Night", "Free 14:00+", "Night"] },
          { name: "Sam", cells: ["Busy", "Free", "Busy"] },
        ], hit: 1, hitLabel: "Both free · Thu 14:00–17:00" },
        chips: [R],
      },
      { type: "end", line: "Same day off. Actual plans.", cta: "Send this to your person." },
    ],
  },
  {
    id: "C2",
    title: "The 6 stages of planning anything in a group chat",
    audience: "Friend groups",
    slides: [
      { type: "cover", kicker: "A field guide", headline: "The 6 stages of planning anything in a group chat", swipe: true },
      { type: "chat", n: "1", headline: "The spark", bubbles: [{ who: "L", text: "we should ALL get dinner soon!!", out: false }, { who: "", text: "♥ 14", meta: true }] },
      { type: "text", n: "2", headline: "The silence", body: "Seen by 7." },
      { type: "chat", n: "3", headline: "Date tennis", bubbles: [
        { who: "A", text: "Fri?", out: false }, { who: "", text: "working", out: true },
        { who: "T", text: "Sat?", out: false }, { who: "", text: "maybe", out: true },
        { who: "M", text: "Sun?", out: false }, { who: "J", text: "…", out: false } ] },
      { type: "text", n: "4", headline: "Someone makes a poll", body: "Three votes. Two are the same person changing their mind." },
      { type: "text", n: "5", headline: "Acceptance", note: "next month then" },
      {
        type: "ui", n: "6", headline: "Or: see when everyone’s free. Pick.",
        ui: { kind: "findtime", days: ["Fri", "Sat", "Sun"], rows: [
          { name: "Alex", cells: ["Busy", "Free", "Free"] },
          { name: "Tom", cells: ["Free", "Free", "?"] },
          { name: "Mira", cells: ["Busy", "Free", "Busy"] },
          { name: "Jo", cells: ["Free", "Free", "Free"] },
        ], hit: 1, hitLabel: "Everyone free · Sat 18:00" },
        chips: [R, C("Friends answering from their own phones · in development")],
      },
      { type: "end", line: "Finally out of the group chat.", cta: "Tag the friend who says “soon”." },
    ],
  },
  {
    id: "C3",
    title: "Flat rules nobody wrote down",
    audience: "Roommates and young adults sharing a home",
    slides: [
      { type: "cover", kicker: "For flatmates", headline: "Flat rules nobody wrote down (but everyone follows)", swipe: true },
      { type: "text", n: "1", headline: "Whoever says “I’ll get milk” gets milk.", body: "So does everyone else." },
      { type: "text", n: "2", headline: "The bin goes out when someone finally snaps.", body: "It’s never the same person twice. Or it’s always the same person." },
      { type: "text", n: "3", headline: "“I’ll send it later” is a lifestyle.", body: "Later is a feeling, not a time." },
      { type: "text", n: "4", headline: "The cleaning rota is a vibe, not a schedule." },
      {
        type: "ui", headline: "One list. One tab. Tick it once.",
        ui: { kind: "flat", list: [{ t: "Bread", q: "" }, { t: "Milk", q: "bought", done: true }, { t: "Washing-up liquid", q: "×2" }],
          balances: [{ t: "Pizza €38.60 · paid by Jo", s: "split 4 ways" }, { t: "Mira owes Jo", s: "€9.65" }] },
        chips: [R, C("The whole flat on one list · in development")],
      },
      { type: "end", line: "One list for the people you live with.", cta: "Tag your flatmates. Gently." },
    ],
  },
  {
    id: "C4",
    title: "From “sometime” to Saturday in 3 taps",
    audience: "All; explainer",
    slides: [
      { type: "cover", kicker: "How WeCanWhen works", headline: "From “sometime” to Saturday in 3 taps", swipe: true },
      {
        type: "ui", n: "1", headline: "Tap when you’re free.", body: "Free evening, night shift, exact hours, or busy.",
        ui: { kind: "presets", items: ["Free evening", "Night shift", "Free 14:00+", "Busy"] },
        chips: [R],
      },
      {
        type: "ui", n: "2", headline: "See the overlap.", body: "Only “free” or “busy” is shown. Never what you’re doing.",
        ui: { kind: "findtime", days: ["Thu", "Fri", "Sat"], rows: [
          { name: "Alex", cells: ["Busy", "Free", "Free"] },
          { name: "Sam", cells: ["Free", "Busy", "Free"] },
        ], hit: 2, hitLabel: "Both free · Sat all day" },
        chips: [R],
      },
      {
        type: "ui", headline: "“?” is never counted as free.", body: "A possible time tells you exactly who you’re still waiting on.",
        ui: { kind: "findtime", days: ["Sat"], rows: [
          { name: "Jo", cells: ["Free"] }, { name: "Mira", cells: ["Free"] }, { name: "Tom", cells: ["?"] },
        ], possible: 0, possibleLabel: "Possible · waiting on Tom" },
        chips: [R],
      },
      {
        type: "ui", n: "3", headline: "Make it a plan, or put it to a vote.",
        ui: { kind: "poll", title: "Weekend away", options: [{ t: "12–14 Jun", v: 3 }, { t: "19–21 Jun", v: 1 }, { t: "26–28 Jun", v: 3 }], note: "Tie: you choose which one to confirm" },
        chips: [R],
      },
      { type: "status", headline: "Honest status", released: "Today: one phone. You add everyone’s times.", concept: "Next: everyone adds their own, from their own phone." },
      { type: "end", line: "Find time. Make plans. Do life together.", cta: "Save this for your next “sometime”." },
    ],
  },
  {
    id: "C5",
    title: "What works. What’s next. What’s just a plan.",
    audience: "Anyone checking if this is real (pinned P3)",
    slides: [
      { type: "cover", kicker: "No overselling", headline: "What works. What’s next. What’s still just a plan.", swipe: true },
      { type: "list", status: "released", label: "Works today · early preview", items: ["Find time: free/busy, night shifts, overlap", "Date polls and confirming a plan", "Calendar, tasks, shopping list, notes", "Expense splits and settle-up (no payments)", "Works offline, add to Home Screen"] },
      { type: "text", headline: "The honest part: it’s on one phone.", body: "No accounts yet. You add everyone’s times yourself. Your data stays on your device, and you can export or delete it any time." },
      { type: "list", status: "concept", label: "In development", items: ["Accounts", "Sharing between your phones", "Invites for your partner, flat or friends", "Vote-by-link for guests", "Czech version"] },
      { type: "list", status: "later", label: "Planned for later", items: ["Reminders", "Trip planning", "Meal plans", "Pro for bigger groups"] },
      { type: "text", headline: "What we won’t do.", body: "No ads. No public feed. No reading your contacts. No tracking where you are." },
      { type: "end", line: "No dates promised. We’ll post when it ships.", cta: "Tell us what to build first." },
    ],
  },
];
