"""Generate the current website E-R diagram in course Chen notation.

Rectangles are entities, diamonds are relationships, ellipses are attributes,
underlined attributes are keys, and dashed ellipses are derived. Thick
relationship lines mean minimum cardinality 1; arrows pointing into diamonds
mean maximum cardinality 1. [app] identifies website workflow rules.
"""
from pathlib import Path
import argparse
import math
from reportlab.lib.colors import HexColor, white
from reportlab.pdfgen.canvas import Canvas

W, H = 1300, 900
INK = HexColor("#17324D")
MUTED = HexColor("#53677A")
ACCENT = HexColor("#0B7285")
FILL = HexColor("#EAF4F5")
REL_FILL = HexColor("#FFF7E6")
DERIVED = HexColor("#6B7280")


def header(c, page, title, total=6):
    c.setFillColor(ACCENT); c.setFont("Helvetica-Bold", 11)
    c.drawString(42, H - 35, "PROJECT 2 / CURRENT WEBSITE DATA MODEL")
    c.drawRightString(W - 42, H - 35, f"ER P{page} / {total}")
    c.setFillColor(INK); c.setFont("Helvetica-Bold", 24)
    c.drawString(42, H - 72, title)
    c.setFillColor(MUTED); c.setFont("Helvetica", 9.5)
    c.drawString(42, H - 94, "Chen notation: rectangles=entities, diamonds=relationships, ellipses=attributes; underlined=key; dashed=derived.")
    c.setStrokeColor(ACCENT); c.line(42, H - 108, W - 42, H - 108)


def footer(c, notes):
    c.setStrokeColor(ACCENT); c.line(42, 52, W - 42, 52)
    c.setFillColor(MUTED); c.setFont("Helvetica", 8.5)
    for i, note in enumerate(notes): c.drawString(44, 37 - i * 11, note)
    c.showPage()


def ellipse(c, text, x, y, *, key=False, derived=False, w=112, h=22):
    c.saveState(); c.setStrokeColor(DERIVED if derived else MUTED); c.setLineWidth(1)
    if derived: c.setDash(4, 3)
    c.setFillColor(white); c.ellipse(x - w/2, y - h/2, x + w/2, y + h/2, fill=1, stroke=1); c.restoreState()
    c.setFillColor(INK); c.setFont("Helvetica-Bold" if key else "Helvetica", 7.8)
    c.drawCentredString(x, y + 1, text)
    if key:
        tw = c.stringWidth(text, "Helvetica-Bold", 7.8); c.setStrokeColor(INK); c.setLineWidth(.7); c.line(x-tw/2, y-2.5, x+tw/2, y-2.5)
    return {"x": x, "y": y, "w": w, "h": h}


def entity(c, name, x, y, *, w=150, h=42, ref=False):
    c.saveState(); c.setFillColor(FILL if not ref else HexColor("#F3F6F8")); c.setStrokeColor(MUTED if ref else ACCENT)
    if ref: c.setDash(5, 3)
    c.rect(x-w/2, y-h/2, w, h, fill=1, stroke=1); c.restoreState()
    c.setFillColor(ACCENT if not ref else MUTED); c.setFont("Helvetica-Bold", 12); c.drawCentredString(x, y-4, name)
    return {"x": x, "y": y, "w": w, "h": h}


def diamond(c, name, x, y, *, w=118, h=48):
    pts = [(x,y+h/2), (x+w/2,y), (x,y-h/2), (x-w/2,y)]
    c.setFillColor(REL_FILL); c.setStrokeColor(ACCENT); c.setLineWidth(1.3)
    p = c.beginPath(); p.moveTo(*pts[0])
    for point in pts[1:]: p.lineTo(*point)
    p.close(); c.drawPath(p, fill=1, stroke=1)
    c.setFillColor(INK); c.setFont("Helvetica-Bold", 8.5); c.drawCentredString(x, y-3, name)
    return {"x":x, "y":y, "w":w, "h":h}


def boundary(node, toward):
    dx, dy = toward[0]-node["x"], toward[1]-node["y"]
    if abs(dx) * node["h"] > abs(dy) * node["w"]:
        sx = node["x"] + (node["w"]/2 if dx > 0 else -node["w"]/2); sy = node["y"] + dy*(node["w"]/2)/abs(dx)
    else:
        sy = node["y"] + (node["h"]/2 if dy > 0 else -node["h"]/2); sx = node["x"] + dx*(node["h"]/2)/abs(dy)
    return sx, sy


