'use strict'
// Keep this pass synchronous. It uses only decoded site images, so a failed
// network request or a blocked connect-src cannot discard the visible logo.
function loadedHeader(origin){
 if(location.origin!==origin)return []
 const domain=location.hostname.replace(/^www\./,'').split('.')[0].toLowerCase()
 if(domain.length<3)return []
 const images=new Set()
 let bytes=0
 for(const img of document.images){
   if(images.size>=4)break
   if(img.alt.trim().toLowerCase()!==domain||!img.complete||!img.naturalWidth)continue
   if(img.closest('article,footer,[itemtype*="Product"],[data-testid*="product" i]'))continue
   const box=img.getBoundingClientRect()
   if(!box.width||!box.height||getComputedStyle(img).visibility==='hidden')continue
   const header=img.closest('header,[role=banner],[data-widget*="header" i]')||/header/i.test(img.getAttribute('elementtiming')||'')
   if(!header&&(box.top+scrollY>250||img.naturalWidth<img.naturalHeight*1.5))continue
   try{
     const canvas=document.createElement('canvas')
     const scale=Math.min(1,512/Math.max(img.naturalWidth,img.naturalHeight))
     canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
     canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
     canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
     const pic=canvas.toDataURL()
     if(!images.has(pic)&&bytes+pic.length<=320*1024){images.add(pic);bytes+=pic.length}
   }catch{} // Cross-origin images without CORS cannot be read from canvas.
 }
 return [...images]
}
async function activeArtwork(origin){
 if(location.origin!==origin)return []
 const results=new Set(),layers=[],scores=new Map()
 let relevance=1
 let bytes=0
 function add(raw){
   if(!raw||results.size>=16||bytes+raw.length>384*1024)return
   if(!/^(?:https?:\/\/|data:image\/)/i.test(raw))return
   scores.set(raw,Math.max(relevance,scores.get(raw)||0))
   if(!results.has(raw)){results.add(raw);bytes+=raw.length}
 }
 // Prefer the link to the site's home page. A product logo often has
 // "logo" in its filename too, but links to a catalog or a brand page.
 const domain=location.hostname.replace(/^www\./,'').split('.')[0].toLowerCase()
 function matchesName(img){
   const label=img.alt?.trim().toLowerCase()
   return domain.length>=3&&label===domain
 }
 function imageSources(img){
   const urls=new Set()
   const sets=[img,...(img.closest('picture')?.querySelectorAll('source[srcset]')||[])]
   for(const node of sets){
     if(!node.srcset||node.srcset.includes('data:'))continue
     const sizes=node.srcset.split(',').map(part=>part.trim().split(/\s+/))
     sizes.sort((a,b)=>(parseFloat(b[1])||1)-(parseFloat(a[1])||1))
     for(const [raw] of sizes){
       if(!raw)continue
       try{
         const url=new URL(raw,document.baseURI)
         if(/^https?:$/.test(url.protocol))urls.add(url.href)
       }catch{}
     }
   }
   if(img.currentSrc)urls.add(img.currentSrc)
   if(img.getAttribute('src'))urls.add(img.src)
   return [...urls]
 }
 function context(node){
   if(node.closest('article,footer,[itemtype*="Product"],[data-testid*="product" i]'))return 0
   // Promotional site logos can link to a campaign instead of the home page.
   if(node.localName==='img'&&matchesName(node)&&(
     node.closest('header,[role=banner],[data-widget*="header" i]')||
     /header/i.test(node.getAttribute('elementtiming')||'')))return 4
   const link=node.closest('a[href]')
   if(link){
     try{
       const u=new URL(link.href,location.href)
       if(u.hostname.replace(/^www\./,'')!==location.hostname.replace(/^www\./,'')||!/^\/(?:(?:[a-z]{2}(?:-[a-z]{2})?|forum|home|portal)\/?)?(?:index\.\w+)?$/i.test(u.pathname))return 0
     }catch{return 0}
   }
   for(let p=node;p&&p!==document.body;p=p.parentElement){
     const label=[p.id,p.getAttribute('class'),p.getAttribute('data-testid')].join(' ')
     if(/partner|sponsor|payment|product|catalog|carousel|seller|merchant|brands|brand[-_]?logo|logo[-_]?brand|manufacturer|vendor|logout/i.test(label))return 0
     if(p===link||p.matches('header,[role=banner]'))break
   }
   if(matchesName(node))return 4
   if(link)return 3
   return node.closest('header,[role=banner]')?2:1
 }
 const selector='[class*="logo" i],[id*="logo" i],[itemprop="logo"],[data-testid*="logo" i],[class*="wordmark" i],img[src*="logo" i],header a[href],[role="banner"] a[href],header img,nav img'
 const nodes=Array.from(new Set([...document.querySelectorAll(selector),...[...document.images].filter(matchesName)])).map(node=>[node,context(node)])
   .filter(([node,rank])=>rank&&node.getClientRects().length)
   .sort((a,b)=>b[1]-a[1])
 const seen=new Set()
 for(const [node,rank] of nodes.slice(0,40)){
   relevance=rank
   if(node.localName==='img'&&rank<3&&!/logo|wordmark|логотип/i.test([node.alt,node.src,node.className].join(' ')))continue
   const vectors=node.matches('svg')?[node]:node.querySelectorAll('svg')
   for(const vector of vectors){
     if(seen.has(vector)||!context(vector)||vector.outerHTML.length>=100000)continue
     if(!vector.getClientRects().length&&rank!==3)continue
     seen.add(vector)
     const copy=vector.cloneNode(true)
     for(const el of copy.querySelectorAll('script,style,foreignObject,image,metadata,title,desc'))el.remove()
     const ref=copy.querySelector('use')?.getAttribute('href')
     if(ref?.startsWith('#')){
       const symbol=document.getElementById(ref.slice(1))
       if(symbol?.localName==='symbol'){
         const paths=[...symbol.querySelectorAll('path')].map(path=>path.cloneNode(false))
         if(paths.length)copy.replaceChildren(...paths)
         if(symbol.hasAttribute('viewBox'))copy.setAttribute('viewBox',symbol.getAttribute('viewBox'))
       }
     }
     if(copy.querySelector('path,rect,polygon,circle,text')){
       copy.setAttribute('color',getComputedStyle(vector).color)
       const xml=new XMLSerializer().serializeToString(copy)
       if(xml.length<100000){
         const word='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(xml)))
         add(word)
         const img=vector.parentElement.querySelector('img')
         if(img&&/poster|layer|sprite/i.test([img.src,img.className,img.parentElement.className].join(' '))){
           const [badge]=imageSources(img)
           add(badge)
           const timing=img.style.animationTimingFunction||getComputedStyle(img).animationTimingFunction
           const frames=Number(timing.match(/steps\(\s*(\d+)/i)?.[1])||1
           if(!layers.some(layer=>layer.word===word&&layer.badge===badge))layers.push({word,badge,frames})
         }
       }
     }
   }
   const images=node.localName==='img'?[node]:node.querySelectorAll('img')
   for(const img of images)if(context(img)===4||context(img)&&!/(?:brands?|products?|catalog)\//i.test(img.src)){
     const urls=imageSources(img)
     if(layers.some(layer=>urls.includes(layer.badge)))continue
     urls.forEach(add)
   }
   for(const pseudo of [null,'::before','::after']){
     const css=getComputedStyle(node,pseudo)
     for(const value of [css.backgroundImage,css.maskImage,css.content]){
       for(const entry of (value||'').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi))add(entry[1])
     }
   }
 }
 // A login screen can name the file but not its container.
 for(const node of Array.from(document.querySelectorAll('body *')).slice(0,600)){
   if(results.size>=16)break
   if(!node.getClientRects().length)continue
   relevance=context(node)
   if(!relevance)continue
   const css=getComputedStyle(node)
   if(css.visibility==='hidden')continue
   for(const value of [css.backgroundImage,css.maskImage]){
     for(const m of (value||'').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)){
       const file=m[1].split(/[?#]/)[0].split('/').pop()
       if(/(?:logo(?!ut)|wordmark)[\w.-]*\.(?:svg|png|webp|jpe?g)$/i.test(file))add(m[1])
     }
   }
 }
 relevance=0
 for(const link of document.querySelectorAll('link[rel~="icon" i],link[rel~="apple-touch-icon" i],link[rel~="apple-touch-icon-precomposed" i],link[rel~="mask-icon" i]'))add(link.href)
 for(const meta of document.querySelectorAll('meta[property="og:logo"],meta[itemprop="logo"],meta[name="msapplication-TileImage" i]')){
   if(meta.content)try{add(new URL(meta.content,document.baseURI).href)}catch{}
 }
 const manifest=document.querySelector('link[rel~="manifest" i]')?.href
 if(manifest&&results.size<16&&/^https?:/.test(manifest)){
   try{
     const response=await fetch(manifest,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(1500)})
     if(response.ok&&Number(response.headers.get('content-length'))<131072){
       const text=await response.text()
       if(text.length<131072){
         const icons=JSON.parse(text).icons
         if(Array.isArray(icons))for(const icon of icons.slice(0,8)){
           if(typeof icon?.src==='string')add(new URL(icon.src,response.url).href)
         }
       }
     }
   }catch{}
 }
 // Public CDN artwork can be on a different host. Respect CORS.
 const originals=[...results]
 const converted=await Promise.all(originals.map(async url=>{
   if(url.startsWith('data:')||(!url.startsWith('https:')&&new URL(url).origin!==origin))return url
   try{
     const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(2500)})
     if(!response.ok||!response.headers.get('content-type')?.startsWith('image/')||Number(response.headers.get('content-length'))>280000)return url
     const blob=await response.blob()
     if(blob.size>280000)return url
     return await new Promise((resolve,reject)=>{
       const reader=new FileReader()
       reader.onload=()=>resolve(reader.result)
       reader.onerror=reject
       reader.readAsDataURL(blob)
     })
   }catch{return url}
 }))
 const indices=layers.map(({word,badge})=>[word,badge].map(url=>originals.indexOf(url)))
 results.clear()
 bytes=0
 converted.forEach((value,i)=>{
   relevance=scores.get(originals[i])
   add(value)
 })
 const artwork=[...results]
 const pairs=indices.map((pair,n)=>[...pair.map(i=>artwork.indexOf(converted[i])),layers[n].frames]).filter(([i,j])=>i>=0&&j>=0)
 return {artwork,pairs,ranks:artwork.map(value=>scores.get(value))}
}

