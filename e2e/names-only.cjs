// A planner whose other people are names so far: nobody else has joined. With accounts on, Today keeps the cards that
// "Today together" takes over as soon as somebody has (WCW-261). Fictional people.
const names = (...list) => [{ id: 'me', name: 'Alex' }, ...list.map((name) => ({ id: name.toLowerCase(), name }))];
const space = (id, name, kind, members) => ({ id, name, kind, createdAt: 1765700000000, owner: 'me', members });
const STATE = {
  v: 1, profile: { name: 'Alex', onboarded: true, currency: 'EUR' },
  spaces: [space('p1', 'Personal', 'personal', names()), space('h1', 'Home', 'couple', names('Jamie')), space('c1', 'Board game crew', 'friends', names('Noor', 'Sam'))],
  events: [], availability: [], tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], activeSpaceId: null,
};
/** Every page of this context opens with it, until the page has data of its own. */
exports.namesOnly = (ctx, change = {}) =>
  ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-data-v1')) localStorage.setItem('wcw-data-v1', s); }, JSON.stringify({ ...STATE, ...change }));