def arrow(c, start, end):
    angle = math.atan2(end[1]-start[1], end[0]-start[0]); size = 7
    left = (end[0]-size*math.cos(angle-.45), end[1]-size*math.sin(angle-.45)); right = (end[0]-size*math.cos(angle+.45), end[1]-size*math.sin(angle+.45))
    p = c.beginPath(); p.moveTo(*end); p.lineTo(*left); p.lineTo(*right); p.close(); c.setFillColor(MUTED); c.drawPath(p, fill=1, stroke=0)


def relationship(c, a, r, b, a_card, b_card, label, *, a_min=False, b_min=False, a_max_one=False, b_max_one=False, note=None):
    ap, bp = boundary(a, (r["x"],r["y"])), boundary(b, (r["x"],r["y"]))
    ra, rb = boundary(r, ap), boundary(r, bp)
    def segment(start, end, thick, head):
        c.setStrokeColor(MUTED); c.setLineWidth(3 if thick else 1.2); c.line(*start, *end)
        if head: arrow(c, start, end)
    segment(ap, ra, a_min, a_max_one); segment(bp, rb, b_min, b_max_one)
    c.setFillColor(INK); c.setFont("Helvetica-Bold", 8)
    c.drawString(ap[0] + (6 if ap[0] <= ra[0] else -28), ap[1]+5, a_card)
    c.drawString(bp[0] + (6 if bp[0] <= rb[0] else -28), bp[1]+5, b_card)
    c.setFont("Helvetica", 8); ly = r["y"] - r["h"]/2 - 13; c.drawCentredString(r["x"], ly, label)
    if note:
        c.setFillColor(MUTED); c.setFont("Helvetica-Oblique", 7.5); c.drawCentredString(r["x"], ly-10, note)


def attr_cluster(c, ent, attrs, *, side="left", derived=None):
    derived = set(derived or []); x = ent["x"] - (ent["w"]/2 + 85) if side == "left" else ent["x"] + (ent["w"]/2 + 85); step = 28; start = ent["y"] + (len(attrs)-1)*step/2
    for i, name in enumerate(attrs):
        y = start - i*step; at = ellipse(c, name, x, y, key=name.startswith("PK "), derived=name in derived)
        ex = ent["x"] - ent["w"]/2 if side == "left" else ent["x"] + ent["w"]/2
        c.setStrokeColor(DERIVED if name in derived else MUTED); c.setLineWidth(.8); c.line(at["x"] + (at["w"]/2 if side == "left" else -at["w"]/2), at["y"], ex, ent["y"])


def page_one(c):
    header(c, 1, "Authentication and client accounts")
    accounts, sessions, clients = entity(c,"auth_accounts",650,545), entity(c,"auth_sessions",650,265), entity(c,"clients",300,405)
    relationship(c, accounts, diamond(c,"owns sessions",650,405), sessions, "1","0..*","account creates sessions", a_max_one=True)
    relationship(c, clients, diamond(c,"client account",475,545), accounts, "0..1","0..1","optional client login", note="Anna has no client_id", b_max_one=True)
    attr_cluster(c, accounts,["PK account_id","username","password_hash","role","client_id NULL","created_at"],side="right")
    attr_cluster(c, sessions,["PK token_hash","account_id","csrf_token","created_at","expires_at"],side="right")
    attr_cluster(c, clients,["PK client_id","first_name","last_name","address","phone_number","email","payment_method_ref"],side="left")
    footer(c,["Database: auth_sessions.account_id is an FK with ON DELETE CASCADE; username and client_id are unique where defined.","The account/client pairing is optional for staff and one-to-one for client accounts by the role check plus unique client_id."])


def page_two(c):
    header(c, 2, "Requests, rooms, photos and products")
    req, rooms, photos, products = entity(c,"project_requests",650,565), entity(c,"request_rooms",300,300), entity(c,"project_photos",1000,300), entity(c,"products",650,250)
    relationship(c,req,diamond(c,"contains",475,430),rooms,"1","1..*","request contains rooms",a_max_one=True,b_min=True,note="1 room minimum [app]")
    relationship(c,req,diamond(c,"has photos",825,430),photos,"1","0..5","request has photos",a_max_one=True,note="slot 1..5 + upload flow")
    relationship(c,rooms,diamond(c,"selected product",475,220),products,"1","0..*","room selects product",a_max_one=True)
    attr_cluster(c,req,["PK request_id","client_id","service_address","preferred_start_date","preferred_end_date NULL","proposed_budget","notes NULL"],side="left")
    attr_cluster(c,rooms,["PK room_id","request_id","product_id","room_name","length_ft / width_ft","area_sqft","current_floor_type","removal_required","installation_preference"],side="left")
    attr_cluster(c,photos,["PK photo_id","request_id","file_path","photo_slot 1..5"],side="right")
    attr_cluster(c,products,["PK product_id","product_name","flooring_type","manufacturer","material","color","unit_price","pricing_unit","dimensions","coverage_sqft_per_box","description"],side="right")
    footer(c,["The database requires each room to reference one request and one product; the website requires at least one room when submitting a request.","Photo count is limited by photo_slot CHECK 1..5 and UNIQUE(request_id, photo_slot); total_requested_area_sqft is derived from request_rooms."])


