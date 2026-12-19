#!/usr/bin/env python3
"""Builds preview.html: the real app screen (Index.html) running on a pretend
Google Sheet in the browser, for trying the app before it's deployed.
Run:  python3 apps-script/preview/build-preview.py  [output path]"""
import pathlib, sys
here = pathlib.Path(__file__).resolve().parent
app = here.parent
index = (app / 'Index.html').read_text()
code = (app / 'Code.gs').read_text()
fake = (here / 'fake-google.js').read_text().replace('/*@@CODE_GS@@*/', code)

meta = ('<title>Shop inventory</title>\n<meta name="claude:search" content="Preview of a shop inventory app for a '
        'heating, cooling and plumbing business. Parts are marked Have, Need or Ordered in dropdown categories, with a '
        'shopping list, late-order flags and a Settings screen for linking a Google Sheet with an admin PIN. Dark slate '
        'header with red and blue status colours, like a parts checklist or stock tracker.">')
banner = ('<div class="pv"><span>Preview: saves only in this browser, not to Google.</span>'
          '<button type="button" onclick="GAS.reset()">Start over</button></div>')
css = ('.pv{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:center;background:#c4762f;'
       'color:#fff;font-size:14px;font-weight:600;padding:6px 16px}'
       '.pv button{background:none;border:1px solid #fff8;border-radius:6px;color:#fff;font:inherit;min-height:32px;padding:0 10px}\n</style>')

out = index.replace('<title>Shop inventory</title>', meta, 1)
out = out.replace('</style>', css, 1)
out = out.replace('<body>\n', '<body>\n' + banner + '\n', 1)
out = out.replace('<script>\n{', '<script>\n' + fake + '\n</script>\n<script>\n{', 1)
assert out.count('GAS.reset') == 1 and 'var GAS' in out
dest = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else here / 'preview.html'
dest.write_text(out)
print('wrote', dest)