const inExtension=true,host=url=>new URL(url).hostname.replace(/^www\./,'')
const storage=browser.storage.local,key='homeForSafariBackupV1'
const $=q=>document.querySelector(q)
const add=$('#add'),update=$('#update'),select=$('select'),statusLine=$('small')
let russian=navigator.language.startsWith('ru')
const t=(ru,en)=>russian?ru:en
const entries=state=>state?.items.flatMap(item=>item.items||[item])||[]
async function readState(){
 const data=await storage.get(key)
 return data[key]?JSON.parse(data[key]):defaults()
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
async function findOptions(page,tabId,offer,active){
 const queue=[]
 const brand=brands[host(page)]
 if(brand?.[4])queue.push([brand[4],125])
 else if(brand?.[2]){
   const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+(brand[3]||'0 0 100 100')+'">'+brand[2]+'</svg>'
   queue.push([new Blob([svg],{type:'image/svg+xml'}),125])
 }
 const seen=new Set()
 async function scan(entries){
   async function worker(){
     while(active()&&entries.length){
       const [candidate,priority]=entries.shift()
       if(seen.has(candidate))continue
       seen.add(candidate)
       try{
         const result=await decodeCandidate(page.origin,candidate)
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
 const [header,live]=await Promise.all([read(loadedHeader),read(activeArtwork),scan(queue),siteCandidates(page.origin).then(scan).catch(()=>{})])
 return header||live

}
async function menu(){
 const [tab]=await browser.tabs.query({active:true,currentWindow:true})
 const state=await readState()
 if(state?.prefs.lang&&state.prefs.lang!=='auto')russian=state.prefs.lang==='ru'
 document.documentElement.lang=russian?'ru':'en'
 $('#add b').textContent=t('Добавить в избранное','Add to favorites')
 $('#update b').textContent=t('Обновить иконку сайта в избранном','Update favorite icon')
 if(!/^https?:\/\//i.test(tab?.url)){
   statusLine.textContent=t('Откройте сайт в Safari.','Open a website in Safari.')
   return
 }
 const page=new URL(tab.url)
 const matches=entries(state).filter(item=>{
   const url=new URL(item.url)
   return host(url)===host(page)&&url.port===page.port&&url.protocol===page.protocol
 })
 const exact=matches.find(item=>new URL(item.url).href===page.href)
 for(const item of exact?[exact]:matches)select.add(new Option(item.name,item.url))
 select.hidden=select.length<2
 select.setAttribute('aria-label',t('Сайт в избранном','Favorite'))
 add.disabled=false
 if(exact)$('#add b').textContent=t('Изменить закладку','Edit favorite')
 add.onclick=async()=>{
   await storage.set({pending:{name:tab.title,url:exact?.url||tab.url}})
   await browser.tabs.create({url:browser.runtime.getURL('index.html#add')})
   window.close()
 }
 update.disabled=!select.length
 statusLine.textContent=select.length?t('Иконка обновляется только по вашей команде.','Icons update only on your request.'):t('Сначала добавьте сайт в избранное.','Add this site to favorites first.')
 const preview=$('#preview'),confirm=$('#confirm'),keep=$('#keep')
 confirm.textContent=t('Обновить','Update')
 keep.textContent=t('Оставить как было','Keep current')
 let searchId=0
 function reset(message){
   searchId++
   preview.hidden=true
   $('#sample').removeAttribute('src')
   $('#choices').replaceChildren()
   confirm.onclick=null
   statusLine.textContent=message
   update.disabled=select.disabled=add.disabled=false
 }
 keep.onclick=()=>reset(t('Иконка оставлена без изменений.','Current icon kept.'))
 update.onclick=async()=>{
   const url=select.value
   if(!url)return
   update.disabled=select.disabled=add.disabled=true
   statusLine.textContent=t('Ищем логотип…','Looking for a logo…')
   const id=++searchId
   const active=()=>id===searchId
   const options=[]
   let selected=null,chosen=false,saving=false
   function choose(option){
     selected=option
     $('#sample').src=selected.pic
     for(const entry of options)entry.button.setAttribute('aria-pressed',String(entry===selected))
   }
   function offer(option){
     if(!active()||saving)return
     const duplicate=options.find(entry=>entry.pic===option.pic)
     if(duplicate){
       if(duplicate.rank>=option.rank||chosen&&duplicate===selected)return
       options.splice(options.indexOf(duplicate),1)
       duplicate.button.remove()
     }
     const button=document.createElement('button')
     option.button=button
     const img=new Image()
     img.src=option.pic
     img.alt=''
     const size=document.createElement('small')
     size.textContent=option.width+' × '+option.height
     button.append(img,size)
     button.onclick=()=>{if(!saving){chosen=true;choose(option)}}
     options.push(option)
     options.sort((a,b)=>b.rank-a.rank)
     for(const [index,entry] of options.entries()){
       entry.button.setAttribute('aria-label',t('Вариант ','Option ')+(index+1)+', '+entry.button.querySelector('small').textContent)
       $('#choices').append(entry.button)
     }
     $('#choices').hidden=options.length<2
     choose(chosen?selected:options[0])
     preview.hidden=false
     statusLine.textContent=options.length>1?t('Выберите иконку и нажмите «Обновить».','Choose an icon and click Update.'):t('Заменить текущую иконку на эту?','Replace the current icon with this one?')
   }
   try{
     confirm.onclick=async()=>{
       if(!selected||saving)return
       saving=true
       const pic=selected.pic
       confirm.disabled=keep.disabled=true
       try{
         const latest=await readState()
         const target=entries(latest).find(item=>item.url===url)
         if(!target)throw Error('removed')
         target.pic=pic
         await storage.set({[key]:JSON.stringify(latest),lastIconUpdate:{url,time:Date.now()}})
         reset(t('Иконка обновлена.','Icon updated.'))
       }catch{
         reset(t('Не удалось сохранить иконку.','Could not save icon.'))
       }finally{confirm.disabled=keep.disabled=false}
     }
     const pageRead=await findOptions(page,tab.id,offer,active)
     if(active()&&!pageRead){
       const warning=t('Safari не дал прочитать вкладку. Проверьте доступ расширения к этому сайту.','The tab could not be read. Check website access in Safari.')
       if(selected)statusLine.textContent=warning
       else reset(warning)
       return
     }
     if(active()&&!selected)throw Error('missing')
   }catch{
     if(active()&&!selected)reset(t('Не удалось найти логотип. Проверьте доступ к сайту в Safari.','No logo found. Check website access in Safari.'))
   }
 }
}
menu().catch(()=>{statusLine.textContent=t('Не удалось открыть избранное.','Could not load favorites.')})
