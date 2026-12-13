"""Build the detailed appendix from both ReportLab generators and the repository DDL."""
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import pymupdf

root = Path(__file__).resolve().parent
destination = root / "database-diagrams-submission.pdf"
with TemporaryDirectory() as tmp, pymupdf.open() as appendix:
    for name in ("project2_er_diagram", "project2_relational_schema"):
        pdf = Path(tmp) / (name + ".pdf")
        subprocess.run([sys.executable, root / (name + ".py"), pdf], check=True)
        with pymupdf.open(pdf) as document:
            appendix.insert_pdf(document, links=False)
    appendix.set_metadata({"title": "Project 2 - Verified database diagrams for submission"})
    appendix.save(destination)
    print(f"{destination.name}: {len(appendix)} pages")
