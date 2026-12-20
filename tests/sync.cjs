const {readFileSync}=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
 const page=await b.newPage()
 const errors=[]
 page.on('pageerror',err=>errors.push(err.message))
 const app=readFileSync('web/app.js','utf8').replace("location.protocol==='safari-web-extension:'","true")
 await page.route('**/app.js',route=>route.fulfill({contentType:'text/javascript',body:app}))
 await page.addInitScript(()=>{
   window.calls=[]
   window.version='1'
   window.drop=true
   window.browser={runtime:{sendNativeMessage:async (id,msg)=>{
     window.calls.push(msg.op)
     if(msg.op==='movie'&&msg.offset===3&&window.drop){
       window.drop=false
       return undefined
     }
     if(msg.op==='info')return {version:window.version,size:5,imageSize:3}
     return {chunk:btoa('abc'.slice(0,msg.op==='poster'?3:5-msg.offset))}
   }}}
 })
 await page.goto('file://'+process.cwd()+'/web/index.html')
 await page.waitForFunction(()=>shared?.version==='1'&&!receiving)
 assert.deepEqual(await page.evaluate(()=>calls),['info','poster','movie','movie','movie','info'])
 await page.reload()
 await page.waitForFunction(()=>shared?.version==='1'&&!receiving)
 assert.deepEqual(await page.evaluate(()=>calls),['info'])
 await page.evaluate(async()=>{window.version='2';await syncWallpaper()})
 assert.equal(await page.evaluate(()=>shared.version),'2')
 await page.evaluate(async()=>{browser.runtime.sendNativeMessage=()=>Promise.reject(Error());await syncWallpaper()})
 assert.equal(await page.evaluate(()=>shared.version),'2')
 assert.deepEqual(errors,[])
 console.log('mid-transfer retry, cache, refresh, fallback passed')
 }finally{await b.close()}
})()
