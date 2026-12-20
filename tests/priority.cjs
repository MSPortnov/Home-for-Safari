const assert=require('node:assert/strict')
const {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.chromium})
 try{
 const page=await b.newPage()
 await page.goto('file://'+process.cwd()+'/web/index.html')
 await page.waitForSelector('.tile')
 const result=await page.evaluate(async()=>{
   const base='https://priority.invalid'
   const sizes=new Map()
   let html='<header><img class="logo" src="/low.png"></header><link rel="icon" sizes="512x512" href="/tiny.png"><link rel="icon" href="/large.png">'
   function raster(w,h){
     const c=document.createElement('canvas')
     c.width=w;c.height=h
     c.getContext('2d').fillRect(0,0,w,h)
     return new Promise(resolve=>c.toBlob(resolve))
   }
   siteAsset=async(origin,url,isPage)=>{
     if(isPage)return {url,blob:new Blob([html],{type:'text/html'})}
     const dims=sizes.get(new URL(url).pathname)
     if(!dims)throw Error('Missing fixture')
     return {url,blob:await raster(...dims)}
   }
   async function dims(pic){
     const img=new Image()
     img.src=pic;await img.decode()
     return [img.naturalWidth,img.naturalHeight]
   }
   sizes.set('/low.png',[48,12])
   sizes.set('/tiny.png',[16,16])
   sizes.set('/large.png',[192,192])
   const selected=[await dims(await discoverLogo(base))]
   await cachedAsset({format:2,pic:await resizeImage(await raster(16,16),512)},'site-logo:'+base)
   selected.push(await dims(await loadLogo(base)))
   sizes.delete('/large.png')
   sizes.set('/favicon.ico',[48,48])
   selected.push(await dims(await discoverLogo(base)))
   sizes.set('/low.png',[128,36])
   sizes.set('/tiny.png',[256,256])
   selected.push(await dims(await discoverLogo(base)))
   return selected
 })
 assert.deepEqual(result,[[192,192],[192,192],[48,48],[128,36]])
 console.log('Auto, cache migration, small-only fallback, wordmark passed')
 }finally{await b.close()}
})()