def page_three(c):
    header(c, 3, "Quotes, room-specific quote items and negotiation")
    req, rooms = entity(c,"project_requests",240,560,ref=True), entity(c,"request_rooms",240,260,ref=True)
    quotes, items, events = entity(c,"quotes",650,560), entity(c,"quote_items",650,260), entity(c,"negotiation_events",1100,410)
    relationship(c,req,diamond(c,"receives",440,560),quotes,"1","0..*","request receives quotes",a_max_one=True)
    relationship(c,quotes,diamond(c,"contains",650,410),items,"1","0..*","quote contains items",a_max_one=True)
    relationship(c,rooms,diamond(c,"for room",400,260),items,"0..1","0..*","item may target room",note="material room checked [app]",b_max_one=True)
    relationship(c,quotes,diamond(c,"has events",950,560),events,"0..1","0..*","quote may be referenced",note="composite FK includes request_id",a_max_one=True)
    attr_cluster(c,req,["PK request_id"],side="left"); attr_cluster(c,rooms,["PK room_id","request_id"],side="left")
    attr_cluster(c,quotes,["PK quote_id","request_id","quote_at","material_cost","labor_cost","other_charges_or_discount","total_quoted_price","proposed_start/end","accepted_at NULL","accepted_request_id UQ"],side="right")
    attr_cluster(c,items,["PK quote_item_id","quote_id","product_id NULL","room_id NULL","item_type","quantity / unit / price","line_amount","waste_percent NULL"],side="left")
    attr_cluster(c,events,["PK event_id","request_id","quote_id NULL","event_type","actor_role","created_date","message NULL"],side="right")
    footer(c,["quote_items.product_id and room_id are nullable in SQL; material items require both through CHECK constraints and the quote route.","quotes.accepted_request_id UNIQUE permits at most one accepted quote per request; negotiation history and rejection reasons are retained."])


def page_four(c):
    header(c, 4, "Accepted quotes, installation orders and actual usage")
    quotes, req = entity(c,"quotes",240,565,ref=True), entity(c,"project_requests",240,255,ref=True)
    orders, items = entity(c,"installation_orders",650,565), entity(c,"order_items",650,255)
    rooms, products = entity(c,"request_rooms",1050,255,ref=True), entity(c,"products",1100,565,ref=True)
    relationship(c,quotes,diamond(c,"accepted",440,565),orders,"0..1","1","accepted quote creates order",b_max_one=True,note="app acceptance")
    relationship(c,req,diamond(c,"has order",440,255),orders,"0..1","1","request has order",b_max_one=True,note="UNIQUE request_id")
    relationship(c,orders,diamond(c,"contains",650,410),items,"1","0..*","order contains usage lines",a_max_one=True,note="created from quote [app]")
    relationship(c,rooms,diamond(c,"installed in",850,255),items,"0..*","1","usage line is for room",b_max_one=True,note="composite FK preserves request")
    relationship(c,products,diamond(c,"uses",950,565),items,"0..*","1","usage line uses product",b_max_one=True)
    for ent, attrs, side in [(quotes,["PK quote_id","request_id","accepted_at"],"left"),(req,["PK request_id"],"left"),(orders,["PK order_id","request_id UQ","accepted_quote_id UQ","create_date","service_address","agreed_price","scheduled dates","status","actual_installation_date","completed_date","completion_note"],"right"),(items,["PK order_item_id","order_id","room_id","product_id","estimated_quantity","actual_quantity_used","quantity_unit","installed_area_sqft","agreed_unit_price"],"left"),(rooms,["PK room_id","request_id"],"right"),(products,["PK product_id"],"right")]: attr_cluster(c,ent,attrs,side=side)
    footer(c,["The composite order FK keeps request_id and accepted_quote_id consistent; request_id and accepted_quote_id are each UNIQUE.","The website alone restricts state transitions and creates order items from accepted material lines; SQL still enforces the listed FKs and checks."])


