"use client";
/** The Add sheets themselves, loaded on the first tap of + (see AddSheet.tsx). */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { FormSheet } from "@/components/ui/FormSheet";
import { BottomSheet as KeptSheet } from "@/components/ui/Sheet";
import { SheetHead } from "@/components/ui/SheetHead";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { dismissToasts, useToast } from "@/components/ui/toast";
import { glyph } from "@/components/ui/glyph";
import { momentFeel } from "@/lib/moments";
import { withMark } from "@/components/ui/MomentMark";
import { getState, useAppState } from "@/lib/store";
import { AddForm, type AddKind, type AddOptions, type Added } from "./AddForms";
import { markJustAdded } from "@/lib/justAdded";
import { ADD_KINDS, visibleKinds } from "./kinds";
import { DropIn } from "./DropIn";
import { WideKind } from "./WideKind";
import { DROP_IT_IN } from "@/lib/domain/dropFlag";
import { DROP_KINDS, type DropKind } from "@/lib/domain/drop";
import { askAboutNew } from "@/lib/askNew";
import { countWave1 } from "@/lib/togetherCount";
import { msg, tr, useI18n } from "@/lib/i18n";
import { haptic, usePrefs } from "@/lib/prefs";
import { openPlanCard, openReceipt, openVote } from "@/lib/shareCards";

