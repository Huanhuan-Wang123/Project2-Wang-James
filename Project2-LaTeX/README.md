# Project 2 report

[Open the compiled report](Project2.pdf). Pages 1–8 introduce the design, assumptions and business rules. Appendix A covers the 17 entities on pages 9–25. Appendix B gives the detailed relational schema and constraints on pages 26–42. Appendix C covers all ten dashboard queries on pages 43–52. Click a page number to return to the cover.

## Build the report

From this directory, run `make` or compile `Project2.tex` with pdfLaTeX twice. TeX Live needs Latin Modern, TikZ, tabularray, geometry, fancyhdr, hyperref, fancyvrb and pdfpages. The Makefile uses latexmk. All generated diagram inputs are included, so the report can be compiled in a LaTeX editor without Python.

- Complete the Access IDs and presentation URL in `sections/cover.tex` before submission. Keep personal details out of public copies.
- Run make after changing ../sql.txt. The Python 3 script build_queries.py regenerates sections/statements.tex. Edit explanations and examples in sections/queries.tex. Direct pdfLaTeX builds use the last generated SQL.
- Edit design notes in `sections/notes.tex` and the overview tables in `sections/schema.tex`.
- Edit typography and TikZ styles in `style.tex`. To update the four overview diagrams, edit `diagrams/generate.py` and run `make`. The generator uses Python 3 and overwrites `diagrams/er.tex`.

## Regenerate the detailed appendices

The appendix generators load Latin Modern Sans from TeX Live. Ensure `kpsewhich` is on your PATH and the Latin Modern Type 1 fonts and AFM metrics are installed. The ReportLab generators use the reviewed column list in `diagrams/project2_relational_schema.py` and the repository's `schema.sql` and `sql/auth-schema.sql`. Update the list if the database changes. Run these commands from this folder in a Python virtual environment.

    python -m pip install -r diagrams/requirements-diagrams.txt
    python diagrams/build-diagrams.py
    make

The build script produces `diagrams/database-diagrams-submission.pdf` and discards the temporary component PDFs. The master includes those pages on US Letter portrait pages with links between the matching entity and table definitions. If the E-R page count changes, update the appendix split in `Project2.tex`, then check the links on the cover and update page ranges in the documentation.
