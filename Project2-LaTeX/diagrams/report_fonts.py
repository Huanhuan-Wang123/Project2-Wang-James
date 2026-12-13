"""Use the same Latin Modern Sans faces as the pdfLaTeX overview."""
from subprocess import check_output

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen.canvas import Canvas


def load_face(stem):
    files = [check_output(["kpsewhich", f"{stem}.{ext}"], text=True).strip()
             for ext in ("afm", "pfb")]
    face = pdfmetrics.EmbeddedType1Face(*files)
    # ReportLab parses fractional AFM heights as strings.
    face.ascent = float(face.ascent)
    face.descent = float(face.descent)
    pdfmetrics.registerTypeFace(face)
    pdfmetrics.registerFont(pdfmetrics.Font(face.name, face.name, "WinAnsiEncoding"))
    return face.name


REGULAR = load_face("lmss10")
BOLD = load_face("lmssbx10")
pdfmetrics.registerFontFamily(REGULAR, normal=REGULAR, bold=BOLD)


def report_canvas(*args, **kwargs):
    kwargs["initialFontName"] = REGULAR
    return Canvas(*args, **kwargs)
