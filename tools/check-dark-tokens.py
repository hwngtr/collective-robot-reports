#!/usr/bin/env python3
"""Theme token guard for the reports site.

Asserts the Institute Black dark tokens, the kernel dark palette anchors,
and the no-transition-all rule. Exits nonzero with the first violation.
"""
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parent.parent
css = (root / 'src/styles.css').read_text()
kernel = (root / 'src/figures/kernel.js').read_text()

need_css = [
    '--ground: #000000;',
    '--surface: #080808;',
    '--ink: #f1efe8;',
    '--rule: #222222;',
    '--rule-strong: #333333;',
]
need_kernel = [
    "system: '#38bdf8'",
    "counter: '#fb923c'",
    "reference: '#2dd4bf'",
    "paper: '#000000'",
]
bad = [s for s in need_css if s not in css] + [s for s in need_kernel if s not in kernel]
if 'transition: all' in css:
    bad.append('transition: all in src/styles.css')
if bad:
    print('FAIL:', bad)
    sys.exit(1)
print('theme tokens OK')
