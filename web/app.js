'use strict'
const $=q=>document.querySelector(q), grid=$('#grid'), panel=$('aside'), modal=$('dialog'), root=document.documentElement
let state=defaults(), folder=null, undo, timer, drag
const key='home-safari-v1', prefs=()=>state.prefs
const ru=()=>prefs().lang==='ru'||(prefs().lang==='auto'&&navigator.language.startsWith('ru'))
const t=(a,b)=>ru()?a:b, esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const list=()=>folder?.items||state.items
const host=url=>new URL(url).hostname.replace(/^www\./,'')
function address(s){
 s=s.trim()
 const u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s)
 if(!/^https?:$/.test(u.protocol)||u.username||u.password||/^(javascript|file|data|blob):/i.test(s))throw Error('URL')
 return u.href
}
function notice(msg,restore=false){
 const el=$('#toast')
 clearTimeout(timer);el.hidden=false;el.textContent=msg
 if(restore){
 const b=document.createElement('button');b.textContent=t('Отменить','Undo')
 b.onclick=()=>{state=undo;folder=null;save();el.hidden=true};el.append(b)
 }
 timer=setTimeout(()=>el.hidden=true,5500)
}
const release='0.2.23'
const mirror=globalThis.browser?.storage?.local
const snapshotKey='homeForSafariBackupV1'
let lastWrite=Promise.resolve()
function parseState(text){
 if(!text)return null
 try{
   const data=JSON.parse(text)
   if(!data?.prefs||typeof data.prefs!=='object'||!Array.isArray(data.items))return null
   const valid=item=>item&&typeof item.name==='string'&&(Array.isArray(item.items)?item.items.every(valid):/^https?:\/\//i.test(item.url))
   if(!data.items.every(valid))return null
   data.prefs={...initial,...data.prefs}
   data.prefs.widgetOrder=widgetOrder(data.prefs.widgetOrder)
   delete data.prefs.motion
   return data
 }catch{return null}
}
function persistMirror(text){
 if(!mirror)return
 lastWrite=lastWrite.then(()=>mirror.set({[snapshotKey]:text})).catch(()=>{
   notice(t('Не удалось обновить копию расширения.','Extension backup failed.'))
 })
}
async function loadState(){
 let raw=null,backup=null
 try{raw=localStorage.getItem(key)}
 catch{notice(t('Хранилище страницы недоступно','Page storage unavailable'))}
 if(mirror){
   try{backup=(await mirror.get(snapshotKey))[snapshotKey]}
   catch{notice(t('Не удалось прочитать копию расширения','Extension backup unavailable'))}
 }
 const local=parseState(raw),saved=parseState(backup)
 if(saved){
   state=saved
   if(!raw){
     try{localStorage.setItem(key,backup)}catch{}
     notice(t('Восстановлено из копии расширения','Restored from extension backup'))
   }
 }else if(local){
   state=local
   if(!backup)persistMirror(JSON.stringify(local))
 }else if(raw||backup){
   notice(t('Не удалось прочитать настройки. Исходные данные сохранены.','Cannot read settings. Original data was left intact.'))
 }
}
function save(writeShared=true){
 const text=JSON.stringify(state)
 try{localStorage.setItem(key,text)}
 catch{notice(t('Хранилище страницы недоступно.','Page storage unavailable.'))}
 persistMirror(text)
 if(writeShared)storeShared(text)
 render()
}
const paths={add:'M12 4v16M4 12h16',settings:'M3 6h9m5 0h4M3 18h4m5 0h9M12 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M7 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',close:'M6 6l12 12M18 6 6 18',more:'M5 12h.6m6 0h.6m6 0h.6',back:'M20 12H4l7-7m-7 7 7 7',search:'M17 17l5 5M18 10a8 8 0 1 0-16 0 8 8 0 1 0 16 0'}
const icon=id=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[id]}"/></svg>`
const button=(id,name)=>`<button type="button" class="${id}" title="${name}" aria-label="${name}">${icon(id)}</button>`
function art(item){
 if(item.items)return item.items.slice(0,3).map(art).join('')||'＋'
 if(item.pic)return `<img alt="" src="${esc(item.pic)}">`
 const brand=brands[host(item.url)]
 if(brand?.[4])return `<img alt="" src="${brand[4]}">`
 const logo=brand?.[2]
 const fetched=prefs().siteLogos&&logoCache.get(new URL(item.url).origin)
 if(!logo&&fetched)return `<img alt="" src="${esc(fetched)}">`
 return logo?`<svg viewBox="${brand[3]||'0 0 100 100'}" preserveAspectRatio="xMidYMid meet">${logo}</svg>`:`<b>${esc(item.name[0])}</b>`
}
// Download artwork once per origin. Keep the cache separate from the user's edits.
const logoCache=new Map(), logoQueue=new Map()
let logoWorkers=0
function drawLogos(){
 if(drag!=null)return
 for(const [i,tile] of [...grid.children].entries()){
   const item=list()[i]
   if(item&&!tile.classList.contains('preview'))tile.querySelector('.mark').innerHTML=art(item)
 }
}
async function loadLogo(origin){
 const id='site-logo:'+origin
 const cached=await cachedAsset(undefined,id).catch(()=>null)
 if(cached?.format===5&&(cached.pic&&!cached.retry||cached.retry>Date.now()))return cached.pic
 if(!navigator.onLine)return cached?.pic
 const pic=await discoverLogo(origin)
 const next=pic?{format:5,pic}:{format:5,pic:cached?.pic,retry:Date.now()+3600000}
 await cachedAsset(next,id).catch(()=>{})
 return pic||cached?.pic
}
function processLogos(){
 if(logoWorkers>=2)return
 const job=[...logoQueue.values()].find(x=>!x.started)
 if(!job)return
 job.started=true
 logoWorkers++
 loadLogo(job.origin).catch(()=>null).then(pic=>{
   if(pic){
     logoCache.set(job.origin,pic)
     drawLogos()
   }else if(navigator.onLine&&!logoCache.has(job.origin)){
     logoCache.set(job.origin,null)
   }
   job.resolve(pic)
 }).finally(()=>{
   logoQueue.delete(job.origin)
   logoWorkers--
   processLogos()
 })
}
function requestLogo(origin){
 if(logoCache.has(origin))return Promise.resolve(logoCache.get(origin))
 if(logoQueue.has(origin))return logoQueue.get(origin).promise
 const job={origin}
 job.promise=new Promise(resolve=>job.resolve=resolve)
 logoQueue.set(origin,job)
 processLogos()
 return job.promise
}
function autoLogos(){
 if(!prefs().siteLogos)return
 for(const item of list().flatMap(item=>item.items||[item])){
   if(item.pic||brands[host(item.url)])continue
   const url=new URL(item.url)
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password)continue
   // Only contact local appliances when explicitly requested in the editor.
   if(!url.hostname.includes('.')||/^(?:127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)|\.(?:local|lan|home)$/i.test(url.hostname))continue
   requestLogo(url.origin)
 }
}
window.addEventListener('online',autoLogos)

