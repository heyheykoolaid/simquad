# Sim Quad build: one self-contained HTML file (three.js inlined), dist/index.html
# python3 build.py
import pathlib

root = pathlib.Path(__file__).parent
src = root / 'src'
esc = lambda s: s.replace('</script', '<\\/script')
t = (src / 'index.template.html').read_text()
# the game is ONE script made of these files in order (they share a scope)
GAME = ['render.js', 'game.js', 'life.js', 'fpvlook.js', 'input.js', 'loop.js', 'ui.js']
game = '\n'.join((src / f).read_text() for f in GAME)
game = game.replace('/*INPUT_DETECT*/', (src / 'input-detect.js').read_text())
for key, text in [
    ('THREE', (root / 'vendor' / 'three-r160.min.js').read_text()),
    ('CORE', (src / 'core.js').read_text()),
    ('SLING', (src / 'sling.js').read_text() + '\n' + (src / 'assist.js').read_text()),
    ('CITY', (src / 'city.js').read_text()),
    ('RAPIER', (root / 'vendor' / 'rapier3d-compat-0.21.0.js').read_text()),
    ('DEMO', (src / 'demolition.js').read_text()),
    ('GAME', game),
]:
    t = t.replace('/*%s*/' % key, esc(text), 1)
out = root / 'dist'
out.mkdir(exist_ok=True)
(out / 'index.html').write_text(t)
print('dist/index.html', round(len(t) / 1024), 'KB')
