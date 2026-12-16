"""Offline by default. Install Playwright with Chromium and WebKit. Codex assisted."""
import io, wave, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
buf=io.BytesIO()
with wave.open(buf,'wb') as f:
 f.setparams((1,2,44100,0,'NONE',''))
 f.writeframes(bytes(44100))
with sync_playwright() as w:
 for e,width in [(w.chromium,320),(w.webkit,1150)]:
  custom=os.getenv('REPEAT_WEBKIT') if e==w.webkit else None
  b=e.launch(executable_path=custom)
  p=b.new_page(viewport=dict(width=width,height=870))
  errors=[];p.on('pageerror',lambda ex:errors.append(str(ex)))
  p.set_default_timeout(5000)
  parts={}
  p.on('response',lambda r:parts.update({r.url.split('/')[-1]:r}))
  res=p.goto('https://estona815.github.io/repeat-window/' if 'live' in sys.argv else (root/'index.html').as_uri())
  assert res.body()==(root/'index.html').read_bytes()
  for key in ['fixtures.js','styles.css','app.js','wav.js','seam.js']:
   assert parts[key].body()==(root/key).read_bytes()
  p.route("http**",lambda route:route.abort())
  p.select_option('#clip','swap')
  assert p.is_visible('#masked')
  def lines():return p.locator('#sides div').all_text_contents()
  assert lines()==['Left2.102% → 1.934%Smaller','Right1.848% → 1.988%Larger'],lines()
  assert '21,589' in p.inner_text('#end-frame')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.check('#limit')
  assert p.is_hidden('#masked') and '21,590' in p.inner_text('#end-frame')
  assert lines()==['Left2.102% → 1.621%Smaller','Right1.848% → 1.684%Smaller']
  p.select_option('#tolerance','0')
  assert all(s.endswith('Same') for s in lines())
  p.fill('#end-ms','0');assert p.is_hidden('#jumps') and not lines()
  p.set_input_files('#wav',dict(name='silence.wav',mimeType='audio/wav',buffer=buf.getvalue()))
  p.wait_for_function("document.getElementById('clip').value==='imported'")
  assert lines()==['Mono0.000% → 0.000%Same'] and p.is_hidden('#masked')
  p.select_option('#clip','mix');p.uncheck('#limit')
  assert len(lines())==2 and p.is_hidden('#masked')
  assert not errors,errors
  print(e.name,'split jumps, limit, invalid, mono and stereo reset passed',flush=True)
  b.close()
