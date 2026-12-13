"""Generate a readable relational schema PDF for the current website database.

Run with:
    python project2_relational_schema.py project2_relational_schema.pdf

Rows marked [app] describe checks performed by the website transaction routes;
the remaining keys and checks come from schema.sql or sql/auth-schema.sql.
"""

from pathlib import Path
import argparse
import re
from xml.sax.saxutils import escape

from report_fonts import BOLD, REGULAR, report_canvas
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether


SCHEMA = [
    ("auth_accounts", "account_id", [
        ("account_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"),
        ("username", "VARCHAR(64) ASCII", "NO", "UQ", "ascii_general_ci"),
        ("password_hash", "VARCHAR(255) ASCII", "NO", "", ""),
        ("role", "VARCHAR(12)", "NO", "", "CHECK anna/client role"),
        ("client_id", "INT UNSIGNED", "YES", "FK, UQ", "clients.client_id; NULL for Anna"),
        ("created_at", "DATETIME", "NO", "", "CURRENT_TIMESTAMP"),
    ], "CHECK role='anna' with NULL client_id, or role='client' with client_id.") ,
    ("auth_sessions", "token_hash", [
        ("token_hash", "CHAR(64) ASCII", "NO", "PK", "ascii_bin"),
        ("account_id", "INT UNSIGNED", "NO", "FK", "auth_accounts.account_id; ON DELETE CASCADE"),
        ("csrf_token", "CHAR(64) ASCII", "NO", "", "ascii_bin"),
        ("created_at", "DATETIME", "NO", "", "CURRENT_TIMESTAMP"),
        ("expires_at", "DATETIME", "NO", "INDEX", ""),
    ], ""),
    ("clients", "client_id", [
        ("client_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"),
        ("first_name", "VARCHAR(80)", "NO", "", ""), ("last_name", "VARCHAR(80)", "NO", "", ""),
        ("address", "VARCHAR(255)", "NO", "", ""), ("phone_number", "VARCHAR(32)", "NO", "", ""),
        ("email", "VARCHAR(254)", "NO", "", ""), ("payment_method_ref", "VARCHAR(180)", "NO", "", "opaque demo reference"),
    ], ""),
    ("products", "product_id", [
        ("product_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"),
        ("product_name", "VARCHAR(160)", "NO", "", ""), ("flooring_type", "VARCHAR(70)", "NO", "", ""),
        ("manufacturer", "VARCHAR(110)", "NO", "", ""), ("material", "VARCHAR(110)", "NO", "", ""),
        ("color", "VARCHAR(80)", "NO", "", ""), ("unit_price", "DECIMAL(12,4)", "NO", "", "CHECK >= 0"),
        ("pricing_unit", "VARCHAR(30)", "NO", "", ""), ("product_dimensions", "VARCHAR(100)", "YES", "", ""),
        ("coverage_sqft_per_box", "DECIMAL(12,3)", "YES", "", "CHECK > 0 when supplied"),
        ("description", "TEXT", "YES", "", ""),
    ], ""),
    ("project_requests", "request_id", [
        ("request_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"),
        ("client_id", "INT UNSIGNED", "NO", "FK", "clients.client_id"),
        ("service_address", "VARCHAR(255)", "NO", "", ""),
        ("preferred_start_date", "DATE", "NO", "", ""), ("preferred_end_date", "DATE", "YES", "", "CHECK >= start"),
        ("proposed_budget", "DECIMAL(12,2)", "NO", "", "CHECK >= 0"), ("notes", "TEXT", "YES", "", ""),
    ], "[app] request creation requires at least one room; area total is derived."),
    ("request_rooms", "room_id", [
        ("room_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("request_id", "INT UNSIGNED", "NO", "FK", "project_requests.request_id"),
        ("product_id", "INT UNSIGNED", "NO", "FK", "products.product_id"), ("room_name", "VARCHAR(100)", "NO", "", ""),
        ("length_ft", "DECIMAL(10,3)", "YES", "", "dimensions optional"), ("width_ft", "DECIMAL(10,3)", "YES", "", "dimensions optional"),
        ("area_sqft", "DECIMAL(12,3)", "NO", "", "CHECK > 0; equals dimensions when supplied"),
        ("current_floor_type", "VARCHAR(80)", "YES", "", ""), ("removal_required", "BOOLEAN", "NO", "", "CHECK 0/1"),
        ("installation_preference", "VARCHAR(100)", "YES", "", ""),
    ], "UNIQUE (request_id, room_id); [app] at least one room per request."),
    ("project_photos", "photo_id", [
        ("photo_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("request_id", "INT UNSIGNED", "NO", "FK", "project_requests.request_id"),
        ("file_path", "VARCHAR(500)", "NO", "", ""), ("photo_slot", "TINYINT UNSIGNED", "NO", "", "CHECK 1..5"),
    ], "UNIQUE (request_id, photo_slot); [app] upload flow limits a request to five slots."),
    ("quotes", "quote_id", [
        ("quote_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("request_id", "INT UNSIGNED", "NO", "FK", "project_requests.request_id"),
        ("quote_at", "DATETIME", "NO", "", ""), ("estimated_material_cost", "DECIMAL(12,2)", "NO", "", "CHECK >= 0"),
        ("estimated_labor_cost", "DECIMAL(12,2)", "NO", "", "CHECK >= 0"), ("other_charges_or_discount", "DECIMAL(12,2)", "NO", "", "default 0"),
        ("total_quoted_price", "DECIMAL(12,2)", "NO", "", "equals cost + adjustment"),
        ("proposed_start_date", "DATETIME", "NO", "", ""), ("proposed_end_date", "DATETIME", "YES", "", "CHECK >= start"),
        ("note", "TEXT", "YES", "", ""), ("accepted_at", "DATETIME", "YES", "", "CHECK >= quote_at"),
        ("accepted_request_id", "INT UNSIGNED GENERATED", "YES", "UQ", "request_id when accepted_at IS NOT NULL; otherwise NULL"),
    ], "UNIQUE (request_id, quote_id); UNIQUE accepted_request_id gives at most one accepted quote/request."),
    ("quote_items", "quote_item_id", [
        ("quote_item_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("quote_id", "INT UNSIGNED", "NO", "FK", "quotes.quote_id"),
        ("product_id", "INT UNSIGNED", "YES", "FK", "products.product_id; required for material by CHECK"), ("room_id", "INT UNSIGNED", "YES", "FK", "request_rooms.room_id; [app] required for material"),
        ("item_type", "VARCHAR(24)", "NO", "", "enum CHECK"), ("quantity", "DECIMAL(12,3)", "YES", "", "CHECK > 0 when supplied"),
        ("quantity_unit", "VARCHAR(30)", "YES", "", ""), ("unit_price", "DECIMAL(12,4)", "YES", "", "CHECK >= 0 when supplied"),
        ("line_amount", "DECIMAL(12,2)", "NO", "", "discount <= 0, otherwise >= 0"), ("waste_percent", "DECIMAL(5,2)", "YES", "", "material only, 0..100"),
    ], "[app] every request room must have a material line before quote save/accept; room must belong to request."),
    ("negotiation_events", "event_id", [
        ("event_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("request_id", "INT UNSIGNED", "NO", "FK", "project_requests.request_id"),
        ("quote_id", "INT UNSIGNED", "YES", "FK composite", "quotes(request_id, quote_id)"), ("event_type", "VARCHAR(25)", "NO", "", "enum CHECK"),
        ("actor_role", "VARCHAR(12)", "NO", "", "anna/client CHECK"), ("created_date", "DATETIME", "NO", "", ""),
        ("message", "TEXT", "YES", "", "request rejection requires text"),
    ], "Composite FK prevents an event from referencing a quote from another request."),
    ("installation_orders", "order_id", [
        ("order_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("request_id", "INT UNSIGNED", "NO", "UQ", ""),
        ("accepted_quote_id", "INT UNSIGNED", "NO", "UQ, FK composite", "quotes(request_id, quote_id)"), ("create_date", "DATETIME", "NO", "", ""),
        ("service_address", "VARCHAR(255)", "NO", "", ""), ("agreed_price", "DECIMAL(12,2)", "NO", "", "CHECK >= 0"),
        ("scheduled_start_at", "DATETIME", "NO", "", ""), ("scheduled_end_at", "DATETIME", "YES", "", "CHECK >= start"),
        ("status", "VARCHAR(18)", "NO", "", "scheduled/in_progress/completed/canceled"),
        ("actual_installation_date", "DATE", "YES", "", ""), ("completed_date", "DATETIME", "YES", "", "required when completed"),
        ("completion_note", "TEXT", "YES", "", ""),
    ], "UNIQUE request_id, accepted_quote_id, and (request_id, order_id); [app] acceptance creates one order."),
    ("order_items", "order_item_id", [
        ("order_item_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("order_id", "INT UNSIGNED", "NO", "FK composite", "installation_orders(request_id, order_id)"),
        ("request_id", "INT UNSIGNED", "NO", "FK composite", "installation_orders + request_rooms"), ("room_id", "INT UNSIGNED", "NO", "FK composite", "request_rooms(request_id, room_id)"),
        ("product_id", "INT UNSIGNED", "NO", "FK", "products.product_id"), ("estimated_quantity", "DECIMAL(12,3)", "NO", "", "CHECK > 0"),
        ("actual_quantity_used", "DECIMAL(12,3)", "YES", "", "CHECK >= 0"), ("quantity_unit", "VARCHAR(30)", "NO", "", ""),
        ("installed_area_sqft", "DECIMAL(12,3)", "YES", "", "CHECK >= 0"), ("agreed_unit_price", "DECIMAL(12,4)", "NO", "", "CHECK >= 0"),
    ], "Composite FKs keep order, request, and room in the same request; [app] progress requires exact item set."),
    ("bills", "bill_id", [
        ("bill_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("order_id", "INT UNSIGNED", "NO", "UQ, FK", "installation_orders.order_id"),
        ("issued_at", "DATETIME", "NO", "", ""), ("status", "VARCHAR(12)", "NO", "", "unpaid/disputed/paid CHECK"),
    ], "[app] a bill is issued only for a completed order; at most one bill per order."),
    ("bill_versions", "bill_version_id", [
        ("bill_version_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("bill_id", "INT UNSIGNED", "NO", "FK", "bills.bill_id"),
        ("version_number", "INT UNSIGNED", "NO", "", "CHECK >= 1"), ("created_at", "DATETIME", "NO", "", ""),
        ("total_amount", "DECIMAL(12,2)", "NO", "", "CHECK >= 0"),
    ], "UNIQUE (bill_id, version_number) and (bill_id, bill_version_id); [app] initial bill version is created with a bill and revisions preserve previous versions."),
    ("bill_items", "bill_item_id", [
        ("bill_item_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("bill_version_id", "INT UNSIGNED", "NO", "FK", "bill_versions.bill_version_id"),
        ("item_type", "VARCHAR(24)", "NO", "", "enum CHECK"), ("description", "TEXT", "YES", "", ""),
        ("line_amount", "DECIMAL(12,2)", "NO", "", "discount/credit <= 0; others >= 0"),
    ], "[app] the initial bill and every revision create bill items; previous version items are retained."),
    ("bill_events", "bill_event_id", [
        ("bill_event_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("bill_version_id", "INT UNSIGNED", "NO", "FK", "bill_versions.bill_version_id"),
        ("event_type", "VARCHAR(12)", "NO", "", "dispute/reply/revision CHECK"), ("actor_role", "VARCHAR(12)", "NO", "", "anna/client CHECK"),
        ("created_at", "DATETIME", "NO", "", ""), ("message", "TEXT", "NO", "", "trimmed text required"),
    ], ""),
    ("payments", "payment_id", [
        ("payment_id", "INT UNSIGNED", "NO", "PK", "AUTO_INCREMENT"), ("bill_id", "INT UNSIGNED", "NO", "UQ, FK composite", "bill_versions.bill_id"),
        ("bill_version_id", "INT UNSIGNED", "NO", "FK composite", "bill_versions.bill_version_id"), ("paid_at", "DATETIME", "NO", "", ""),
        ("amount_paid", "DECIMAL(12,2)", "NO", "", "CHECK >= 0"),
    ], "UNIQUE bill_id gives at most one successful payment across all versions; [app] full current amount required."),
]


def schema_definitions():
    """Read versioned DDL so every key and check is included in the PDFs."""
    root = Path(__file__).resolve().parents[2]
    text = '\n'.join((root / name).read_text(encoding='utf-8') for name in ('schema.sql', 'sql/auth-schema.sql'))
    return dict(re.findall(r'CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\((.*?)\) ENGINE=', text, re.S))


def paragraph(text, style):
    return Paragraph(escape(text), style)


def page_header(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(colors.HexColor("#0B7285"))
    canvas.setFont(BOLD, 10)
    canvas.drawString(36, 560, "PROJECT 2 / CURRENT WEBSITE RELATIONAL SCHEMA")
    canvas.drawRightString(972, 560, f"Page {doc.page}")
    canvas.restoreState()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", nargs="?", type=Path, default=Path("project2_relational_schema.pdf"))
    args = parser.parse_args()
    styles = getSampleStyleSheet()
    styles["BodyText"].fontName = REGULAR
    title = ParagraphStyle("title", parent=styles["Title"], fontName=BOLD, fontSize=21, leading=25, textColor=colors.HexColor("#17324D"), alignment=TA_LEFT, spaceAfter=8)
    intro = ParagraphStyle("intro", parent=styles["BodyText"], fontSize=9, leading=12, textColor=colors.HexColor("#53677A"), spaceAfter=8)
    table_title = ParagraphStyle("table_title", parent=styles["Heading2"], fontName=BOLD, fontSize=12, leading=14, textColor=colors.HexColor("#0B7285"), spaceBefore=4, spaceAfter=4)
    cell = ParagraphStyle("cell", parent=styles["BodyText"], fontSize=7.2, leading=8.5, textColor=colors.HexColor("#17324D"))
    small = ParagraphStyle("small", parent=cell, fontSize=7, leading=8)
    definitions = schema_definitions()
    story = [Paragraph("Current website relational schema", title), Paragraph("Source of truth: schema.sql and sql/auth-schema.sql; checked against the isolated MariaDB test installation. PK = primary key, FK = foreign key, UQ = unique key. [app] marks rules enforced by the website workflow. Exact SQL keys and checks appear beneath each table.", intro)]
    groups = [("Authentication and core entities", SCHEMA[:7]), ("Quotes, negotiation and installation", SCHEMA[7:12]), ("Billing, revisions and settlement", SCHEMA[12:])]
    for gi, (group, tables) in enumerate(groups):
        story.append(Paragraph(group, table_title))
        for name, pk, rows, constraints in tables:
            section = [Paragraph(name, table_title)]
            data = [[paragraph("Column", cell), paragraph("Type", cell), paragraph("Null", cell), paragraph("Key", cell), paragraph("Constraint / reference", cell)]]
            data.extend([[paragraph(r[0], cell), paragraph(r[1], cell), paragraph(r[2], cell), paragraph(r[3], cell), paragraph(r[4] or "", small)] for r in rows])
            table = Table(data, colWidths=[1.65*inch, 1.55*inch, .45*inch, 1.15*inch, 5.35*inch], repeatRows=1)
            table.setStyle(TableStyle([
                ("FONTNAME", (0,0), (-1,-1), REGULAR),
                ("BACKGROUND", (0,0), (-1,0), colors.HexColor("#D9EEF0")), ("TEXTCOLOR", (0,0), (-1,0), colors.HexColor("#17324D")),
                ("GRID", (0,0), (-1,-1), .35, colors.HexColor("#9FB2BF")), ("VALIGN", (0,0), (-1,-1), "TOP"),
                ("LEFTPADDING", (0,0), (-1,-1), 5), ("RIGHTPADDING", (0,0), (-1,-1), 5),
                ("TOPPADDING", (0,0), (-1,-1), 3), ("BOTTOMPADDING", (0,0), (-1,-1), 3),
            ]))
            section.extend([table, Paragraph("<b>Workflow / summary:</b> " + escape(constraints), small)])
            for line in definitions[name].splitlines():
                line = line.strip().rstrip(',')
                if line.startswith(('PRIMARY KEY', 'FOREIGN KEY', 'UNIQUE', 'CHECK', 'KEY ', 'CONSTRAINT')):
                    section.append(paragraph(line, small))
            section.append(Spacer(1, 10))
            story.append(KeepTogether(section))
        if gi < len(groups) - 1:
            story.append(PageBreak())
    doc = SimpleDocTemplate(str(args.output), pagesize=landscape((14*inch, 8.5*inch)), rightMargin=36, leftMargin=36, topMargin=52, bottomMargin=32, title="Project 2 Current Website Relational Schema")
    doc.build(story, onFirstPage=page_header, onLaterPages=page_header, canvasmaker=report_canvas)


if __name__ == "__main__":
    main()
