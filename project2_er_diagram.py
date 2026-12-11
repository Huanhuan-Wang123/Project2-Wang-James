"""Draw the four-page Project 2 E-R diagram.

Install: python -m pip install reportlab
Run:     python project2_er_diagram.py [output.pdf]

The page functions below hold the labels, coordinates, and relationship constraints.
Coordinates are in PDF points from the top-left corner.
"""

import argparse
from dataclasses import dataclass
import math
from pathlib import Path

from reportlab import __file__ as reportlab_path
from reportlab.lib.colors import HexColor, white
from reportlab.pdfbase.pdfmetrics import registerFont, stringWidth
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


FONT_DIR = Path(reportlab_path).parent / "fonts"
registerFont(TTFont("Vera", str(FONT_DIR / "Vera.ttf")))
registerFont(TTFont("Vera-Bold", str(FONT_DIR / "VeraBd.ttf")))

WIDTH, HEIGHT = 1300, 960
INK = HexColor("#17324D")
MUTED = HexColor("#516477")
ACCENT = HexColor("#155E75")
ENTITY_FILL = HexColor("#E8F3F6")
RELATION_FILL = HexColor("#F2F7FA")
REFERENCE_FILL = HexColor("#F3F5F7")


@dataclass
class Node:
    label: str
    x: float
    y: float
    width: float
    height: float
    shape: str
    key: bool = False
    derived: bool = False
    reference: str = ""

    def border_toward(self, x, y):
        dx, dy = x - self.x, y - self.y
        a, b = self.width / 2, self.height / 2
        if self.shape == "ellipse":
            scale = math.hypot(dx / a, dy / b)
        elif self.shape == "diamond":
            scale = abs(dx) / a + abs(dy) / b
        else:
            scale = max(abs(dx) / a, abs(dy) / b)
        return self.x + dx / scale, self.y + dy / scale


