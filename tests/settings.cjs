const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
 const page=await b.newPage()
 await page.context().setOffline(true)
 const errors=[]
 page.on('pageerror',err=>errors.push(err.message))
 let backup, writes=0
 await page.exposeFunction('getCopy',()=>backup)
 await page.exposeFunction('putCopy',value=>{backup=value;writes++})
 await page.addInitScript(()=>{
   window.browser={storage:{local:{get:async k=>({[k]:await getCopy()}),set:obj=>putCopy(obj.homeForSafariBackupV1)}}}
 })
 await page.goto('file://'+process.cwd()+'/web/index.html')
 await page.waitForSelector('#grid .tile')
 assert.equal(writes,0)
 await page.click('.add');await page.fill('#url','example.org');await page.click('.primary')
 await page.click('.settings');await page.check('[data-k=clock] input')
 await page.evaluate(()=>lastWrite)
 assert.equal(JSON.parse(backup).items.length,9)
 assert.equal(JSON.parse(backup).prefs.clock,true)
 await page.evaluate(()=>localStorage.removeItem('home-safari-v1'))
 await page.reload()
 await page.waitForSelector('time',{timeout:3000})
 assert.equal(await page.locator('#grid .tile').count(),9)
 backup=undefined
 await page.reload()
 await page.waitForSelector('time',{timeout:3000})
 await page.evaluate(()=>lastWrite)
 assert.equal(JSON.parse(backup).items.length,9)
 assert.deepEqual(errors,[])
 console.log('Recovered favorites and clock after losing either storage')
 }finally{await b.close()}
})()
