"""From the extracted project run python3 timing.py. Requires Playwright with Chromium and WebKit."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
with sync_playwright() as w:
    for browser in (w.chromium,w.webkit):
        custom=os.getenv('REPEAT_WEBKIT') if browser==w.webkit else None
        for rate in (44100,48000):
            for action,limited,budget in [('original',False,False),('selected',False,False),('selected',True,False),('selected',False,True),('selected',True,True)]:
                b=browser.launch(**(dict(executable_path=custom) if custom else {}))
                try:
                    p=b.new_page()
                    p.set_default_timeout(7000)
                    p.add_init_script("""window.AudioContext=class extends OfflineAudioContext{
                      constructor(){super(2,52*RATE,RATE); window.offlineTest=this}
                      async resume(){}
                    }""".replace('RATE',str(rate)))
                    p.goto((root/'index.html').as_uri())
                    p.select_option('#clip','mix')
                    p.set_checked('#limit',limited)
                    p.set_checked('#drift',budget)
                    p.click('#'+action+'-play')
                    p.wait_for_function("document.querySelector('#play-state').textContent.startsWith('Playing')")
                    measure=(root/'measure.js').read_text()
                    p.evaluate("() => { window.done=false; ("+measure+")().then(x=>{window.answer=x;window.done=true}) }")
                    p.wait_for_function("window.done",timeout=15000)
                    out=p.evaluate("window.answer")
                    print(json.dumps(dict(engine=browser.name,version=b.version,rate=rate,action=action,limited=limited,budget=budget,channels=out)),flush=True)
                    expected=(-3 if budget else -16)*64*rate/24000 if action=='selected' and not limited else 0
                    if len(out)!=2 or any(abs(c['shift']-expected)>1 or c['relativeRMS']>.02 for c in out):
                        raise ValueError('Unexpected shift or poor waveform match')
                finally:
                    b.close()
