.PHONY: all clean
all: diagrams/er.tex
	latexmk -pdf -halt-on-error Project2.tex

diagrams/er.tex: diagrams/generate.py
	python3 diagrams/generate.py

clean:
	latexmk -c Project2.tex
