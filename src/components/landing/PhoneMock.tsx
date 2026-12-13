/** Pure CSS/HTML phone showing the overlap moment. Decorative; illustrative data. */
export function PhoneMock() {
  return (
    <div className="lp-phone" aria-hidden="true">
      <div className="lp-phone-screen">
        <div className="lp-phone-top"><span>9:41</span><span>●●●</span></div>
        <p className="lp-ph-title">Good evening, Alex.</p>
        <p className="lp-ph-sub">This week · Home</p>
        <div className="lp-tracks">
          <div className="lp-track"><span className="lp-name">Alex</span><span className="lp-bar lp-bar-a" /></div>
          <div className="lp-track"><span className="lp-name">Jamie</span><span className="lp-bar lp-bar-b" /></div>
          <div className="lp-overlap"><span className="lp-overlap-fill" /><span className="lp-check">✓</span></div>
        </div>
        <div className="lp-ph-hero">
          <span className="lp-ph-eyebrow">Next shared time</span>
          <strong>Wed · 10:00–16:00</strong>
          <span>6 hours together</span>
        </div>
        <div className="lp-ph-card"><i className="bg-social" /><span>Dinner poll</span><b className="lp-ph-right">Sat wins</b></div>
        <div className="lp-ph-card"><i className="bg-peri" />Groceries · 4 items</div>
        <div className="lp-ph-nav"><span /><span /><span className="lp-ph-add">+</span><span /><span /></div>
      </div>
    </div>
  );
}
