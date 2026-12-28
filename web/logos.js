'use strict'
function staticAssetHost(url,source){
 if(url.protocol!=='https:'||url.port||source.port)return false
 const parts=url.hostname.split('.'),domain=host(source),labels=domain.split('.')
 if(parts.length<3||labels.length<2||!['www','static','cdn','assets','img','images','media'].includes(parts[0]))return false
 const brand=labels.at(-2),tld=parts.at(-1)
 if(!/^[a-z]+$/.test(tld)||['local','internal','localhost','lan','home'].includes(tld))return false
 return url.hostname.endsWith('.'+domain)||(brand.length>=4&&/[a-z]/.test(brand)&&parts.length===3&&parts[1]===brand)
}
function siteURL(raw,base,origin){
 if(!raw?.trim()||raw.startsWith('#'))return null
 try{
   const url=new URL(raw,base), source=new URL(origin)
   if(url.username||url.password||url.port!==source.port)return null
   if(url.protocol!==source.protocol&&!(source.protocol==='http:'&&url.protocol==='https:'))return null
   if(host(url)!==host(source)&&!staticAssetHost(url,source))return null
   url.hash=''
   return url.href
 }catch{return null}
}
function logoShape(node){
 const view=node.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
 const width=view?.[2]||parseFloat(node.getAttribute('width'))
 const height=view?.[3]||parseFloat(node.getAttribute('height'))
 return width>0&&height>0?width/height:0
}
// Treat inline artwork only as a stand-alone image, never as live page markup.
function inlineLogo(svg,doc){
 let src=svg
 const ref=svg.querySelector('use')?.getAttribute('href')||svg.querySelector('use')?.getAttribute('xlink:href')
 if(ref?.startsWith('#'))src=doc.getElementById(ref.slice(1))||svg
 const shape=logoShape(src)||logoShape(svg)
 if(!shape||shape>30||shape<.15)return
 const copy=document.createElementNS('http://www.w3.org/2000/svg','svg')
 const elements=new Set('g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask text tspan'.split(' '))
 const attrs=new Set('viewBox id d x y x1 y1 x2 y2 width height cx cy r rx ry fx fy transform points opacity fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity clip-path clip-rule mask gradientUnits gradientTransform offset stop-color stop-opacity font-size font-weight font-family text-anchor'.split(' '))
 function copyFrom(source,target,depth){
   if(depth>32)return
   for(const a of source.attributes){
     if(!attrs.has(a.name)||(/url\s*\(/i.test(a.value)&&!/^url\(#[\w.-]+\)$/.test(a.value)))continue
     const fallback=/^(fill|stroke)$/.test(a.name)&&a.value.match(/^var\(\s*--[\w-]+\s*,\s*(#[\da-f]{3,8}|[a-z]+)\s*\)$/i)
     target.setAttribute(a.name,fallback?fallback[1]:a.value)
   }
   for(const node of source.childNodes){
     if(node.nodeType===3&&['text','tspan'].includes(source.localName))target.append(node.textContent)
     if(!elements.has(node.localName))continue
     const child=document.createElementNS(copy.namespaceURI,node.localName)
     copyFrom(node,child,depth+1)
     target.append(child)
   }
 }
 copyFrom(src,copy,0)
 if(!copy.querySelector('path,rect,circle,ellipse,line,polygon,polyline,text'))return
 if(!copy.hasAttribute('viewBox')){
   const view=svg.getAttribute('viewBox')||[0,0,parseFloat(src.getAttribute('width')),parseFloat(src.getAttribute('height'))].join(' ')
   if(view.includes('NaN'))return
   copy.setAttribute('viewBox',view)
 }
 copy.setAttribute('width',Math.round(Math.min(1,shape)*512))
 copy.setAttribute('height',Math.round(Math.min(1,1/shape)*512))
 return new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'})
}
// Some mastheads put a square SVG and the name in separate sibling elements.
// Render just those elements, using textContent rather than live page HTML.
function combinedMark(icon,svg,styleText){
 const container=svg.closest('a')||svg.closest('[role="banner"], [class*="logo" i]')
 if(!container||!icon||svg!==container.querySelector('svg'))return
 const text=container.querySelector('[class*="text" i],[class*="wordmark" i],[class*="name" i]')
 if(!text||text.closest('svg')||text.textContent.trim().length>40)return
 const name=text.textContent.trim()
 if(!name||!/[\p{L}\p{N}]/u.test(name))return
 const classes=new Map()
 for(const rule of styleText.split('}')){
   const split=rule.lastIndexOf('{')
   if(split<0)continue
   const selector=rule.slice(0,split).trim()
   if(!/^\.[\w-]+$/.test(selector))continue
   const declarations=rule.slice(split+1)
   const color=declarations.match(/(?:^|;)\s*color:\s*(#[\da-f]{3,8})(?=\s*(?:;|$))/i)
   if(color)classes.set(selector.slice(1),color[1])
 }
 const parts=[...text.childNodes].map(n=>({
   label:n.textContent.replace(/\s+/g,' '),
   color:[...(n.classList||[])].map(c=>classes.get(c)).find(Boolean)||'#fff'
 })).filter(p=>p.label)
 if(parts.length&&parts.length<=12)return {icon,parts}
}
async function renderCombined({icon,parts}){
 const image=new Image(),src=URL.createObjectURL(icon)
 try{
   image.src=src
   await image.decode()
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   const font='600 60px -apple-system, system-ui, sans-serif'
   ctx.font=font
   const width=Math.ceil(parts.reduce((sum,p)=>sum+ctx.measureText(p.label).width,0))
   canvas.width=width+128;canvas.height=104
   ctx.drawImage(image,4,4,96,96)
   ctx.font=font
   ctx.textBaseline='middle'
   let x=124
   for(const part of parts){
     ctx.fillStyle=part.color
     ctx.fillText(part.label,x,52)
     x+=ctx.measureText(part.label).width
   }
   return new Promise((resolve,reject)=>canvas.toBlob(data=>data?resolve(data):reject(Error('logo'))))
 }finally{URL.revokeObjectURL(src)}
}
function logoCandidates(html,base,origin,sheets=[]){
 const fragment=document.createElement('template')
 fragment.innerHTML=html
 const doc=fragment.content
 const path=siteURL(doc.querySelector('base[href]')?.getAttribute('href'),base,origin)||base
 const found=new Map()
 function add(raw,priority,relative=path){
   if(!raw)return
   let url=raw
   if(typeof raw==='string'&&!/^data:image\/(png|webp|jpeg|gif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(raw))url=siteURL(raw,relative,origin)
   if(url)found.set(url,Math.max(priority,found.get(url)||0))
 }
 function unrelated(node){
   const link=node.closest('a[href]')
   if(link){
     try{
       const url=new URL(link.getAttribute('href'),path)
       if(host(url)!==host(origin)||url.pathname!==new URL(base).pathname&&!/^\/(?:(?:[a-z]{2}(?:-[a-z]{2})?|forum|home|portal)\/?)?(?:index\.\w+)?$/i.test(url.pathname))return true
     }catch{return true}
   }
   for(let p=node;p;p=p.parentElement){
     if(/partner|sponsor|payment|product|catalog|carousel|seller|merchant|brands|brand[-_]?logo|logo[-_]?brand|manufacturer|vendor|logout/i.test([p.id,p.getAttribute('class')].join(' ')))return true
     if(p===link||p.matches('header,[role=banner]'))break
   }
   return false
 }
 function background(css,relative=path,named=false){
   const pattern=/(?:background(?:-image)?|mask-image|content)\s*:[^;{}]*?url\(\s*["']?([^"')\s]+)["']?\s*\)/gi
   for(const match of css.matchAll(pattern)){
     const file=match[1].split(/[?#]/)[0].split('/').pop()
     if(/(?:logo(?!ut)|wordmark)[\w.-]*\.(?:svg|png|webp|jpe?g)$/i.test(file))add(match[1],120,relative)
     else if(named)add(match[1],108,relative)
   }
 }
 function scanCSS(text,url){
   for(const rule of text.split('}')){
     const start=rule.lastIndexOf('{')
     if(start<0)continue
     const selector=rule.slice(0,start)
     if(/partner|sponsor|payment|footer|product|catalog|brands|brand[-_]?logo|logo[-_]?brand|vendor|seller/i.test(selector))continue
     const named=/[.#][\w-]*(?:logo|wordmark)(?!ut)[\w-]*/i.test(selector)
     background(rule.slice(start+1),url,named)
   }
 }
 const styles=[...doc.querySelectorAll('style')].map(style=>style.textContent)
 for(const style of styles)scanCSS(style,path)
 for(const sheet of sheets)scanCSS(sheet.text,sheet.url)
 for(const node of doc.querySelectorAll('[style]')){
   if(!unrelated(node))background(node.getAttribute('style'),path,/logo|логотип/i.test([node.id,node.getAttribute('class')].join(' ')))
 }
 for(const meta of doc.querySelectorAll('meta[property="og:logo"],meta[itemprop="logo"]'))add(meta.content,100)
 for(const node of doc.querySelectorAll('script[type="application/ld+json"]')){
   try{
     const obj=JSON.parse(node.textContent)
     for(const org of [obj].flat().concat(obj?.['@graph']||[])){
       if(!['Organization','Corporation','WebSite','LocalBusiness'].includes(org?.['@type']))continue
       add(typeof org.logo==='string'?org.logo:org.logo?.url,100)
     }
   }catch{}
 }
 for(const img of doc.querySelectorAll('img,svg,picture source')){
   const src=img.getAttribute('data-src')||img.getAttribute('src')||img.getAttribute('srcset')?.split(',')[0].trim().split(/\s+/)[0]
   if(unrelated(img)||/(?:brands?|products?|catalog)\//i.test(src||''))continue
   const context=[img,img.parentElement,img.parentElement?.parentElement]
   const description=context.map(n=>[n?.id,n?.getAttribute('class'),n?.getAttribute('aria-label')].join(' ')).join(' ')+' '+[img.alt,src,img.querySelector('use')?.getAttribute('href')].join(' ')
   const header=img.closest('header,nav,[role=banner],a[href="/"]')
   const logoPaint=img.localName==='svg'&&img.querySelector('[fill*="logo" i],[stroke*="logo" i],[style*="--logo" i]')
   const named=logoPaint||/logo|логотип|wordmark/i.test(description)||
      (header&&host(origin).split('.')[0].length>=3&&img.alt?.trim().toLowerCase()===host(origin).split('.')[0])
   if(!named&&!(header&&img.localName==='svg'&&logoShape(img)>=2.5&&img.querySelector('path')&&!img.closest('button'))&&img.getAttribute('itemprop')!=='logo'&&!(header&&img.closest('a[href="/"]')&&logoShape(img)>1.65))continue
   if(img.closest('footer,article')&&!header)continue
   let score=header?116:103
   if(/desktop|wordmark|horizontal|full[-_]?logo/i.test(description))score+=15
   if(/mobile|compact|avatar|favicon/i.test(description))score-=22
   if(logoShape(img)>1.65)score+=18
   if(img.localName==='svg'){
     const icon=inlineLogo(img,doc)
     if(icon&&named&&logoShape(img)<1.65&&header){
       const combined=combinedMark(icon,img,styles.join('}'))
       if(combined)add(combined,score+30)
     }
     if(icon&&named&&logoShape(img)>=1.65){
       const layer=img.parentElement?.querySelector('img')
       const src=layer?.getAttribute('srcset')?.split(',').pop().trim().split(/\s+/)[0]||layer?.getAttribute('src')
       const badge=siteURL(src,path,origin)
       if(badge&&/poster|layer|sprite/i.test([src,layer.className,layer.parentElement.className].join(' ')))add({word:icon,badge,frames:Number(layer.style.animationTimingFunction.match(/steps\(\s*(\d+)/i)?.[1])},score+60)
     }
     add(icon,score)
   }
   else {
     add(src,score)
     if(named)for(const part of (img.getAttribute('srcset')||'').split(',').slice(0,4))add(part.trim().split(/\s+/)[0],score)
   }
 }
 for(const link of doc.querySelectorAll('link[href]')){
   const rel=link.getAttribute('rel')?.toLowerCase().split(/\s+/)||[]
   const href=link.getAttribute('href')
   if(rel.some(r=>r.startsWith('apple-touch-icon')))add(href,70)
   else if(rel.includes('icon')){
     const sizes=(link.getAttribute('sizes')||'').match(/\d+(?=x)/gi)||[]
     const large=sizes.some(s=>Number(s)>=96)
     add(href,/\.svg($|\?)/i.test(href)||link.type==='image/svg+xml'?78:large?68:60)
   }else if(rel.includes('mask-icon'))add(href,40)
 }
 add(new URL('/apple-touch-icon.png',base).href,30)
 add(new URL('/favicon.ico',base).href,20)
 return [...found].sort((a,b)=>b[1]-a[1]).slice(0,8)
}
async function siteAsset(origin,url,page,style=false){
 if(inExtension||window.standalone){
   const msg={op:page?'sitePage':style?'siteStyle':'siteImage',origin,url}
   const runtime=globalThis.browser?.runtime
   const response=window.standalone?await localPost("/asset",msg):runtime.sendNativeMessage
     ?await runtime.sendNativeMessage('ru.mportnov.HomeForSafari',msg)
     :await runtime.sendMessage({aerialRequest:msg})
   if(!response?.bytes||!siteURL(response.url,origin,origin))throw Error('asset')
   const bytes=Uint8Array.from(atob(response.bytes),c=>c.charCodeAt(0))
   return {blob:new Blob([bytes],{type:response.type}),url:response.url}
 }
 // Safari's file page can read only resources permitted by the site's CORS policy.
 const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(6000)})
 if(!response.ok&&!(page&&[401,403].includes(response.status)))throw Error('asset')
 const reader=response.body.getReader(),pieces=[]
 let remaining=page?2*1024*1024:480*1024
 try{
   while(remaining>0){
     const {done,value}=await reader.read()
     if(done)break
     pieces.push(value.subarray(0,remaining))
     remaining-=value.length
   }
 }finally{await reader.cancel()}
 if(!page&&!style&&remaining<0)throw Error('size')
 return {blob:new Blob(pieces,{type:response.headers.get('Content-Type')||''}),url}
}
// Explicit editor searches can inspect styles loaded by a login or theme script.
async function tabStyles(markup,source,active,scan){
 const tree=document.createElement('template')
 tree.innerHTML=markup
 const origin=source.origin
 const base=siteURL(tree.content.querySelector('base[href]')?.getAttribute('href'),source.href,origin)||source.href
 const urls=new Set()
 async function sheet(raw){
   const url=siteURL(raw,base,origin)
   if(!active()||!url||urls.has(url)||urls.size>=8)return
   urls.add(url)
   try{
     const css=await siteAsset(origin,url,false,true)
     if(!active()||!css.blob.type.startsWith('text/css'))return
     const entries=logoCandidates('',source.href,origin,[{url:css.url,text:await css.blob.text()}])
     await scan(entries.filter(([,score])=>score>=80),origin)
   }catch{}
 }
 const links=[...tree.content.querySelectorAll('link[rel~="stylesheet" i][href]')].map(n=>n.getAttribute('href'))
 const scripts=[...tree.content.querySelectorAll('script[src]')].map(n=>siteURL(n.getAttribute('src'),base,origin))
   .filter(url=>url&&new URL(url).origin===origin&&/(?:login|theme|signin|branding|header)[^/]*[.]m?js$/i.test(new URL(url).pathname))
 const tasks=links.slice(0,5).map(sheet)
 for(const url of [...new Set(scripts)].slice(0,2)){
   const message={op:'styleLinks',origin,url}
   tasks.push((inExtension?extensionState(message):localPost('/asset',message)).then(({paths})=>Promise.all(paths.map(sheet))).catch(()=>{}))
 }
 await Promise.all(tasks)
}
async function siteCandidates(origin){
 let html='',base=origin+'/'
 try{
   const page=await siteAsset(origin,base,true)
   html=await page.blob.text()
   base=page.url
 }catch{}
 const tree=document.createElement('template')
 tree.innerHTML=html
 const path=siteURL(tree.content.querySelector('base[href]')?.getAttribute('href'),base,origin)||base
 const links=[...tree.content.querySelectorAll('link[rel~="stylesheet" i][href]')]
   .map(node=>siteURL(node.getAttribute('href'),path,origin)).filter(Boolean)
 const rank=url=>/header|brand|logo|main|global|layout|common|login|theme/i.test(url)?1:0
 const urls=[...new Set(links)].sort((a,b)=>rank(b)-rank(a)).slice(0,3)
 const sheets=await Promise.all(urls.map(async url=>{
   try{
     const css=await siteAsset(origin,url,false,true)
     if(css.blob.type.startsWith('text/css'))return {url:css.url,text:await css.blob.text()}
   }catch{}
 }))
 return logoCandidates(html,base,origin,sheets.filter(Boolean))
}
async function decodeCandidate(origin,candidate,frames){
 if(candidate.word)return joinLayers(origin,candidate)
 let blob
 if(candidate.icon)blob=await renderCombined(candidate)
 else if(candidate instanceof Blob)blob=candidate
 else if(candidate.startsWith('data:')){
   // All image data URLs reaching this decoder are base64. Avoid a fetch
   // of data: URLs, which can be disallowed by an extension's connect-src.
   const comma=candidate.indexOf(',')
   const mime=candidate.slice(5,comma).split(';')[0]
   blob=new Blob([Uint8Array.from(atob(candidate.slice(comma+1)),c=>c.charCodeAt(0))],{type:mime})
 }
 else blob=(await siteAsset(origin,candidate,false)).blob
 return resizeImage(blob,512,true,frames)
}
// Rank by decoded pixels, not filenames, HTML sizes or response order.
// Vector artwork is rendered at 512 px before it enters the comparison.
function iconQuality(width,height,priority){
 const wide=width/height>=1.65
 const small=wide ? width<128||height<20 : Math.min(width,height)<96
 const tier=small?0:wide?3:priority>=80?2:1
 const pixels=Math.min(512,Math.sqrt(width*height))
 return {small,tier,rank:tier*1000+pixels+priority/200}
}
async function discoverLogo(origin,queue){
 let best
 for(const [candidate,priority] of queue||await siteCandidates(origin)){
   // Only a full-size logo can rule out the remaining favicon fallbacks.
   if(best?.tier>=2&&priority<80)break
   try{
     const result=await decodeCandidate(origin,candidate)
     const quality=iconQuality(result.width,result.height,priority)
     if(!best||quality.rank>best.rank)best={...quality,pic:result.pic}
     if(quality.tier===3&&(candidate.word||result.width>=384&&!queue))break
   }catch{}
 }
 return best?.pic
}
async function resizeImage(blob,size,details=false,frames=1){
 // An SVG without intrinsic dimensions can otherwise get a 300×150 viewport.
 if(blob.type.startsWith('image/svg+xml')){
   const svg=new DOMParser().parseFromString(await blob.text(),'image/svg+xml').documentElement
   svg.querySelectorAll('foreignObject').forEach(node=>node.remove())
   const aspect=logoShape(svg)
   if(svg.localName==='svg'&&aspect>=.15&&aspect<=30&&svg.hasAttribute('viewBox')){
     svg.setAttribute('width',Math.round(Math.min(1,aspect)*512))
     svg.setAttribute('height',Math.round(Math.min(1,1/aspect)*512))
     blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'})
   }
 }
 const img=new Image(),url=URL.createObjectURL(blob)
 try{
 img.src=url;await img.decode()
 let width=img.naturalWidth,height=img.naturalHeight
 // Crop a CSS steps() sprite before scaling, while each frame is still sharp.
 if(Number.isInteger(frames)&&frames>1&&frames<=512){
   if(height>width*2&&height%frames===0)height/=frames
   else if(width>height*5&&width%frames===0)width/=frames
 }
 if(!width||!height)throw Error('Empty image')
 const scale=Math.min(blob.type.startsWith('image/svg+xml')?Infinity:1,size/Math.max(width,height))
 const c=document.createElement('canvas')
 c.width=Math.max(1,Math.round(width*scale));c.height=Math.max(1,Math.round(height*scale))
 const ctx=c.getContext('2d')
 ctx.drawImage(img,0,0,width,height,0,0,c.width,c.height)
 if(details&&!ctx.getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0))throw Error('Transparent image')
 const pic=size===640?c.toDataURL('image/jpeg',.78):c.toDataURL()
 return details?{pic,ratio:width/height,width:c.width,height:c.height}:pic
 }finally{URL.revokeObjectURL(url)}
}
// Some headers position a transparent poster over a separate SVG wordmark.
// Accept only a compact mark on the left, never a full banner or sprite sheet.
async function joinLayers(origin,{word,badge,frames}){
 const [letters,poster]=await Promise.all([decodeCandidate(origin,word),decodeCandidate(origin,badge,frames)])
 const a=new Image(),b=new Image()
 a.src=letters.pic;b.src=poster.pic
 await Promise.all([a.decode(),b.decode()])
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 canvas.width=b.width;canvas.height=b.height
 ctx.drawImage(b,0,0)
 const pixels=ctx.getImageData(0,0,b.width,b.height).data
 let left=b.width,top=b.height,right=-1,bottom=-1
 for(let y=0;y<b.height;y++)for(let x=0;x<b.width;x++){
   if(pixels[(y*b.width+x)*4+3]<8)continue
   left=Math.min(x,left);right=Math.max(x,right)
   top=Math.min(y,top);bottom=Math.max(y,bottom)
 }
 const w=right-left+1,h=bottom-top+1
 if(right>=b.width*.48||h<8||w/h<.55||w/h>1.65||a.width/a.height<1.65)throw Error('Not a prefix')
 const width=Math.round(w/h*a.height*.86)
 canvas.width=width+a.width;canvas.height=a.height
 ctx.drawImage(a,width,0)
 // Unstyled black lettering loses contrast on dark glass.
 const text=ctx.getImageData(width,0,a.width,a.height).data
 if(!text.some((v,i)=>i%4!==3&&v>24)){
   ctx.globalCompositeOperation='source-in'
   ctx.fillStyle='white'
   ctx.fillRect(width,0,a.width,a.height)
   ctx.globalCompositeOperation='source-over'
 }
 ctx.drawImage(b,left,top,w,h,0,a.height*.07,width,a.height*.86)
 return resizeImage(await new Promise(resolve=>canvas.toBlob(resolve)),512,true)
}

function extensionState(message){
 const runtime=browser.runtime
 return runtime.sendNativeMessage?runtime.sendNativeMessage('ru.mportnov.HomeForSafari',message):runtime.sendMessage({aerialRequest:message})
}
// Merge the live header with the public home page. A slow favicon must not
// block selection or replace the user's selection when it finally arrives.
function liveQueue(page,live){
 const {artwork=[],pairs=[],ranks=[]}=live||{}
 const candidates=artwork.map(raw=>/^data:image\/(?:png|webp|jpeg|gif|avif|x-icon|vnd.microsoft.icon|svg\+xml);base64,[a-z0-9+/=]+$/i.test(raw)?raw:siteURL(raw,page.href,page.origin))
 const queue=pairs.filter(([i,j])=>candidates[i]&&candidates[j]).map(([i,j,frames])=>[{word:candidates[i],badge:candidates[j],frames},180])
 const layers=new Set(pairs.map(pair=>pair[1]))
 candidates.forEach((value,i)=>{if(value&&!layers.has(i))queue.push([value,[70,95,130,150,160][ranks[i]]??140])})
 return queue
}
async function findOptions(page,tabId,offer,active,background){
 const queue=[]
 const brand=brands[host(page)]
 if(brand?.[4])queue.push([brand[4],125])
 else if(brand?.[2]){
   const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+(brand[3]||'0 0 100 100')+'">'+brand[2]+'</svg>'
   queue.push([new Blob([svg],{type:'image/svg+xml'}),125])
 }
 const seen=new Set()
 async function scan(entries,origin=page.origin){
   async function worker(){
     while(active()&&entries.length){
       const [candidate,priority]=entries.shift()
       if(seen.has(candidate))continue
       seen.add(candidate)
       try{
         const result=await decodeCandidate(origin,candidate)
         if(!active()||result.ratio<.35||result.ratio>24)continue
         const quality=iconQuality(result.width,result.height,priority)
         const rank=quality.rank+(candidate.word||candidate.icon?950:priority>=125?420:0)
         offer({...result,rank})
       }catch{}
     }
   }
   await Promise.all([worker(),worker()])
 }
 async function read(func){
   try{
     const [frame]=await browser.scripting.executeScript({target:{tabId},func,args:[page.origin]})
     if(frame?.result==null)return false
     const entries=func===loadedHeader
       ?frame.result.filter(pic=>typeof pic==='string'&&pic.startsWith('data:image/png;base64,')).map(pic=>[pic,170])
       :liveQueue(page,frame.result)
     await scan(entries)
     return true
   }catch{return false}
 }
 if(tabId==null){
   const late=background?.then(({url,markup="",rendered})=>{
     if(!active()||(!markup&&!rendered))return
     const source=new URL(url)
     return Promise.all([
       rendered&&scan(logoCandidates(rendered,source.href,source.origin).filter(([,score])=>score>=80),source.origin),
       markup&&scan(logoCandidates(markup,source.href,source.origin),source.origin),
       markup&&tabStyles(markup,source,active,scan)
     ])
   }).catch(()=>{})
   await Promise.all([late,scan(queue),siteCandidates(page.origin).then(scan).catch(()=>{})])
   return true
 }
 const [header,live]=await Promise.all([read(loadedHeader),read(activeArtwork),scan(queue),siteCandidates(page.origin).then(scan).catch(()=>{})])
 return header||live

}
