const {readFileSync}=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
 const page=await b.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const app=readFileSync('web/app.js','utf8').replace("location.protocol==='safari-web-extension:'","true")
 await page.route('**/app.js',route=>route.fulfill({contentType:'text/javascript',body:app}))
 await page.addInitScript(()=>{
   const image='<svg xmlns="http://www.w3.org/2000/svg" width="244" height="37" viewBox="0 0 244 37"><rect width="244" height="37" fill="#fcaf17"/></svg>'
   window.encoded='data:image/svg+xml;base64,'+btoa(image)
   window.browser={runtime:{sendNativeMessage:async (_,msg)=>{
     if(msg.op==='sitePage')return {url:msg.origin+'/forum/index.php',type:'text/html',bytes:btoa(msg.origin.includes('example')?'<div id="logo"><a href="index.php"><img class="site-logo" src="https://static.example.cc/logo/main.svg"></a></div>':msg.origin.includes('sheet')?'<link href="/assets/main.css" rel="stylesheet">':'<html></html>')}
     if(msg.op==='siteStyle')return {url:msg.url,type:'text/css',bytes:btoa('.top__header-logo:before{background-image:url('+encoded+')}')}
     if(msg.url==='https://static.example.cc/logo/main.svg')return {url:msg.url,type:'image/svg+xml',bytes:btoa(image)}
     return {error:'missing'}
   }}}
 })
 await page.goto('file://'+process.cwd()+'/web/index.html')
 await page.waitForSelector('.tile')
 const result=await page.evaluate(async()=>{
   const outputs=[]
   for(const base of ['https://example.org','https://sheet.invalid']){
     const pic=await discoverLogo(base)
     const img=new Image()
     img.src=pic;await img.decode()
     outputs.push(img.naturalWidth/img.naturalHeight)
   }
   for(const bad of ['https://static.other.com/logo.svg','https://localhost/logo.svg','http://static.example.cc/logo.png','https://static.example.cc:8888/a.png']){
     if(siteURL(bad,'https://example.org','https://example.org'))throw Error('unsupported host '+bad)
   }
   return outputs
 })
 assert(result.every(value=>value>6.5&&value<6.7))
 await page.evaluate(()=>{
   edit(undefined,{url:'https://sheet.invalid/',name:'Demo'})
 })
 await page.click('.primary')
 await page.waitForSelector('.tile:last-child .mark img',{timeout:3000})
 await page.reload()
 await page.waitForSelector('.tile:last-child .mark img',{timeout:3000})
 const themed=await page.evaluate(async()=>{
   const page=new URL('http://device.invalid:8080/start/')
   const requests=[],found=[]
   localPost=async(path,msg)=>{
     requests.push(msg.url)
     return {paths:['/themes/login.css']}
   }
   siteAsset=async(origin,url)=>({url,blob:new Blob(['.logo{background:url("img/icon_logo_device.svg?12")}'],{type:'text/css'})})
   await tabStyles('<script src="js/login.js?v=2"></script><script src="https://other.invalid/theme.js"></script>',page,()=>true,entries=>found.push(...entries.map(([url])=>url)))
   return {requests,found}
 })
 assert.deepEqual(themed.requests,['http://device.invalid:8080/start/js/login.js?v=2'])
 assert(themed.found.includes('http://device.invalid:8080/themes/img/icon_logo_device.svg?12'))
 const paint=await page.evaluate(async()=>{
   const base='https://shop.invalid'
   const html='<svg viewBox="0 0 220 50"><path fill="var(--logo-color, white)" d="M0 0h220v50H0z"/></svg>'
   const [word]=logoCandidates(html,base,base)[0]
   return [(await word.text()).includes('fill="white"'),(await decodeCandidate(base,word)).width]
 })
 assert.deepEqual(paint,[true,512])
 assert.deepEqual(errors,[])
 console.log('Redirect, matching static host, linked CSS and embedded SVG passed')
 }finally{await b.close()}
})()
