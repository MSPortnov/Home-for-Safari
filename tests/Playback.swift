import AppKit
import WebKit

final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ controller:WKUserContentController, didReceive message:WKScriptMessage, replyHandler:@escaping (Any?,String?)->Void) {
        do {replyHandler(try WallpaperBridge.reply(message.body as! [String:Any]),nil)}
        catch {replyHandler(nil,error.localizedDescription)}
    }
}

@main struct Playback {
    @MainActor static func main() {
        let app=NSApplication.shared
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(Bridge(),contentWorld:.page,name:"bridge")
        let script="window.browser={runtime:{sendNativeMessage:(_,msg)=>webkit.messageHandlers.bridge.postMessage(msg)}}"
        config.userContentController.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let web=WKWebView(frame:NSRect(x:0,y:0,width:1280,height:800),configuration:config)
        let win=NSWindow(contentRect:web.frame,styleMask:[.titled],backing:.buffered,defer:false)
        win.contentView=web
        win.orderFrontRegardless()
        let dir=URL(fileURLWithPath:CommandLine.arguments[1])
        web.loadFileURL(dir.appendingPathComponent("index.html"),allowingReadAccessTo:dir)
        Task { @MainActor in
            do {
                try await Task.sleep(for:.seconds(1))
                let result = try await web.callAsyncJavaScript("""
                const wait=ms=>new Promise(r=>setTimeout(r,ms))
                for(let n=0;n<100 && !(vid.currentTime>0);n++)await wait(250)
                if(vid.paused||!vid.loop||!vid.classList.contains('active'))throw Error('playback '+playbackStatus+' '+wallStatus)
                const top=()=>parseFloat(getComputedStyle(document.querySelector('main')).paddingTop)
                const old=top()
                prefs().clock=true;render()
                if(Math.abs(old/2-top())>0.1)throw Error('clock padding')
                const bg=document.body
                const src=vid.src
                const before=vid.currentTime
                bg.dispatchEvent(new PointerEvent('pointerdown',{button:2,bubbles:true}))
                bg.dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true}))
                await wait(600)
                if(vid.currentTime<=before||vid.src!==src||still.naturalWidth===0)throw Error('right click')
                vid.currentTime=vid.duration-.6
                await wait(2300)
                if(vid.paused||vid.currentTime>=5||vid.currentTime===0)throw Error('loop')
                return [old,top(),vid.duration,vid.currentTime,still.naturalWidth,vid.src.startsWith('blob:')]
                """,arguments:[:],in:nil,contentWorld:.page)
                print(result as Any)
                exit(0)
            } catch {print(error);exit(1)}
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+35){exit(2)}
        app.run()
    }
}
