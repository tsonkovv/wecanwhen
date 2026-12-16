"use client";

import { useEffect, useRef } from "react";

/** When the last chat message has landed (ms after the chat starts playing). Matches motion.css. */
const CHAT_MS = 4900;

/**
 * Plays the problem panel as a live chat: messages arrive one by one, then the
 * real app screen lands as the answer (motion.css, "Live chat → answer").
 *
 * Never blank: the panel is fully visible in the server HTML. This only arms the
 * animation (hides the messages) after the visitor has scrolled and while the
 * panel is still below the screen, so no-JS, reduced motion, a full-page capture
 * or landing straight on #problem all see the finished panel. Once armed, the
 * chat plays when it comes into view; the answer lands when it is in view and
 * the chat is done (or at once if the visitor has already scrolled past the chat).
 */
export function HookPlay() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const hook = ref.current?.closest<HTMLElement>(".lp-hook");
    const chat = hook?.querySelector<HTMLElement>(".lp-hook-chat");
    const reveal = hook?.querySelector<HTMLElement>(".lp-hook-reveal");
    if (!hook || !chat || !reveal || typeof IntersectionObserver === "undefined") return;
    const reduced = () =>
      matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
    if (reduced()) return;

    let chatAt = 0;
    let timer = 0;
    const observers: IntersectionObserver[] = [];
    const stop = () => observers.forEach((o) => o.disconnect());

    const playChat = () => {
      if (chatAt) return;
      chatAt = performance.now();
      hook.classList.add("is-play");
    };
    const playReveal = () => {
      playChat();
      // Watching the chat: let it finish first. Scrolled past it: land the answer now.
      const left = Math.max(0, chatAt + CHAT_MS - performance.now());
      const wait = chat.getBoundingClientRect().bottom > 80 ? left : Math.min(left, 250);
      timer = window.setTimeout(() => hook.classList.add("is-reveal"), wait);
      stop();
    };

    const arm = () => {
      window.removeEventListener("scroll", arm);
      // Only when the whole panel is still below the screen: never hide something already seen.
      if (hook.getBoundingClientRect().top < window.innerHeight || reduced()) return;
      hook.classList.add("is-armed");
      const chatSeen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { playChat(); chatSeen.disconnect(); } }, { threshold: 0.3 });
      const revealSeen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) playReveal(); }, { threshold: 0.35 });
      chatSeen.observe(chat);
      revealSeen.observe(reveal);
      observers.push(chatSeen, revealSeen);
    };
    window.addEventListener("scroll", arm, { passive: true });

    return () => {
      window.removeEventListener("scroll", arm);
      stop();
      window.clearTimeout(timer);
    };
  }, []);

  return <span ref={ref} hidden />;
}
