"""Generate a Chen ER atlas: one entity page with its parent relationships.

Run: python project2_er_diagram.py [output.pdf]
Attributes come from the reviewed relational schema; FK edges come from SQL DDL.
Referenced entity boxes link to their own pages. Cardinality labels describe the
number of entities at that endpoint for one entity at the opposite endpoint.
"""
from pathlib import Path
import argparse
import re
from reportlab.lib.utils import simpleSplit
from reportlab.lib.colors import HexColor, white
from report_fonts import BOLD, REGULAR, report_canvas
from project2_relational_schema import SCHEMA, schema_definitions

W, H = 612, 792
INK, ACCENT, MUTED = map(HexColor, ['#17324D', '#0B7285', '#53677A'])


def box(c, name, x, y, w=240):
    c.setFillColor(HexColor('#EAF4F5')); c.setStrokeColor(ACCENT)
    c.rect(x-w/2, y-24, w, 48, fill=1)
    c.setFillColor(INK); c.setFont(BOLD, 12)
    c.drawCentredString(x, y-4, name)


def arrow(c, x, y, direction):
    c.line(x, y, x-direction*8, y+4)
    c.line(x, y, x-direction*8, y-4)


def wrapped(c, text, x, y, width=508, size=10):
    c.setFillColor(MUTED); c.setFont(REGULAR, size)
    for line in simpleSplit(text, REGULAR, size, width):
        c.drawString(x, y, line)
        y -= size+4
    return y


def draw_page(c, index, table, pk, rows, note, definitions):
    c.bookmarkPage(table); c.addOutlineEntry(table, table, 0)
    c.setTitle('Project 2 - Verified Chen ER atlas')
    c.setFillColor(ACCENT)
    c.setFont(BOLD, 11)
    c.drawString(52, 731, 'APPENDIX A / ENTITY RELATIONSHIPS')
    c.drawRightString(560, 731, f'Entity {index} of {len(SCHEMA)}')
    c.setFillColor(INK)
    c.setFont(BOLD, 23)
    c.drawString(52, 696, table)
    wrapped(c, 'Underlined attributes form the primary key. A dashed ellipse marks a calculated value.', 52, 675)
    c.setStrokeColor(ACCENT)
    c.line(52, 661, 560, 661)
    box(c, table, 130, 516, 156)
    attributes = [(name, nullable == 'YES') for name, _, nullable, *_ in rows]
    if table == 'project_requests':
        attributes.append(('total_requested_area_sqft (sum of room areas)', False))
    step = min(32, 254 / max(1, len(attributes)-1))
    for i, (name, nullable) in enumerate(attributes):
        y = 516 + ((len(attributes)-1)/2-i)*step
        c.setStrokeColor(MUTED)
        c.setLineWidth(.7)
        c.line(208, 516, 280, y)
        if i == len(rows):
            c.setDash(4, 3)
        c.setFillColor(white)
        c.ellipse(280, y-10, 560, y+10, fill=1)
        c.setDash()
        c.setFillColor(INK)
        c.setFont(BOLD if name == pk else REGULAR, 10)
        label = name + (' (nullable)' if nullable else '')
        c.drawCentredString(420, y-3, label)
        if name == pk:
            half = c.stringWidth(label, BOLD, 10)/2
            c.line(420-half, y-5, 420+half, y-5)
    definition=definitions[table]
    fks=re.findall(r'FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+(\w+)\s*\(([^)]+)\)',definition)
    unique=[set(x.strip() for x in cols.split(',')) for cols in re.findall(r'(?:UNIQUE(?: KEY \w+)?|PRIMARY KEY)\s*\(([^)]+)\)',definition)]
    for i,(local,parent,remote) in enumerate(fks):
        y = 330 - i * 81
        fields={x.strip() for x in local.split(',')}
        optional=any(row[2]=='YES' for row in rows if row[0] in fields)
        parent_card='0..1' if optional else '1'
        child_card='0..1' if any(u<=fields for u in unique) else '0..*'
        if table=='project_photos': child_card='0..5'
        # Each relationship has its own vertical path from the source box.
        x = 168 - i * 38
        c.setStrokeColor(MUTED)
        c.setLineWidth(2.3 if not optional else .8)
        c.line(x, 492, x, y)
        c.line(x, y, 212, y)
        c.setLineWidth(.8)
        arrow(c, 212, y, 1)
        c.line(312, y, 404, y)
        if child_card == '0..1':
            arrow(c, 312, y, -1)
        c.setFillColor(HexColor('#FFF7E6'))
        c.setStrokeColor(ACCENT)
        path = c.beginPath()
        path.moveTo(262, y+21)
        path.lineTo(312, y)
        path.lineTo(262, y-21)
        path.lineTo(212, y)
        path.close()
        c.drawPath(path, fill=1)
        c.setFillColor(INK)
        c.setFont(BOLD, 10)
        c.drawCentredString(262, y-3, 'references')
        c.drawCentredString(191, y+8, child_card)
        c.drawCentredString(358, y+8, parent_card)
        box(c, parent, 482, y, 156)
        c.linkRect('', parent, (404, y-24, 560, y+24), thickness=0)
        wrapped(c, local+' -> '+parent+' ('+remote+')', 178, y-38, width=382, size=9)
    if not fks:
        wrapped(c, 'This table has no parent foreign keys. Related tables reference it through the following columns.', 52, 327)
        y = 300
        for child, ddl in definitions.items():
            for fields in re.findall(r'FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+'+table+r'\s*\(', ddl):
                y = wrapped(c, child+' ('+fields+')', 65, y)-4
    c.setStrokeColor(ACCENT)
    c.line(52, 108, 560, 108)
    wrapped(c, 'A thick line marks a required parent. An arrow into a diamond limits the opposite end to one row. Each label gives the number of rows at that end for one row at the other end.', 52, 94, size=9)
    if note:
        wrapped(c, note, 52, 65, size=9)
    c.showPage()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('output',nargs='?',type=Path,default=Path('project2_er_diagram.pdf'))
    args=parser.parse_args(); definitions=schema_definitions()
    assert set(definitions)=={s[0] for s in SCHEMA}
    c=report_canvas(str(args.output),pagesize=(W,H))
    for index,(table,pk,rows,note) in enumerate(SCHEMA,1):
        draw_page(c,index,table,pk,rows,note,definitions)
    c.save()


if __name__=='__main__': main()
