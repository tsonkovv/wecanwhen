"use client";
/**
 * Calendar import v1 (WCW-198): bring busy times in from the calendar or rota someone
 * already uses, so WeCanWhen is the overlap layer on top of it. File upload only, read
 * on this device: an .ics export (Google, Apple, Outlook) or a .csv rota. Nothing is
 * saved before the person sees the preview and taps Keep; Cancel throws the file away.
 * Kept: start, end, "busy", the source type and a dedupe hash. Never titles, notes,
 * places, people, URLs, attachments or calendar names (shown in the preview only).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { VStack } from "@astryxdesign/core/VStack";
import { asTime } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, useUndoToast } from "@/components/ui/kit";
import {
  BUSY_ONLY,
  countBucket,
  DEFAULT_WEEKS,
  IMPORT_WEEKS,
  keptIntervals,
  MAX_BLOCKS,
  MAX_IMPORT_BYTES,
  previewCsv,
  previewIcs,
  type ImportPreview,
  type ImportSource,
  type ImportToggles,
  type ImportWeeks,
} from "@/lib/domain/calendarImport";
import { IcsImportError } from "@/lib/domain/icsImport";
import type { ImportReason } from "@/lib/domain/importCount";
import { CSV_TEMPLATE, RotaCsvError, type CodeTimes, type Field, type RotaMapping, type RotaRead } from "@/lib/domain/rotaCsv";
import { addDays, atLocal, clockFormat, dayBounds, fmtHours, todayISO } from "@/lib/dates";
import { busyEntries, freeAround, type NewEntry } from "@/lib/fill";
import { formatLocale, tr, trn } from "@/lib/i18n";
import { countImport } from "@/lib/importCount";
import { addImport, removeImports, useImports, type ImportRecord } from "@/lib/importStore";
import { haptic } from "@/lib/prefs";
import { getStamps } from "@/lib/stamps";
import { actions, getState, ME, uid, useAppState } from "@/lib/store";
import { celebrate } from "@/lib/celebrate";

type Provider = "google" | "apple" | "outlook";
type Mapping = Extract<RotaRead, { status: "needs_mapping" }>;
type Step =
  | { at: "start" }
  | { at: "mapping"; text: string; ask: Mapping }
  | { at: "preview"; source: ImportSource; text: string; mapping?: RotaMapping }
  | { at: "done"; record: ImportRecord; blocks: number; spaces: number };

/** Outside render: the import time is read when Keep is tapped. */
const nowMs = () => Date.now();
const dayFmt = (ms: number) => new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short" }).format(ms);

/** The import window: today's local midnight, `weeks` whole weeks ahead. */
function windowOf(weeks: ImportWeeks) {
  const today = todayISO();
  return { windowStart: dayBounds(today).rangeStart, windowEnd: dayBounds(addDays(today, weeks * 7 - 1)).rangeEnd };
}

function reasonOf(x: unknown): ImportReason {
  if (x instanceof IcsImportError) return x.message === "too_many" ? "too_many" : "not_calendar";
  if (x instanceof RotaCsvError) return x.message === "too_many" ? "too_many" : x.message === "empty" ? "empty" : "not_csv";
  return "other";
}

function errorText(r: ImportReason): string {
  switch (r) {
    case "too_big": return tr("That file is over 5 MB. Export a shorter date range and try again.");
    case "too_many": return tr("That file has too many events or rows to read here. Export a shorter date range and try again.");
    case "empty": return tr("That file is empty. Export it again and try once more.");
    case "not_csv": return tr("We couldn’t find columns in that file. Use the rota template, or save it from your spreadsheet as .csv.");
    case "not_calendar": return tr("This isn’t a calendar file. Export an .ics file from your calendar app and try again.");
    default: return tr("Couldn’t read that file. Nothing was saved. Try exporting it again.");
  }
}

/** My spaces: busy times are about me, so they go wherever I am (as painting does). */
const mySpaces = () => getState().spaces.filter((x) => x.members.some((m) => m.id === ME));

