.PHONY: all clean
all: diagrams/er.tex sections/statements.tex
	latexmk -pdf -halt-on-error Project2.tex

diagrams/er.tex: diagrams/generate.py
	python3 diagrams/generate.py

sections/statements.tex: build_queries.py ../sql.txt
	python3 build_queries.py

clean:
	latexmk -c Project2.tex
