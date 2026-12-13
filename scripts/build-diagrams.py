"""Generate both diagrams and their combined submission section.

Install requirements-diagrams.txt first, then run python scripts/build-diagrams.py.
"""
from pathlib import Path
import shutil
import subprocess
import sys
import pymupdf

root = Path(__file__).resolve().parents[1]
for script in ('project2_er_diagram.py', 'project2_relational_schema.py'):
    subprocess.run([sys.executable, str(root / script), str(root / script.replace('.py', '.pdf'))], check=True)
shutil.copyfile(root / 'project2_er_diagram.pdf', root / 'project2_er_diagram_chen.pdf')
output = pymupdf.open()
for name in ('project2_er_diagram.pdf', 'project2_relational_schema.pdf'):
    with pymupdf.open(root / name) as document:
        output.insert_pdf(document, links=False)
output.set_metadata({'title': 'Project 2 - Verified database diagrams for submission'})
destination = root / 'docs' / 'database-diagrams-submission.pdf'
output.save(destination)
print(f'{destination.name}: {len(output)} pages')
output.close()
