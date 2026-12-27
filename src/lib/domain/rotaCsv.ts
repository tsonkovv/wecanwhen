/**
 * Shift rota from a .csv file (calendar import v1, WCW-198). Read on the device; only
 * the date and the shift's start and end become busy times. Notes or names in other
 * columns are never read into the result.
 *
 * Tolerant of what spreadsheets write: comma, semicolon or tab between columns, a UTF-8
 * byte-order mark, Czech headers with or without diacritics ("Datum;Od;Do;Typ"), Czech
 * dates ("3. 1. 2027", "03.01.2027"), ISO dates and 7.30 / 7:30 times. When a column, a
 * date order or a shift code can't be told for sure, it asks (status "needs_mapping")
 * instead of guessing. No framework imports.
 */
import { wallToInstant } from "./icsImport";

export type DateOrder = "dmy" | "mdy";
export type Field = "date" | "start" | "end" | "type";
/** Column index of each field; start + end, or type, must be there. */
export type Columns = Partial<Record<Field, number>>;
/** What a shift code means: its times, or a day off. */
export type CodeTimes = { from: string; to: string } | "off";

export interface RotaMapping {
  columns?: Columns;
  dateOrder?: DateOrder;
  codes?: Record<string, CodeTimes>;
}

export type RotaUnreadable = "bad_date" | "bad_time" | "missing_times";

export interface RotaShift {
  date: string; // YYYY-MM-DD
  from: string; // HH:MM
  to: string; // HH:MM; at or before `from` = ends the next day
}

export type RotaRead =
  | {
      status: "ok";
      shifts: RotaShift[];
      offDays: number;
      unreadable: Record<RotaUnreadable, number>;
      /** The days the rota says something about, days off too (WCW-252). */
      days: string[];
      /** Days with a row that couldn't be read. */
      unread: string[];
    }
  | {
      status: "needs_mapping";
      /** Header cells (or "Column 1"…) and a few rows, for the mapping step. */
      headers: string[];
      sample: string[][];
      needColumns: boolean;
      needDateOrder: boolean;
      /** Codes in the type column that have no times yet. */
      codes: string[];
      columns: Columns;
    };

export class RotaCsvError extends Error {}

export const MAX_CSV_ROWS = 2_000;
/** The downloadable template (the header row stays English; Czech headers are read too). */
export const CSV_TEMPLATE = "date,start,end,type\r\n2027-01-04,06:00,14:00,early\r\n2027-01-05,22:00,06:00,night\r\n2027-01-06,,,off\r\n";

const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

const HEADER: Record<Field, string[]> = {
  date: ["date", "datum", "den", "day", "data", "дата"],
  start: ["start", "from", "begin", "od", "zacatek", "start time", "cas od", "poczatek", "початок", "начало"],
  end: ["end", "to", "finish", "do", "konec", "end time", "cas do", "koniec", "кінець", "край"],
  type: ["type", "typ", "shift", "smena", "code", "kod", "zmiana", "зміна", "смяна"],
};
/** Words for a day off, in the type column. */
const OFF = new Set(["off", "free", "rest", "x", "-", "volno", "v", "dovolena", "nv", "wolne", "вихідний", "почивка", "day off"]);

// ---------------------------------------------------------------- reading cells

function delimiterOf(line: string): string {
  const count = (d: string) => line.split(d).length - 1;
  const cands = [";", "\t", ","].map((d) => ({ d, n: count(d) }));
  cands.sort((a, b) => b.n - a.n);
  return cands[0].n > 0 ? cands[0].d : ",";
}

function splitRow(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "7:30", "07.30", "730"? no: only H:MM / H.MM / HH:MM, and "24:00". */
export function readTime(v: string): string | null {
  const m = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(v.trim());
  if (!m) return null;
  const h = +m[1];
  const mi = +m[2];
  if (mi > 59 || h > 24 || (h === 24 && mi > 0)) return null;
  return `${pad(h)}:${pad(mi)}`;
}

type DateParts = { kind: "iso" | "dot" | "slash"; a: number; b: number; y: number };

function dateParts(v: string): DateParts | null {
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return { kind: "iso", a: +m[3], b: +m[2], y: +m[1] };
  m = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2}|\d{4})$/.exec(s);
  if (m) return { kind: "dot", a: +m[1], b: +m[2], y: m[3].length === 2 ? 2000 + +m[3] : +m[3] };
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  if (m) return { kind: "slash", a: +m[1], b: +m[2], y: m[3].length === 2 ? 2000 + +m[3] : +m[3] };
  return null;
}

function isoOf(p: DateParts, order: DateOrder): string | null {
  // ISO and dotted (Czech, Polish, German) dates are always day first.
  const [d, mo] = p.kind === "slash" && order === "mdy" ? [p.b, p.a] : [p.a, p.b];
  if (mo < 1 || mo > 12 || d < 1) return null;
  const dim = new Date(Date.UTC(p.y, mo, 0)).getUTCDate();
  if (d > dim) return null;
  return `${p.y}-${pad(mo)}-${pad(d)}`;
}

// ---------------------------------------------------------------- columns

function headerColumns(cells: string[]): Columns | null {
  const cols: Columns = {};
  cells.forEach((c, i) => {
    const p = plain(c);
    for (const f of Object.keys(HEADER) as Field[]) if (cols[f] === undefined && HEADER[f].includes(p)) cols[f] = i;
  });
  return cols.date !== undefined && ((cols.start !== undefined && cols.end !== undefined) || cols.type !== undefined) ? cols : null;
}

