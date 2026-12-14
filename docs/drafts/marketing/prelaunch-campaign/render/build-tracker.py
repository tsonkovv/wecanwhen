# Builds assets/WCW-024-tracker.xlsx (empty: no metrics exist yet). Run: python3 build-tracker.py
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter as L

OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "WCW-024-tracker.xlsx")
PLUM, LILAC, LIME = "3F2766", "F1E8FC", "F2F8C9"
H = Font(bold=True, color="FFFFFF"); HF = PatternFill("solid", fgColor=PLUM)
IN = PatternFill("solid", fgColor=LILAC); CALC = PatternFill("solid", fgColor=LIME)

def header(ws, cols, widths=None):
    for i, c in enumerate(cols, 1):
        cell = ws.cell(1, i, c); cell.font = H; cell.fill = HF
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        ws.column_dimensions[L(i)].width = (widths or {}).get(c, max(11, min(28, len(c) + 2)))
    ws.freeze_panes = "C2"; ws.row_dimensions[1].height = 44

wb = Workbook()
# --- README
r = wb.active; r.title = "How to use"
lines = [
 "WeCanWhen pre-launch tracker (WCW-024). Draft. NO DATA YET: every number must come from the platform's own analytics.",
 "",
 "1. Post log: one row per post per platform. Lilac cells = you type. Lime cells = formulas, don't overwrite.",
 "2. Pull metrics twice: at 72 h after publishing ('72h' row) and at 7 days ('7d' row) so posts are compared at the same age.",
 "3. Never mix platforms in one figure. TikTok 'views' and Instagram 'views' are defined differently.",
 "4. Rates use REACH as denominator (accounts reached). If a platform only gives views, put views in Reach and note it.",
 "5. Weekly: fill 'Funnel' (followers, link clicks, confirmed waitlist sign-ups) and read 'Weekly summary'.",
 "6. Hook tests: 'Hook tests' sheet compares V01-A vs V01-B and V02-A vs V02-B automatically from the Post log (72h rows).",
 "7. Small samples: one post per variant is directional only. Don't claim a cause from a single post.",
 "8. Comment themes: anonymous themes only (e.g. 'rotating shifts', 'wants Android'), never names or handles.",
 "9. Waitlist: count CONFIRMED (double opt-in) sign-ups only, from the Supabase dashboard, once WCW-024a is live.",
 "",
 "North star (METRICS.md, CEO-owned): weekly active collaborative spaces. Social's job is qualified sign-ups and, later, activated spaces, not views.",
]
for i, t in enumerate(lines, 1): r.cell(i, 1, t)
r.column_dimensions["A"].width = 130

# --- Post log
ws = wb.create_sheet("Post log")
cols = ["Post ID","Variant","Platform","Format","Pillar","Audience","Status labels","CTA phase","Day #","Published (date)","Time (Prague)","Pull","Pulled on",
        "Views","Reach","Avg watch (s)","Completion %","3-s hold %","Likes","Comments","Relevant comments","Shares/Sends","Saves","Profile visits","Follows","Link clicks",
        "Shares / reach","Saves / reach","Follows / reach","Relevant comments / reach","Comment themes (anonymous)","Asset version","Music licence","Approved by / date"]
header(ws, cols, {"Comment themes (anonymous)": 40, "Status labels": 22})
plan = [
 ("P1","","Video","Intro","All","Released+Concept",1),("P2","","Video","Spaces","Couples/home/friends","Released+Concept",2),
 ("C5 (P3)","","Carousel","Trust","All","All three",3),("V01","A","Video","Group chat","Friends","Released+Concept",4),
 ("V02","A","Video","Shared time","Shift couples","Released",5),("C1","","Carousel","Shared time","Shift couples","Released",6),
 ("V04","","Video","Household","Roommates","Released+Concept",7),("V07","","Video","Shared time","Couples","Released",8),
 ("V03","","Video","Household","Couples","Released+Concept",9),("C2","","Carousel","Group chat","Friends","Released+Concept",9),
 ("V05","","Video","Household","Roommates","Released",10),("C3","","Carousel","Household","Roommates","Released+Concept",10),
 ("V01","B","Video","Group chat","Friends","Released+Concept",11),("V08","","Video","Group chat","Friends","Released",11),
 ("V02","B","Video","Shared time","Shift couples","Released",12),("C4","","Carousel","Explainer","All","Released+Concept",12),
 ("V06","","Video","Group chat","Friends/trips","Released+Concept",13),("V09","","Video","Shared time","Couples","Released",13),
 ("V10","","Video","Build in public","All","Released+Concept",14),
]
row = 2
for pid, var, fmt, pillar, aud, status, day in plan:
    for plat in ("TikTok", "Instagram"):
        for pull in ("72h", "7d"):
            vals = [pid, var, plat, fmt, pillar, aud, status, "", day, None, None, pull]
            for c, v in enumerate(vals, 1): ws.cell(row, c, v)
            for c in range(8, 27):
                if c not in (9, 12): ws.cell(row, c).fill = IN
            rc = lambda col: f"{L(cols.index(col)+1)}{row}"
            for name, num in [("Shares / reach","Shares/Sends"),("Saves / reach","Saves"),("Follows / reach","Follows"),("Relevant comments / reach","Relevant comments")]:
                c = ws.cell(row, cols.index(name)+1, f'=IF(N({rc("Reach")})*1>0,{rc(num)}/{rc("Reach")},"")')
                c.number_format = "0.00%"; c.fill = CALC
            row += 1
