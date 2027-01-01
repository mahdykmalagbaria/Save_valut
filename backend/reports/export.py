import csv
import unicodedata
from pathlib import Path

from bidi.algorithm import get_display
from django.http import HttpResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from .models import Report

LABELS = {"budget", "goal", "source", "category"}
HEBREW_TITLES = {
    "monthly": "דוח חודשי",
    "annual": "דוח שנתי",
    "income": "דוח הכנסות",
    "expenses": "דוח הוצאות",
    "savings": "דוח חיסכון",
    "budget": "דוח תקציב",
    "goals": "דוח התקדמות ביעדים",
}
HEBREW_COLUMNS = {
    "month": "חודש",
    "income": "הכנסות",
    "expenses": "הוצאות",
    "savings": "חיסכון נטו",
    "balance": "יתרת חיסכון",
    "source": "מקור",
    "category": "קטגוריה",
    "goal": "יעד",
    "target": "סכום יעד",
    "change": "שינוי",
    "saved": "נחסך",
    "budget": "תקציב",
    "from": "מתאריך",
    "to": "עד תאריך",
    "limit": "מגבלה",
    "spent": "הוצאות",
    "remaining": "יתרה",
}


def clean_label(value):
    return "".join(c for c in value if unicodedata.category(c)[0] != "C")


def csv_value(key, value):
    if key in LABELS:
        value = clean_label(value)
        if value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
    return value


def write_csv(response, data):
    response.write("\ufeff")
    writer = csv.writer(response)
    columns = data["columns"]
    writer.writerow(["currency", *columns])
    for row in data["rows"]:
        writer.writerow([data["currency"], *(csv_value(key, row[key]) for key in columns)])


def report_font():
    for directory in ("/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/TTF"):
        path = Path(directory) / "DejaVuSans.ttf"
        if path.is_file():
            if "DejaVu" not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont("DejaVu", str(path)))
            return "DejaVu"
    return "Helvetica"


def write_pdf(response, data, language="en"):
    width, height = landscape(A4)
    pdf = Canvas(response, pagesize=(width, height))
    font = report_font()
    rtl = language == "he"
    kind = data["kind"]
    label = HEBREW_TITLES[kind] if rtl else f"{Report.Kind(kind).label} report"
    title = f"SaveVault    /    {label}"
    pdf.setTitle(title)
    columns = data["columns"]
    cell_width = (width - 80) / len(columns)

    def draw(index, y, text):
        offset = 40 + cell_width * index
        if rtl:
            pdf.drawRightString(width - offset, y, get_display(text))
        else:
            pdf.drawString(offset, y, get_display(text))

    def header():
        pdf.setFillColor(colors.HexColor("#10283D"))
        pdf.rect(0, height - 87, width, 87, fill=1, stroke=0)
        pdf.setFillColor(colors.white)
        pdf.setFont(font, 18)
        draw(0, height - 40, title)
        pdf.setFont(font, 11)
        draw(0, height - 65, f"{data['start']}   –   {data['end']}     /     {data['currency']}")
        if rtl:
            pdf.drawString(40, height - 65, get_display(f"עמוד {pdf.getPageNumber()}"))
        else:
            pdf.drawRightString(width - 40, height - 65, f"Page {pdf.getPageNumber()}")
        pdf.setFillColor(colors.HexColor("#087854"))
        for index, key in enumerate(columns):
            draw(index, height - 110, HEBREW_COLUMNS[key] if rtl else key.title())
        pdf.setFont(font, 9)
        pdf.setFillColor(colors.HexColor("#10283D"))
        draw(
            0,
            25,
            "רישום אישי בלבד   /   לא הועבר כסף"
            if rtl
            else "Personal records only   /   No funds moved",
        )
        return height - 135

    y = header()
    if not data["rows"]:
        draw(0, y, "לא נמצאו רשומות מתאימות" if rtl else "No matching records")
    for row in data["rows"]:
        lines = []
        for key in columns:
            value = clean_label(row[key])
            chunks = [""]
            for char in value:
                if pdfmetrics.stringWidth(chunks[-1] + char, font, 9) > cell_width - 10:
                    chunks.append("")
                chunks[-1] += char
            lines.append(chunks)
        line_height = max(map(len, lines)) * 14 + 10
        if y - line_height < 35:
            pdf.showPage()
            y = header()
        for index, chunks in enumerate(lines):
            for line, chunk in enumerate(chunks):
                draw(index, y - line * 14, chunk)
        y -= line_height
        pdf.setStrokeColor(colors.HexColor("#DDE4E9"))
        pdf.line(40, y + 15, width - 40, y + 15)
    pdf.save()


def download(data, extension, language="en"):
    response = HttpResponse(
        content_type="application/pdf" if extension == "pdf" else "text/csv; charset=utf-8"
    )
    response["Content-Disposition"] = f'attachment; filename="savevault-{data["kind"]}.{extension}"'
    response["Cache-Control"] = "private, no-store"
    if extension == "pdf":
        write_pdf(response, data, language)
    else:
        write_csv(response, data)
    return response
