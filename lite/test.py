from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 import base64,json
 files={};blobs={}
 def github(route):
  req=route.request; url=req.url;data=req.post_data_json if req.post_data else {}
  out=dict(private=True,default_branch='main',sha='abc',commit={'tree':{'sha':'base'}})
  if url.endswith('/git/blobs'):
   key=str(len(blobs));blobs[key]=data['content'];out={'sha':key}
  elif '/git/blobs/' in url:
   key=url.split('/')[-1];out=dict(sha=key,encoding='base64',content=blobs[key])
  elif url.endswith('/git/trees'):
   for x in data['tree']:files[x['path']]=x['sha']
  elif url.endswith('?recursive=1'):
   out=dict(tree=[dict(path=k,sha=v,type='blob',mode='100644',size=len(base64.b64decode(blobs[v]))) for k,v in files.items()])
  route.fulfill(json=out,headers={'Access-Control-Allow-Origin':'*'})
 def sync(t):
  t.context.set_offline(False)
  t.route('https://api.github.com/**',github)
  t.locator('summary').click()
  t.locator('[name=repo]').fill('test/books')
  t.locator('[name=token]').fill('test')
  t.get_by_text('Sync now').click()
  t.wait_for_timeout(900)
  print(t.locator('[role=status]').inner_text())
  assert 'synced' in t.locator('[role=status]').inner_text()
 for w in [390,1366]:
  t=b.new_page(viewport=dict(width=w,height=820),offline=True)
  t.set_default_timeout(4500)
  t.on('pageerror',lambda e: print(str(e)[:160]))
  t.on('console',lambda m:print(m.text[:100]) if m.type in ['error','warning'] else None)
  t.goto(Path('dist/lite/Margivo-Lite.html').resolve().as_uri())
  t.locator('input[type=file]').set_input_files('public/samples/0.pdf')
  t.wait_for_timeout(900)
  print(t.locator('body').inner_text()[-160:])
  t.locator('.shelf button').click()
  t.wait_for_function("document.querySelector('canvas')?.width>300 || (document.querySelector('canvas')?.width>0 && document.querySelector('canvas')?.width!=300)")
  t.locator('[aria-label="Next page"]').click()
  t.locator('[aria-label="Bookmark"]').click()
  t.locator('[aria-label="Back to library"]').click()
  t.reload()
  t.get_by_text('Page 2 of 4').wait_for()
  t.locator('.shelf button').click()
  print(w,t.locator('[aria-label="Page"]').input_value(),t.evaluate("document.documentElement.scrollWidth"))
  assert 'on' in t.locator('[aria-label="Bookmark"]').get_attribute('class')
  t.locator('[aria-label="Back to library"]').click()
  if w==1366:sync(t)
 t=b.new_page()
 t.goto(Path('dist/lite/Margivo-Lite.html').resolve().as_uri())
 sync(t)
 t.get_by_text("Page 2 of 4").wait_for(timeout=4000)
 print("Mock private sync passed",len(files))
 b.close()
