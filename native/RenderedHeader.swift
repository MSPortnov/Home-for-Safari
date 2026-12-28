import WebKit

@MainActor enum RenderedHeader {
    static func accepts(_ value:String, for target:URL)->Bool {
        guard let url=URL(string:value),url.user==nil,url.password==nil,
              let name=url.host?.lowercased(),let expected=target.host?.lowercased(),
              url.scheme==target.scheme || (target.scheme=="http" && url.scheme=="https"),
              url.port==target.port else{return false}
        return name==expected || name=="www."+expected || expected=="www."+name
    }

    // Use a fresh browser session without Safari cookies or Apple Events.
    static func scan(_ target:URL) async -> [String:String]? {
        guard target.scheme=="https",let host=target.host,host != "127.0.0.1",host != "localhost",
              target.user==nil,target.password==nil,target.absoluteString.utf8.count<=4096,
              let file=Bundle.main.url(forResource:"Header",withExtension:"js"),
              let js=try? String(contentsOf:file,encoding:.utf8) else{return nil}
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = .all
        let view=WKWebView(frame:CGRect(x:0,y:0,width:1400,height:850),configuration:config)
        defer {view.stopLoading()}
        view.load(URLRequest(url:target))
        let deadline=ContinuousClock.now.advanced(by:.seconds(25))
        var previous=""
        var empty=0
        while ContinuousClock.now<deadline && !Task.isCancelled {
            try? await Task.sleep(for:.milliseconds(650))
            guard let url=view.url,url.absoluteString != "about:blank" else{continue}
            guard accepts(url.absoluteString,for:target) else{return nil}
            guard let value=try? await view.evaluateJavaScript(js,in:nil,contentWorld:.defaultClient) as? String,
                  view.url==url,value.utf8.count<=480*1024 else{continue}
            if value.isEmpty {
                previous=""
                if !view.isLoading {empty+=1}
                if empty>=6 {return nil}
                continue
            }
            empty=0
            if previous==value && !view.isLoading {
                return ["url":url.absoluteString,"closed":"yes","rendered":value,"probe":"yes"]
            }
            previous=value
        }
        return nil
    }
}
