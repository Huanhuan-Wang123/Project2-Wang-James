"""Write TikZ from the original project2_er_diagram.py page definitions.
Run with Python 3 from any directory. Coordinates are points from the top left.
"""
from pathlib import Path


def tex(text):
    return text.replace("_", r"\_").replace("\n", r"\\")


class DiagramPage:
    def __init__(self, canvas, number, title):
        self.out = canvas
        self.nodes = []
        self.edges = []
        print(r"\begin{erpage}{%s}{%s}" % (number, tex(title)), file=canvas)

    def node(self, style, x, y, text):
        name = f"n{len(self.nodes)}"
        self.nodes.append(r"\node[%s] (%s) at (%s,%s) {%s};" % (style, name, x, y, text))
        return name

    def entity(self, label, x, y, key, attributes=(), *, reference=""):
        text = tex(label)
        if reference:
            text += r"\\{\normalfont\sffamily\color{muted}\sizebp{10}{12}" + tex(reference) + "}"
        entity = self.node("refentity" if reference else "entity", x, y, text)
        for i, (name, ax, ay) in enumerate((key, *attributes)):
            style = "attribute,dashed" if name.startswith("~") else "attribute"
            text = tex(name.lstrip("~"))
            if i == 0:
                text = r"\underline{%s}" % text
            attribute = self.node(style, ax, ay, text)
            self.edges.append(r"\draw[line width=.8bp] (%s) -- (%s);" % (entity, attribute))
        return entity

    def relation(self, label, x, y, left, right, left_count, right_count):
        rel = self.node("relationship", x, y, tex(label))
        for entity, (minimum, maximum) in ((left, left_count), (right, right_count)):
            style = "required" if minimum else "optional"
            if maximum == 1:
                style += ",toOne"
            self.edges.append(r"\draw[%s] (%s) -- (%s);" % (style, entity, rel))

    def finish(self, notes):
        for line in self.nodes + self.edges:
            print("  " + line, file=self.out)
        for index, note in enumerate(notes):
            print(r"  \node[captionline] at (45,%d) {%s};" % (922 + 17 * index, tex(note)), file=self.out)
        print(r"\end{erpage}", file=self.out)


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
        ("email", 153, 352), ("payment_method_ref", 300, 365),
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
        ("file_path", 1074, 150), ("photo_slot", 1126, 251),
    ])
    quote = p.entity("Quote", 320, 505, ("quote_id", 417, 353), [
        ("proposed_start_date", 155, 387), ("proposed_end_date", 123, 436),
        ("note", 125, 483), ("accepted_at", 113, 535),
        ("total_quoted_price", 155, 591), ("quote_at", 261, 638),
        ("estimated_labor_cost", 433, 682), ("estimated_material_cost", 533, 465),
        ("other_charges_or_discount", 584, 335),
    ])
    item = p.entity("QuoteItem", 804, 609, ("quote_item_id", 705, 514), [
        ("item_type", 918, 480), ("quantity", 1002, 532),
        ("quantity_unit", 1007, 695), ("unit_price", 940, 749),
        ("line_amount", 804, 779), ("waste_percent", 669, 742),
    ])
    product = p.entity("Product", 1174, 609, ("product_id", 1174, 514),
                       reference="Continued from P1")
    room = p.entity("RequestRoom", 804, 258, ("room_id", 677, 282),
                    reference="Continued from P1")
    p.relation("ForRoom", 804, 345, item, room, OPTIONAL_ONE, MANY)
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
    product = p.entity("Product", 620, 731, ("product_id", 620, 786),
                       reference="Continued from P1")
    bill = p.entity("Bill", 984, 799, ("bill_id", 1108, 747), [
        ("status", 1144, 803), ("issued_at", 1087, 866),
    ])
    version = p.entity("BillVersion", 575, 847, ("bill_version_id", 432, 875), [
        ("version_number", 765, 750), ("created_at", 690, 876),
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


if __name__ == "__main__":
    with Path(__file__).with_name("er.tex").open("w", encoding="utf8") as out:
        print("% Generated by diagrams/generate.py. Edit the page definitions there.", file=out)
        for draw_page in (requests_and_products, photos_and_quotes,
                          negotiation_orders_and_bills, billing_and_payment):
            draw_page(out)
