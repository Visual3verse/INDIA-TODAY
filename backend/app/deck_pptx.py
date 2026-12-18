"""Turns the deck spec (deck.build_spec) into a PowerPoint file: native, editable charts; Aaj Tak always in red.
16:9, Calibri throughout (Nirmala UI for Hindi script), dark cover and section slides, white content slides."""
import io

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

INK, RED, GREY, MUTED, PANEL, LINE, WHITE = "16181D", "CB0F22", "5B6472", "8A93A0", "F3F4F6", "E3E6EA", "FFFFFF"
RIVAL = "9AA4B2"
PALETTE = ["3E6FA8", "C08A2E", "2F9A7E", "8A5FA8", "6B7280", "0EA5E9"]
FONT, HINDI = "Calibri", "Nirmala UI"
W, H = 13.333, 7.5
US = "Aaj Tak"


def rgb(h):
    return RGBColor.from_string(h)


def _run(p, text, size, color=INK, bold=False, italic=False):
    r = p.add_run()
    r.text = str(text)
    f = r.font
    f.size, f.bold, f.italic, f.name = Pt(size), bold, italic, FONT
    f.color.rgb = rgb(color)
    rpr = r._r.get_or_add_rPr()
    if rpr.find(qn("a:cs")) is None:                     # Hindi titles: a font that has Devanagari
        cs = rpr.makeelement(qn("a:cs"), {"typeface": HINDI})
        rpr.append(cs)
    return r


def text(slide, x, y, w, h, lines, size=14, color=INK, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, space=4, name=None):
    """lines: a string or a list of strings / (text, opts) pairs, one paragraph each."""
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    items = lines if isinstance(lines, list) else [lines]
    for i, it in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space)
        t, o = (it if isinstance(it, tuple) else (it, {}))
        _run(p, t, o.get("size", size), o.get("color", color), o.get("bold", bold), o.get("italic", False))
    return tb


def box(slide, x, y, w, h, fill, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06, line=None, name=None):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        s.name = name
    s.fill.solid()
    s.fill.fore_color.rgb = rgb(fill)
    if line:
        s.line.color.rgb = rgb(line)
        s.line.width = Pt(0.75)
    else:
        s.line.fill.background()
    s.shadow.inherit = False
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = radius
    return s


def badge(slide, x, y, d, label, fill=RED, color=WHITE, size=12):
    c = box(slide, x, y, d, d, fill, shape=MSO_SHAPE.OVAL)
    tf = c.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    _run(p, label, size, color, True)
    return c


def dark(slide):
    bg = slide.background.fill
    bg.solid()
    bg.fore_color.rgb = rgb(INK)


def footer(slide, src, n):
    if src:
        text(slide, 0.6, 7.02, 10.8, 0.3, src, size=9, color=MUTED, name="Source")
    text(slide, 11.9, 7.02, 0.83, 0.3, str(n), size=9, color=MUTED, align=PP_ALIGN.RIGHT, name="Page")


def header(slide, sp):
    if sp.get("section"):
        text(slide, 0.6, 0.32, 8, 0.3, sp["section"].upper(), size=11, color=RED, bold=True, name="Section")
    text(slide, 0.6, 0.6, 12.1, 0.95, sp["title"], size=24, color=INK, bold=True, anchor=MSO_ANCHOR.TOP, name="Title")
    if sp.get("subtitle"):
        text(slide, 0.6, 1.58, 12.1, 0.35, sp["subtitle"], size=13, color=GREY, name="Subtitle")


