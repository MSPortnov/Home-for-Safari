const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
   const page=await b.newPage({locale:'ru-RU',reducedMotion:'reduce'})
   await page.context().setOffline(true)
   await page.goto('file://'+process.cwd()+'/web/index.html')
   await page.waitForSelector('.tile')
   for(const width of [1280,360]){
     await page.setViewportSize({width,height:800})
     for(const mode of ['glass','minimal','brand','preview']){
       const results=await page.evaluate(async mode=>{
         const item=state.items[0]
         const canvas=document.createElement('canvas')
         canvas.width=512;canvas.height=100
         const ctx=canvas.getContext('2d')
         ctx.font='bold 92px system-ui';ctx.fillStyle='white';ctx.fillText('Preview',5,85)
         item.pic=item.shot=canvas.toDataURL();item.mode=mode;item.name='Google'
         prefs().labels=true;render()
         edit(0)
         const a=grid.children[0],b=document.querySelector('#iconPreview')
         const size=el=>[el.offsetWidth,el.offsetHeight,getComputedStyle(el).borderRadius,getComputedStyle(el).backgroundColor,el.innerText]
         const result=[...[a,b].map(el=>[size(el),size(el.querySelector('.mark')),size(el.querySelector('span'))])]
         document.querySelector('#name').value='Draft'
         document.querySelector('#name').dispatchEvent(new Event('input'))
         if(b.innerText!=='Draft'||a.innerText!=='Google')throw Error('draft')
         return result
       },mode)
       console.log(width,mode,results[0][0],results[1][0])
       if(width===1280&&mode==='glass')await page.locator('dialog').screenshot({path:'preview.png'})
       assert.deepEqual(results[1],results[0])
       await page.keyboard.press('Escape')
     }
   }
 }finally{await b.close()}
})()
