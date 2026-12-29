"""Run before every commit: gives sw.js a new cache name when an app file changed, so phones get the update."""
import hashlib, pathlib, re
here = pathlib.Path(__file__).parent
files = ['index.html', 'app.js', 'store.js', 'label.js', 'scan.js', 'manifest.webmanifest', *sorted(str(p.relative_to(here)) for p in (here / 'icons').glob('*.png'))]
sw = here / 'sw.js'
text = sw.read_text(encoding='utf-8')
base = re.sub(r"gbg-shell-\w+", "gbg-shell-dev", text)
h = hashlib.sha256(base.encode())
for f in files: h.update((here / f).read_bytes().replace(b'\r\n', b'\n'))
new = base.replace('gbg-shell-dev', 'gbg-shell-' + h.hexdigest()[:10])
sw.write_text(new, encoding='utf-8', newline='\n')
print(re.search(r"gbg-shell-\w+", new)[0])
