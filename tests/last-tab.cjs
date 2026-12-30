const assert=require('node:assert/strict')
let removed,win
const actions=[]
global.browser={
 runtime:{onMessage:{addListener(){}},getURL:p=>'extension://home/'+p},
 windows:{get:async()=>win},
 tabs:{onRemoved:{addListener:f=>removed=f},create:async opts=>actions.push(opts),update:async(id,opts)=>actions.push({id,...opts})}
}
require('../web/background.js')
const close=(closing=false)=>removed(12,{windowId:7,isWindowClosing:closing})
const sleep=()=>new Promise(resolve=>setTimeout(resolve,400))
;(async()=>{
 const pinned={pinned:true,active:false}
 const blank={id:9,active:true,url:'about:blank',status:'complete'}
 for(const tabs of [[pinned,{active:true}],[pinned,{...blank,status:'loading'}],[pinned,{...blank,pendingUrl:'https://example.com/'}],[blank,{}],[{pinned:true,active:true}]]){
   win={type:'normal',tabs};close();await sleep()
 }
 win={type:'normal',tabs:[]};close(true);await sleep()
 win={type:'normal',incognito:true,tabs:[]};close();await sleep()
 assert.deepEqual(actions,[])
 win={type:'normal',tabs:[pinned]};close();close();await sleep()
 win={type:'normal',tabs:[pinned,blank]};close();await sleep()
 assert.deepEqual(actions,[{windowId:7,active:true,url:'extension://home/index.html'},{id:9,url:'extension://home/index.html'}])
 console.log('Last tab, blanks, active tabs, private and closing windows passed')
})()
