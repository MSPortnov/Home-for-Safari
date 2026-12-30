import Foundation
import WebKit
import AppKit

@main struct StandaloneTests {
    @MainActor static func main() throws {
        let app=NSApplication.shared
        let fs=FileManager.default
        let temp=fs.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let first=SettingsStore(temp.appendingPathComponent("a"))
        let second=SettingsStore(temp.appendingPathComponent("b"))
        let cloud=temp.appendingPathComponent("cloud")
        try first.setup(); try second.setup()
        try fs.createDirectory(at:cloud,withIntermediateDirectories:true)
        let seed=#"{"prefs":{"lang":"ru","siteLogos":false},"items":[{"url":"https://example.org/","name":"Demo"}]}"#
        let day:TimeInterval=86400
        var now=Date().timeIntervalSince1970-10*day
        try first.setCloudEnabled(true)
        var rev=try first.reply(["op":"save","revision":"","state":seed],now:now)["revision"]!
        let stale=try first.reply(["op":"save","revision":"","state":seed])
        precondition(stale["error"]=="conflict")
        try first.sync(drive:cloud,now:now)
        try second.sync(drive:cloud,now:now)
        let restored=try second.reply(["op":"load"])
        precondition(restored["revision"]==rev && restored["state"]==seed)
        let next=seed.replacingOccurrences(of:"Demo",with:"Synced")
        now+=day-1
        rev=try second.reply(["op":"save","revision":rev,"state":next],now:now)["revision"]!
        try second.sync(drive:cloud,now:now)
        try first.sync(drive:cloud,now:now+day-1)
        let early=try first.reply(["op":"backups"])
        precondition(early.isEmpty)
        let unchanged=try first.reply(["op":"save","revision":rev,"state":next],now:now+day-1)
        precondition(unchanged["revision"]==rev)
        now+=day
        try SettingsStore(first.dir).sync(drive:cloud,now:now)
        let stable=try first.reply(["op":"backups"])
        precondition(stable.count==1 && stable[rev] != nil)
        for i in 1...8 {
            now+=30
            rev=try first.reply(["op":"save","revision":rev,"state":seed.replacingOccurrences(of:"Demo",with:"Edit "+String(i))],now:now)["revision"]!
            try first.sync(drive:cloud,now:now)
        }
        let afterEdits=try first.reply(["op":"backups"])
        precondition(afterEdits==stable)
        rev=try first.reply(["op":"save","revision":rev,"state":next],now:now)["revision"]!
        now+=day
        try first.sync(drive:cloud,now:now)
        let duplicate=try first.reply(["op":"backups"])
        precondition(duplicate==stable)
        for i in 1...4 {
            now+=day+1
            rev=try first.reply(["op":"save","revision":rev,"state":next.replacingOccurrences(of:"Synced",with:"Item "+String(i))],now:now)["revision"]!
        }
        now+=day
        rev=try first.reply(["op":"save","revision":rev,"state":next],now:now)["revision"]!
        now+=day
        try first.sync(drive:cloud,now:now)
        try second.sync(drive:cloud,now:now)
        let versions=try second.reply(["op":"backups"]).sorted{Double($0.value)! > Double($1.value)!}
        precondition(versions.count==3)
        for (index,entry) in versions.enumerated(){
            let result=try second.reply(["op":"backup","id":entry.key])
            precondition(result["state"]==next.replacingOccurrences(of:"Synced",with:["Synced","Item 4","Item 3"][index]))
        }
        try Data([0,1,2,3]).write(to:temp.appendingPathComponent("aerial.mp4"))
        let server=LocalServer(root:URL(fileURLWithPath:"web"),media:temp,key:"test-only",store:first)
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let web=WKWebView(frame:NSRect(x:0,y:0,width:1280,height:800),configuration:config)
        let win=NSWindow(contentRect:web.frame,styleMask:[.titled],backing:.buffered,defer:false)
        win.contentView=web;win.orderFrontRegardless()
        try server.start{ok in
            guard ok else{print("Listener unavailable");exit(2)}
            Task { @MainActor in
                do{
                    let root=LocalServer.baseURL
                    var r=URLRequest(url:root.appendingPathComponent("aerial.mp4"))
                    r.setValue("bytes=1-2",forHTTPHeaderField:"Range")
                    let (data,response)=try await URLSession.shared.data(for:r)
                    guard (response as? HTTPURLResponse)?.statusCode==206,data==Data([1,2]) else{throw URLError(.badServerResponse)}
                    r=URLRequest(url:root.appendingPathComponent("state"))
                    r.httpMethod="POST";r.httpBody=Data("{}".utf8)
                    let (_,denied)=try await URLSession.shared.data(for:r)
                    precondition((denied as! HTTPURLResponse).statusCode==403)
                    web.load(URLRequest(url:server.paired))
                    try await Task.sleep(for:.seconds(1))
                    let test=try await web.callAsyncJavaScript("""
                        if(document.title!=='Избранное'||state.items[0].name!=='Synced')throw Error('load '+document.title+' '+document.body.innerText.slice(0,100))
                        if(location.hash||location.pathname!=='/index.html')throw Error('pairing URL')
                        prefs().clock=true
                        save()
                        await writing
                        const saved=await localPost('/state',{op:'load'})
                        if(!JSON.parse(saved.state).prefs.clock)throw Error('write')
                        settings()
                        if($('#export')||!$('.appLink button')||$('#import').textContent!=='Загрузить закладки из Safari')throw Error('settings UI')
                        const post=localPost,href=location.href
                        let opened=false
                        localPost=async(path,msg)=>({opened:opened=path==='/open'&&msg.destination==='settings'})
                        await $('#appSettings').onclick()
                        localPost=post
                        if(!opened||location.href!==href||panel.hidden)throw Error('settings navigation')
                        panel.scrollTop=240
                        const offset=panel.scrollTop
                        localPost=async(path,msg)=>({opened:opened=path==='/open'&&msg.destination==='wallpapers'})
                        const click=new MouseEvent('click',{cancelable:true})
                        await $('#movie').onclick(click)
                        localPost=post
                        window.dispatchEvent(new Event('focus'))
                        if(!opened||!click.defaultPrevented||panel.hidden||panel.scrollTop!==offset||location.href!==href)throw Error('wallpaper settings navigation')
                        await showBackups()
                        if(document.querySelectorAll('#versions button').length!==3)throw Error('backup list')
                        window.confirm=()=>true
                        await $('#versions button').onclick()
                        if(modal.open||prefs().clock||state.items[0].name!=='Synced')throw Error('restore')
                        panel.hidden=true
                        prefs().clock=true
                        save()
                        await writing
                        return 'WebKit paired, loaded, saved and restored'
                    """,arguments:[:],in:nil,contentWorld:.page)
                    print(test as Any)
                    web.load(URLRequest(url:root))
                    try await Task.sleep(for:.seconds(1))
                    let result=try await web.callAsyncJavaScript("""
                        if(location.pathname!=='/index.html'||!revision||!document.querySelector('time'))throw Error('reload')
                        return 'Reload, two-way folder sync, byte ranges and auth passed'
                    """,arguments:[:],in:nil,contentWorld:.page)
                    print(result as Any)
                    let markup = #"<span class="logo_prefix"><svg viewBox="123 0 411 123"><rect x="123" width="411" height="123"/></svg><span class="layer"><img class="sprite" src="/sprite.webp" style="animation-timing-function:steps(120)"></span></span>"#
                    let scan=try await web.callAsyncJavaScript("""
                        const canvas=document.createElement('canvas')
                        canvas.width=167;canvas.height=6240
                        canvas.getContext('2d').fillRect(0,0,45,45)
                        const sprite=await new Promise(resolve=>canvas.toBlob(resolve))
                        siteAsset=async(origin,url)=>{
                            if(!url.endsWith('/sprite.webp'))throw Error('429')
                            return {blob:sprite,url}
                        }
                        localPost=async path=>{if(path==='/scan')return {url:'https://example.org/',markup}}
                        edit(0)
                        await document.querySelector('#refreshIcon').onclick()
                        if(document.querySelectorAll('#iconChoices img').length!==2||state.items[0].pic)throw Error('options')
                        const preview=document.querySelector('#iconChoices img')
                        await preview.decode()
                        if(preview.naturalWidth/preview.naturalHeight<4)throw Error('missing layer')
                        document.querySelector('dialog .close').click()
                        if(state.items[0].pic)throw Error('changed without confirmation')
                        return 'Safari HTML, blocked public page, sprite, wordmark and cancel passed'
                    """,arguments:["markup":markup],in:nil,contentWorld:.page)
                    print(scan as Any)
                    let editor=try await web.callAsyncJavaScript("""
                        edit(0)
                        const input=document.querySelector('#name')
                        input.value='Draft'
                        if(document.querySelectorAll('.iconEditor button').length!==2)throw Error('buttons')
                        const original=siteAsset
                        siteAsset=async(...args)=>{
                            if(args[1].endsWith('/sprite.webp'))await new Promise(resolve=>setTimeout(resolve,450))
                            return original(...args)
                        }
                        localPost=async (path,body)=>{
                            if(path==='/scan')return {url:'https://example.org/',markup}
                            throw Error('unexpected callback')
                        }
                        const loading=document.querySelector('#refreshIcon').onclick()
                        await new Promise(resolve=>setTimeout(resolve,100))
                        const choices=document.querySelector('#iconChoices')
                        const status=document.querySelector('#iconStatus')
                        if(!modal.open||document.querySelectorAll('dialog[open]').length!==1||!status.classList.contains('searching'))throw Error('inline progress')
                        if(choices.children.length!==1)throw Error('first result')
                        choices.firstChild.click()
                        const first=document.querySelector('#iconPreview img').src
                        await loading
                        if(choices.children.length!==2||status.classList.contains('searching'))throw Error('completion')
                        if(first!==document.querySelector('#iconPreview img').src||state.items[0].pic||input.value!=='Draft')throw Error('draft')
                        choices.firstChild.click()
                        const pic=document.querySelector('#iconPreview img')
                        await pic.decode()
                        const actual=grid.firstElementChild,preview=document.querySelector('#iconPreview')
                        if(preview.offsetWidth!==actual.offsetWidth||preview.offsetHeight!==actual.offsetHeight||getComputedStyle(pic).objectFit!=='contain')throw Error('preview layout')
                        document.querySelector('dialog form').requestSubmit()
                        if(!state.items[0].pic||state.items[0].name!=='Draft')throw Error('save')
                        edit(0)
                        const baseline=JSON.stringify(state)
                        $('#name').value='Discard'
                        $('#name').dispatchEvent(new Event('input'))
                        const rect=modal.getBoundingClientRect()
                        const inside={clientX:rect.left+6,clientY:rect.top+6}
                        const outside={clientX:1,clientY:1}
                        const gesture=(a,b)=>{
                          modal.dispatchEvent(new PointerEvent('pointerdown',a))
                          modal.dispatchEvent(new MouseEvent('click',b))
                        }
                        gesture(inside,inside)
                        gesture(inside,outside)
                        if(!modal.open)throw Error('inside click or drag dismissed editor')
                        gesture(outside,outside)
                        if(modal.open||JSON.stringify(state)!==baseline)throw Error('backdrop cancel')
                        return 'Editor preview, save and backdrop cancel passed'
                    """,arguments:["markup":markup],in:nil,contentWorld:.page)
                    print(editor as Any)
                    try? fs.removeItem(at:temp)
                    exit(0)
                }catch{print(error);exit(1)}
            }
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+20){exit(3)}
        app.run()
    }
}
