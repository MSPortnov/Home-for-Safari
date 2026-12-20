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
        let revision=try first.reply(["op":"save","revision":"","state":seed])["revision"]!
        let stale=try first.reply(["op":"save","revision":"","state":seed])
        precondition(stale["error"]=="conflict")
        try first.sync(drive:cloud);try second.sync(drive:cloud)
        let restored=try second.reply(["op":"load"])
        precondition(restored["revision"]==revision && restored["state"]==seed)
        let next=seed.replacingOccurrences(of:"Demo",with:"Synced")
        _=try second.reply(["op":"save","revision":revision,"state":next])
        try second.sync(drive:cloud);try first.sync(drive:cloud)
        let back=try first.reply(["op":"load"])
        precondition(back["state"]==next)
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
                        return 'WebKit paired, loaded and saved'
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
                        return 'Editor preview, two buttons, cancel, draft and save passed'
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