export function CalendarImport() {
  const s = useAppState()!;
  const imports = useImports();
  const undoToast = useUndoToast();
  const [step, setStep] = useState<Step>({ at: "start" });
  const [source, setSource] = useState<ImportSource>("ics");
  const [provider, setProvider] = useState<Provider>("google");
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const present = useMemo(() => new Set(s.availability.map((a) => a.id)), [s.availability]);
  const previewSource = step.at === "preview" ? step.source : null;
  const sameSource = useMemo(() => imports.filter((r) => r.source === previewSource), [imports, previewSource]);
  // Each step starts at its top, with focus on its heading (not the skip link), for screen readers too.
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    window.scrollTo({ top: 0 });
    const h = document.querySelector<HTMLElement>("main h1");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [step.at]);
  const kept = imports.map((r) => ({ r, ids: r.entryIds.filter((id) => present.has(id)) })).filter((x) => x.ids.length > 0);

  const fail = (reason: ImportReason, src: ImportSource) => {
    setErr(errorText(reason));
    countImport({ event: "import_failed", source: src, reason });
  };

  const read = async (file: File | undefined) => {
    if (!file) return;
    setErr("");
    const looksCsv = /\.(csv|tsv|txt)$/i.test(file.name) || file.type === "text/csv";
    let src: ImportSource = looksCsv ? "csv" : "ics";
    countImport({ event: "import_started", source: src });
    if (file.size > MAX_IMPORT_BYTES) return fail("too_big", src);
    let text: string;
    try {
      text = await file.text();
    } catch {
      return fail("other", src);
    }
    // The content decides, whatever the file is called.
    src = /BEGIN:VCALENDAR/i.test(text.slice(0, 4096)) ? "ics" : looksCsv || source === "csv" ? "csv" : "ics";
    try {
      if (src === "csv") {
        const w = windowOf(DEFAULT_WEEKS);
        const r = previewCsv(text, { ...w, weeks: DEFAULT_WEEKS });
        if ("status" in r) return setStep({ at: "mapping", text, ask: r });
      } else previewIcs(text, { ...windowOf(DEFAULT_WEEKS), weeks: DEFAULT_WEEKS });
      setStep({ at: "preview", source: src, text });
    } catch (x) {
      fail(reasonOf(x), src);
    }
  };

  const deleteRecord = (r: ImportRecord, ids: string[]) => {
    const st = getState();
    const gone = st.availability.filter((a) => ids.includes(a.id));
    actions.deleteAvailabilityMany(ids);
    removeImports([r.id]);
    haptic("soft");
    countImport({ event: "import_deleted", source: r.source, bucket: countBucket(gone.length) });
    undoToast(trn(gone.length, "Deleted {n} imported time. Your own times are untouched.", "Deleted {n} imported times. Your own times are untouched."), () => {
      actions.swapAvailability([], gone);
      addImport(r);
    });
  };

  if (step.at === "mapping") {
    return (
      <MappingStep
        ask={step.ask}
        onCancel={() => setStep({ at: "start" })}
        onDone={(mapping) => {
          try {
            const w = windowOf(DEFAULT_WEEKS);
            const r = previewCsv(step.text, { ...w, weeks: DEFAULT_WEEKS, mapping });
            if ("status" in r) return setStep({ at: "mapping", text: step.text, ask: r });
            setStep({ at: "preview", source: "csv", text: step.text, mapping });
          } catch (x) {
            setStep({ at: "start" });
            fail(reasonOf(x), "csv");
          }
        }}
      />
    );
  }

  if (step.at === "preview") {
    return (
      <PreviewStep
        source={step.source}
        text={step.text}
        mapping={step.mapping}
        previous={sameSource}
        present={present}
        onCancel={() => {
          // The parsed file lives only in this state: dropping it discards everything.
          setStep({ at: "start" });
          haptic("soft");
        }}
        onKept={(record, blocks, spaces) => setStep({ at: "done", record, blocks, spaces })}
      />
    );
  }

  if (step.at === "done") {
    return (
      <VStack gap={5}>
        <PageHeader back title={tr("Your busy times are in")} subtitle={trn(step.spaces, "Find time now works around them in {n} space.", "Find time now works around them in {n} spaces.")} />
        <Card padding={4} elevation="low" data-testid="import-done">
          <VStack gap={3}>
            <Text size="lg" weight="semibold">{trn(step.blocks, "{n} busy time kept", "{n} busy times kept")}</Text>
            <Text color="secondary" textWrap="pretty">{tr("Your people see “busy”, never what it is. Each one is marked as imported in Find time, where you can change or remove it.")}</Text>
            <HStack gap={2} wrap="wrap">
              <Button variant="primary" size="lg" label={tr("Find time together")} href="/app/find-time" />
              <Button variant="ghost" size="lg" label={tr("Undo import")} onClick={() => { deleteRecord(step.record, step.record.entryIds); setStep({ at: "start" }); }} />
            </HStack>
          </VStack>
        </Card>
      </VStack>
    );
  }

  return (
    <VStack gap={5}>
      <PageHeader back title={tr("Bring in your calendar")} subtitle={tr("Keep the calendar you already use. We read when you’re busy, so Find time can work around it.")} />

      <Card padding={4} elevation="low">
        <VStack gap={3}>
          <Heading level={2}>{tr("What we read and keep")}</Heading>
          <VStack gap={2} role="list">
            {[
              { yes: true, text: tr("Read on this device: the file isn’t uploaded or saved.") },
              { yes: true, text: tr("Kept: when you’re busy (start and end), for the next 4 to 12 weeks.") },
              { yes: false, text: tr("Never kept: titles, notes, places, people, links or calendar names.") },
              { yes: true, text: tr("Your people see “busy”. Delete all imported times here, any time.") },
            ].map((x) => (
              <HStack key={x.text} gap={2} vAlign="start" role="listitem">
                <span className="import-mark" data-yes={x.yes || undefined}><Icon icon={glyph(x.yes ? "check" : "x")} size="sm" /></span>
                <Text textWrap="pretty">{x.text}</Text>
              </HStack>
            ))}
          </VStack>
        </VStack>
      </Card>

      <VStack gap={3}>
        <SegmentedControl label={tr("What to bring in")} value={source} onChange={(v) => setSource(v as ImportSource)} layout="fill">
          <SegmentedControlItem value="ics" label={tr("Calendar app")} />
          <SegmentedControlItem value="csv" label={tr("Shift rota")} />
        </SegmentedControl>
        {source === "ics" ? (
          <VStack gap={3}>
            <SegmentedControl label={tr("Your calendar")} value={provider} onChange={(v) => setProvider(v as Provider)} layout="fill">
              <SegmentedControlItem value="google" label="Google" />
              <SegmentedControlItem value="apple" label="Apple" />
              <SegmentedControlItem value="outlook" label="Outlook" />
            </SegmentedControl>
          <Card padding={4} variant="muted">
            <VStack gap={3}>
              <ol className="import-steps" data-testid="import-steps">
                {provider === "google" && (
                  <>
                    <li>{tr("On a computer, open calendar.google.com → Settings → Import & export.")}</li>
                    <li>{tr("Tap Export. You get a .zip: open it and pick the .ics file of your calendar.")}</li>
                  </>
                )}
                {provider === "apple" && (
                  <>
                    <li>{tr("On a Mac, open Calendar and select the calendar on the left.")}</li>
                    <li>{tr("Choose File → Export → Export… and save the .ics file.")}</li>
                  </>
                )}
                {provider === "outlook" && (
                  <>
                    <li>{tr("In Outlook on a computer, open the calendar → File → Save Calendar.")}</li>
                    <li>{tr("Pick a date range and Full details or Availability only, then save the .ics file.")}</li>
                  </>
                )}
                <li>{tr("Send the file to this phone (or open WeCanWhen on that computer) and choose it below.")}</li>
              </ol>
            </VStack>
          </Card>
          </VStack>
        ) : (
          <Card padding={4} variant="muted">
            <VStack gap={3}>
              <Text textWrap="pretty">{tr("A .csv with one row per shift: date, start, end and type. Semicolons, Czech dates like 4. 1. 2027 and Czech column names work too.")}</Text>
              <HStack>
                <Button variant="secondary" label={tr("Download the rota template")} icon={<Icon icon={glyph("download")} />} onClick={downloadTemplate} />
              </HStack>
              <Text type="supporting" color="secondary" textWrap="pretty">{tr("Night shifts that end the next morning stay one block. Days off can say “off” or “volno”.")}</Text>
            </VStack>
          </Card>
        )}
        <input ref={input} type="file" accept=".ics,.csv,.tsv,.txt,text/calendar,text/csv" hidden data-testid="import-file" aria-label={tr("Choose a file")} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <Button variant="primary" size="lg" width="100%" label={source === "ics" ? tr("Choose calendar file") : tr("Choose rota file")} icon={<Icon icon={glyph("upload")} />} onClick={() => input.current?.click()} />
        <Text type="supporting" color="secondary" justify="center" textWrap="pretty">{tr("Nothing is saved until you check it and tap Keep. This is a copy, not a live link: import again when your calendar changes.")}</Text>
      </VStack>

      {kept.length > 0 && (
        <VStack gap={2}>
          <Heading level={2}>{tr("Imported times")}</Heading>
          <Card padding={0}>
            <List hasDividers density="compact">
              {kept.map(({ r, ids }) => (
                <ListItem
                  key={r.id}
                  data-testid="import-record"
                  startContent={<Badge variant="neutral" label={r.source === "ics" ? tr("Calendar") : tr("Rota")} />}
                  label={trn(ids.length, "{n} time", "{n} times")}
                  description={tr("Imported {date}", { date: dayFmt(r.at) })}
                  endContent={<Button variant="ghost" size="md" label={tr("Delete")} onClick={() => deleteRecord(r, ids)} />}
                />
              ))}
            </List>
          </Card>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Deleting removes only imported times, for everyone in your spaces. What you painted or added yourself stays.")}</Text>
        </VStack>
      )}
    </VStack>
  );
}

function downloadTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "wecanwhen-rota-template.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

// ---------------------------------------------------------------- mapping (CSV)

const FIELDS: { f: Field; label: () => string }[] = [
  { f: "date", label: () => tr("Date column") },
  { f: "start", label: () => tr("Start column") },
  { f: "end", label: () => tr("End column") },
  { f: "type", label: () => tr("Shift type column") },
];

function MappingStep({ ask, onDone, onCancel }: { ask: Mapping; onDone: (m: RotaMapping) => void; onCancel: () => void }) {
  const [cols, setCols] = useState(ask.columns);
  const [order, setOrder] = useState<"dmy" | "mdy" | "">("");
  // Codes start from a paint button with the same name, never from a guess.
  const stamps = getStamps();
  const [codes, setCodes] = useState<Record<string, CodeTimes>>(() =>
    Object.fromEntries(ask.codes.map((c) => {
      const st = stamps.find((x) => x.name.trim().toLowerCase() === c.trim().toLowerCase());
      return [c, st ? (st.status === "free" ? "off" : { from: st.from, to: st.to }) : { from: "", to: "" }];
    })),
  );
  const colsOk = cols.date !== undefined && ((cols.start !== undefined && cols.end !== undefined) || cols.type !== undefined);
  const codesOk = Object.values(codes).every((c) => c === "off" || (c.from && c.to));
  const ok = (!ask.needColumns || colsOk) && (!ask.needDateOrder || order) && codesOk;
  const options = [{ value: "-", label: tr("None") }, ...ask.headers.map((h, i) => ({ value: String(i), label: h }))];
  return (
    <VStack gap={5}>
      <PageHeader title={tr("Help us read your rota")} subtitle={tr("We don’t guess. Tell us what these mean once, then check the preview.")} />
      {ask.needColumns && (
        <Card padding={4} elevation="low">
          <VStack gap={3}>
            <Heading level={2}>{tr("Which column is which?")}</Heading>
            <Text type="supporting" color="secondary">{tr("First rows: {rows}", { rows: ask.sample.slice(0, 2).map((r) => r.join(" · ")).join(" / ") })}</Text>
            {FIELDS.map(({ f, label }) => (
              <Selector key={f} label={label()} value={cols[f] === undefined ? "-" : String(cols[f])} options={options} presentation="adaptive"
                onChange={(v) => setCols((c) => ({ ...c, [f]: v === "-" || v == null ? undefined : Number(v) }))} />
            ))}
          </VStack>
        </Card>
      )}
      {ask.needDateOrder && (
        <Card padding={4} elevation="low">
          <VStack gap={3}>
            <Heading level={2}>{tr("How are the dates written?")}</Heading>
            <SegmentedControl label={tr("Date order")} value={order} onChange={(v) => setOrder(v as "dmy" | "mdy")} layout="fill">
              <SegmentedControlItem value="dmy" label={tr("Day first (31/12)")} />
              <SegmentedControlItem value="mdy" label={tr("Month first (12/31)")} />
            </SegmentedControl>
          </VStack>
        </Card>
      )}
      {ask.codes.length > 0 && (
        <Card padding={4} elevation="low">
          <VStack gap={4}>
            <Heading level={2}>{tr("What times are these shifts?")}</Heading>
            {ask.codes.map((c) => {
              const v = codes[c];
              const off = v === "off";
              return (
                <VStack key={c} gap={2} data-testid="import-code">
                  <Text weight="semibold">{c}</Text>
                  <CheckboxInput label={tr("Day off")} value={off} onChange={(on) => setCodes((x) => ({ ...x, [c]: on ? "off" : { from: "", to: "" } }))} />
                  {!off && (
                    <HStack gap={2}>
                      <TimeInput label={tr("From")} value={v.from ? asTime(v.from) : undefined} onChange={(t) => setCodes((x) => ({ ...x, [c]: { from: t ?? "", to: (x[c] as { to: string }).to } }))} width="100%" hourFormat={clockFormat()} placeholder="--:--" />
                      <TimeInput label={tr("To")} value={v.to ? asTime(v.to) : undefined} onChange={(t) => setCodes((x) => ({ ...x, [c]: { from: (x[c] as { from: string }).from, to: t ?? "" } }))} width="100%" hourFormat={clockFormat()} placeholder="--:--" />
                    </HStack>
                  )}
                </VStack>
              );
            })}
            <Text type="supporting" color="secondary">{tr("An end before the start runs past midnight.")}</Text>
          </VStack>
        </Card>
      )}
      <VStack gap={2}>
        <Button variant="primary" size="lg" width="100%" label={tr("Show the preview")} isDisabled={!ok}
          onClick={() => onDone({ columns: cols, ...(order ? { dateOrder: order } : {}), codes })} />
        <Button variant="ghost" size="lg" width="100%" label={tr("Cancel")} onClick={onCancel} />
      </VStack>
    </VStack>
  );
}

