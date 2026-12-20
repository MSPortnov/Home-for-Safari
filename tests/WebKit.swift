import AppKit
import WebKit
@main struct Test {
 @MainActor static func main() {
    let app=NSApplication.shared
    let config=WKWebViewConfiguration();config.websiteDataStore = .nonPersistent();let web=WKWebView(frame:NSRect(x:0,y:0,width:1280,height:800),configuration:config)
    let win=NSWindow(contentRect:web.frame,styleMask:[.titled],backing:.buffered,defer:false)
    win.contentView=web;win.orderFrontRegardless()
    let url=URL(fileURLWithPath:CommandLine.arguments[1]).appendingPathComponent("index.html")
    web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
    DispatchQueue.main.asyncAfter(deadline:.now()+3) {
        web.evaluateJavaScript("""
        (()=>{
        const before=grid.children.length
        document.querySelector('.add').click()
        document.querySelector('#url').value='example.org'
        document.querySelector('.primary').click()
        const after=grid.children.length
        const video=document.querySelector('video')
        return [before,after,video.readyState,video.currentTime,video.error?.message||'',localStorage.getItem('home-safari-v1').length]
        })()
        """){ data,err in
            print(data ?? "nil", err as Any)
            web.reload()
            DispatchQueue.main.asyncAfter(deadline:.now()+2){
                web.evaluateJavaScript("document.querySelectorAll('.tile').length"){n,_ in
                    print("reload",n ?? "nil")
                    exit((n as? Int)==9 ? 0:1)
                }
            }
        }
    }
    DispatchQueue.main.asyncAfter(deadline:.now()+12){exit(2)}
    app.run()
 }
}
