// Some Safari versions expose native messaging only in background contexts.
browser.runtime.onMessage.addListener((message,sender)=>{
 if(sender.id!==browser.runtime.id||!message?.aerialRequest)return
 return browser.runtime.sendNativeMessage('ru.mportnov.HomeForSafari',message.aerialRequest)
})

// Let Safari finish switching tabs before deciding whether the window is empty.
// An omitted URL can mean restricted access, so never treat it as a blank page.
const pendingHome=new Map()
browser.tabs.onRemoved.addListener((id,{windowId,isWindowClosing})=>{
 if(!Number.isInteger(windowId)||windowId<0)return
 clearTimeout(pendingHome.get(windowId))
 pendingHome.delete(windowId)
 if(isWindowClosing)return
 pendingHome.set(windowId,setTimeout(async()=>{
   try{
     const win=await browser.windows.get(windowId,{populate:true})
     if(win.type!=='normal'||win.incognito||!win.tabs)return
     if(win.tabs.some(tab=>tab.pinned&&tab.active))return
     const regular=win.tabs.filter(tab=>!tab.pinned)
     const url=browser.runtime.getURL('index.html')
     if(!regular.length){
       await browser.tabs.create({windowId,active:true,url})
     }else if(regular.length===1){
       const tab=regular[0]
       if(tab.active&&tab.url==='about:blank'&&tab.status==='complete'&&!tab.pendingUrl)
         await browser.tabs.update(tab.id,{url})
     }
   }catch{
     // The window can disappear while Safari processes the close.
   }finally{pendingHome.delete(windowId)}
 },350))
})
