const {readFileSync}=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
 const page=await b.newPage({viewport:{width:1366,height:850}})
 page.setDefaultTimeout(4000)
 const errors=[]
 page.on('pageerror',err=>errors.push(err.message))
 const app=readFileSync('web/app.js','utf8').replace("location.protocol==='safari-web-extension:'","true")
 await page.route('**/app.js',route=>route.fulfill({contentType:'text/javascript',body:app}))
 await page.addInitScript(()=>{
   window.calls=[]
   window.browser={runtime:{sendNativeMessage:async (id,msg)=>{
     if(!msg.op.startsWith('site'))return {error:'missing'}
     window.calls.push(msg.url)
     if(msg.op==='sitePage')return {url:msg.url,type:'text/html',bytes:btoa('<link rel="icon" href="/tiny.ico"><link rel="apple-touch-icon" href="/touch.png"><header><img src="https://other.invalid/ad-logo.jpg"><img class="logo" src="images/brand.svg"></header>')}
     const svg='<svg xmlns="http://www.w3.org/2000/svg" width="180" height="70"><rect width="180" height="70" fill="orange"/></svg>'
     return {url:msg.url,type:'image/svg+xml',bytes:btoa(msg.url.endsWith(".svg")?svg:svg.replaceAll("180","70"))}
   }}}
 })
 await page.goto('file://'+process.cwd()+'/web/index.html')
 await page.waitForSelector('#grid .tile')
 assert.deepEqual(await page.evaluate(()=>calls),[])
 const add=async url=>{
   await page.click('.add');await page.fill('#url',url);await page.click('.primary')
 }
 await add('https://shop.invalid/some/private/path?token=123')
 await page.waitForSelector('#grid .tile:last-child .mark img')
 assert.deepEqual(await page.evaluate(()=>calls),['https://shop.invalid/','https://shop.invalid/images/brand.svg'])
 await add('https://shop.invalid/test')
 await add('http://192.168.1.1')
 assert.equal(await page.evaluate(()=>calls.length),2)
 await page.context().setOffline(true)
 await page.reload()
 await page.waitForSelector('#grid .tile:nth-child(9) .mark img')
 assert.deepEqual(await page.evaluate(()=>calls),[])
 assert.equal(await page.locator('#grid .tile:nth-child(10) .mark img').count(),1)
 await page.context().setOffline(false)
 await page.locator('#grid .tile:last-child').click({button:'right'})
 assert.equal(await page.locator('#discover').count(),0)
 const chosen=await page.evaluate(async()=>discoverLogo('http://192.168.1.1'))
 const upload=page.waitForEvent('filechooser')
 await page.click('#pic')
 await (await upload).setFiles({name:'logo.png',mimeType:'image/png',buffer:Buffer.from(chosen.split(',')[1],'base64')})
 await page.waitForSelector('#iconPreview img')
 assert.equal(await page.locator('.iconEditor button').count(),2)
 assert.equal(await page.locator('#shot,#reset').count(),0)
 await page.click('.primary')
 assert.equal(await page.locator('#grid .tile:last-child .mark img').count(),1)
 for(const width of [1366,390,320]){
   await page.setViewportSize({width,height:800})
   const box=await page.locator('.settings').boundingBox()
   const add=await page.locator('.add').boundingBox()
   assert.equal(await page.locator('nav button').count(),2)
   assert.equal(await page.locator('.hide').count(),0)
   assert(box.y===add.y && box.x-add.x-add.width===(width<=420?8:10) && width-box.x-box.width<=26 && 800-box.y-box.height<=30)
 }
 await page.click('.settings')
 await page.uncheck('[data-k=siteLogos] input')
 assert.equal(await page.locator('#grid .tile:nth-child(9) .mark img').count(),0)
 assert.equal(await page.locator('#grid .tile:last-child .mark img').count(),1)
 assert.deepEqual(errors,[])
 console.log('logos: priority, host filter, cache, private host, manual and settings layout passed')
 }finally{await b.close()}
})()
