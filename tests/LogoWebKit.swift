import AppKit
import WebKit

final class AssetTestBridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ controller:WKUserContentController, didReceive message:WKScriptMessage, replyHandler:@escaping (Any?,String?)->Void) {
        let request=message.body as! [String:Any]
        if request["op"] as? String=="renderHeader",let raw=request["url"] as? String,let target=URL(string:raw) {
            Task { @MainActor in
                if target.host=="fixture.invalid" {
                    replyHandler(["url":raw,"rendered":#"<svg class="logo" width="216" height="58" viewBox="0 0 216 58"><path d="M0 0h216v58H0z"/></svg>"#],nil)
                }else{replyHandler(await RenderedHeader.scan(target) ?? ["error":"missing"],nil)}
            }
            return
        }
        guard let op=request["op"] as? String, op=="sitePage" || op=="siteImage" || op=="siteStyle" else {
            replyHandler(["error":"missing"],nil)
            return
        }
        Task {
            do {replyHandler(try await SiteAssets.fetch(request),nil)}
            catch {replyHandler(nil,error.localizedDescription)}
        }
    }
}

@main struct LogoWebKit {
    @MainActor static func main() throws {
        let app=NSApplication.shared
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(AssetTestBridge(),contentWorld:.page,name:"bridge")
        let script="window.browser={runtime:{sendNativeMessage:(_,msg)=>webkit.messageHandlers.bridge.postMessage(msg)}}"
        config.userContentController.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let web=WKWebView(frame:NSRect(x:0,y:0,width:1280,height:800),configuration:config)
        let win=NSWindow(contentRect:web.frame,styleMask:[.titled],backing:.buffered,defer:false)
        win.contentView=web
        win.orderFrontRegardless()
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.copyItem(at:URL(fileURLWithPath:"web"),to:dir)
        let js=dir.appendingPathComponent("app.js")
        let source=try String(contentsOf:js,encoding:.utf8)
        try source.replacingOccurrences(of:"location.protocol==='safari-web-extension:'",with:"true").write(to:js,atomically:true,encoding:.utf8)
        web.loadFileURL(dir.appendingPathComponent("index.html"),allowingReadAccessTo:dir)
        Task { @MainActor in
            var resultCode:Int32=1
            do {
                try await Task.sleep(for:.seconds(1))
                let result = try await web.callAsyncJavaScript("""
                async function editor(url){
                  const saved=JSON.stringify(state)
                  const publicSearch=siteCandidates
                  siteCandidates=async()=>[]
                  edit(undefined,{name:"Demo",url})
                  try{
                    if($('#iconChoices img'))throw Error('search ran before click')
                    await $('#refreshIcon').onclick()
                    const imgs=[...document.querySelectorAll('#iconChoices img')]
                    await Promise.all(imgs.map(img=>img.decode()))
                    if(!imgs.some(img=>img.naturalWidth>img.naturalHeight*1.6))throw Error('missing wordmark: '+$('#iconStatus').textContent)
                    imgs[0].click()
                    if(JSON.stringify(state)!==saved)throw Error('unsaved changes')
                    return imgs.map(img=>[img.naturalWidth,img.naturalHeight])
                  }finally{siteCandidates=publicSearch;$('dialog .close').click()}
                }
                await editor('https://fixture.invalid/')
                if(site.startsWith('https://'))return await editor(site)
                const icon=await requestLogo(site)
                if(!icon?.startsWith('data:image/png;'))throw Error('no logo')
                const cached=await cachedAsset(undefined,'site-logo:'+site)
                if(cached?.pic!==icon)throw Error('cache')
                const markup='<a href="/" class="logo"><svg viewBox="0 0 32 32"><rect width="32" height="32"/></svg><svg viewBox="0 0 190 25"><rect width="190" height="25"/></svg></a>'
                const inline=logoCandidates(markup,site+'/',site)[0][0]
                const wide=await resizeImage(inline,512,true)
                if(wide.ratio<7.4||wide.ratio>7.8)throw Error('full wordmark')
                const css=logoCandidates('<style>.logo{background:url('+wide.pic+') center}</style>',site+'/',site)
                if(css[0][0]!==wide.pic)throw Error('CSS wordmark')
                const settingsButton=document.querySelector('.settings').getBoundingClientRect()
                const add=document.querySelector('.add').getBoundingClientRect()
                if(add.top!==settingsButton.top||settingsButton.left-add.right!==10||document.querySelector('.hide'))throw Error('toolbar')
                if(innerWidth-settingsButton.right!==25||innerHeight-settingsButton.bottom!==25)throw Error('settings position')
                return 'WebKit SVG, PNG cache and settings passed'
                """,arguments:["site":CommandLine.arguments[1]],in:nil,contentWorld:.page)
                print(result as Any)
                resultCode=0
            } catch {print(error)}
            try? FileManager.default.removeItem(at:dir)
            exit(resultCode)
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+45){exit(2)}
        app.run()
    }
}
