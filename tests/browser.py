"""Offline smoke test. Run with Python Playwright and installed Chromium."""
import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1])
p = sync_playwright().start()
b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
def capture(page, name):
 if os.environ.get('SCREENSHOTS'):
  page.screenshot(path=str(Path(os.environ['SCREENSHOTS']) / name),full_page=True)

for w in [1366,390]:
 context=b.new_context(viewport={'width':w,'height':950 if w>900 else 844}, is_mobile=w<500,has_touch=w<900,offline=True,accept_downloads=True)
 page=context.new_page();page.set_default_timeout(4600)
 errors=[]
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.on('requestfailed',lambda r:errors.append(r.url))
 go=lambda s: page.locator(s).first.tap() if w<900 else page.locator(s).first.click()
 home=Path('index.html').resolve().as_uri()
 page.goto(home)
 go('.banner .primary');go('[data-answer="1"]')
 go('a[href="#circuit"]')
 for pin in ['1,-1','2,1','2,-1','3,0']:
  go(f'[data-pin="{pin}"] .ce-hit')
 go('[data-act="check"]')
 print(w,'AND',page.locator('.ce-good').inner_text())
 go('[data-toggle="0"]');go('[data-toggle="1"]')
 page.wait_for_function('()=>!document.querySelector("#notice").textContent')
 page.goto(home+'#circuit/counter');go('[data-act="sample"]')
 for j in range(10):go('[data-act="tick"]')
 capture(page,f'counter-{w}.png')
 page.goto(home+'#cpu/link')
 go('[data-cpu="step"]');go('[data-cpu="run"]')
 page.wait_for_function('() => !document.querySelector("[data-cpu=send]").disabled')
 go('[data-cpu="send"]')
 print(w,'cpu',page.locator('[data-ui=out]').inner_text(),page.locator('[data-ui=sent]').inner_text())
 go('[data-ui=sent] a')
 go('[data-gg=finish]');go('[data-gg=grade]')
 assert "202" in page.locator('[data-gg=result]').inner_text()
 print(w,'gpu',page.locator('[data-gg=result]').inner_text())
 page.wait_for_function('()=>!document.querySelector("#notice").textContent')
 capture(page,f'triangle-{w}.png')
 go('.meterlink');page.locator('#export').wait_for()
 with page.expect_download() as dl:go('#export')
 record=dl.value.path()
 print(w,'export',record.read_text())
 assert len(json.loads(record.read_text())['completed'])==4
 page2=b.new_page(offline=True);page2.goto(home+'#progress')
 assert page2.locator('.checkrow .ok').count()==0
 page2.locator('#file').set_input_files(record)
 page2.wait_for_function('()=>document.querySelectorAll(".checkrow .ok").length===4')
 print(w,'import',page2.locator('.progressSummary h2').inner_text(),errors)
 assert not errors,errors
 page2.close();context.close()
b.close()
p.stop()
