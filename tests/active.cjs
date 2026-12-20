const {readFileSync}=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
   const page=await b.newPage()
   const origin='http://device.local:8080'
   const path='/cgi-bin/loginTheme/theme1/images/icon_logo_qnap.svg?1794599733'
   const css='.mast{height:32px;background:url("'+path+'")}'
   await page.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:'<style>'+css+'</style><form><div class="mast"></div></form>'}):r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="32"><rect width="160" height="32"/></svg>'}))
   await page.goto(origin)
   await page.addScriptTag({content:readFileSync('web/popup.js','utf8').split('const inExtension')[0]})
   const result=await page.evaluate(()=>activeArtwork(location.origin))
   assert.match(result.artwork[0],/^data:image\/svg\+xml;base64,/)
   await page.setContent('<header><a href="/"><div hidden><svg viewBox="0 0 30 20"><rect width="30" height="20"/></svg></div><svg viewBox="0 0 190 25"><rect width="190" height="25"/></svg></a></header><a href="/brands/sample"><img class="logo" src="/wrong.png"></a><div class="brand-carousel"><img class="logo" src="/other.png"></div>')
   const header=await page.evaluate(()=>activeArtwork(location.origin))
   assert.equal(header.artwork.length,2)
   assert(header.artwork.every(src=>src.startsWith('data:image/svg+xml')))
   await page.setContent('<img alt="Device" src="/one.png" srcset="/two.png 2x" class="random" width="160" height="32">')
   const requests=[]
   page.on('request',req=>requests.push(req.url()))
   const named=await page.evaluate(()=>activeArtwork(location.origin))
   assert.equal(named.artwork.length,1)
   assert(requests.includes(origin+'/two.png'))
   assert(requests.includes(origin+'/one.png'))
   await page.setContent('<header><a href="/sale/final"><img alt="Device" src="/campaign.png" crossorigin="anonymous" width="160" height="32"></a></header>')
   await page.evaluate(()=>document.images[0].decode())
   await page.route('**/*',r=>r.abort())
   const direct=await page.evaluate(()=>loadedHeader(location.origin))
   assert.equal(direct.length,1)
   assert.match(direct[0],/^data:image\/png;base64,/)
   assert.deepEqual(await page.evaluate(()=>loadedHeader('https://other.invalid')),[])
   assert((await page.evaluate(()=>activeArtwork(location.origin))).artwork.includes(origin+'/campaign.png'))
   await page.unroute('**/*')
   await page.goto('file://'+process.cwd()+'/web/index.html')
   assert.equal(await page.evaluate(({origin,css})=>logoCandidates('',origin,origin,[{url:origin+'/css/a.css',text:css}])[0][0],{origin,css}),origin+path)
   const ratio=await page.evaluate(async()=>{
     const markup='<a href="/" class="logo"><span class="logo-icon"><svg viewBox="0 0 32 32"><rect width="32" height="32"/></svg></span><span class="logo-text"><span>Some</span><span>Company</span></span></a>'
     return (await decodeCandidate(location.origin,logoCandidates(markup,'https://example.org','https://example.org')[0][0])).ratio
   })
   assert(ratio>3)
   await page.addInitScript(()=>{
     window.calls=0
     const item={pic:'old',name:'device',url:'https://device.test/'}
     window.data={homeForSafariBackupV1:JSON.stringify({prefs:{lang:'ru'},items:[{name:'Folder',items:[item]}]})}
     window.browser={storage:{local:{get:async()=>data,set:async obj=>Object.assign(data,obj)}},
       tabs:{query:async()=>[{id:1,url:'https://device.test/login'}]},
       scripting:{executeScript:async({func})=>{
         if(func.name==="loadedHeader")return [{result:[]}]
         calls++
         const c=document.createElement('canvas')
         c.width=320;c.height=12000
         const ctx=c.getContext('2d')
         ctx.fillStyle='red';for(let i=0;i<120;i++)ctx.fillRect(20,20+100*i,60,60)
         const word='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100"/></svg>'
         const strip=c.toDataURL()
         function png(w,h){
           c.width=w;c.height=h
           ctx.fillStyle='blue';ctx.fillRect(0,0,w,h)
           return c.toDataURL()
         }
         return [{result:{artwork:['data:image/svg+xml;base64,'+btoa(word),strip,png(280,88),png(200,63),png(16,16),png(200,63)],pairs:[[0,1,120]]}}]
       }}}
   })
   await page.goto('file://'+process.cwd()+'/web/popup.html')
   await page.waitForSelector('#update:enabled')
   assert.equal(await page.evaluate(()=>calls),0)
   await page.click('#update')
   await page.waitForSelector('#choices button:nth-child(5)',{timeout:3000})
   assert.equal(await page.evaluate(()=>calls),1)
   const stored=()=>page.evaluate(()=>JSON.parse(data.homeForSafariBackupV1).items[0].items[0].pic)
   assert.equal(await stored(),'old')
   await page.click('#keep')
   assert.equal(await stored(),'old')
   await page.click('#update')
   await page.waitForSelector('#choices button:nth-child(5)')
   const first=await page.locator('#sample').getAttribute('src')
   assert(await page.evaluate(()=>document.querySelector('img').naturalWidth/document.querySelector('img').naturalHeight>3.7))
   const sizes=await page.locator('#choices button:visible small').allTextContents()
   assert.deepEqual(sizes.slice(-3),['280 × 88','200 × 63','16 × 16'])
   await page.locator('#choices button').filter({hasText:'200 × 63'}).click()
   const pic=await page.locator('#sample').getAttribute('src')
   assert.notEqual(pic,first)
   assert.equal(await stored(),'old')
   await page.click('#confirm')
   await page.waitForSelector('#preview[hidden]',{state:'attached'})
   assert.equal(await stored(),pic)
   await page.evaluate(pic=>{
     browser.scripting.executeScript=async({func})=>{
       if(func.name==='loadedHeader')return [{result:[pic]}]
       throw Error('supplementary scan unavailable')
     }
   },direct[0])
   await page.click('#update')
   await page.waitForSelector('#sample:visible',{timeout:3000})
   assert.equal(await page.locator('#sample').getAttribute('src'),direct[0])
   await page.click('#keep')
   assert.equal(await stored(),pic)
   console.log('Toolbar, appliance CSS and compound marks passed')
 }finally{await b.close()}
})()
