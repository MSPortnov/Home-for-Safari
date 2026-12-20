const assert=require('node:assert/strict')
const {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
 const page=await b.newPage({viewport:{width:990,height:540},deviceScaleFactor:2})
 await page.context().setOffline(true)
 const errors=[]
 page.on('pageerror',err=>errors.push(err.message))
 await page.goto('file://'+process.cwd()+'/web/index.html')
 await page.waitForSelector('.tile')
 const results=await page.evaluate(async()=>{
   const base='https://test.invalid'
   const svg=(w,h)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect fill="white" width="${w}" height="${h}"/></svg>`
   const dimensions=async pic=>{
     const image=new Image()
     image.src=pic
     await image.decode()
     return image.naturalWidth/image.naturalHeight
   }
   const responses=new Map()
   const image=(w,h)=>new Blob([svg(w,h)],{type:'image/svg+xml'})
   let html=''
   siteAsset=async(origin,url,isPage)=>{
     if(isPage)return {url,blob:new Blob([html],{type:'text/html'})}
     if(!responses.has(url))throw Error('Missing fixture')
     return {url,blob:responses.get(url)}
   }
   html='<a href="/" class="logo"><div class="mobile-img">'+svg(30,21)+'</div><div class="desktop-img">'+svg(190,25)+'</div></a>'
   const inline=await discoverLogo(base)
   html='<header><img class="logo" src="/square.svg"><img class="logo" src="/full.svg"></header>'
   responses.set(base+'/square.svg',image(40,40))
   responses.set(base+'/full.svg',image(280,40))
   const wide=await discoverLogo(base)
   html='<style>.logo {background:url('+wide+') center no-repeat;}</style>'
   const css=await discoverLogo(base)
   html='<svg><symbol id="brand" viewBox="0 0 180 30"><path d="M0 0H180V30H0Z"/></symbol></svg><header><svg class="logo"><use href="#brand"/></svg></header>'
   const symbol=await discoverLogo(base)
   state.items=['sportmaster.ru','4pda.to','4pda.ru','google.com'].map(domain=>({url:'https://'+domain,name:brands[domain][0]}))
   prefs().mode='brand'
   render()
   await Promise.all([...grid.querySelectorAll('img')].map(img=>img.decode()))
   return Promise.all([inline,wide,css,symbol].map(dimensions))
 })
 console.log('width/height',results)
 for(const [i,target] of [7.6,7,7,6].entries())assert(Math.abs(results[i]-target)<.13)
 await page.locator('#grid').screenshot({path:'wordmarks.png'})
 for(const w of [990,390,320]){
   await page.setViewportSize({width:w,height:630})
   for(const mode of ['glass','minimal','brand']){
     assert(await page.evaluate(async mode=>{
       prefs().mode=mode;render()
       await Promise.all([...grid.querySelectorAll('img')].map(img=>img.decode()))
       return [...grid.querySelectorAll('.mark>*')].every(el=>{
         const rect=el.getBoundingClientRect(),tile=el.closest('.tile').getBoundingClientRect()
         return rect.width>0&&rect.left>=tile.left&&rect.right<=tile.right&&rect.top>=tile.top&&rect.bottom<=tile.bottom
       })
     },mode))
   }
 }
 assert.deepEqual(errors,[])
 }finally{await b.close()}
})()
