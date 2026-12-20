// Some Safari versions expose native messaging only in background contexts.
browser.runtime.onMessage.addListener((message,sender)=>{
 if(sender.id!==browser.runtime.id||!message?.aerialRequest)return
 return browser.runtime.sendNativeMessage('ru.mportnov.HomeForSafari',message.aerialRequest)
})