dv = DataValidation(type="list", formula1='"A (follow),B (early preview),W (waitlist)"', allow_blank=True); ws.add_data_validation(dv); dv.add(f"H2:H{row}")
dvp = DataValidation(type="list", formula1='"72h,7d"'); ws.add_data_validation(dvp); dvp.add(f"L2:L{row}")
ws.auto_filter.ref = f"A1:{L(len(cols))}{row-1}"
last = row - 1

# --- Weekly summary (from Post log, 7d rows)
s = wb.create_sheet("Weekly summary")
sc = ["Week","Platform","Posts (7d rows filled)","Reach","Shares","Saves","Follows","Relevant comments","Link clicks","Shares / reach","Saves / reach","Follows / reach","Top theme (type)","Best post (type)","Worst post (type)","Learning (type)","Next experiment (type)"]
header(s, sc, {"Learning (type)": 40, "Next experiment (type)": 40}); s.freeze_panes = "C2"
PL = "'Post log'!"
def rng(col): return f"{PL}${L(cols.index(col)+1)}$2:${L(cols.index(col)+1)}${last}"
i = 2
for wk, (d0, d1) in {"Week 1": (1, 7), "Week 2": (8, 14)}.items():
    for plat in ("TikTok", "Instagram"):
        s.cell(i, 1, wk); s.cell(i, 2, plat)
        crit = f'{rng("Platform")},$B{i},{rng("Pull")},"7d",{rng("Day #")},">={d0}",{rng("Day #")},"<={d1}"'
        s.cell(i, 3, f'=COUNTIFS({crit},{rng("Reach")},">0")')
        for c, col in zip(range(4, 10), ["Reach","Shares/Sends","Saves","Follows","Relevant comments","Link clicks"]):
            s.cell(i, c, f'=SUMIFS({rng(col)},{crit})')
        for c, num in zip(range(10, 13), ["E","F","G"]):
            cell = s.cell(i, c, f'=IF(D{i}>0,{num}{i}/D{i},"")'); cell.number_format = "0.00%"; cell.fill = CALC
        for c in range(13, 18): s.cell(i, c).fill = IN
        i += 1

# --- Funnel
f = wb.create_sheet("Funnel")
fc = ["Week ending","TikTok followers","Instagram followers","Bio/story link clicks (all)","Landing visits (if analytics)","Waitlist confirmed (new)","Waitlist confirmed (total)","Beta interest ticked (new)","Beta units applied","Beta units active","Click → confirmed","Notes / data source"]
header(f, fc, {"Notes / data source": 40}); f.freeze_panes = "B2"
for i in range(2, 8):
    for c in range(1, 11): f.cell(i, c).fill = IN
    cell = f.cell(i, 11, f'=IF(D{i}>0,F{i}/D{i},"")'); cell.number_format = "0.0%"; cell.fill = CALC
f.cell(9, 1, "Waitlist and beta columns stay empty until WCW-024a is verified live. Landing visits need privacy-friendly analytics (founder decision); without it, use platform link clicks only.")

