from playwright.sync_api import sync_playwright
from pathlib import Path
import os,subprocess,time
from pywinauto import Desktop
os.environ['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']='--remote-debugging-port=19429'
Path('screens').mkdir(exist_ok=True)
app=subprocess.Popen([r'C:\MargivoQA\margivo.exe'])
with sync_playwright() as pw:
 for i in range(35):
  try:
   browser=pw.chromium.connect_over_cdp('http://127.0.0.1:19429',timeout=3000)
   break
  except Exception:
   print("waiting",app.poll())
   time.sleep(1)
 time.sleep(6)
 def snap(name):
  for j,p in enumerate(browser.contexts[0].pages):
   print(name,j,p.url,p.locator('body').inner_text(timeout=3000)[:450])
   p.screenshot(path=f'screens/{name}-{j}.png',timeout=6000)
 snap('home')
 p=next(p for p in browser.contexts[0].pages if p.locator('.mg-shell').count())
 def click(label):
  p.get_by_role('button',name=label,exact=True).first.click(timeout=4500)
  time.sleep(.6)
 try:
  click('Settings')
  snap('settings')
  click('Library')
  click('+ Import')
  dlg=Desktop(backend='win32').window(class_name='#32770',visible_only=True,process=app.pid)
  dlg.wait('visible',timeout=10)
  dlg.Edit1.set_edit_text(str(Path('public/samples/0.pdf').resolve()))
  dlg.child_window(control_id=1,class_name='Button').click()
  time.sleep(7)
  snap('library')
  p.locator('.mg-cover').first.click(timeout=5000)
  time.sleep(9)
  snap('reader')
  p.wait_for_url('**/reader**', timeout=10000)
  p.get_by_text('2',exact=True).first.click(timeout=5000)
  time.sleep(3)
  snap('page2')
  assert '2 / 4' in p.locator('body').inner_text()
 finally:
  snap('end')