def takeaways(slide, items, x, y, w, h, title="Key takeaways"):
    box(slide, x, y, w, h, PANEL, name="Takeaways panel")
    text(slide, x + 0.25, y + 0.2, w - 0.5, 0.3, title.upper(), size=11, color=RED, bold=True)
    cy = y + 0.65
    for i, t in enumerate(items[:5]):
        badge(slide, x + 0.25, cy + 0.02, 0.3, str(i + 1), size=11)
        est = 0.27 * (1 + len(t) // max(10, int((w - 0.95) * 10.5)))     # rough lines × height at 13 pt
        text(slide, x + 0.7, cy, w - 0.95, est + 0.1, t, size=13, color=INK)
        cy += est + 0.28


def kpi_cards(slide, kpis, x, y, w, h):
    n = len(kpis)
    gap = 0.25
    cw = (w - gap * (n - 1)) / n
    for i, k in enumerate(kpis):
        cx = x + i * (cw + gap)
        box(slide, cx, y, cw, h, WHITE, line=LINE, name=f"KPI {i + 1}")
        text(slide, cx + 0.2, y + 0.14, cw - 0.4, 0.3, k["label"].upper(), size=10, color=GREY, bold=True)
        text(slide, cx + 0.2, y + 0.42, cw - 0.4, 0.6, k["value"], size=30 if h >= 1.3 else 24, color=RED, bold=True)
        text(slide, cx + 0.2, y + h - 0.38, cw - 0.4, 0.3, k.get("sub", ""), size=11, color=GREY)


# ---------------- charts ----------------
def _fmt(unit):
    return {"M": '#,##0.0"M"', "K": '#,##0.0"K"', "%": '0.0"%"'}.get(unit, "#,##0")


def _hide_label(point):
    """No label on this point (a <c:delete/> label: respected by PowerPoint and LibreOffice alike)."""
    dlbl = point.data_label._get_or_add_dLbl()
    for child in list(dlbl):
        if child.tag != qn("c:idx"):
            dlbl.remove(child)
    dlbl.append(dlbl.makeelement(qn("c:delete"), {"val": "1"}))


def chart(slide, c, x, y, w, h):
    kind = c["type"]
    cd = CategoryChartData()
    cd.categories = c["categories"]
    for s in c["series"]:
        cd.add_series(s["name"], [v if v is not None else 0 for v in s["values"]])
    xl = {"bar": XL_CHART_TYPE.BAR_CLUSTERED, "column": XL_CHART_TYPE.COLUMN_CLUSTERED, "stacked_bar": XL_CHART_TYPE.BAR_STACKED,
          "stacked100_bar": XL_CHART_TYPE.BAR_STACKED_100, "line": XL_CHART_TYPE.LINE}[kind]
    gf = slide.shapes.add_chart(xl, Inches(x), Inches(y), Inches(w), Inches(h), cd)
    gf.name = "Chart"
    ch = gf.chart
    ch.font.size, ch.font.name = Pt(10), FONT
    ch.font.color.rgb = rgb(GREY)
    multi = len(c["series"]) > 1
    ch.has_legend = multi
    if multi:
        ch.legend.position = XL_LEGEND_POSITION.TOP
        ch.legend.include_in_layout = False
        ch.legend.font.size = Pt(10)
    ca, va = ch.category_axis, ch.value_axis
    ca.format.line.color.rgb = rgb(LINE)
    ca.tick_labels.font.size = Pt(10)
    ca.has_major_gridlines = False
    va.has_major_gridlines = kind in ("line", "column")
    if va.has_major_gridlines:
        va.major_gridlines.format.line.color.rgb = rgb(LINE)
    va.format.line.fill.background()
    va.tick_labels.font.size = Pt(9)
    va.tick_labels.number_format, va.tick_labels.number_format_is_linked = _fmt(c.get("unit")), False
    plot = ch.plots[0]
    if kind in ("bar", "stacked_bar", "stacked100_bar"):
        ca.reverse_order = True                         # first category on top
        va.visible = False
        plot.gap_width = 45
    if kind in ("stacked_bar", "stacked100_bar"):
        plot.overlap = 100
    if kind == "column":
        plot.gap_width = 70
        plot.overlap = -10
    pal = iter(PALETTE)
    for s, spec in zip(plot.series, c["series"]):
        col = spec.get("color") or (RED if spec["name"] == US else next(pal, RIVAL))
        if kind == "line":
            s.smooth = False
            s.format.line.color.rgb = rgb(col)
            s.format.line.width = Pt(3 if spec["name"] == US else 1.75)
            from pptx.enum.chart import XL_MARKER_STYLE
            s.marker.style = XL_MARKER_STYLE.NONE
        else:
            s.format.fill.solid()
            s.format.fill.fore_color.rgb = rgb(col)
    if kind == "bar" and not multi:                     # one series: Aaj Tak red, the rest grey, labels at the end
        s = plot.series[0]
        s.format.fill.fore_color.rgb = rgb(RIVAL)
        hl = c.get("highlight", US)
        for i, cat in enumerate(c["categories"]):
            if cat == hl:
                p = s.points[i]
                p.format.fill.solid()
                p.format.fill.fore_color.rgb = rgb(RED)
        vmax = max([v or 0 for v in c["series"][0]["values"]] or [1])
        va.minimum_scale, va.maximum_scale = 0, vmax * (1.45 if c.get("labels") else 1.2)   # room for the labels
        plot.has_data_labels = True
        dl = plot.data_labels
        dl.number_format, dl.number_format_is_linked = _fmt(c.get("unit")), False
        dl.position = XL_LABEL_POSITION.OUTSIDE_END
        dl.font.size, dl.font.bold = Pt(10), True
        dl.font.color.rgb = rgb(INK)
        if c.get("labels"):
            for i, lab in enumerate(c["labels"]):
                tf = s.points[i].data_label.text_frame
                tf.text = f"{c['series'][0]['values'][i]:,.1f}{c.get('unit', '')} · {lab}"
                for r in tf.paragraphs[0].runs:
                    r.font.size, r.font.bold = Pt(10), True
                s.points[i].data_label.position = XL_LABEL_POSITION.OUTSIDE_END
    if kind in ("stacked_bar", "stacked100_bar"):
        plot.has_data_labels = True
        dl = plot.data_labels
        dl.number_format, dl.number_format_is_linked = _fmt(c.get("unit")), False
        dl.position = XL_LABEL_POSITION.CENTER
        dl.font.size = Pt(9)
        dl.font.color.rgb = rgb(WHITE)
        tot = [sum(sp["values"][i] or 0 for sp in c["series"]) for i in range(len(c["categories"]))]
        big = max(tot) or 1
        for s, spec in zip(plot.series, c["series"]):          # no label on thin segments
            for i, v in enumerate(spec["values"]):
                share = (v or 0) / (tot[i] or 1) if kind == "stacked100_bar" else (v or 0) / big
                if share < (0.07 if kind == "stacked100_bar" else 0.05):
                    _hide_label(s.points[i])
    if kind == "column" and not multi:
        plot.has_data_labels = True
        plot.data_labels.number_format, plot.data_labels.number_format_is_linked = _fmt(c.get("unit")), False
        plot.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
    return gf


def table(slide, t, x, y, w, row_h=0.3, size=11):
    cols, rows = t["columns"], t["rows"]
    gt = slide.shapes.add_table(len(rows) + 1, len(cols), Inches(x), Inches(y), Inches(w), Inches(row_h * (len(rows) + 1)))
    gt.name = "Table"
    tb = gt.table
    widths = t.get("widths")
    if widths:
        tot = sum(widths)
        for i, cw in enumerate(widths):
            tb.columns[i].width = Emu(int(Inches(w) * cw / tot))
    hl = t.get("highlight")
    mark = t.get("mark_col")

    def put(cell, val, color=INK, bold=False, fill=WHITE, align=PP_ALIGN.LEFT, sz=size):
        cell.fill.solid()
        cell.fill.fore_color.rgb = rgb(fill)
        cell.margin_left = cell.margin_right = Inches(0.08)
        cell.margin_top = cell.margin_bottom = Inches(0.03)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.alignment = align
        _run(p, val, sz, color, bold)
    for j, cname in enumerate(cols):
        put(tb.cell(0, j), cname, WHITE, True, INK, PP_ALIGN.LEFT if j == 0 or isinstance(rows[0][j], str) and not rows[0][j][:1].isdigit() else PP_ALIGN.RIGHT, size - 1)
    for i, r in enumerate(rows, start=1):
        ours = hl and any(str(v) == hl for v in r)
        fill = "FDECEE" if ours else (WHITE if i % 2 else "F8F9FA")
        for j, v in enumerate(r):
            s = str(v)
            num = bool(s) and (s[0].isdigit() or s.startswith("#")) and j > 0 and len(s) < 12
            col = RED if ours else INK
            if mark is not None and j == mark:
                col = "0F7B3F" if s == "led" else RED if s == "missed" else INK
            put(tb.cell(i, j), s, col, bool(ours) or (mark is not None and j == mark), fill, PP_ALIGN.RIGHT if num else PP_ALIGN.LEFT)
    return gt


# ---------------- slides ----------------
def s_cover(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    dark(sl)
    box(sl, 0.8, 1.2, 0.95, 0.95, RED, radius=0.18, name="Play badge")
    tri = sl.shapes.add_shape(MSO_SHAPE.ISOSCELES_TRIANGLE, Inches(1.13), Inches(1.43), Inches(0.38), Inches(0.48))
    tri.rotation = 90
    tri.fill.solid()
    tri.fill.fore_color.rgb = rgb(WHITE)
    tri.line.fill.background()
    text(sl, 0.8, 2.6, 11.5, 1.2, sp["title"], size=48, color=WHITE, bold=True, name="Title")
    text(sl, 0.8, 3.75, 11.5, 0.6, sp["subtitle"], size=22, color="C9CED6")
    text(sl, 0.8, 4.6, 11.5, 0.5, sp["period"], size=18, color="F87171", bold=True)
    text(sl, 0.8, 6.6, 11.5, 0.4, sp["meta"], size=12, color=MUTED)
    return sl


def s_section(prs, sp, idx):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    dark(sl)
    badge(sl, 0.8, 2.55, 0.8, f"{idx:02d}", size=20)
    text(sl, 0.8, 3.55, 11.5, 1.0, sp["title"], size=40, color=WHITE, bold=True, name="Title")
    text(sl, 0.8, 4.55, 11.5, 0.6, sp.get("subtitle", ""), size=18, color="C9CED6")
    return sl


def s_summary(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    kpi_cards(sl, sp["kpis"], 0.6, 1.75, 12.13, 1.45)
    y = 3.55
    text(sl, 0.6, y, 8, 0.3, ("WHAT THE MONTH SAYS" + ("  ·  WORDED BY THE LOCAL AI MODEL" if sp.get("by_ai") else "")), size=11, color=RED, bold=True)
    y += 0.45
    for i, t in enumerate(sp["takeaways"]):
        badge(sl, 0.6, y + 0.02, 0.34, str(i + 1), size=12)
        text(sl, 1.1, y, 11.6, 0.6, t, size=15)
        y += 0.68
    return sl


def s_chart(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    top = 2.05
    if sp.get("kpis"):
        kpi_cards(sl, sp["kpis"], 0.6, top, 8.1, 1.15)
        top += 1.35
    if sp.get("table"):
        chart(sl, sp["chart"], 0.6, top, 6.2, 6.85 - top)
        rows = len(sp["table"]["rows"]) + 1
        table(sl, sp["table"], 7.05, top, 5.68, row_h=0.28, size=10)
        ty = top + rows * 0.28 + 0.25
        if sp.get("takeaways") and 6.85 - ty > 0.8:
            for i, t in enumerate(sp["takeaways"][:2]):
                badge(sl, 7.05, ty + 0.02, 0.28, str(i + 1), size=10)
                text(sl, 7.45, ty, 5.28, 0.5, t, size=12)
                ty += 0.55
    else:
        chart(sl, sp["chart"], 0.6, top, 8.1, 6.85 - top)
        if sp.get("takeaways"):
            takeaways(sl, sp["takeaways"], 8.95, 2.05, 3.78, 4.8)
    return sl


def s_table(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    table(sl, sp["table"], 0.6, 2.05, 12.13, row_h=0.4, size=11)
    return sl


def s_matrix(prs, sp):
    """The views-by-format table: grouped headers, our rank on top, our row in red, each column's leader in green."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    cols, rows, groups = sp["cols"], sp["rows"], sp["groups"]
    n_r, n_c = len(rows) + 3, len(cols) + 1
    x, y, w = 0.6, 1.95, 12.13
    rh = min(0.28, 3.4 / n_r)
    gt = sl.shapes.add_table(n_r, n_c, Inches(x), Inches(y), Inches(w), Inches(rh * n_r + 0.25))
    gt.name = "Views by format table"
    tb = gt.table
    tb.columns[0].width = Inches(1.75)
    for j in range(1, n_c):
        tb.columns[j].width = Emu(int((Inches(w) - Inches(1.75)) / (n_c - 1)))
    for i in range(n_r):
        tb.rows[i].height = Inches(rh + (0.16 if i == 1 else 0))

    def put(cell, val, color=INK, bold=False, fill=WHITE, size=10, align=PP_ALIGN.CENTER):
        cell.fill.solid(); cell.fill.fore_color.rgb = rgb(fill)
        cell.margin_left = cell.margin_right = Inches(0.03); cell.margin_top = cell.margin_bottom = Inches(0.01)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame; tf.word_wrap = True
        p = tf.paragraphs[0]; p.alignment = align
        _run(p, val, size, color, bold)
    hdr = tb.cell(0, 0); hdr.merge(tb.cell(1, 0))
    put(hdr, "Channels", WHITE, True, groups[0][2], 11)
    c0 = 1
    for name, span, dark_, light in groups:
        g = tb.cell(0, c0)
        if span > 1:
            g.merge(tb.cell(0, c0 + span - 1))
        put(g, name, WHITE, True, dark_, 11)
        for j in range(c0, c0 + span):
            put(tb.cell(1, j), cols[j - 1], WHITE, True, light, 9)
        c0 += span
    rank_fill = "9C4A1A"
    put(tb.cell(2, 0), f"{sp['us']} Rank", WHITE, True, rank_fill, 10, PP_ALIGN.LEFT)
    for j, v in enumerate(sp["rank_row"], start=1):
        put(tb.cell(2, j), v, WHITE, True, rank_fill, 10)
    for i, r in enumerate(rows, start=3):
        ours = r[0] == sp["us"]
        put(tb.cell(i, 0), r[0], WHITE if ours else INK, ours, RED if ours else WHITE, 10, PP_ALIGN.LEFT)
        for j, v in enumerate(r[1:], start=1):
            best = sp["best"][j - 1] == r[0]
            na = v == "n/a"
            put(tb.cell(i, j), v, WHITE if best else (MUTED if na else INK), best, "548235" if best else ("EEEEEE" if na else ("F7F7F7" if i % 2 else WHITE)), 10)
    ty = y + rh * n_r + 0.16 + 0.18
    for k, t in enumerate(sp.get("takeaways", [])[:3]):
        badge(sl, 0.6, ty + 0.01, 0.26, str(k + 1), size=10)
        text(sl, 0.98, ty, 11.7, 0.3, t, size=12)
        ty += 0.3
    if sp.get("footnote"):
        text(sl, 0.6, ty + 0.06, 12.1, 0.35, sp["footnote"], size=8.5, color=GREY)
    return sl


def s_swot(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    Q = [("S", "Strengths", "0F7B3F", "EAF6EF"), ("W", "Weaknesses", "C2410C", "FDF0E7"), ("O", "Opportunities", "3E6FA8", "EBF1F8"), ("T", "Threats", RED, "FDECEE")]
    cw, chh = 5.95, 2.4
    for i, (q, name, col, tint) in enumerate(Q):
        x, y = 0.6 + (i % 2) * (cw + 0.23), 1.75 + (i // 2) * (chh + 0.2)
        box(sl, x, y, cw, chh, tint, name=f"{name} card")
        badge(sl, x + 0.22, y + 0.2, 0.42, q, fill=col, size=14)
        text(sl, x + 0.8, y + 0.25, cw - 1, 0.35, name, size=15, color=col, bold=True)
        items = sp["swot"].get(q) or ["–"]
        text(sl, x + 0.3, y + 0.75, cw - 0.55, chh - 0.85, [(t, {"size": 11.5}) for t in items[:4]], size=11.5, space=5)
    return sl


def s_steps(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    y = 1.85
    for i, t in enumerate(sp["steps"]):
        badge(sl, 0.6, y, 0.5, str(i + 1), fill=INK, size=16)
        box(sl, 1.3, y - 0.05, 6.9, 0.62, PANEL, name=f"Step {i + 1}")
        text(sl, 1.5, y, 6.6, 0.55, t, size=13, anchor=MSO_ANCHOR.MIDDLE)
        y += 0.95
    if sp.get("stop"):
        box(sl, 8.6, 1.8, 4.13, 4.95, "FDF0E7", name="Stop panel")
        text(sl, 8.85, 2.0, 3.7, 0.3, "STOP OR MOVE", size=11, color="C2410C", bold=True)
        text(sl, 8.85, 2.45, 3.7, 4.2, [(t, {"size": 12}) for t in sp["stop"]], size=12, space=10)
    return sl


def s_notes(prs, sp):
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    header(sl, sp)
    y = 1.9
    for i, t in enumerate(sp["points"]):
        badge(sl, 0.6, y + 0.02, 0.34, str(i + 1), fill=GREY, size=12)
        text(sl, 1.1, y, 11.6, 0.7, t, size=15)
        y += 0.85
    return sl


def render(spec) -> bytes:
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(W), Inches(H)
    prs.core_properties.title = "YouTube Performance Review"
    prs.core_properties.subject = spec.get("period", "")
    sec = 0
    for n, sp in enumerate(spec["slides"], start=1):
        t = sp["type"]
        if t == "cover":
            sl = s_cover(prs, sp)
        elif t == "section":
            sec += 1
            sl = s_section(prs, sp, sec)
        else:
            sl = {"summary": s_summary, "chart": s_chart, "table": s_table, "swot": s_swot, "steps": s_steps, "notes": s_notes, "matrix": s_matrix}[t](prs, sp)
            footer(sl, sp.get("source"), n)
        notes = sp.get("takeaways") or sp.get("points") or []
        if notes:
            sl.notes_slide.notes_text_frame.text = "\n".join(notes)
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()