class DiagramPage:
    def __init__(self, canvas, number, title):
        self.canvas = canvas
        self.number = number
        self.title = title
        self.nodes = []
        self.edges = []

    def entity(self, label, x, y, key, attributes=(), *, reference=""):
        font_width = stringWidth(label, "Vera-Bold", 15)
        node = Node(label, x, y, max(108, font_width + 32),
                    49 if reference else 38, "box", reference=reference)
        self.nodes.append(node)
        for name, ax, ay in (key, *attributes):
            derived = name.startswith("~")
            name = name.lstrip("~")
            width = max(57, stringWidth(name, "Vera", 12) + 30)
            attribute = Node(name, ax, ay, width, 32, "ellipse",
                             key=(ax, ay) == key[1:], derived=derived)
            self.nodes.append(attribute)
            self.edges.append((node, attribute, 0.8, False))
        return node

    def relation(self, label, x, y, left, right, left_count, right_count):
        """Attach both entities. Each count tuple is (minimum, maximum)."""
        longest_line = max(stringWidth(s, "Vera-Bold", 12)
                           for s in label.split("\n"))
        node = Node(label, x, y, max(105, longest_line + 60), 66, "diamond")
        self.nodes.append(node)
        for entity, (minimum, maximum) in ((left, left_count), (right, right_count)):
            self.edges.append((entity, node, 3.2 if minimum else 1.0, maximum == 1))

    def line(self, x1, y1, x2, y2, width, arrow=False):
        c = self.canvas
        c.setLineWidth(width)
        if arrow:
            theta = math.atan2(y2 - y1, x2 - x1)
            tip = (x2, y2)
            length, half = 10, (4.4 if width <= 1 else 5.7)
            base_x = x2 - length * math.cos(theta)
            base_y = y2 - length * math.sin(theta)
            c.line(x1, HEIGHT - y1, base_x, HEIGHT - base_y)
            side_x, side_y = half * math.sin(theta), -half * math.cos(theta)
            self.polygon([tip, (base_x + side_x, base_y + side_y),
                          (base_x - side_x, base_y - side_y)], fill=True, stroke=False)
        else:
            c.line(x1, HEIGHT - y1, x2, HEIGHT - y2)

    def polygon(self, points, *, fill, stroke=True):
        path = self.canvas.beginPath()
        path.moveTo(points[0][0], HEIGHT - points[0][1])
        for x, y in points[1:]:
            path.lineTo(x, HEIGHT - y)
        path.close()
        self.canvas.drawPath(path, fill=int(fill), stroke=int(stroke))

    def draw_node(self, node):
        c = self.canvas
        x, y, w, h = node.x, node.y, node.width, node.height
        c.setStrokeColor(INK)
        c.setLineWidth(1.2 if node.shape != "ellipse" else 0.9)
        if node.shape == "box":
            c.setFillColor(REFERENCE_FILL if node.reference else ENTITY_FILL)
            c.rect(x - w / 2, HEIGHT - y - h / 2, w, h, fill=1)
        elif node.shape == "diamond":
            c.setFillColor(RELATION_FILL)
            self.polygon([(x - w / 2, y), (x, y - h / 2),
                          (x + w / 2, y), (x, y + h / 2)], fill=True)
        else:
            c.setFillColor(white)
            if node.derived:
                c.setDash(4, 3)
            c.ellipse(x - w / 2, HEIGHT - y - h / 2,
                      x + w / 2, HEIGHT - y + h / 2, fill=1)
            c.setDash()
        c.setFillColor(INK)
        font = "Vera" if node.shape == "ellipse" else "Vera-Bold"
        font_size = 15 if node.shape == "box" else 12
        c.setFont(font, font_size)
        labels = node.label.split("\n")
        baseline = HEIGHT - y - font_size * 0.33 + (len(labels) - 1) * 7
        if node.reference:
            baseline += 6
        for index, label in enumerate(labels):
            c.drawCentredString(x, baseline - index * 14, label)
        if node.key:
            text_width = stringWidth(node.label, font, font_size)
            c.line(x - text_width / 2, baseline - 2.5,
                   x + text_width / 2, baseline - 2.5)
        if node.reference:
            c.setFillColor(MUTED)
            c.setFont("Vera", 9)
            c.drawCentredString(x, baseline - 15, node.reference)

    # Draw connectors first so the nodes cover the ends of the lines.
    def finish(self, notes):
        c = self.canvas
        c.setFillColor(ACCENT)
        c.setFont("Vera-Bold", 11)
        c.drawString(44, HEIGHT - 42, "PROJECT 2  /  E-R DIAGRAM")
        c.drawRightString(WIDTH - 44, HEIGHT - 42, f"P{self.number} / 4")
        c.setFillColor(INK)
        c.setFont("Vera-Bold", 29)
        c.drawString(44, HEIGHT - 78, self.title)
        c.setStrokeColor(ACCENT)
        c.setFillColor(MUTED)
        c.setFont("Vera", 11)
        c.drawString(45, HEIGHT - 103,
                     "Thick line: at least one   /   Arrow into diamond: at most one   /   Underlined: key   /   Dashed ellipse: derived")
        self.line(44, 119, WIDTH - 44, 119, 0.8)
        c.setStrokeColor(INK)
        c.setFillColor(INK)
        for source, target, width, arrow in self.edges:
            x1, y1 = source.border_toward(target.x, target.y)
            x2, y2 = target.border_toward(source.x, source.y)
            self.line(x1, y1, x2, y2, width, arrow)
        for node in self.nodes:
            self.draw_node(node)
        c.setStrokeColor(ACCENT)
        self.line(44, 902, WIDTH - 44, 902, 0.8)
        c.setFillColor(MUTED)
        c.setFont("Vera", 11)
        for index, note in enumerate(notes):
            c.drawString(45, HEIGHT - 922 - 17 * index, note)
        c.showPage()


MANY = (0, None)
ONE_OR_MORE = (1, None)
OPTIONAL_ONE = (0, 1)
EXACTLY_ONE = (1, 1)


