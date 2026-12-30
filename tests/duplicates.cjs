const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const code=fs.readFileSync('web/tabs.js','utf8')
const html=fs.readFileSync('web/index.html','utf8')
assert.ok(html.includes('src="tabs.js"') && html.indexOf('src="tabs.js"') < html.indexOf('src="app.js"'))
const page='safari-web-extension://test/index.html'
const records=new Map(),channels=[],removed=[]
const tick=()=>new Promise(resolve=>setImmediate(resolve))
async function open(id,windowId,opts={}){
 for(const t of records.values())if(t.windowId===windowId){t.active=false;t.document.hidden=true}
 const document={hidden:false,addEventListener(){}}
 const current={id,windowId,document,active:true,...opts}
 records.set(id,current)
 class BroadcastChannel{
  constructor(){channels.push(this)}
  postMessage(data){for(const other of channels)if(other!==this)queueMicrotask(()=>other.onmessage({data}))}
  close(){channels.splice(channels.indexOf(this),1)}
 }
 const tabs={
  getCurrent:async()=>current,
  get:async id=>records.get(id),
  query:async()=>[...records.values()],
  remove:async target=>{
   assert.notEqual(target,id)
   const record=records.get(target)
   assert.equal(record.windowId,windowId)
   assert.equal(record.active,false)
   removed.push(target)
   records.delete(target)
  }
 }
 vm.runInNewContext(code,{browser:{tabs,runtime:{getURL:()=>page}},location:{protocol:'safari-web-extension:'},window:{addEventListener(){}},document,crypto:require('node:crypto'),BroadcastChannel,performance:{timeOrigin:id},setTimeout:f=>setTimeout(f,1200).unref()})
 await tick()
}
;(async()=>{
 await open(1,1)
 await open(2,2)
 assert.deepEqual(removed,[])
 await open(3,1)
 assert.deepEqual(removed,[1])
 records.get(3).url='https://example.org/'
 await open(4,1,{url:page,pinned:true})
 await open(5,1,{url:page})
 assert.deepEqual(removed,[1])
 records.get(5).pendingUrl='https://example.com/'
 records.set(6,{id:6,windowId:1,document:{},url:page+'#add',active:false})
 await open(7,1,{url:page})
 assert.deepEqual(removed,[1,6])
 assert.equal(records.get(7).active,true)
 assert.equal(records.get(2).active,true)
 console.log('Duplicate cleanup passed: current, other window, navigation and pinned tabs preserved')
})()
