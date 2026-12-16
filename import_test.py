"""Loop playback and WAV import state. No speakers or real recordings. Codex assisted."""
import io,os,sys,wave
from pathlib import Path
from playwright.sync_api import sync_playwright
with io.BytesIO() as buf:
 with wave.open(buf,'wb') as f:
  f.setparams((1,2,44100,0,'NONE',''))
  f.writeframes(bytes(44100))
 clip=dict(name='mono.wav',mimeType='audio/wav',buffer=buf.getvalue())
with sync_playwright() as w:
 for e in (w.chromium,w.webkit):
  b=e.launch(executable_path=os.getenv('REPEAT_WEBKIT') if e==w.webkit else None)
  p=b.new_page(viewport={'width':320,'height':820})
  p.set_default_timeout(4500)
  errors=[];p.on('pageerror',lambda exc:errors.append(str(exc)))
  p.add_init_script("""window.AudioContext=class extends OfflineAudioContext {
   constructor(){super(2,48000,48000)}
   async resume(){}
  }""")
  root=Path(__file__).resolve().parent
  base='baseline' in sys.argv
  with p.expect_response(lambda r:r.url.endswith('/app.js')) as response:
   p.goto('https://estona815.github.io/repeat-window/' if 'live' in sys.argv else (root/'index.html').as_uri())
  assert response.value.body()==(root/'app.js').read_bytes()
  p.select_option('#clip','mix');p.click('#original-play')
  p.wait_for_function("document.querySelector('#original-play').getAttribute('aria-pressed')==='true'")
  p.set_input_files('#wav',dict(clip,buffer=b'not audio'))
  p.wait_for_function("document.querySelector('#file-status').textContent.includes('RIFF')")
  playing=p.get_attribute('#original-play','aria-pressed')
  print(e.name,'playing after invalid file:',playing,flush=True)
  assert playing==('true' if base else 'false')
  if base:
   b.close()
   continue
  assert 'Still selected: Pulse + Pad.' in p.inner_text('#file-status')
  assert p.is_enabled('#selected-play')
  # Reproduce a stalled read and then a source change without a slow filesystem.
  p.evaluate("""()=>{
    window.savedRead=FileReader.prototype.readAsArrayBuffer
    FileReader.prototype.readAsArrayBuffer=function(){window.delayed=this}
  }""")
  p.set_input_files('#wav',clip)
  p.fill('#start-ms','30')
  assert p.is_disabled('#original-play') and p.is_disabled('#selected-play')
  p.select_option('#clip','pulse')
  p.evaluate("()=>{delayed.onerror();FileReader.prototype.readAsArrayBuffer=savedRead}")
  assert p.input_value('#clip')=='pulse' and p.inner_text('#file-status')=='' and p.is_enabled('#original-play')
  p.evaluate("""()=>{
    const set=window.setTimeout.bind(window)
    window.setTimeout=(cb,t,...args)=>set(cb,t===15000?100:t,...args)
    FileReader.prototype.readAsArrayBuffer=function(){}
  }""")
  p.set_input_files('#wav',clip)
  p.wait_for_function("document.querySelector('#file-status').textContent.includes('timed out')")
  assert p.is_enabled('#original-play')
  p.evaluate("()=>{FileReader.prototype.readAsArrayBuffer=savedRead}")
  p.set_input_files('#wav',clip)
  p.wait_for_function("document.getElementById('clip').value==='imported'")
  assert p.is_enabled('#selected-play') and 'Mono' in p.inner_text('#source-info')
  assert not errors,errors
  print(e.name,'cancel, stale read, simulated timeout and retry pass',flush=True)
  b.close()
