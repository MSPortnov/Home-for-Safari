import Foundation
import WebKit

// Only the tab created by this command may be read or closed.
@MainActor enum IconScan {
    private static var busy=false

    static func accepts(_ value:String, for target:URL)->Bool {
        guard let url=URL(string:value),url.user==nil,url.password==nil,
              let name=url.host?.lowercased(),let expected=target.host?.lowercased(),
              url.scheme==target.scheme || (target.scheme=="http" && url.scheme=="https"),
              url.port==target.port else{return false}
        return name==expected || name=="www."+expected || expected=="www."+name
    }

    private static func run(_ body:String)->NSAppleEventDescriptor? {
        var error:NSDictionary?
        return NSAppleScript(source:"""
        with timeout of 3 seconds
          tell application "Safari"
            \(body)
          end tell
        end timeout
        """)?.executeAndReturnError(&error)
    }

    private static func header(_ guardScript:String)->String? {
        guard let file=Bundle.main.url(forResource:"Header",withExtension:"js"),
              let js=try? String(contentsOf:file,encoding:.utf8) else{return nil}
        let literal=js.replacingOccurrences(of:"\\",with:"\\\\").replacingOccurrences(of:"\"",with:"\\\"").replacingOccurrences(of:"\n",with:" ")
        guard let value=run(guardScript+"return do JavaScript \""+literal+"\" in scanTab")?.stringValue,
              value.utf8.count<=480*1024 else{return nil}
        return value
    }

    // Use a fresh browser session without Safari cookies or Apple Events.
    private static func isolatedHeader(_ target:URL) async -> [String:String]? {
        guard target.scheme=="https",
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
            guard let url=view.url,accepts(url.absoluteString,for:target) else{return nil}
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

    static func scan(_ raw:String) async -> [String:String] {
        guard !busy,let url=URL(string:raw),["http","https"].contains(url.scheme),
              let host=url.host,host != "127.0.0.1",host != "localhost",
              url.user==nil,url.password==nil,url.absoluteString.utf8.count<=4096,
              !url.absoluteString.contains(where:{$0=="\"" || $0=="\\" || $0.isNewline})
        else{return ["error":"invalid"]}
        busy=true
        defer{busy=false}
        if let result=await isolatedHeader(url){return result}
        guard let result=run("""
            set scanWindow to front window
            set scanID to id of scanWindow
            set editorIndex to index of current tab of scanWindow
            set scanTab to make new tab at end of tabs of scanWindow with properties {URL:"\(url.absoluteString)"}
            if (index of current tab of scanWindow) is not editorIndex then set current tab of scanWindow to tab editorIndex of scanWindow
            return {scanID, index of scanTab, count of tabs of scanWindow}
            """),let id=result.atIndex(1)?.int32Value,id>0,
              let index=result.atIndex(2)?.int32Value,index>0,
              let count=result.atIndex(3)?.int32Value,count>1 else{return ["error":"open"]}
        let check="""
            set scanWindow to window id \(id)
            if (count of tabs of scanWindow) is not \(count) then return missing value
            set scanTab to tab \(index) of scanWindow
            if (index of current tab of scanWindow) is \(index) then return missing value
            """
        // Safari may ignore a close while a navigation is committing. Only retry
        // while window, tab count, background index and exact URL still match.
        func closeVerified(_ same:String) async -> Bool {
            for _ in 0..<3 {
                _=run(same+"close scanTab")
                try? await Task.sleep(for:.milliseconds(220))
                if let remaining=run("return count of tabs of window id \(id)")?.int32Value,remaining==count-1{return true}
            }
            return false
        }
        var closeGuard:String?
        var last=""
        let deadline=ContinuousClock.now.advanced(by:.seconds(60))
        // This optional probe never changes Safari settings or returns page content.
        let probe = """
            try
                return do JavaScript "document.readyState === 'complete' && Array.from(document.querySelectorAll('header img, [role=banner] img, [class*=logo i] img, img[class*=logo i]')).filter(i => i.getBoundingClientRect().width && i.getBoundingClientRect().top < innerHeight).every(i => i.complete) ? 'ready' : 'loading'" in scanTab
            on error
                return "unavailable"
            end try
            """
        var canProbe=true
        var previousHeader=""
        var lastMarkup:Data?
        var stableSince=ContinuousClock.now
        while ContinuousClock.now<deadline {
            try? await Task.sleep(for:.milliseconds(550))
            guard let current=run(check+"\nreturn URL of scanTab")?.stringValue else{return ["error":"changed"]}
            if current.isEmpty || current=="about:blank"{continue}
            guard accepts(current,for:url) else{return ["error":"redirect"]}
            if last != current {last=current;previousHeader="";lastMarkup=nil;closeGuard=nil}
            // Recheck the window and URL within each Apple event sequence.
            guard !current.contains(where:{$0=="\"" || $0=="\\" || $0.isNewline}) else{return ["error":"url"]}
            let same=check+"\nif (URL of scanTab) is not \"\(current)\" then return missing value\n"
            closeGuard=same
            if canProbe {
                let readiness=run(same+probe)?.stringValue
                if readiness=="loading" {previousHeader="";continue}
                if readiness != "ready" {canProbe=false}
            }
            guard let html=run(same+"return source of scanTab")?.stringValue,
                  html.utf8.count>32 else{continue}
            // A short browser verification shell can be complete before the site arrives.
            // Wait for Safari to navigate normally without interacting with the challenge.
            if html.utf8.count<65536 && html.range(of:#"(?i)(?:/challenges/antibot/|/cdn-cgi/challenge-platform/|<title>\s*(?:checking your browser|just a moment))"#,options:.regularExpression) != nil {
                previousHeader=""
                lastMarkup=nil
                continue
            }
            // Some pages omit closing tags. Give incomplete responses more time.
            let ended=html.range(of:"</body",options:.caseInsensitive) != nil ||
                      html.range(of:"</html",options:.caseInsensitive) != nil
            // Live counters, ads and timers can change the rest of the document
            // continuously. Compare only the beginning of the rendered header.
            guard let data=try? SiteAssets.compactPage(Data(html.utf8.prefix(8*1024*1024))) else{continue}
            lastMarkup=data
            let page=String(decoding:data,as:UTF8.self)
            let header=page.range(of:"<header",options:.caseInsensitive)?.lowerBound ?? page.startIndex
            let sample=String(page[header...].prefix(32768))
            if previousHeader.isEmpty {
                stableSince = .now
                previousHeader=sample
                continue
            }
            let elapsed=stableSince.duration(to:.now)
            let ready=canProbe || (previousHeader==sample && elapsed >= .seconds(ended ? 3:6))
            previousHeader=sample
            if ready || elapsed >= .seconds(10){break}
        }
        if let same=closeGuard {
            let rendered=canProbe ? header(same):nil
            let closed=await closeVerified(same)
            if let data=lastMarkup{
                return ["markup":String(decoding:data,as:UTF8.self),"url":last,"closed":closed ? "yes":"no","rendered":rendered ?? "","probe":canProbe ? "yes":"no"]
            }
        }
        return ["error":"timeout"]
    }
}
