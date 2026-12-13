"""Extract the ten numbered SQL statements for the report. No database required."""
from pathlib import Path
import re

root = Path(__file__).resolve().parent
source = (root.parent / "sql.txt").read_text(encoding="utf-8")
parts = re.split(r"^-- (\d+)\. (.+)$", source, flags=re.MULTILINE)
if parts[1::3] != [str(i) for i in range(1, 11)]:
    raise ValueError("Expected sql.txt to contain queries 1 through 10 in sequence")

pages = ["% Generated from sql.txt by build_queries.py"]
for number, title, block in zip(parts[1::3], parts[2::3], parts[3::3]):
    sql = re.sub(r"^--.*$", "", block, flags=re.MULTILINE).strip()
    if sql.count(";") != 1 or not sql.endswith(";"):
        raise ValueError(f"Expected one complete statement for Query {number}")
    pages.extend([rf"\querypage{{{number}}}{{{title}}}", r"\begin{Verbatim}",
                  sql, r"\end{Verbatim}", r"\finishquery", ""])
(root / "sections" / "statements.tex").write_text("\n".join(pages), encoding="utf-8")
