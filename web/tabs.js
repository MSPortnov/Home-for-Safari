'use strict'
// Safari has created the new tab by the time our document starts.
// Never activate an old tab or close the tab running this search.
async function closeOlderFavorites(){
 const tabs=browser.tabs
 const current=await tabs.getCurrent()
 if(!Number.isInteger(current?.id)||!Number.isInteger(current.windowId))return
 const {id,windowId}=current
 const page=browser.runtime.getURL('index.html')
 const token=crypto.randomUUID()
 const started=performance.timeOrigin
 const seen=new Set()
 let alive=true,searching=false
 const channel=new BroadcastChannel('home-for-safari-tabs')
 const isHome=url=>url===page||url===page+'#add'
 async function removeOld(otherId,answered){
   if(!Number.isInteger(otherId)||otherId===id||seen.has(otherId))return
   const other=await tabs.get(otherId)
   if(!alive||!searching||document.hidden||other.windowId!==windowId||other.active||other.pinned||other.pendingUrl)return
   // Some versions of Safari omit URLs. In that case require a reply
   // from the live Favorites document on our own extension origin.
   if(other.url?!isHome(other.url):!answered)return
   if(seen.has(otherId))return
   seen.add(otherId)
   await tabs.remove(otherId)
 }
 channel.onmessage=({data})=>{
   if(!alive||data.windowId!==windowId||data.token===token)return
   if(data.type==='find'&&(started<data.started||started===data.started&&token<data.token)){
     channel.postMessage({type:'home',token,target:data.token,windowId,tabId:id})
   }else if(searching&&data.type==='home'&&data.target===token){
     removeOld(data.tabId,true).catch(()=>{})
   }
 }
 function search(){
   if(!alive||document.hidden)return
   searching=true
   channel.postMessage({type:'find',token,windowId,started})
   tabs.query({windowId}).then(list=>{
     if(!list.some(tab=>tab.id===id&&tab.active))return
     for(const tab of list)if(isHome(tab.url))removeOld(tab.id,false).catch(()=>{})
   }).catch(()=>{})
   setTimeout(()=>{searching=false},1200)
 }
 window.addEventListener('pagehide',()=>{alive=false;channel.close()},{once:true})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)searching=false})
 if(!document.hidden)search()
 else if(current.active)document.addEventListener('visibilitychange',search,{once:true})
}
if(location.protocol==='safari-web-extension:')closeOlderFavorites().catch(()=>{})
