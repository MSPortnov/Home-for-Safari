const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const probe=readFileSync('native/IconScan.swift','utf8').match(/do JavaScript "([^"]+)" in scanTab/)[1]
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
   const page=await b.newPage()
   let finish
   const response=new Promise(resolve=>finish=resolve)
   await page.route('https://test.invalid/**',async route=>{
     if(route.request().resourceType()==='document')return route.fulfill({contentType:'text/html',body:'<header><img width="220" height="32" src="/delayed.svg"></header>'})
     await response
     await route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="220" height="32"/>'})
   })
   await page.goto('https://test.invalid/',{waitUntil:'domcontentloaded'})
   assert.equal(await page.evaluate(probe),'loading')
   finish()
   await page.waitForLoadState('load')
   assert.equal(await page.evaluate(probe),'ready')
   console.log('Delayed header readiness passed')
 }finally{await b.close()}
})()