const dark=matchMedia('(prefers-color-scheme:dark)')
// Reserve bottom space only where a fixed toolbar can cover the last row.
// Layout offsets ignore the entrance animation and the current scroll position.
function fitToolbar(){
 const nav=$('nav'),main=$('main')
 const last=grid.lastElementChild
 const bottom=grid.offsetTop+grid.offsetHeight+(grid.offsetParent===main?main.offsetTop:0)
 const overlap=last&&last.getBoundingClientRect().right>nav.offsetLeft
 const reserve=overlap&&bottom>nav.offsetTop?innerHeight-nav.offsetTop+12:0
 main.style.paddingBottom=reserve+'px'
}
function layout(){
 const p=prefs()
 root.dataset.theme=p.theme==='auto'?(dark.matches?'dark':'light'):p.theme
 let cols=Math.min(p.cols,Math.max(1,Math.floor((innerWidth*.92+p.gap)/(Math.min(148,p.size)+p.gap))))
 for(const [k,v] of Object.entries({cols,width:(p.size+p.gap)*cols-p.gap+'px',gap:p.gap+'px',radius:p.radius+'px',opacity:p.opacity/100,glass:p.glass+'px'}))root.style.setProperty('--'+k,v)
 $('#shade').style.background='rgba(0,0,0,'+p.dim/100+')'
 $('#sky').style.filter='blur('+p.blur+'px)';$('#sky').style.transform='scale('+(1+p.blur/250)+')'
}
function clock(){
 const now=new Date(),loc=ru()?'ru-RU':'en-US'
 if($('time'))$('time').textContent=now.toLocaleTimeString(loc,{hour:'2-digit',minute:'2-digit',hour12:false})
 if($('header p'))$('header p').textContent=now.toLocaleDateString(loc,{weekday:'long',month:'long',day:'numeric'})
}
const engines={Google:'https://google.com/search?q=',DuckDuckGo:'https://duckduckgo.com/?q=',Yandex:'https://ya.ru/search/?text='}
function widgetOrder(value){
 const keys=initial.widgetOrder
 return Array.isArray(value)&&value.length===keys.length&&keys.every(k=>value.includes(k))?[...value]:[...keys]
}
function bindWidgetOrder(){
 const rows=[...panel.querySelectorAll('.widget')]
 let moving=null
 function clear(){
   for(const row of rows)row.classList.remove('moving','insert-before','insert-after')
 }
 function move(row,index){
   const order=widgetOrder(prefs().widgetOrder)
   const from=order.indexOf(row.dataset.widget)
   if(from===index||index<0||index>=order.length)return
   order.splice(index,0,...order.splice(from,1))
   prefs().widgetOrder=order
   const target=rows.find(item=>item.dataset.widget===order[index+1])
   row.parentElement.insertBefore(row,target||panel.querySelector('[data-k="engine"]'))
   save()
 }
 for(const row of rows){
   row.ondragstart=e=>{
     moving=row
     e.dataTransfer.effectAllowed='move'
     e.dataTransfer.setData('text/plain',row.dataset.widget)
     row.classList.add('moving')
   }
   row.ondragover=e=>{
     if(!moving)return
     e.preventDefault()
     e.dataTransfer.dropEffect='move'
     for(const other of rows)other.classList.remove('insert-before','insert-after')
     if(row!==moving)row.classList.add(row.offsetTop<moving.offsetTop?'insert-before':'insert-after')
   }
   row.ondrop=e=>{
     if(!moving)return
     e.preventDefault()
     move(moving,prefs().widgetOrder.indexOf(row.dataset.widget))
     moving=null
     clear()
   }
   row.ondragend=()=>{moving=null;clear()}
   row.onkeydown=e=>{
     if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return
     e.preventDefault()
     move(row,prefs().widgetOrder.indexOf(row.dataset.widget)+(e.key==='ArrowUp'?-1:1))
     row.querySelector('input').focus()
   }
 }
}
function paintTile(tile,item,interactive=false){
 const p=prefs(),group=!!item.items, info=group?null:brands[host(item.url)]
 let mode=item.mode||p.mode
 if(mode==='preview'&&!item.shot)mode='glass'
 tile.className='tile '+mode+(group?' folder':'')
 const color=item.color||info?.[1]||'#2659af'
 tile.style.setProperty('--brand',color)
 tile.style.setProperty('--text',parseInt(color.slice(1,3),16)*.3+parseInt(color.slice(3,5),16)*.59+parseInt(color.slice(5),16)*.11>150?'#202124':'white')
 tile.innerHTML=`<div class="mark">${mode==='preview'?`<img src="${esc(item.shot)}" alt="">`:art(item)}</div>${p.labels||group?`<span>${esc(item.name)}</span>`:''}${interactive?button('more',t('Изменить','Edit')):''}`
}
// A dialog obscures the wallpaper. Sample the area behind the original tile
// without starting another video or persisting the frame.
function previewBackdrop(canvas,source){
 const p=prefs(),sky=$('#sky')
 const box=source?.getBoundingClientRect()
 const w=innerWidth,h=innerHeight
 const x=box?box.left+box.width/2:w/2,y=box?box.top+box.height/2:h/2
 const width=canvas.clientWidth,height=canvas.clientHeight
 if(!width||!height)return
 canvas.width=Math.round(width*devicePixelRatio)
 canvas.height=Math.round(height*devicePixelRatio)
 const ctx=canvas.getContext('2d')
 ctx.scale(canvas.width/width,canvas.height/height)
 const scale=1+p.blur/250
 const left=width/2-x+w*(1-scale)/2,top=height/2-y+h*(1-scale)/2
 canvas.style.backgroundImage=getComputedStyle(sky).backgroundImage
 canvas.style.backgroundSize=w*scale+'px '+h*scale+'px'
 canvas.style.backgroundPosition=left+'px '+top+'px'
 const media=vid.classList.contains('active')&&!vid.hidden&&vid.readyState>=2?vid:still
 const mw=media.videoWidth||media.naturalWidth,mh=media.videoHeight||media.naturalHeight
 if(p.wall&&mw&&mh&&!media.hidden){
   const zoom=scale*Math.max(w/mw,h/mh)
   ctx.drawImage(media,width/2-x+(w-mw*zoom)/2,height/2-y+(h-mh*zoom)/2,mw*zoom,mh*zoom)
 }
 ctx.fillStyle=$('#shade').style.backgroundColor
 ctx.fillRect(0,0,width,height)
 canvas.style.filter=sky.style.filter
}
function render(){
 layout()
 const p=prefs()
 root.lang=ru()?'ru':'en'
 document.title=t('Избранное','Favorites')
 const widgets={
   clock:'<time></time>',date:'<p></p>',
   search:`<form><input type="search" placeholder="${esc(p.engine)}" required><button aria-label="${t('Поиск','Search')}">${icon('search')}</button></form>`
 }
 $('header').innerHTML=folder?`<h1>${esc(folder.name)}</h1>`:widgetOrder(p.widgetOrder).filter(k=>p[k]).map(k=>widgets[k]).join('')
 clock()
 if($('header form'))$('header form').onsubmit=e=>{e.preventDefault();location.href=engines[p.engine]+encodeURIComponent($('header input').value)}
 grid.replaceChildren()
 list().forEach((item,i)=>{
 const tile=document.createElement('a'),group=!!item.items
 paintTile(tile,item,true)
 tile.href=group?'#':item.url;tile.title=item.name
 if(!group&&p.blank){tile.target='_blank';tile.rel='noopener'}
 if(group)tile.onclick=e=>{e.preventDefault();folder=item;render()}
 tile.oncontextmenu=tile.querySelector('button').onclick=e=>{e.preventDefault();e.stopPropagation();edit(i)}
 tile.draggable=true
 tile.ondragstart=e=>{drag=i;e.dataTransfer.setData('text/plain',item.url||item.name);e.dataTransfer.effectAllowed='move'}
 tile.ondragend=()=>{drag=null;render()}
 const edge=e=>{const r=tile.getBoundingClientRect(),x=(e.clientX-r.left)/r.width;return !folder&&!list()[drag]?.items&&x>.24&&x<.76?'over':x<.5?'before':'after'}
 const clear=()=>tile.classList.remove('before','after','over')
 tile.ondragleave=clear
 tile.ondragover=e=>{if(drag==null||drag===i)return;e.preventDefault();clear();tile.classList.add(edge(e))}
 tile.ondrop=e=>{
 e.preventDefault();if(drag==null||drag===i)return
 const side=edge(e),items=list();undo=structuredClone(state)
 const [src]=items.splice(drag,1),pos=items.indexOf(item)
 if(side==='over'){
 if(group)item.items.push(src)
 else items[pos]={name:t('Папка','Folder'),items:[item,src]}
 }else items.splice(pos+(side==='after'),0,src)
 drag=null;save();notice(t('Перемещено','Moved'),true)
 }
 grid.append(tile)
 })
 $('nav').innerHTML=(folder?button('back',t('Назад','Back')):'')+
   button('add',t('Добавить сайт','Add site'))+
   button('settings',t('Настройки','Settings'))
 autoLogos()
 if(folder)$('.back').onclick=()=>{folder=null;render()}
 $('.add').onclick=()=>edit()
 $('.settings').onclick=settings
 fitToolbar()
}

