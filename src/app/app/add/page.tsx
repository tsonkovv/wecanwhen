"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useToast } from "@/components/ui/toast";
import { AddForm, type AddKind } from "@/components/app/add/AddForms";
import { ADD_KINDS } from "@/components/app/add/AddSheet";
import { visibleKinds } from "@/components/app/add/kinds";
import { WideKind } from "@/components/app/add/WideKind";
import { tr, useI18n } from "@/lib/i18n";
import { haptic, usePrefs } from "@/lib/prefs";
import { glyph } from "@/components/ui/glyph";
import { PageHeader } from "@/components/ui/kit";
import { momentFeel } from "@/lib/moments";
import { withMark } from "@/components/ui/MomentMark";
import { todayISO } from "@/lib/dates";
import { openReceipt } from "@/lib/shareCards";
import { useAppState } from "@/lib/store";

/**
 * The full-page version of the Add sheet, for links like /app/add?type=task and
 * for people who arrive here directly. Same choices, same forms.
 */
export default function AddPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <AddRouter />
    </Suspense>
  );
}

function AddRouter() {
  const params = useSearchParams();
  const type = (params.get("type") as AddKind) || "event";
  const date = params.get("date") ?? "";
  // ?title= hands a line to the form (a suggestion, a shared link); forms read it like typing.
  const title = (params.get("title") ?? "").slice(0, 200);
  return <AddInner key={`${type}|${date}|${title}`} initial={ADD_KINDS.some((k) => k.k === type) ? type : "event"} date={date || todayISO()} title={title || undefined} />;
}

function AddInner({ initial, date, title }: { initial: AddKind; date: string; title?: string }) {
  const s = useAppState()!;
  const router = useRouter();
  const showToast = useToast();
  const prefs = usePrefs();
  useI18n();
  const [kind, setKind] = useState<AddKind>(initial);
  const [nonce, setNonce] = useState(0);
  return (
    <VStack gap={5}>
      <PageHeader title={tr("Add")} />
      <Grid columns={3} gap={2} role="tablist" aria-label={tr("What to add")}>
        {visibleKinds(prefs).filter((k) => !k.wide).map((k) => (
          <ClickableCard key={k.k} label={tr(k.label)} variant={kind === k.k ? k.hue : "default"} elevation={kind === k.k ? "low" : "none"} padding={3} onClick={() => setKind(k.k)}>
            <VStack gap={1.5} hAlign="center">
              <Icon icon={glyph(k.icon)} size="lg" color={k.hue} />
              <Text weight="semibold" className="kind-word" data-long={visibleKinds(prefs).some((x) => !x.wide && tr(x.label).length > 9) || undefined}>{tr(k.label)}</Text>
            </VStack>
          </ClickableCard>
        ))}
      </Grid>
      {visibleKinds(prefs).filter((k) => k.wide).map((k) => <WideKind key={k.k} k={k} isOn={kind === k.k} onPick={() => setKind(k.k)} />)}
      <Card padding={4} key={`${kind}-${nonce}`}>
        <AddForm
          kind={kind}
          s={s}
          opts={{ date, title: nonce ? undefined : title }}
          onDone={(a) => {
            setNonce((n) => n + 1);
            momentFeel(kind);
            router.push(a.href);
            // A bill that was split: its receipt is one tap away here too (WCW-228), as Help says.
            const say = () => { showToast({ body: withMark(kind, a.message), ...(a.receipt ? { uniqueID: "added", endContent: <Button label={tr("Share")} variant="ghost" size="md" onClick={() => { haptic("tap"); openReceipt({ costId: a.receipt! }); }} /> } : {}) }); };
            if (a.share && a.receipt) openReceipt({ costId: a.receipt }, say);
            else say();
          }}
        />
      </Card>
    </VStack>
  );
}
