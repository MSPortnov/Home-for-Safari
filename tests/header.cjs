const {readFileSync}=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
   const page=await b.newPage()
   await page.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:'<header><a data-testid="main-logo-shop" href="/"><svg viewBox="0 0 220 50" width="220" height="50"><path fill="var(--logo-color, white)" d="M0 0h220v50H0z"/></svg></a><img crossorigin="anonymous" alt="Shop" src="https://images.invalid/test.png"></header>'}):r.fulfill({contentType:'image/svg+xml',headers:{'access-control-allow-origin':'*'},body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="46"><rect width="200" height="46"/></svg>'}))
   await page.goto('https://shop.invalid/')
   const html=await page.evaluate(readFileSync('native/Header.js','utf8').replaceAll('\n',' '))
   assert(html.includes('data:image/png;base64,')&&html.includes('--logo-color'))
   console.log('Rendered SVG and CORS image passed')
 }finally{await b.close()}
})()