const choices=(values,current)=>Object.entries(values).map(([v,s])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${s}</option>`).join('')
const modes=()=>({glass:'Glass',brand:'Brand',preview:t('Снимок сайта','Preview'),minimal:'Minimal'})
const heading=s=>`<h2>${s}${button('close',t('Закрыть','Close'))}</h2>`
function pick(accept,done){
 const el=document.createElement('input');el.type='file';el.accept=accept
 el.onchange=async()=>{if(el.files.length)try{await done(el.files[0])}catch{alert(t('Не удалось прочитать файл','Cannot read file'))}}
 el.click()
}
// Dialog padding and the backdrop both target the dialog in Safari.
function onEditorBackdrop(event){
 if(event.target!==modal||!modal.open||!modal.querySelector('#iconPreview'))return false
 const rect=modal.getBoundingClientRect()
 return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom
}
let backdropDown=false
modal.addEventListener('pointerdown',event=>{backdropDown=event.button===0&&!event.ctrlKey&&onEditorBackdrop(event)})
modal.addEventListener('pointercancel',()=>{backdropDown=false})
modal.addEventListener('click',event=>{
 const dismiss=backdropDown&&onEditorBackdrop(event)
 backdropDown=false
 if(dismiss)modal.close()
})
function edit(i,fromTab){
 const item=list()[i]||fromTab||{}, group=!!item.items, draft={...item}
 panel.hidden=true
 modal.innerHTML=heading(group?t('Папка','Folder'):i==null?t('Новый сайт','New site'):t('Изменить сайт','Edit site'))+`<form class="stack">
 ${group?'':`<input id="url" required placeholder="example.com" value="${esc(item.url)}">`}
 <input id="name" maxlength="80" placeholder="${t('Название','Title')}" value="${esc(item.name)}" ${group?'required':''}>
 ${group?'':`<label>${t('Стиль','Style')}<select id="style">${choices({'':t('Как у всех','Default'),...modes()},item.mode)}</select></label>
 <label>${t('Фон Brand / Minimal','Brand / Minimal background')}<input type="color" value="${item.color||(item.url&&brands[host(item.url)]?.[1])||'#2659af'}"></label>
 <div class="previewSlot"><div class="previewSurface"><canvas aria-hidden="true"></canvas></div><div id="iconPreview"></div></div>
 <div class="iconEditor">
 <button type="button" id="refreshIcon">${t('Загрузить с сайта','Load from site')}</button>
 <button type="button" id="pic">${t('Своя иконка','Custom icon')}</button>
 </div>
 <section id="iconSearch" hidden>
   <div role="status" id="iconStatus"></div>
   <div id="iconChoices"></div>
 </section>`}
 ${folder&&i!=null?`<button type="button" id="out">${t('Вынести из папки','Move out of folder')}</button>`:''}
 <div class="row">${i==null?'':`<button type="button" class="danger">${t('Удалить','Delete')}</button>`}<button class="primary">${t('Сохранить','Save')}</button></div></form>`
 modal.showModal();$('dialog .close').onclick=()=>modal.close()
 if(!group){
 const preview=$('#iconPreview'),refresh=$('#refreshIcon')
 const slot=preview.parentElement,canvas=slot.querySelector('canvas')
 const fitPreview=()=>{
   const column=parseFloat(getComputedStyle(grid).gridTemplateColumns)
   slot.style.width=(Number.isFinite(column)?column:prefs().size)+'px'
   slot.style.maxWidth=preview.classList.contains('minimal')?'min(118px,100%)':'100%'
   slot.style.borderRadius=getComputedStyle(preview).borderRadius
   previewBackdrop(canvas,grid.children[i])
 }
 const redraw=()=>{
   let url
   try{url=address($('#url').value)}catch{}
   const name=$('#name').value.trim()||(url&&(brands[host(url)]?.[0]||host(url)))||'＋'
   paintTile(preview,{...draft,url:url||'https://invalid.invalid/',name,mode:$('#style').value})
   canvas.hidden=!preview.classList.contains('glass')
   fitPreview()
 }
 redraw()
 const observer=new ResizeObserver(fitPreview)
 observer.observe(grid)
 modal.addEventListener('close',()=>{
   observer.disconnect()
   if(!modal.open&&preview.isConnected)modal.replaceChildren()
 },{once:true})
 $('#name').oninput=redraw
 $('#style').onchange=redraw
 const choosePic=pic=>{
   draft.pic=pic
   if(($('#style').value||prefs().mode)==='preview')$('#style').value='glass'
   redraw()
 }
 let generation=0
 refresh.onclick=async()=>{
   const input=$('#url')
   let url
   try{url=address(input.value)}catch{input.setCustomValidity(t('Проверьте адрес','Invalid address'));input.reportValidity();return}
   const search=$('#iconSearch'),status=$('#iconStatus'),box=$('#iconChoices')
   const run=++generation
   const active=()=>generation===run&&modal.open&&refresh.isConnected
   refresh.disabled=true
   search.hidden=false
   box.replaceChildren()
   status.classList.add('searching')
   status.textContent=t('Ищем иконки…','Searching for icons…')
   let failed=false,sourceOnly=false
   const request=standalone?localPost('/scan',{url}):
     inExtension&&url.startsWith('https://')?extensionState({op:'renderHeader',url}):null
   const background=request?.catch(()=>({error:'connection'})).then(reply=>{
     failed=!reply||!!reply.error
     sourceOnly=reply?.probe==='no'
     return reply||{}
   })
   const seen=new Set()
   try{
     await findOptions(new URL(url),null,option=>{
       if(!active()||seen.has(option.pic))return
       seen.add(option.pic)
       const btn=document.createElement('button'),img=new Image()
       btn.type='button'
       img.src=option.pic;img.alt=''
       btn.setAttribute('aria-pressed',String(option.pic===draft.pic))
       btn.setAttribute('aria-label',t('Иконка ','Icon ')+seen.size+', '+option.width+' × '+option.height)
       btn.append(img,option.width+' × '+option.height)
       btn.onclick=()=>{
         for(const child of box.children)child.setAttribute('aria-pressed',String(child===btn))
         choosePic(option.pic)
       }
       btn.dataset.rank=option.rank
       const next=[...box.children].find(el=>Number(el.dataset.rank)<option.rank)
       box.insertBefore(btn,box.matches(':hover,:focus-within')?null:next||null)
       status.textContent=t('Ищем иконки… Найдено ','Searching… Found ')+seen.size
     },active,background)
   }finally{
     if(active()){
       refresh.disabled=false
       status.classList.remove('searching')
       status.textContent=seen.size?t('Выберите иконку','Choose an icon')+' · '+seen.size:
         sourceOnly?t('В исходном HTML нет иконок. Safari не разрешил чтение отрисованной страницы.','No icons in HTML. Safari did not allow reading the rendered page.'):failed?t('Не удалось прочитать сайт. Повторите попытку.','Unable to read the site. Try again.'):t('Иконки не найдены','No icons found')
     }
   }
 }
 $('#url').oninput=e=>{
   generation++
   refresh.disabled=false
   $('#iconSearch').hidden=true
   e.target.setCustomValidity('')
   redraw()
   try{
     const url=new URL(address(e.target.value))
     $('#name').placeholder=brands[host(url)]?.[0]||host(url)
   }catch{}
 }
 $('input[type=color]').oninput=e=>{draft.color=e.target.value;redraw()}
 $('#pic').onclick=()=>pick('image/*',async f=>{
   const pic=await resizeImage(f,512)
   if(refresh.isConnected&&modal.open){
     choosePic(pic)
     for(const btn of $('#iconChoices').children)btn.setAttribute('aria-pressed','false')
   }
 })
 }
 function remove(out){
 undo=structuredClone(state);list().splice(i,1)
 if(out)state.items.push(item)
 if(group)state.items.splice(i,0,...item.items)
 if(folder&&!folder.items.length){state.items.splice(state.items.indexOf(folder),1);folder=null}
 modal.close();save();notice(out?t('Перемещено','Moved'):t('Удалено','Removed'),true)
 }
 if($('#out'))$('#out').onclick=()=>remove(true)
 if($('.danger'))$('.danger').onclick=()=>remove(false)
 $('dialog form').onsubmit=e=>{
 e.preventDefault();draft.name=$('#name').value.trim()
 if(!group){
 try{draft.url=address($('#url').value)}catch{$('#url').setCustomValidity(t('Проверьте адрес','Invalid address'));$('#url').reportValidity();return}
 draft.name||=brands[host(draft.url)]?.[0]||host(draft.url)
 draft.mode=$('#style').value
 }else if(!draft.name)return
 list()[i??list().length]=draft;modal.close();save()
 }
}
async function showBackups(){
 modal.innerHTML=heading(t('Резервные копии','Backups'))+`<div class="stack">
 <div id="versions" class="stack" aria-live="polite"></div>
 <button id="fromFile">${t('Выбрать файл JSON…','Choose JSON file…')}</button></div>`
 const versions=$('#versions')
 versions.textContent=t('Загрузка…','Loading…')
 $('dialog .close').onclick=()=>modal.close()
 modal.showModal()
 async function restore(data){
   const restored=cleanState(data)
   if(!modal.open||!versions.isConnected||!confirm(t('Заменить избранное и настройки выбранной копией?','Replace favorites and settings with this backup?')))return
   await writing
   if(standalone||inExtension){
     if(revision===null)throw Error()
     const result=await sharedMessage({op:'save',revision,state:JSON.stringify(restored)})
     if(result?.error||!result?.revision)throw Error()
     revision=result.revision
   }
   state=restored;folder=null;undo=null
   modal.close();save(false);settings();wallpaper()
 }
 $('#fromFile').onclick=()=>pick('.json',async f=>restore(JSON.parse(await f.text())))
 try{
   await writing
   const response=standalone||inExtension?await sharedMessage({op:'backups'}):{}
   if(!response||response.error)throw Error()
   const entries=Object.entries(response).sort((a,b)=>b[1]-a[1])
   versions.textContent=entries.length?'':t('Пока нет автоматических копий.','No automatic backups yet.')
   for(const [id,time] of entries){
     const choice=document.createElement('button')
     choice.textContent=new Date(Number(time)*1000).toLocaleString(ru()?'ru-RU':'en-US',{dateStyle:'medium',timeStyle:'medium'})
     choice.onclick=async()=>{
       choice.disabled=true
       try{
         const result=await sharedMessage({op:'backup',id})
         await restore(JSON.parse(result.state))
       }catch{alert(t('Не удалось восстановить копию. Обновите страницу и повторите попытку.','Restore failed. Reload the page and try again.'))}
       finally{choice.disabled=false}
     }
     versions.append(choice)
   }
 }catch{versions.textContent=t('Копии недоступны. Проверьте подключение к приложению.','Backups unavailable. Check the app connection.')}
}
async function openApp(destination){
 try{
   const message={op:'openApp',destination}
   const result=standalone?await localPost('/open',message):await extensionState(message)
   if(result?.opened)return true
 }catch{}
 notice(t('Откройте Home for Safari из Finder.','Open Home for Safari from Finder.'))
 return false
}
function settings(){
 const p=prefs(),r=ru(),line=(k,a,b,opts)=>{
 const v=p[k]
 let input=typeof v==='boolean'?`<input type="checkbox" ${v?'checked':''}>`:typeof v==='number'?`<input type="range" min="${opts[0]}" max="${opts[1]}" value="${v}">`:`<select>${choices(opts,v)}</select>`
 return `<label data-k="${k}">${t(a,b)}${typeof v==='number'?' '+v:''}${input}</label>`
 }
 const widgetNames={clock:['Часы','Clock'],date:['Дата','Date'],search:['Поиск','Search']}
 const hint=t('Перетащите строку, чтобы изменить порядок','Drag a row to change the order')
 const widgetRows=widgetOrder(p.widgetOrder).map(k=>
   `<div class="widget" data-widget="${k}" draggable="true" title="${hint}"><i aria-hidden="true"></i>${line(k,...widgetNames[k])}</div>`)
 const block=(s,...rows)=>`<h3>${s}</h3><div class="group">${rows.join('')}</div>`
 panel.innerHTML=heading(t('Настройки','Settings'))+block('Home for Safari '+release+' · '+(inExtension?t('Расширение','Extension'):standalone?t('Автономный режим','Standalone'):t('Локальная страница','Local page')),
 ...(standalone||inExtension?[`<div class="appLink"><button type="button" id="appSettings">${icon('settings')}${t('Настройки приложения','App settings')}</button></div>`]:[]),
 line('lang','Язык','Language',{auto:t('Системный','System'),ru:'Русский',en:'English'}),
 line('theme','Тема','Theme',{auto:t('Системная','System'),light:t('Светлая','Light'),dark:t('Тёмная','Dark')}),
 line('siteLogos','Подбирать иконки для новых сайтов','Find icons for new sites'),
 ...(inExtension?['<small>'+t('Чтобы обновить иконку, откройте сайт и выберите «Обновить иконку сайта в избранном» в меню Home for Safari.','To refresh an icon, open the site and choose “Update favorite icon” in the Home for Safari menu.')+'</small>']:[]),
 line('blank','Открывать в новой вкладке','Open in new tab'))+
 block(t('Избранное','Favorites'),line('mode','Стиль','Style',modes()),line('labels','Названия','Labels'),
 line('cols','Столбцы','Columns',[2,8]),line('size','Размер','Size',[128,300]),line('gap','Интервал','Spacing',[4,40]),
 line('radius','Скругление','Radius',[0,50]),line('opacity','Плотность стекла','Glass opacity',[0,95]),line('glass','Размытие стекла','Glass blur',[0,50]))+
 block('Apple Aerials',line('wall','Обои Mac','Mac wallpaper'),
 line('power','Учитывать «Уменьшение движения»','Respect Reduce Motion'),
 line('dim','Затемнение','Dimming',[0,90]),line('blur','Размытие фона','Background blur',[0,36]))+
 `<div class="stack"><a id="movie" class="primary" href="homeforsafari://wallpapers">${t('Выбрать обои Mac…','Choose Mac wallpaper…')}</a><small id="wallStatus">${esc(playbackStatus||wallStatus)}</small></div>`+
 block(t('Виджеты','Widgets'),...widgetRows,line('engine','Поисковик','Search engine',Object.fromEntries(Object.keys(engines).map(v=>[v,v]))))+
 `<h3>${t('Данные','Data')}</h3><div class="stack">
 <button id="import">${t('Загрузить закладки из Safari','Import bookmarks from Safari')}</button>
 <small>${t('В Safari откройте «Файл» → «Экспортировать данные браузера в файл». Выберите только «Закладки». Если скачался ZIP, распакуйте его и выберите здесь файл HTML.','In Safari, choose File → Export Browsing Data to File. Select only Bookmarks. If Safari creates a ZIP, unzip it and select the HTML file here.')}</small>
 <button id="restore">${t('Восстановить из резервной копии','Restore from backup')}</button>
 <small>${t('Копия создаётся через 24 часа после последнего изменения настроек или избранного. При включённой синхронизации iCloud Drive хранит до трёх копий. Видео не копируется.','Backups are made 24 hours after the last change to settings or favorites. With sync enabled, iCloud Drive keeps up to three backups. Videos are excluded.')}</small></div>`
 panel.hidden=false
 bindWidgetOrder()
 $('aside .close').onclick=()=>panel.hidden=true
 panel.querySelectorAll('label').forEach(l=>{
 const k=l.dataset.k,input=l.lastElementChild
 if(input.type==='range')input.onchange=()=>save()
 input.oninput=()=>{
 p[k]=input.type==='checkbox'?input.checked:input.type==='range'?+input.value:input.value
 if(input.type==='range'){l.firstChild.nodeValue=l.firstChild.nodeValue.replace(/\d+$/,p[k]);render();return}
 save()
 if(k==='lang')settings()
 if(['wall','power'].includes(k))wallpaper()
 if(k==='wall'&&p.wall)refreshWallpaper()
 }
 })
 $('#restore').onclick=showBackups
 $('#import').onclick=()=>pick('.html,.htm',async f=>{
 const doc=document.createElement('template');doc.innerHTML=await f.text()
 const known=new Set(state.items.flatMap(x=>x.items||[x]).map(x=>address(x.url)))
 let count=0
 function read(dl,depth=0){
 const out=[]
 for(const el of dl.children){
 if(el.tagName==='DT'){
 const link=el.querySelector(':scope > a')
 if(link)try{
 const url=address(link.getAttribute('href'))
 if(!known.has(url)){known.add(url);out.push({url,name:link.textContent.trim()||host(url)});count++}
 }catch{}
 const sub=el.querySelector(':scope > dl')
 if(sub){const items=read(sub,depth+1);if(items.length)out.push(...(depth?items:[{items,name:el.querySelector('h3')?.textContent||'Safari'}]))}
 }else if(el.tagName==='DL')out.push(...read(el,depth))
 }
 return out
 }
 const dl=doc.content.querySelector('dl')
 if(!dl)throw Error()
 undo=structuredClone(state);state.items.push(...read(dl));folder=null;panel.hidden=true;save();notice(t('Добавлено ','Added ')+count,true)
 })
 if($('#appSettings'))$('#appSettings').onclick=()=>openApp('settings')
 $('#movie').onclick=async event=>{
   if(standalone||inExtension){
     event.preventDefault()
     if(!await openApp('wallpapers'))return
   }
   if(!p.wall){
     p.wall=true
     panel.querySelector('[data-k="wall"] input').checked=true
     save()
   }
   wallpaper()
   refreshWallpaper()
 }

}

const inExtension=location.protocol==='safari-web-extension:'
let custom=null,objectURL,posterURL
let shared=null,receiving=false,loaded=false,wallStatus='',playbackStatus=''
function statusLine(message){
 wallStatus=message
 if($('#wallStatus'))$('#wallStatus').textContent=playbackStatus||message
}
function cachedAsset(file,key='active'){
 return new Promise((resolve,reject)=>{
 const req=indexedDB.open('Aerials',1)
 req.onupgradeneeded=()=>req.result.createObjectStore('clips')
 req.onerror=()=>reject(req.error)
 req.onsuccess=()=>{
 const db=req.result,tx=db.transaction('clips',file===undefined?'readonly':'readwrite'),store=tx.objectStore('clips')
 const result=file===undefined?store.get(key):file===null?store.delete(key):store.put(file,key)
 tx.oncomplete=()=>{db.close();resolve(result.result)}
 tx.onabort=()=>{db.close();reject(tx.error)}
 }
 })
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function nativeRequest(request){
 const runtime=browser.runtime
 // Safari may drop a native reply during a long burst. Retry only the
 // same read, preserving all chunks received before the interruption.
 for(const backoff of [0,500,1500,3500]){
   if(backoff)await delay(backoff)
   let timer,response
   try{
     const pending=runtime.sendNativeMessage
       ? runtime.sendNativeMessage('ru.mportnov.HomeForSafari',request)
       : runtime.sendMessage({aerialRequest:request})
     response=await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(resolve,5000)})])
   }catch{
     response=null
   }finally{clearTimeout(timer)}
   if(response?.error)throw Error(response.error)
   if(response)return response
 }
 throw Error('transfer')
}
async function receiveClip(info,op,size){
 if(!Number.isSafeInteger(size)||size<=0)throw Error('size')
 const pieces=[]
 for(let offset=0;offset<size;){
   if(pieces.length&&pieces.length%32===0)await delay(400)
   const {chunk}=await nativeRequest({op,version:info.version,offset})
   if(!chunk)throw Error('chunk')
   const binary=atob(chunk),bytes=new Uint8Array(binary.length)
   for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
   pieces.push(bytes)
   offset+=bytes.length
   if(offset>size)throw Error('overflow')
   if(op==='movie')statusLine(t('Подготовка видео ','Preparing video ')+Math.floor(100*offset/size)+'%')
 }
 return new Blob(pieces,{type:op==='movie'?'video/mp4':'image/jpeg'})
}
async function syncWallpaper(){
 if(!inExtension||receiving||!prefs().wall||document.hidden)return
 receiving=true
 try{
   if(!loaded){
     shared=await cachedAsset(undefined,'mac').catch(()=>null)
     loaded=true
     if(shared)wallpaper()
   }
   const info=await nativeRequest({op:'info'})
   if(!info.version)throw Error('info')
   if(shared?.version!==info.version){
     const cached=await cachedAsset(undefined,'mac').catch(()=>null)
     if(cached?.version===info.version){
       shared=cached
       wallpaper()
     }else{
       const poster=await receiveClip(info,'poster',info.imageSize)
       if(!shared&&!custom&&prefs().wall){
         showStill(poster)
       }
       const movie=await receiveClip(info,'movie',info.size)
       if((await nativeRequest({op:'info'})).version!==info.version)throw Error('stale')
       shared={version:info.version,poster,movie}
       wallpaper()
       await cachedAsset(shared,'mac')
     }
   }
   statusLine(t('Обои из Home for Safari','Wallpaper from Home for Safari'))
 }catch(error){
   let message=error.message==='missing'?t('Выберите обои в приложении','Choose a wallpaper in the app'):
     error.message==='unavailable'?t('Нет доступа к файлам обоев','Wallpaper files inaccessible'):
     t('Передача обоев прервана','Wallpaper transfer interrupted')
   if(shared)message+=' · '+t('Используется сохранённый фон','Using saved wallpaper')
   statusLine(message)
 }finally{receiving=false}
}
function refreshWallpaper(){
 if(!inExtension||document.hidden||receiving)return
 if(navigator.locks)navigator.locks.request('hfs-wallpaper',syncWallpaper).catch(()=>syncWallpaper())
 else syncWallpaper()
}
const vid=$('video'),still=$('#still'),reduced=matchMedia('(prefers-reduced-motion: reduce)')
let currentMovie=null,currentPoster=null,pendingPlay=null,needsGesture=false
function playbackMessage(text){
 playbackStatus=text
 statusLine(wallStatus)
}
function showStill(image){
 if(image===currentPoster)return
 currentPoster=image
 const old=posterURL
 posterURL=image instanceof Blob?URL.createObjectURL(image):null
 if(image)still.src=posterURL||image
 else still.removeAttribute('src')
 still.hidden=!image
 if(old)URL.revokeObjectURL(old)
}
function shouldPlay(){
 return prefs().wall&&currentMovie&&!document.hidden&&!(prefs().power&&reduced.matches)
}
function wallpaper(){
 const p=prefs()
 const movie=shared?.movie||(window.hasAerial?'aerial.mp4':custom)
 const poster=shared?.poster||(window.hasAerial?'aerial.jpg':null)
 showStill(p.wall?poster:null)
 if(currentMovie!==movie){
   vid.pause()
   pendingPlay=null
   needsGesture=false
   playbackMessage('')
   vid.classList.remove('active')
   const previous=objectURL
   currentMovie=movie
   objectURL=movie instanceof Blob?URL.createObjectURL(movie):null
   vid.defaultMuted=true
   vid.muted=true
   vid.loop=true
   vid.playsInline=true
   if(movie)vid.src=objectURL||movie
   else {vid.removeAttribute('src');vid.load()}
   if(previous)URL.revokeObjectURL(previous)
 }
 vid.hidden=!p.wall||!movie
 if(!shouldPlay()){
   vid.pause()
   if(!document.hidden){
     vid.classList.remove('active')
     playbackMessage(p.wall&&p.power&&reduced.matches?t('Движение отключено в настройках macOS','Reduce Motion is enabled in macOS'):'')
   }
   return
 }
 play()
}
function play(userAction=false){
 if(!shouldPlay()||!vid.paused||pendingPlay&&!userAction||needsGesture&&!userAction)return
 if(vid.ended)vid.currentTime=0
 const attempt=vid.play()
 pendingPlay=attempt
 attempt.catch(error=>{
   if(pendingPlay!==attempt||error.name==='AbortError')return
   if(error.name==='NotAllowedError'){
     needsGesture=true
     notice(t('Нажмите на фон, чтобы запустить видео','Click the background to play the video'))
     playbackMessage(t('Safari остановил автозапуск. Нажмите на фон, чтобы запустить видео.','Safari blocked autoplay. Click the background to play.'))
   }else videoError()
 }).finally(()=>{if(pendingPlay===attempt)pendingPlay=null})
}
function videoError(){
 vid.classList.remove('active')
 playbackMessage(t('Не удалось воспроизвести видео. Сохранён статичный фон.','Video unavailable. Showing the still image.'))
}
vid.addEventListener('error',videoError)
vid.addEventListener('playing',()=>{
 if(!shouldPlay()){vid.pause();return}
 needsGesture=false
 vid.classList.add('active')
 playbackMessage('')
})
vid.addEventListener('ended',()=>play())
document.addEventListener('visibilitychange',()=>document.hidden?vid.pause():play())
window.addEventListener('pageshow',()=>play())
window.addEventListener('focus',()=>play())
document.addEventListener('pointerdown',e=>{
 if(e.button!==0||e.ctrlKey)return
 if(!panel.contains(e.target))panel.hidden=true
})
document.addEventListener('click',e=>{
 if(e.button===0&&!e.ctrlKey)play(true)
})
document.addEventListener('contextmenu',e=>{
 // Leave link, editor and input menus intact.
 if(e.target===document.body||e.target===root||e.target.matches('main,header,#grid,#sky,#shade'))e.preventDefault()
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!modal.open){if(!panel.hidden)panel.hidden=true;else{folder=null;render()}}
})
const fitObserver=new ResizeObserver(fitToolbar)
for(const element of [grid,$('header'),$('nav')])fitObserver.observe(element)
window.addEventListener('resize',()=>{layout();fitToolbar()});dark.onchange=layout;reduced.onchange=wallpaper
window.addEventListener('storage',e=>{
 if(e.key!==key)return
 const incoming=parseState(e.newValue)
 if(!incoming)return
 state=incoming;folder=null;panel.hidden=true;modal.close();render();wallpaper();refreshState()
})
// A toolbar update writes the extension backup. Keep open start pages in sync.
globalThis.browser?.storage?.onChanged?.addListener((changes,area)=>{
 if(area!=='local'||!changes[snapshotKey]||!changes.lastIconUpdate)return
 const text=changes[snapshotKey].newValue
 if(text===JSON.stringify(state))return
 const incoming=parseState(text)
 if(!incoming)return
 const replacements=new Map(incoming.items.flatMap(x=>x.items||[x]).map(x=>[x.url,x.pic]))
 let changed=false
 for(const item of state.items.flatMap(x=>x.items||[x])){
   const next=replacements.get(item.url)
   if(item.url===changes.lastIconUpdate.newValue.url&&next&&next!==item.pic){item.pic=next;changed=true}
 }
 if(changed){
   try{localStorage.setItem(key,JSON.stringify(state))}catch{}
   drawLogos()
 }
})
function cleanState(data){
 const newPrefs={...initial}
 for(const [k,v] of Object.entries(initial)){
 const value=data.prefs[k]
 if(typeof value===typeof v&&(typeof v!=='string'||/^[a-zA-Z0-9]+$/.test(value)))newPrefs[k]=value
 }
 newPrefs.widgetOrder=widgetOrder(data.prefs.widgetOrder)
 if(!Object.hasOwn(engines,newPrefs.engine))newPrefs.engine='Google'
 function clean(a,nested=false){
 return a.map(x=>{
 const name=String(x.name).slice(0,120)
 if(x.items&&!nested)return {name,items:clean(x.items,true)}
 const y={name,url:address(x.url)}
 if(/^#[\da-f]{6}$/i.test(x.color))y.color=x.color
 if(Object.hasOwn(modes(),x.mode))y.mode=x.mode
 for(const k of ['pic','shot'])if(/^data:image\/(jpeg|png);base64,/.test(x[k]))y[k]=x[k]
 return y
 })
 }
 const items=clean(data.items)
 return {items,prefs:newPrefs}
}
// The host app opens a paired URL once. Remove the fragment before rendering;
// Safari's homepage remains the same loopback URL on subsequent launches.
const standalone=window.standalone===true&&location.origin==='http://127.0.0.1:49173'
const launch=new URLSearchParams(standalone?location.hash.slice(1):'')
let access='',revision=null,writing=Promise.resolve(),pendingWrites=0,checking=false
if(standalone){
 try{
   access=launch.get('key')||localStorage.getItem('home-local-access')||''
   if(launch.has('key'))localStorage.setItem('home-local-access',access)
 }catch{}
 if(location.hash)history.replaceState(null,'',location.pathname)
}
async function localPost(path,body){
 if(!standalone||!access)throw Error('pair')
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Home-Request':access},
   credentials:'omit',redirect:'error',body:JSON.stringify(body),signal:AbortSignal.timeout(path==='/scan'?100000:path==='/asset'?30000:12000)})
 if(!response.ok)throw Error('local')
 return response.json()
}
function sharedMessage(message){
 return standalone?localPost('/state',message):extensionState(message)
}
function storeShared(text){
 if(revision===null)return
 pendingWrites++
 writing=writing.then(async()=>{
   if(revision===null)return
   const response=await sharedMessage({op:'save',revision,state:text})
   if(response?.error||!response?.revision)throw Error(response?.error)
   revision=response.revision
 }).catch(error=>{
   revision=null
   notice(error.message==='conflict'?t('Другая вкладка изменила избранное. Обновите страницу.','Another tab changed favorites. Reload the page.'):t('Сохранено только в браузере. Проверьте приложение.','Saved in the browser only. Check the app.'))
 }).finally(()=>pendingWrites--)
}
async function refreshState(first=false){
 if(!standalone&&!(inExtension&&globalThis.browser?.runtime?.id))return
 if(checking||pendingWrites||(!first&&(document.hidden||modal.open||!panel.hidden||drag!=null||revision===null)))return
 checking=true
 const before=revision
 try{
   const result=await sharedMessage({op:'load',revision:revision||''})
   if(!result||result.error||typeof result.revision!=='string')throw Error('unavailable')
   if(before!==revision||pendingWrites||(!first&&(modal.open||!panel.hidden)))return
   if(result.state){
     const incoming=cleanState(JSON.parse(result.state))
     revision=result.revision
     state=incoming
     const text=JSON.stringify(state)
     if(localStorage.getItem(key)!==text)localStorage.setItem(key,text)
     if(first||before!==revision)persistMirror(text)
     if(!first){folder=null;render();wallpaper()}
   }else{
     revision=result.revision
     if(first&&!revision&&localStorage.getItem(key))storeShared(JSON.stringify(state))
   }
 }catch{
   if(first)notice(t('Нет связи с приложением. Нажмите «Открыть в Safari» в приложении Home for Safari.','Click Open in Safari in the Home for Safari app.'))
 }finally{checking=false}
}
async function start(){
 if(standalone)closeOlderLocalFavorites().catch(()=>{})
 await loadState()
 await refreshState(true)
 if(standalone||inExtension){
   window.addEventListener('focus',()=>refreshState())
   document.addEventListener('visibilitychange',()=>refreshState())
   setInterval(()=>refreshState(),10000)
 }
render();setInterval(clock,10000)
if(window.hasAerial)wallpaper()
if(standalone&&!access){
 modal.innerHTML=heading(t('Подключение','Connect'))+'<p>'+t('В приложении Home for Safari нажмите «Открыть в Safari».','Click Open in Safari in the Home for Safari app.')+ '</p><a class="primary" href="homeforsafari://settings">'+t('Открыть приложение','Open app')+'</a>'
 modal.showModal();$('dialog .close').onclick=()=>modal.close()
}
cachedAsset().then(file=>{if(file&&!custom&&!shared&&!window.hasAerial){custom=file;wallpaper()}}).catch(()=>{})
if(inExtension){
 refreshWallpaper()
 window.addEventListener('focus',refreshWallpaper)
 document.addEventListener('visibilitychange',refreshWallpaper)
 setInterval(refreshWallpaper,30000)
}
if(inExtension&&location.hash==='#add')openPendingSite()
}
function openPendingSite(){
 browser.storage.local.get('pending').then(({pending})=>{
   if(!pending)return
   browser.storage.local.remove('pending')
   const {url,name}=pending
   const entries=state.items.flatMap(entry=>entry.items||[entry])
   const existing=entries.find(entry=>entry.url===url)
   if(existing){
     folder=state.items.find(entry=>entry.items?.includes(existing))||null
     render()
     edit(list().indexOf(existing),null)
   }else edit(undefined,{url,name})
 })
}

// The local app can only close exact matches in the marked tab's window.
async function closeOlderLocalFavorites(){
 if(!access||document.hidden)return
 const token=crypto.randomUUID()
 const hash='#new-'+token
 history.replaceState(null,'',location.pathname+hash)
 try{await localPost('/close-older',{token})}
 finally{if(location.hash===hash)history.replaceState(null,'',location.pathname)}
}
start()