# Page definitions specify the entities, constraints, labels, and coordinates.
def requests_and_products(canvas):
    p = DiagramPage(canvas, 1, "Clients, requests and products")
    client = p.entity("Client", 245, 265, ("client_id", 245, 161), [
        ("first_name", 132, 181), ("last_name", 353, 182),
        ("address", 406, 224), ("phone_number", 101, 288),
        ("email", 153, 352), ("credit_card_information", 300, 365),
    ])
    request = p.entity("ProjectRequest", 950, 265, ("request_id", 950, 157), [
        ("service_address", 793, 183), ("date_range", 1100, 177),
        ("~total_requested_area_sqft", 1173, 222), ("proposed_budget", 1137, 291),
        ("notes", 1081, 362),
    ])
    room = p.entity("RequestRoom", 820, 532, ("room_id", 669, 415), [
        ("room_name", 639, 468), ("length", 619, 514),
        ("width", 630, 561), ("area_sqft", 642, 608),
        ("current_floor_type", 712, 654), ("removal_required", 1057, 496),
        ("installation_preference", 1072, 565),
    ])
    product = p.entity("Product", 841, 763, ("product_id", 664, 695), [
        ("product_name", 593, 743), ("flooring_type", 606, 791),
        ("manufacturer", 656, 840), ("material", 759, 875),
        ("color", 864, 875), ("unit_price", 963, 875),
        ("pricing_unit", 1060, 837), ("product_dimensions", 1112, 792),
        ("coverage_sqft_per_box", 1122, 742), ("description", 1061, 694),
    ])
    p.relation("Submit", 586, 265, client, request, MANY, EXACTLY_ONE)
    p.relation("Contains", 927, 416, request, room, ONE_OR_MORE, EXACTLY_ONE)
    p.relation("Select", 847, 645, room, product, EXACTLY_ONE, MANY)
    p.finish([
        "Rule 1: A submitted request has at least one room. Enter dimensions or area per room; the requested area is their sum.",
        "Assumption 1: Each requested room or area selects exactly one catalog product.",
    ])


def photos_and_quotes(canvas):
    p = DiagramPage(canvas, 2, "Photos, quotes and quote items")
    request = p.entity("ProjectRequest", 257, 207, ("request_id", 257, 151),
                       reference="Continued from P1")
    photo = p.entity("ProjectPhoto", 951, 207, ("photo_id", 850, 151), [
        ("file_path", 1074, 150),
    ])
    quote = p.entity("Quote", 320, 505, ("quote_id", 417, 353), [
        ("proposed_start_date", 137, 387), ("proposed_end_date", 123, 436),
        ("note", 125, 483), ("accepted_at", 113, 535),
        ("total_quoted_price", 155, 591), ("quote_at", 261, 638),
        ("estimated_labor_cost", 433, 682), ("estimated_material_cost", 549, 471),
        ("other_charges_or_discount", 615, 384),
    ])
    item = p.entity("QuoteItem", 804, 609, ("quote_item_id", 790, 440), [
        ("item_type", 918, 480), ("quantity", 1002, 532),
        ("quantity_unit", 1007, 695), ("unit_price", 940, 749),
        ("line_amount", 804, 779), ("waste_percent", 669, 742),
    ])
    product = p.entity("Product", 1174, 609, ("product_id", 1174, 514),
                       reference="Continued from P1")
    p.relation("HasPhoto", 604, 207, request, photo, (0, 5), EXACTLY_ONE)
    p.relation("Receives\nQuote", 275, 321, request, quote, MANY, EXACTLY_ONE)
    p.relation("Contains\nItem", 554, 555, quote, item, MANY, EXACTLY_ONE)
    p.relation("ForProduct", 996, 609, item, product, OPTIONAL_ONE, MANY)
    p.finish([
        "Rule 2: A project request may have 0 to 5 photos. Rule 6: Retain every quote, counteroffer and response.",
        "Assumption 2: A flooring material line item references one product. Assumption 3: Its waste percentage is optional.",
    ])