/** Without a header: a date column, then either two time columns or a code column. */
function guessColumns(rows: string[][]): Columns | null {
  const width = Math.max(...rows.map((r) => r.length));
  const share = (i: number, ok: (v: string) => boolean) => {
    const vals = rows.map((r) => r[i] ?? "").filter((v) => v);
    return vals.length ? vals.filter(ok).length / vals.length : 0;
  };
  const dateCols = [...Array(width).keys()].filter((i) => share(i, (v) => !!dateParts(v)) >= 0.9);
  const timeCols = [...Array(width).keys()].filter((i) => share(i, (v) => !!readTime(v)) >= 0.9);
  if (dateCols.length !== 1) return null;
  if (timeCols.length === 2) return { date: dateCols[0], start: timeCols[0], end: timeCols[1] };
  return null;
}

// ---------------------------------------------------------------- read

/**
 * Reads a rota CSV. Asks (needs_mapping) when the columns, a slash date's order or a
 * shift code can't be told for sure; pass the answers back in `mapping`.
 */
export function readRotaCsv(text: string, mapping: RotaMapping = {}): RotaRead {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n|\r/g, "\n").split("\n").filter((l) => l.trim());
  if (!lines.length) throw new RotaCsvError("empty");
  if (lines.length > MAX_CSV_ROWS + 1) throw new RotaCsvError("too_many");
  const delim = delimiterOf(lines[0]);
  const rows = lines.map((l) => splitRow(l, delim));
  if (rows.every((r) => r.length < 2)) throw new RotaCsvError("not_csv");

  const fromHeader = headerColumns(rows[0]);
  const body = fromHeader ? rows.slice(1) : rows;
  const columns = mapping.columns ?? fromHeader ?? guessColumns(body);
  const width = Math.max(...rows.map((r) => r.length));
  const headers = fromHeader ? rows[0] : [...Array(width).keys()].map((i) => `#${i + 1}`);
  const sample = body.slice(0, 4);

  const colsOk = !!columns && columns.date !== undefined && ((columns.start !== undefined && columns.end !== undefined) || columns.type !== undefined);
  const dates = colsOk ? body.map((r) => dateParts(r[columns!.date!] ?? "")).filter((p): p is DateParts => !!p) : [];
  const slash = dates.filter((p) => p.kind === "slash");
  let order: DateOrder | undefined = mapping.dateOrder;
  if (!order && slash.length) {
    if (slash.some((p) => p.a > 12)) order = "dmy";
    else if (slash.some((p) => p.b > 12)) order = "mdy";
  }
  const needDateOrder = slash.length > 0 && !order;

  // Codes: type values on rows without times that aren't a day off and have no answer yet.
  const codes = new Set<string>();
  if (colsOk && columns!.type !== undefined) {
    for (const r of body) {
      const t = (r[columns!.type!] ?? "").trim();
      // A row with anything in its time columns is read from those (a bad time there is "unreadable", not a code).
      const hasTimes = columns!.start !== undefined && ((r[columns!.start] ?? "").trim() || (r[columns!.end!] ?? "").trim());
      if (!t || hasTimes || OFF.has(plain(t))) continue;
      if (!mapping.codes || !(t in mapping.codes)) codes.add(t);
    }
  }
  if (!colsOk || needDateOrder || codes.size) {
    return { status: "needs_mapping", headers, sample, needColumns: !colsOk, needDateOrder, codes: [...codes], columns: columns ?? {} };
  }

  const c = columns!;
  const unreadable: Record<RotaUnreadable, number> = { bad_date: 0, bad_time: 0, missing_times: 0 };
  const shifts: RotaShift[] = [];
  const days: string[] = [], unread: string[] = [];
  let offDays = 0;
  for (const r of body) {
    const p = dateParts(r[c.date!] ?? "");
    const date = p && isoOf(p, order ?? "dmy");
    if (!date) {
      unreadable.bad_date++;
      continue;
    }
    days.push(date);
    const t = c.type !== undefined ? (r[c.type] ?? "").trim() : "";
    const rawFrom = c.start !== undefined ? r[c.start] ?? "" : "";
    const rawTo = c.end !== undefined ? r[c.end] ?? "" : "";
    if (t && OFF.has(plain(t)) && !rawFrom && !rawTo) {
      offDays++;
      continue;
    }
    let from = readTime(rawFrom);
    let to = readTime(rawTo);
    if ((rawFrom || rawTo) && (!from || !to)) {
      unreadable.bad_time++;
      unread.push(date);
      continue;
    }
    if (!from && t && mapping.codes?.[t]) {
      const code = mapping.codes[t];
      if (code === "off") {
        offDays++;
        continue;
      }
      from = readTime(code.from);
      to = readTime(code.to);
    }
    if (!from || !to) {
      if (t && OFF.has(plain(t))) offDays++;
      else {
        unreadable.missing_times++;
        unread.push(date);
      }
      continue;
    }
    shifts.push({ date, from, to });
  }
  return { status: "ok", shifts, offDays, unreadable, days, unread };
}

const addDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};

/**
 * A shift → its busy instant range, on the wall clock of `zone` (device clock if none).
 * A shift that ends at or before it starts runs into the next morning, as one block.
 */
export function shiftInterval(sh: RotaShift, zone?: string): { start: number; end: number } {
  const civ = (iso: string, hhmm: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    const [hh, mm] = hhmm.split(":").map(Number);
    return { y, m, d, hh, mm };
  };
  const endDay = sh.to <= sh.from ? addDay(sh.date) : sh.date;
  const to = sh.to === "24:00" ? { iso: addDay(sh.date), t: "00:00" } : { iso: endDay, t: sh.to };
  return { start: wallToInstant(civ(sh.date, sh.from), zone), end: wallToInstant(civ(to.iso, to.t), zone) };
}
