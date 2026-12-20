---
name: grill-me
description: Interview the person about a plan, feature or decision until every open choice is settled, before any code is written. Use for "grill me", vague build requests ("build me X", "add payments"), and before choosing a stack piece (queue, auth, database, provider) the person has not decided.
---

<!-- Adapted from mattpocock/skills (productivity/grilling), MIT License, Copyright (c) 2026 Matt Pocock. -->

Interview the person relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Before the first round, read what already decides things here, so you don't ask about settled questions: `operations/DECISIONS.md`, `docs/architecture/` (ADRs) and `docs/founder-kit/PRODUCT-CONTRACT.md`. A choice those documents already make is settled; cite it instead of asking.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for the answers before the next round.

Format a round like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommended answer.

Each round reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round.

Finding _facts_ is your job, never the person's. When a question needs a fact from the code, docs or tools, look it up (or send a sub-agent) instead of asking. The _decisions_ are theirs: put each to them and wait.

The session is done when the frontier is empty: every branch visited, every fact looked up, nothing silently assumed. Then write the settled choices down where this repo keeps them (a new `operations/DECISIONS.md` entry for each real choice, an ADR for a stack choice) and confirm the shared understanding before building.