export default function AddSheets({ step, setStep, opts: given, nonce }: { step: "pick" | AddKind | null; setStep: (s: "pick" | AddKind | null) => void; opts: AddOptions; nonce: number }) {
  const s = useAppState();
  const router = useRouter();
  const showToast = useToast();
  const prefs = usePrefs();
  useI18n();
  // A form picked from "Add something" opens OVER it, like a pushed iOS sheet:
  // the chooser recedes behind, and Back or a swipe pops the form off to reveal
  // it again (one clean slide down, nothing lingering). A form opened straight
  // from elsewhere has nothing beneath it. Keyed to the opening (nonce).
  const [stackedFor, setStackedFor] = useState<number | null>(null);
  const stacked = stackedFor === nonce && step !== null && step !== "pick";
  // "More options" on a typed line (WCW-259): the form opens with what the card already knew.
  const [more, setMore] = useState<{ nonce: number; opts: AddOptions } | null>(null);
  const opts = more?.nonce === nonce ? more.opts : given;
  const [typedFor, setTypedFor] = useState<number | null>(null);
  // The form opened last from "Add something" stays as it is in its closed sheet: a tap on Back costs no words (WCW-268).
  // `from`: what it was opened with. The same again goes on with it (`again`), anything else starts a new one.
  const [last, setLast] = useState<{ nonce: number; kind: AddKind; from: string; again: boolean; typed: boolean } | null>(null);
  const kept = last?.nonce === nonce ? last : null;
  // A toast left from the last add goes when the chooser opens (form sheets clear their own).
  useEffect(() => {
    if (step === "pick") dismissToasts();
  }, [step, nonce]);
  if (!s) return null;

  const done = (a: Added & { vote?: string }, dropped?: AddKind) => {
    // Each new thing lands with its own small moment, drawn in the toast that says
    // what landed (WCW-100). A plan keeps the big burst; an edit stays quiet.
    const kind = dropped ?? (step !== "pick" && step !== null && editingKind(opts, step) !== step ? step : null);
    if (kind) momentFeel(kind);
    // From the card into the whole form: it is still the line that was dropped in, and the others are still asked about it.
    if (!dropped && opts.ask !== undefined && a.ids && kind && (DROP_KINDS as readonly string[]).includes(kind)) {
      countWave1("drop_confirmed");
      const unask = opts.ask ? askAboutNew(kind as DropKind, a.ids) : undefined, back = a.undo;
      if (unask) a = { ...a, landOn: undefined, undo: () => { unask(); back?.(); } };
    }
    setStep(null);
    // A cost or a note isn't on the screen you came from, so you land on its list with the new
    // row in view (WCW-216). The budget card shows its own costs, so adding from it stays put.
    const here = window.location.pathname.replace(/\/$/, "") + window.location.search;
    // "?r=" only points at a row of a page (WCW-224): with or without it, that is the same page.
    const page = (href: string) => href.replace(/\?r=[^&]*$/, "");
    // Already on its list: the row is in front of you, so it is pointed out there, and "View" has nowhere to go.
    const lands = !!a.landOn && (!opts.stay || here === a.href);
    if (lands) {
      if (here !== a.href) router.push(a.href);
      markJustAdded(a.landOn!);
    }
    const elsewhere = !lands && page(here) !== page(a.href);
    // In front of you: on its own list, or on the page that shows it too (the budget).
    const receipt = !elsewhere || opts.stay ? a.receipt : undefined;
    const plan = a.moved ? getState().events.find((e) => e.id === a.moved) : undefined;
    const say = () => {
      const dismiss = showToast({
        body: withMark(kind, a.message),
        uniqueID: "added",
        endContent: (
          <HStack gap={1}>
            {a.undo && <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { a.undo?.(); dismiss(); }} />}
            {/* One thing besides Undo: go to it, or with a split bill in front of you, send its receipt (WCW-228). A plan that moved is news for the others first (WCW-252). */}
            {plan ? <Button label={tr("Share")} variant="ghost" size="md" aria-label={tr("Share the plan")} onClick={() => { haptic("tap"); openPlanCard(plan.id); }} />
              : receipt ? <Button label={tr("Share")} variant="ghost" size="md" onClick={() => { haptic("tap"); openReceipt({ costId: receipt }); }} />
              : elsewhere && <Button label={tr("View")} variant="ghost" size="md" onClick={() => { dismiss(); router.push(a.href); }} />}
          </HStack>
        ),
      });
    };
    // "Add and share the receipt" (WCW-244): the receipt first, and what was added once it is closed.
    if (a.share && a.receipt) openReceipt({ costId: a.receipt }, say);
    // "Add and get the link" (WCW-259): the link first.
    else if (a.vote) openVote(a.vote, say);
    else say();
  };
  const close = (isOpen: boolean) => { if (!isOpen) { haptic("soft"); setStep(null); } };
  const closeForm = (isOpen: boolean) => { if (!isOpen) setStep(stacked ? "pick" : null); };

  // One long word ("Запланувати") and every tile's word steps down a size, so they still match.
  const longWord = visibleKinds(prefs).some((k) => !k.wide && tr(k.label).length > 9);
  const openForm = (kind: AddKind, o?: AddOptions) => {
    // Whether the others get asked isn't in the form: with that changed on the card it is still the same line.
    const from = JSON.stringify({ ...o, ask: undefined }), again = kept?.kind === kind && kept.from === from;
    setLast({ nonce, kind, from, again, typed: again && kept.typed });
    setMore(o ? { nonce, opts: { ...given, ...o } } : null);
    setStackedFor(nonce);
    setStep(kind);
  };
  const pick = (k: AddKind) => { haptic("select"); openForm(k); };
  const tiles = (
    <>
      <Grid columns={3} gap={2}>
        {visibleKinds(prefs).filter((k) => !k.wide).map((k) => (
          <ClickableCard key={k.k} label={`${tr(k.label)}: ${tr(k.hint)}`} variant={k.hue} padding={3} onClick={() => pick(k.k)}>
            <VStack gap={1.5} hAlign="center">
              <Icon icon={glyph(k.icon)} size="lg" color={k.hue} />
              <Text weight="semibold" className="kind-word" data-long={longWord || undefined}>{tr(k.label)}</Text>
            </VStack>
          </ClickableCard>
        ))}
      </Grid>
      {visibleKinds(prefs).filter((k) => k.wide).map((k) => <WideKind key={k.k} k={k} onPick={() => pick(k.k)} />)}
    </>
  );
  return (
    <>
      {DROP_IT_IN ? (
        <KeptSheet isOpen={step === "pick" || stacked} onOpenChange={close} label={tr("Add")} height="hug" padding={4} purpose={typedFor === nonce || kept?.typed ? "form" : "info"}>
          <VStack gap={4}>
            <SheetHead title={tr("Add something")} onClose={() => setStep(null)} />
            {(step === "pick" || stacked) && <DropIn
              key={nonce}
              s={s}
              opts={given}
              onTyped={(typed) => setTypedFor(typed ? nonce : null)}
              onDone={done}
              onMore={openForm}
            >
              {tiles}
            </DropIn>}
          </VStack>
        </KeptSheet>
      ) : (
        <BottomSheet isOpen={step === "pick" || stacked} onOpenChange={close} label={tr("Add")} height="hug" padding={4} purpose={kept?.typed ? "form" : "info"}>
          <VStack gap={4}>
            {/* With typed words waiting behind it a swipe doesn't close it, so it needs the X. */}
            {kept?.typed ? <SheetHead title={tr("Add something")} onClose={() => setStep(null)} /> : <Heading level={2}>{tr("Add something")}</Heading>}
            {tiles}
          </VStack>
        </BottomSheet>
      )}
      {ADD_KINDS.map((k) => {
        const title = editingKind(opts, k.k) === k.k ? tr(EDIT_TITLE[k.k]) : k.k === "expense" && opts.split ? tr("Split a bill") : tr(k.title);
        return (
        <FormSheet key={k.k} isOpen={step === k.k} onOpenChange={closeForm} label={title} height="hug" padding={4} resumes={kept?.again} onEdited={() => { if (kept) setLast({ ...kept, typed: true }); }}>
          <VStack gap={4}>
            {/* One header everywhere: title, X at the end. A form pushed over "Add something" also
                gets a back chevron to it; a form opened straight from a screen has nothing behind it. */}
            <HStack gap={2} vAlign="center" hAlign="between">
              <HStack gap={1} vAlign="center">
                {stacked && step === k.k && <IconButton size="lg" label={tr("Back to all choices")} variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={() => setStep("pick")} />}
                <Heading level={2}>{title}</Heading>
              </HStack>
              <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); setStep(null); }} />
            </HStack>
            {step === k.k && opts.ask && <HStack gap={2} vAlign="center"><Icon icon={glyph("users")} size="sm" color="secondary" /><Text type="supporting" color="secondary">{tr("When you add it, it goes out as a question.")}</Text></HStack>}
            {(step === k.k || (step === "pick" && kept?.kind === k.k)) && <AddForm key={nonce} kind={k.k} s={s} opts={opts} onDone={done} onLeave={() => setStep(null)} />}
          </VStack>
        </FormSheet>
        );
      })}
    </>
  );
}

/** Which form an existing item opens in: there is no "all choices" to go back to then. */
const editingKind = (o: AddOptions, step: AddKind): AddKind | null =>
  o.taskId ? (step === "reminder" ? "reminder" : "task") : o.eventId ? "event" : o.expenseId ? "expense" : o.shopId ? "shopping" : o.pollId ? "poll" : o.noteId ? "note" : null;
const EDIT_TITLE: Record<AddKind, string> = { task: msg("Change task"), event: msg("Change plan"), expense: msg("Change cost"), shopping: msg("Change item"), poll: msg("Change poll"), note: msg("Change note"), reminder: msg("Change reminder") };