def negotiation_orders_and_bills(canvas):
    p = DiagramPage(canvas, 3, "Negotiation, installation orders and bills")
    request = p.entity("ProjectRequest", 236, 205, ("request_id", 236, 148),
                       reference="Continued from P1")
    event = p.entity("NegotiationEvent", 951, 205, ("event_id", 863, 148), [
        ("event_type", 985, 146), ("actor_role", 1117, 150),
        ("created_date", 1170, 215), ("message", 1114, 267),
    ])
    quote = p.entity("Quote", 445, 371, ("quote_id", 316, 344),
                     reference="Continued from P2")
    order = p.entity("InstallationOrder", 984, 473, ("order_id", 1007, 310), [
        ("create_date", 1114, 338), ("service_address", 870, 340),
        ("status", 790, 391), ("agreed_price", 1178, 376),
        ("scheduled_start_at", 1187, 425), ("scheduled_end_at", 1187, 488),
        ("actual_installation_date", 1166, 544),
        ("completed_date", 1132, 600), ("completion_note", 870, 560),
    ])
    item = p.entity("OrderItem", 341, 575, ("order_item_id", 194, 477), [
        ("estimated_quantity", 364, 455), ("actual_quantity_used", 129, 533),
        ("quantity_unit", 132, 605), ("installed_area_sqft", 158, 669),
        ("agreed_unit_price", 200, 728),
    ])
    room = p.entity("RequestRoom", 346, 813, ("room_id", 221, 842),
                    reference="Continued from P1")
    product = p.entity("Product", 620, 731, ("product_id", 620, 777),
                       reference="Continued from P1")
    bill = p.entity("Bill", 984, 799, ("bill_id", 1108, 747), [
        ("status", 1144, 803), ("issued_at", 1087, 866),
    ])
    version = p.entity("BillVersion", 575, 847, ("bill_version_id", 432, 881), [
        ("version_number", 741, 755), ("created_at", 690, 884),
        ("total_amount", 501, 779),
    ])
    p.relation("Has\nNegotiation", 593, 205, request, event, MANY, EXACTLY_ONE)
    p.relation("RefersTo", 700, 291, event, quote, OPTIONAL_ONE, MANY)
    p.relation("Generates", 663, 445, quote, order, OPTIONAL_ONE, EXACTLY_ONE)
    p.relation("Contains\nOrderItem", 638, 551, order, item, ONE_OR_MORE, EXACTLY_ONE)
    p.relation("ForRoom", 349, 694, item, room, EXACTLY_ONE, MANY)
    p.relation("Uses\nProduct", 514, 645, item, product, EXACTLY_ONE, MANY)
    p.relation("BilledBy", 983, 664, order, bill, OPTIONAL_ONE, EXACTLY_ONE)
    p.relation("HasVersion", 784, 824, bill, version, ONE_OR_MORE, EXACTLY_ONE)
    p.finish([
        "Rules 3 and 4: One accepted quote per request. A referenced quote or room must belong to the corresponding request.",
        "Rules 5a and 6: Bill completed orders only. Retain negotiation history. The order item price comes from its accepted quote line.",
    ])


def billing_and_payment(canvas):
    p = DiagramPage(canvas, 4, "Bill items, disputes and payments")
    version = p.entity("BillVersion", 260, 501, ("bill_version_id", 154, 409),
                       reference="Continued from P3")
    item = p.entity("BillItem", 946, 259, ("bill_item_id", 823, 162), [
        ("item_type", 965, 160), ("description", 1103, 172),
        ("line_amount", 1156, 266),
    ])
    event = p.entity("BillEvent", 946, 499, ("bill_event_id", 843, 393), [
        ("event_type", 1008, 390), ("actor_role", 1148, 435),
        ("created_at", 1148, 507), ("message", 1123, 581),
    ])
    payment = p.entity("Payment", 946, 733, ("payment_id", 817, 800), [
        ("paid_at", 1084, 679), ("amount_paid", 1139, 766),
    ])
    p.relation("Contains\nBillItem", 543, 259, version, item, ONE_OR_MORE, EXACTLY_ONE)
    p.relation("HasBillEvent", 543, 495, version, event, MANY, EXACTLY_ONE)
    p.relation("PaidBy", 543, 733, version, payment, OPTIONAL_ONE, EXACTLY_ONE)
    p.finish([
        "Rule 5b: Preserve each bill version and its line items. Record disputes and replies against the relevant version.",
        "Rule 5c: Record at most one successful payment per bill across all versions, linked to the version paid.",
    ])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path,
                        default=Path("project2_er_diagram.pdf"))
    args = parser.parse_args()
    canvas = Canvas(str(args.output), pagesize=(WIDTH, HEIGHT))
    canvas.setTitle("Project 2 E-R Diagram")
    for draw_page in (requests_and_products, photos_and_quotes,
                      negotiation_orders_and_bills, billing_and_payment):
        draw_page(canvas)
    canvas.save()


if __name__ == "__main__":
    main()