// ---------------------------------------------------------------- preview and keep

function PreviewStep({ source, text, mapping, previous, present, onCancel, onKept }: {
  source: ImportSource; text: string; mapping?: RotaMapping; previous: ImportRecord[]; present: ReadonlySet<string>;
  onCancel: () => void; onKept: (r: ImportRecord, blocks: number, spaces: number) => void;
}) {
  const [weeks, setWeeks] = useState<ImportWeeks>(DEFAULT_WEEKS);
  const [toggles, setToggles] = useState<ImportToggles>(BUSY_ONLY);
  const prevLive = useMemo(() => previous.filter((r) => r.entryIds.some((id) => present.has(id))), [previous, present]);
  const [mode, setMode] = useState<"replace" | "add">("replace");
  const [markFree, setMarkFree] = useState(true);
  const prevHashes = useMemo(() => new Set(prevLive.flatMap((r) => r.hashes)), [prevLive]);
  const win = windowOf(weeks);
  const p: ImportPreview | null = useMemo(() => {
    try {
      const r = source === "ics" ? previewIcs(text, { ...win, weeks, toggles, previous: prevHashes }) : previewCsv(text, { ...win, weeks, mapping, previous: prevHashes });
      return "status" in r ? null : r;
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, weeks, toggles, mapping, prevHashes, source]);
  const shownOnce = useRef(false);
  useEffect(() => {
    if (!p || shownOnce.current) return;
    shownOnce.current = true;
    countImport({ event: "import_preview_shown", source, bucket: countBucket(p.blocks.length), weeks });
  }, [p, source, weeks]);
  if (!p) return <Banner status="error" title={errorText("other")} />;
  const n = keptIntervals(p).length;

  const keep = () => {
    const spaces = mySpaces();
    const st = getState();
    const removeIds = mode === "replace" ? prevLive.flatMap((r) => r.entryIds) : [];
    const gone = new Set(removeIds);
    let rest = st.availability.filter((a) => !gone.has(a.id));
    const add: (NewEntry & { id: string })[] = [];
    for (const sp of spaces) {
      const busy = busyEntries(rest, sp.id, ME, keptIntervals(p));
      const free = markFree ? freeAround([...rest, ...busy], sp.id, ME, p.freeDays) : [];
      const withIds = [...busy, ...free].map((e) => ({ ...e, id: uid() }));
      add.push(...withIds);
      rest = [...rest, ...withIds];
    }
    const ids = actions.swapAvailability(removeIds, add);
    if (mode === "replace") removeImports(prevLive.map((r) => r.id));
    const record: ImportRecord = { id: uid(), source, at: nowMs(), weeks, entryIds: ids, hashes: p.blocks.map((b) => b.hash) };
    if (ids.length) addImport(record);
    countImport({ event: "import_completed", source, bucket: countBucket(n), weeks });
    if (!ids.length) countImport({ event: "import_failed", source, reason: "no_busy", weeks });
    haptic("success");
    celebrate();
    onKept(record, n, spaces.length);
  };

  const notes: string[] = [];
  if (p.alreadyImported) notes.push(mode === "replace" ? trn(p.alreadyImported, "{n} was in your last import: it’s replaced, not doubled.", "{n} were in your last import: they’re replaced, not doubled.") : trn(p.alreadyImported, "{n} was in your last import already.", "{n} were in your last import already."));
  if (p.duplicates) notes.push(trn(p.duplicates, "{n} duplicate merged.", "{n} duplicates merged."));
  if (p.unreadable.no_start) notes.push(trn(p.unreadable.no_start, "{n} event had no start time, so it was left out.", "{n} events had no start time, so they were left out."));
  if (p.unreadable.no_end) notes.push(trn(p.unreadable.no_end, "{n} event had no end time, so it was left out.", "{n} events had no end time, so they were left out."));
  if (p.unreadable.bad_time) notes.push(trn(p.unreadable.bad_time, "{n} time couldn’t be read, so it was left out.", "{n} times couldn’t be read, so they were left out."));
  if (p.unreadable.bad_date) notes.push(trn(p.unreadable.bad_date, "{n} row had a date we couldn’t read.", "{n} rows had a date we couldn’t read."));
  if (p.unreadable.missing_times) notes.push(trn(p.unreadable.missing_times, "{n} row had no start or end time.", "{n} rows had no start or end time."));
  if (p.left.cancelled) notes.push(trn(p.left.cancelled, "{n} cancelled event left out.", "{n} cancelled events left out."));
  if (p.left.offDays) notes.push(trn(p.left.offDays, "{n} day off left free.", "{n} days off left free."));
  if (p.capped || p.unsupported) notes.push(tr("Some repeating events were too complex: only their first times were read. Check them in Find time."));
  if (p.truncated) notes.push(tr("That’s a lot of events: only the first {n} are kept. Pick fewer weeks to see them all.", { n: MAX_BLOCKS.toLocaleString(formatLocale()) }));

  // What "free" is said about: a rota ends somewhere, and a day with something left out isn't free as far as we know (WCW-252).
  const freeNote = [
    p.lastDay ? tr("Only the days in your rota, up to {date}.", { date: dayFmt(atLocal(p.lastDay, "12:00")) }) : "",
    p.openDays ? trn(p.openDays, "{n} day with something left out stays unknown.", "{n} days with something left out stay unknown.") : "",
    tr("Skips days where you already said when you’re free."),
  ].filter(Boolean).join(" ");

  return (
    <VStack gap={5}>
      <PageHeader title={tr("Check before keeping")} subtitle={tr("Nothing is saved yet.")} />
      <Card padding={4} elevation="low" data-testid="import-preview">
        <VStack gap={3}>
          <Text size="lg" weight="semibold" data-testid="import-count">{trn(n, "{n} busy time", "{n} busy times")}</Text>
          <Text color="secondary">
            {p.from !== null && p.to !== null
              ? tr("{from} – {to}, from {source}", { from: dayFmt(p.from), to: dayFmt(p.to - 1), source: source === "ics" ? tr("your calendar file") : tr("your rota") })
              : tr("No busy times in the next {n} weeks.", { n: weeks })}
          </Text>
          {p.calendarNames.length > 0 && (
            <Text type="supporting" color="secondary">{tr("Calendars in the file: {names} (shown here only, not kept)", { names: p.calendarNames.join(", ") })}</Text>
          )}
          <Text weight="semibold" aria-hidden>{tr("Weeks ahead")}</Text>
          <SegmentedControl label={tr("Weeks ahead")} value={String(weeks)} onChange={(v) => setWeeks(Number(v) as ImportWeeks)} layout="fill">
            {IMPORT_WEEKS.map((w) => <SegmentedControlItem key={w} value={String(w)} label={String(w)} />)}
          </SegmentedControl>
          <Text type="supporting" color="secondary" data-testid="import-window">{tr("From today to {date}: only busy times in these {n} weeks are kept.", { date: dayFmt(p.windowEnd - 1), n: weeks })}</Text>
        </VStack>
      </Card>

      <Card padding={0}>
        <List hasDividers density="compact" aria-label={tr("Per week")}>
          {p.perWeek.map((w) => (
            <ListItem key={w.start} label={tr("Week of {date}", { date: dayFmt(w.start) })}
              description={w.blocks ? `${trn(w.blocks, "{n} busy", "{n} busy")} · ${fmtHours(w.hours * 3_600_000)}` : tr("no busy times")} />
          ))}
        </List>
      </Card>

      {source === "ics" && (
        <Card padding={4} variant="muted">
          <VStack gap={2}>
            <Text weight="semibold">{tr("Also count as busy")}</Text>
            <CheckboxInput label={tr("All-day events")} description={p.left.allDay ? trn(p.left.allDay, "{n} in this file, like birthdays or holidays", "{n} in this file, like birthdays or holidays") : undefined} value={toggles.allDay} onChange={(v) => setToggles((t) => ({ ...t, allDay: v }))} />
            <CheckboxInput label={tr("Maybe (tentative) events")} description={p.left.tentative ? trn(p.left.tentative, "{n} in this file", "{n} in this file") : undefined} value={toggles.tentative} onChange={(v) => setToggles((t) => ({ ...t, tentative: v }))} />
            <CheckboxInput label={tr("Events marked “free”")} description={p.left.free ? trn(p.left.free, "{n} in this file", "{n} in this file") : undefined} value={toggles.free} onChange={(v) => setToggles((t) => ({ ...t, free: v }))} />
            <Text type="supporting" color="secondary">{tr("Cancelled events are always left out.")}</Text>
          </VStack>
        </Card>
      )}

      {notes.length > 0 && (
        <VStack gap={1} data-testid="import-notes">
          {notes.map((x) => <Text key={x} type="supporting" color="secondary" textWrap="pretty">{x}</Text>)}
        </VStack>
      )}

      <VStack gap={3}>
        {prevLive.length > 0 && (
          <SegmentedControl label={tr("Last import from this kind of file")} value={mode} onChange={(v) => setMode(v as "replace" | "add")} layout="fill">
            <SegmentedControlItem value="replace" label={tr("Replace it")} />
            <SegmentedControlItem value="add" label={tr("Add to it")} />
          </SegmentedControl>
        )}
        <CheckboxInput label={tr("Count the rest of 08:00–22:00 as free")} description={freeNote} value={markFree} onChange={setMarkFree} />
        <Button variant="primary" size="lg" width="100%" isDisabled={n === 0} data-testid="import-keep"
          label={n ? trn(n, "Keep {n} busy time", "Keep {n} busy times") : tr("Nothing to keep")} onClick={keep} />
        <Text type="supporting" color="secondary" justify="center" textWrap="pretty">{tr("Only start, end and “busy” are kept, never what the events are. Your own painted times stay as they are.")}</Text>
        <Button variant="ghost" size="lg" width="100%" label={tr("Cancel and discard the file")} onClick={onCancel} data-testid="import-cancel" />
      </VStack>
    </VStack>
  );
}
