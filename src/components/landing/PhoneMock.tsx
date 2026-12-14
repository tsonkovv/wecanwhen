/** Pure CSS/HTML phone showing the Today screen. Decorative; illustrative data. */
import { Icon } from "@/components/Icon";
export function PhoneMock() {
  return (
    <div className="lp-phone" aria-hidden="true">
      <div className="lp-phone-screen">
        <div className="lp-phone-top"><span>9:41</span><span>●●●</span></div>
        <div className="lp-ph-bar">
          <img src="/brand/mark.svg" alt="" width={22} height={18} />
          <b>WeCanWhen</b>
          <span className="lp-ph-avatar">E</span>
        </div>
        <p className="lp-ph-title">Good afternoon, Emma</p>
        <p className="lp-ph-sub">Thursday · Home</p>
        <div className="lp-ph-hero">
          <span className="lp-ph-eyebrow">Next shared time</span>
          <strong>Sat · all day</strong>
          <span>You and Alex · confirmed</span>
        </div>
        <div className="lp-tracks">
          <div className="lp-track"><span className="lp-name">Emma</span><span className="lp-bar lp-bar-a" /></div>
          <div className="lp-track"><span className="lp-name">Alex</span><span className="lp-bar lp-bar-b" /></div>
          <div className="lp-overlap"><span className="lp-overlap-fill" /><span className="lp-check"><Icon name="check" size={12} strokeWidth={2.5} /></span></div>
        </div>
        <div className="lp-ph-card"><i className="bg-social" /><span>Clean the kitchen</span><b className="lp-ph-box" /></div>
        <div className="lp-ph-card"><i className="bg-shared" /><span>Groceries · 4 items</span><b className="lp-ph-box" /></div>
        <div className="lp-ph-nav"><span className="on">Home</span><span /><span className="lp-ph-add">+</span><span /><span /></div>
      </div>
    </div>
  );
}
