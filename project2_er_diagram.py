"""Generate a Chen ER atlas: one entity page with its parent relationships.

Run: python project2_er_diagram.py [output.pdf]
Attributes come from the reviewed relational schema; FK edges come from SQL DDL.
Referenced entity boxes link to their own pages. Cardinality labels describe the
number of entities at that endpoint for one entity at the opposite endpoint.
"""
from pathlib import Path
import argparse
import re
import textwrap
from reportlab.lib.colors import HexColor, white
from reportlab.pdfgen.canvas import Canvas
from project2_relational_schema import SCHEMA, schema_definitions

W, H = 1300, 900
INK, ACCENT, MUTED = map(HexColor, ['#17324D', '#0B7285', '#53677A'])


def box(c, name, x, y, w=240):
    c.setFillColor(HexColor('#EAF4F5')); c.setStrokeColor(ACCENT)
    c.rect(x-w/2, y-24, w, 48, fill=1)
    c.setFillColor(INK); c.setFont('Helvetica-Bold', 12)
    c.drawCentredString(x, y-4, name)


def arrow(c, x, y, direction):
    c.line(x, y, x-direction*8, y+4)
    c.line(x, y, x-direction*8, y-4)


def wrapped(c, text, x, y, width=95, size=9):
    c.setFillColor(MUTED); c.setFont('Helvetica', size)
    for line in textwrap.wrap(text, width):
        c.drawString(x, y, line)
        y -= size+4
    return y


def draw_page(c, index, table, pk, rows, note, definitions):
    c.bookmarkPage(table); c.addOutlineEntry(table, table, 0)
    c.setTitle('Project 2 - Verified Chen ER atlas')
    c.setFillColor(ACCENT); c.setFont('Helvetica-Bold', 11)
    c.drawString(40, 863, 'PROJECT 2 / CHEN E-R DIAGRAM')
    c.drawRightString(1260, 863, f'{index} / {len(SCHEMA)}')
    c.setFillColor(INK); c.setFont('Helvetica-Bold', 24)
    c.drawString(40, 820, table)
    wrapped(c, 'Rectangle = entity; diamond = relationship; ellipse = attribute; underlined = primary key; dashed = derived.', 40, 794, width=170)
    c.setStrokeColor(ACCENT); c.line(40, 778, 1260, 778)
    box(c, table, 640, 460)
    for i, (name, dtype, nullable, key, details) in enumerate(rows):
        y = 735-i*34
        c.setStrokeColor(MUTED); c.setLineWidth(.65)
        c.line(395, y, 520, 460)
        c.setFillColor(white); c.ellipse(55, y-13, 395, y+13, fill=1)
        c.setFillColor(INK); c.setFont('Helvetica-Bold' if name==pk else 'Helvetica', 9)
        label = name + (' (nullable)' if nullable=='YES' else '')
        c.drawCentredString(225, y-3, label)
        if name==pk:
            size=c.stringWidth(label, 'Helvetica-Bold', 9)
            c.line(225-size/2,y-5,225+size/2,y-5)
    if table=='project_requests':
        y=735-len(rows)*34
        c.setStrokeColor(MUTED); c.line(395,y,520,460)
        c.setDash(4,3); c.ellipse(55,y-13,395,y+13); c.setDash()
        c.setFont('Helvetica',9); c.drawCentredString(225,y-3,'total_requested_area_sqft (derived SUM of rooms)')
    definition=definitions[table]
    fks=re.findall(r'FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+(\w+)\s*\(([^)]+)\)',definition)
    unique=[set(x.strip() for x in cols.split(',')) for cols in re.findall(r'(?:UNIQUE(?: KEY \w+)?|PRIMARY KEY)\s*\(([^)]+)\)',definition)]
    for i,(local,parent,remote) in enumerate(fks):
        y=685-i*150
        fields={x.strip() for x in local.split(',')}
        optional=any(row[2]=='YES' for row in rows if row[0] in fields)
        parent_card='0..1' if optional else '1'
        child_card='0..1' if any(u<=fields for u in unique) else '0..*'
        if table=='project_photos': child_card='0..5'
        c.setStrokeColor(MUTED); c.setLineWidth(.8)
        c.line(760,460,800,y); c.line(900,y,1010,y)
        c.setFillColor(HexColor('#FFF7E6')); c.setStrokeColor(ACCENT)
        p=c.beginPath(); p.moveTo(850,y+25); p.lineTo(900,y); p.lineTo(850,y-25); p.lineTo(800,y); p.close()
        c.drawPath(p,fill=1); c.setFillColor(INK); c.setFont('Helvetica-Bold',9); c.drawCentredString(850,y-3,'references')
        c.setStrokeColor(MUTED); arrow(c,800,y,1)
        if child_card=='0..1': arrow(c,900,y,-1)
        if not optional:
            c.setLineWidth(2.5); c.line(760,460,800,y); c.setLineWidth(.8)
        box(c,parent,1130,y)
        c.linkRect('',parent,(1010,y-24,1250,y+24),relative=0,thickness=0)
        c.setFillColor(INK); c.setFont('Helvetica-Bold',9)
        c.drawString(768,y+35,'source '+child_card)
        c.drawString(946,y+12,parent_card)
        wrapped(c,local+' -> '+parent+' ('+remote+')',790,y-44,width=74,size=8)
    if not fks:
        wrapped(c,'No parent foreign keys. Referencing entities show their relationship on their own pages.',800,680,width=65)
    y=190
    y=wrapped(c,'Relationship labels: source cardinality counts these rows for one referenced row. The label beside the referenced entity counts referenced rows for one source row.',40,y,width=175)
    y=wrapped(c,'Thick source line = this row requires a parent. Arrow into diamond = opposite endpoint has maximum one. SQL permits zero children unless an application rule requires more.',40,y-5,width=175)
    wrapped(c,'Rules: '+(note or 'See the relational schema for complete keys and CHECK constraints.'),40,y-5,width=175)
    c.setStrokeColor(ACCENT); c.line(40,55,1260,55)
    wrapped(c,'All 17 entities and all SQL foreign keys are included. Composite foreign keys appear as one relationship. [app] denotes a website rule.',40,36,width=180,size=8)
    c.showPage()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('output',nargs='?',type=Path,default=Path('project2_er_diagram.pdf'))
    args=parser.parse_args(); definitions=schema_definitions()
    assert set(definitions)=={s[0] for s in SCHEMA}
    c=Canvas(str(args.output),pagesize=(W,H))
    for index,(table,pk,rows,note) in enumerate(SCHEMA,1):
        draw_page(c,index,table,pk,rows,note,definitions)
    c.save()


if __name__=='__main__': main()