def page_five(c):
    header(c, 5, "Bills, revisions, bill items, events and payments")
    orders, bills = entity(c,"installation_orders",240,565,ref=True), entity(c,"bills",650,565)
    versions, items = entity(c,"bill_versions",650,280), entity(c,"bill_items",1050,280)
    events, payments = entity(c,"bill_events",1100,565), entity(c,"payments",1000,150)
    relationship(c,orders,diamond(c,"billed by",440,565),bills,"0..1","1","completed order has bill",b_max_one=True,note="completion gate [app]")
    relationship(c,bills,diamond(c,"has versions",650,425),versions,"1","1..*","bill has versions",a_max_one=True,note="initial + revisions [app]")
    relationship(c,versions,diamond(c,"contains",850,280),items,"1","1..*","version contains items",a_max_one=True,note="created with version [app]")
    relationship(c,versions,diamond(c,"has history",900,565),events,"1","0..*","version has discussion/history",a_max_one=True)
    relationship(c,versions,diamond(c,"paid by",850,150),payments,"0..1","1","payment names paid version",b_max_one=True,note="one payment per bill")
    attr_cluster(c,orders,["PK order_id","status","completed_date"],side="left"); attr_cluster(c,bills,["PK bill_id","order_id UQ","issued_at","status"],side="right")
    attr_cluster(c,versions,["PK bill_version_id","bill_id","version_number","created_at","total_amount","(bill_id, version_number) UQ"],side="left")
    attr_cluster(c,items,["PK bill_item_id","bill_version_id","item_type","description","line_amount"],side="right")
    attr_cluster(c,events,["PK bill_event_id","bill_version_id","event_type","actor_role","created_at","message required"],side="right")
    attr_cluster(c,payments,["PK payment_id","bill_id UQ","bill_version_id","paid_at","amount_paid"],side="right")
    footer(c,["SQL guarantees one bill per order, unique version numbers within a bill, and the payment composite FK belongs to the same bill.","Completion gates, revision copying, dispute resolution, and the paid-bill revision prohibition are application workflow rules; the database does not encode all of them."])


def page_six(c):
    header(c, 6, "Notation and constraint boundary")
    c.setFillColor(INK); c.setFont("Helvetica-Bold",20); c.drawString(100,685,"How to read the preceding pages")
    e=entity(c,"entity",270,540); a=ellipse(c,"PK attribute",270,420,key=True); d=ellipse(c,"derived value",270,300,derived=True); diamond(c,"relationship",780,540)
    c.setStrokeColor(MUTED); c.setLineWidth(1.2); c.line(270,517,270,433); c.line(270,407,270,313)
    c.setFillColor(INK); c.setFont("Helvetica",11); c.drawString(390,536,"rectangle = table/entity"); c.drawString(390,416,"underlined ellipse = primary key"); c.drawString(390,296,"dashed ellipse = derived, not stored")
    c.setLineWidth(3); c.line(700,420,860,420); c.setLineWidth(1.2); c.line(700,340,860,340); arrow(c,(700,340),(860,340))
    c.setFont("Helvetica",10); c.drawString(885,416,"thick line = minimum 1"); c.drawString(885,336,"arrow into diamond = maximum 1")
    c.setFont("Helvetica-Bold",13); c.drawString(100,205,"Constraint boundary used in this diagram")
    c.setFont("Helvetica",10)
    for i,line in enumerate(["Database constraints: primary keys, foreign keys, UNIQUE, NOT NULL, CHECK, and enum-like checks from the SQL files.","Application rules: minimum one request room, material coverage of every room in a quote, valid installation state transitions,","bill issuance only after completion, revision copying, dispute resolution, and payment behavior. These are labeled [app] where relevant.","Uncertainty: the course PDF's Chen legend does not define special authentication notation, so authentication uses ordinary entities and relationships."]): c.drawString(100,175-i*18,line)
    footer(c,["This page is a legend and boundary note; it is included so the diagram can be read without relying on the relational schema PDF."])


def main():
    parser=argparse.ArgumentParser(); parser.add_argument("output",nargs="?",type=Path,default=Path("project2_er_diagram.pdf")); args=parser.parse_args()
    c=Canvas(str(args.output),pagesize=(W,H)); c.setTitle("Project 2 Current Website Chen E-R Diagram")
    for page in (page_one,page_two,page_three,page_four,page_five,page_six): page(c)
    c.save()


if __name__ == "__main__": main()