# --- Hook tests
h = wb.create_sheet("Hook tests")
hc = ["Test","Platform","Variant","Hook","Reach (72h)","3-s hold %","Completion %","Shares / reach","Saves / reach","Relevant comments","Read-out (type)"]
header(h, hc, {"Hook": 50, "Read-out (type)": 50}); h.freeze_panes = "D2"
hooks = {("V01","A"): 'The group chat said "soon". Again.', ("V01","B"): "Five friends. Twelve messages. Still no date.",
         ("V02","A"): "POV: you work nights. They work days.", ("V02","B"): "We live together. We haven't seen each other awake since Tuesday."}
i = 2
for test in ("V01","V02"):
    for plat in ("TikTok","Instagram"):
        for var in ("A","B"):
            h.cell(i,1,test); h.cell(i,2,plat); h.cell(i,3,var); h.cell(i,4,hooks[(test,var)])
            crit = f'{rng("Post ID")},$A{i},{rng("Variant")},$C{i},{rng("Platform")},$B{i},{rng("Pull")},"72h"'
            h.cell(i,5,f'=SUMIFS({rng("Reach")},{crit})')
            for c, col in [(6,"3-s hold %"),(7,"Completion %")]:
                h.cell(i,c,f'=IFERROR(AVERAGEIFS({rng(col)},{crit}),"")')
            cell = h.cell(i,8,f'=IF(E{i}>0,SUMIFS({rng("Shares/Sends")},{crit})/E{i},"")'); cell.number_format="0.00%"
            cell = h.cell(i,9,f'=IF(E{i}>0,SUMIFS({rng("Saves")},{crit})/E{i},"")'); cell.number_format="0.00%"
            h.cell(i,10,f'=SUMIFS({rng("Relevant comments")},{crit})')
            for c in range(5,11): h.cell(i,c).fill = CALC
            h.cell(i,11).fill = IN
            i += 1
h.cell(i+1,1,"Primary metric: shares / reach (V01) and relevant comments + shares / reach (V02). Compare A vs B within the same platform only. Directional: one post per variant.")

# --- UTM builder
u = wb.create_sheet("UTM builder")
uc = ["Base URL","utm_source","utm_medium","utm_campaign","utm_content","Anchor","Final URL"]
header(u, uc, {"Base URL": 28, "Final URL": 110}); u.freeze_panes = "A2"
examples = [("instagram","bio","#waitlist"),("tiktok","bio","#waitlist"),("instagram","story_d12",""),("youtube","V01_A",""),("founder","signature","")]
for i, (src, content, anchor) in enumerate(examples, 2):
    for c, v in enumerate(["https://wecanwhen.app/", src, "organic_social" if src != "founder" else "personal", "prelaunch_wcw", content, anchor], 1):
        u.cell(i, c, v).fill = IN
    u.cell(i, 7, f'=A{i}&"?utm_source="&B{i}&"&utm_medium="&C{i}&"&utm_campaign="&D{i}&"&utm_content="&E{i}&F{i}').fill = CALC
u.cell(8, 1, "Only use UTMs on links the developer has verified. #waitlist anchor only after WCW-024a is live.")

# --- Definitions
d = wb.create_sheet("Definitions")
header(d, ["Metric","Definition / where to find it","Notes"], {"Definition / where to find it": 70, "Notes": 50})
defs = [
 ("Reach","Unique accounts that saw the post (IG: Accounts reached; TikTok: Reached audience / unique viewers)","Denominator for all rates"),
 ("Views","Platform-defined plays/impressions","Not comparable across platforms; don't use as success metric"),
 ("3-s hold %","Share of viewers still watching at 3 s (from retention graph) where available","Hook quality"),
 ("Completion %","Share who watched to the end (TikTok: watched full video; IG: from retention)",""),
 ("Shares/Sends","Shares + sends via DM","Main metric for 'send to your person' content"),
 ("Relevant comments","Comments about the problem or product (not emoji-only, not spam)","Count by hand"),
 ("Link clicks","Bio link taps / story link sticker taps (platform insights)","Only on approved, verified links"),
 ("Waitlist confirmed","Double-opt-in confirmed rows in Supabase","Only after WCW-024a"),
 ("Activated space","A shared space where 2 distinct members made a meaningful action within 7 days (METRICS.md)","Needs accounts + sync; not measurable yet"),
]
for i, row_ in enumerate(defs, 2):
    for c, v in enumerate(row_, 1): d.cell(i, c, v).alignment = Alignment(wrap_text=True, vertical="top")

wb.save(OUT); print("wrote", os.path.relpath(OUT))
