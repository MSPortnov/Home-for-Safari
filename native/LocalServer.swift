import Foundation
import Network

// A fixed loopback origin keeps Safari storage stable across application updates.
// Only bundled web assets and the two prepared Aerial files are served.
final class LocalServer: @unchecked Sendable {
    static let authority = "127.0.0.1:49173"
    static let baseURL = URL(string:"http://"+authority+"/")!
    static let home = baseURL.appendingPathComponent("index.html")
    private let queue = DispatchQueue(label:"HomeForSafari.loopback")
    let key:String
    let store:SettingsStore
    var paired:URL { URL(string:Self.home.absoluteString+"#key="+key)! }
    private let root:URL
    private let media:URL
    private var listener:NWListener?
    private var clients=0
    init(root:URL, media:URL,key:String,store:SettingsStore=SettingsStore()){self.key=key;self.root=root;self.media=media;self.store=store}

    func start(_ changed:@escaping (Bool)->Void) throws {
        let options=NWParameters.tcp
        options.requiredLocalEndpoint = .hostPort(host:"127.0.0.1",port:49173)
        let service=try NWListener(using:options)
        listener=service
        service.stateUpdateHandler={ state in
            switch state {
            case .ready: changed(true)
            case .failed(_),.cancelled: changed(false)
            default:break
            }
        }
        service.newConnectionHandler={ [weak self] connection in
            guard let self, self.clients<32 else {connection.cancel();return}
            self.clients+=1
            connection.stateUpdateHandler={ [weak self] state in
                if case .cancelled=state {self?.clients-=1}
            }
            connection.start(queue:self.queue)
            self.queue.asyncAfter(deadline:.now()+110){[weak connection] in connection?.cancel()}
            self.receive(connection,Data())
        }
        service.start(queue:queue)
    }
    // Only the fresh tab has this one-time fragment. Never close a tab
    // by index alone, or inspect a different Safari window.
    @MainActor private static func closeOlderHomes(_ token:String)->Bool {
        guard UUID(uuidString:token) != nil else{return false}
        let script="""
        with timeout of 2 seconds
          tell application "Safari"
            if not running or (count of windows) is 0 then return false
            set w to front window
            set expected to "\(home.absoluteString)#new-\(token)"
            set oldAddress to "\(home.absoluteString)"
            if (URL of current tab of w) is not expected then return false
            set matches to (every tab of w whose URL is oldAddress)
            repeat with i from (count of matches) to 1 by -1
                if (URL of current tab of w) is not expected then return false
                set previousTab to item i of matches
                if (URL of previousTab) is oldAddress then close previousTab
            end repeat
            return true
          end tell
        end timeout
        """
        var error:NSDictionary?
        return NSAppleScript(source:script)?.executeAndReturnError(&error).booleanValue ?? false
    }
    func stop(){listener?.cancel();listener=nil}
    private func receive(_ c:NWConnection,_ existing:Data){
        c.receive(minimumIncompleteLength:1,maximumLength:16384){[weak self] chunk,_,done,error in
            guard let self,let chunk,!chunk.isEmpty,error==nil else{c.cancel();return}
            var data=existing;data.append(chunk)
            guard data.count<=SettingsStore.maximum*2+32768 else{self.fail(c,413);return}
            guard let split=data.range(of:Data("\r\n\r\n".utf8)) else{
                if done || data.count>16384{c.cancel()}else{self.receive(c,data)}
                return
            }
            let lines=String(decoding:data[..<split.lowerBound],as:UTF8.self).components(separatedBy:"\r\n")
            let request=lines[0].split(separator:" ")
            guard request.count==3 else{self.fail(c,400);return}
            var headers=[String:String]()
            for line in lines.dropFirst(){
                guard let colon=line.firstIndex(of:":") else{self.fail(c,400);return}
                let name=line[..<colon].lowercased()
                guard headers[name]==nil else{self.fail(c,400);return}
                headers[name]=line[line.index(after:colon)...].trimmingCharacters(in:.whitespaces)
            }
            let origin="http://"+Self.authority
            guard headers["host"]==Self.authority,headers["transfer-encoding"]==nil,
                  headers["origin"]==nil || headers["origin"]==origin else{self.fail(c,403);return}
            let method=request[0],path=String(request[1].prefix(while:{$0 != "?"}))
            if method=="POST" {
                guard headers["origin"]==origin,headers["x-home-request"]==self.key,
                      let count=Int(headers["content-length"] ?? ""), (1...(path=="/state" ? SettingsStore.maximum*2:16384)).contains(count)
                else{self.fail(c,403);return}
                let body=data[split.upperBound...]
                if body.count<count && !done {self.receive(c,data);return}
                guard body.count==count,let message=try? JSONSerialization.jsonObject(with:body) as? [String:String] else{self.fail(c,400);return}
                if path=="/state",let op=message["op"],["load","save","backups","backup"].contains(op) {
                    do{
                        let result=try self.store.reply(message)
                        self.send(c,try JSONSerialization.data(withJSONObject:result),"application/json")
                    }catch{self.fail(c,500)}
                    return
                }
                if path=="/close-older",let token=message["token"] {
                    Task {
                        let closed=await Self.closeOlderHomes(token)
                        self.send(c,Data((closed ? #"{"closed":true}"# : #"{"closed":false}"#).utf8),"application/json")
                    }
                    return
                }
                if path=="/open" {
                    Task {
                        let opened=await AppLink.open(message["destination"])
                        self.send(c,Data((opened ? #"{"opened":true}"# : #"{"opened":false}"#).utf8),"application/json")
                    }
                    return
                }
                if path=="/scan",let target=message["url"] {
                    Task {
                        let result=await IconScan.scan(target)
                        self.send(c,(try? JSONSerialization.data(withJSONObject:result)) ?? Data(),"application/json")
                    }
                    return
                }
                guard path=="/asset",let op=message["op"],["sitePage","siteStyle","siteImage","styleLinks"].contains(op),
                      let url=URL(string:message["origin"] ?? ""),url.host != "127.0.0.1",url.host != "localhost"
                else{self.fail(c,404);return}
                Task {
                    do {
                        let value=try await SiteAssets.fetch(message)
                        self.send(c,try JSONSerialization.data(withJSONObject:value),"application/json")
                    }catch{self.fail(c,404)}
                }
                return
            }
            guard method=="GET" || method=="HEAD" else{self.fail(c,405);return}
            // Safari can keep a placeholder icon for the bare homepage URL.
            if path=="/" {
                let response="HTTP/1.1 302 Found\r\nLocation: /index.html\r\nCache-Control: no-store\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                c.send(content:Data(response.utf8),completion:.contentProcessed{_ in c.cancel()})
                return
            }
            let types=["/index.html":"text/html; charset=utf-8","/style.css":"text/css","/icon.png":"image/png",
                       "/home-32.png":"image/png","/favicon.ico":"image/x-icon","/apple-touch-icon.png":"image/png",
                       "/apple-touch-icon-precomposed.png":"image/png",
                       "/tabs.js":"text/javascript","/app.js":"text/javascript","/logos.js":"text/javascript","/defaults.js":"text/javascript",
                       "/desktop.js":"text/javascript","/aerial.jpg":"image/jpeg","/aerial.mp4":"video/mp4"]
            guard let type=types[path] else{self.fail(c,404);return}
            let name:String
            switch path {
            case "/apple-touch-icon-precomposed.png": name="apple-touch-icon.png"
            default: name=String(path.dropFirst())
            }
            let file=(path.hasPrefix("/aerial.") ? self.media:self.root).appendingPathComponent(name)
            do{
                if name=="desktop.js" {
                    let available=FileManager.default.fileExists(atPath:self.media.appendingPathComponent("aerial.mp4").path)
                    self.send(c,Data("window.hasAerial=\(available);window.standalone=true".utf8),type,head:method=="HEAD")
                }else{
                    let data=try Data(contentsOf:file,options:.mappedIfSafe)
                    self.send(c,data,type,head:method=="HEAD",range:headers["range"])
                }
            }catch{self.fail(c,404)}
        }
    }
    private func fail(_ c:NWConnection,_ code:Int){
        send(c,Data(),"text/plain",status:code)
    }
    private func send(_ c:NWConnection,_ bytes:Data,_ type:String,head:Bool=false,range:String?=nil,status:Int=200){
        var code=status,part="",start=0,end=bytes.count
        if let range,range.hasPrefix("bytes="){
            let bounds=range.dropFirst(6).split(separator:"-",omittingEmptySubsequences:false)
            if bounds.count==2,let first=Int(bounds[0]),first>=0,first<end,
               let last=bounds[1].isEmpty ? end-1:Int(bounds[1]),last>=first {
                start=first;end=min(last,end-1)+1;code=206
            }else if bounds.count==2,bounds[0].isEmpty,let n=Int(bounds[1]),n>0,end>0{
                start=max(0,end-n);code=206
            }else{code=416;end=0}
            part=code==206 ? "Content-Range: bytes \(start)-\(end-1)/\(bytes.count)\r\n":"Content-Range: bytes */\(bytes.count)\r\n"
        }
        let policy="default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
        let cache=(type=="image/png" || type=="image/x-icon") ? "public, max-age=86400" : "no-store"
        let header="HTTP/1.1 \(code) \(code==200 ? "OK":code==206 ? "Partial Content":"Error")\r\nContent-Type: \(type)\r\nContent-Length: \(end-start)\r\n\(part)Accept-Ranges: bytes\r\nCache-Control: \(cache)\r\nReferrer-Policy: no-referrer\r\nCross-Origin-Resource-Policy: same-origin\r\nContent-Security-Policy: \(policy)\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
        c.send(content:Data(header.utf8),completion:.contentProcessed{ error in
            guard error==nil,!head,start<end else{c.cancel();return}
            c.send(content:bytes[start..<end],completion:.contentProcessed{_ in c.cancel()})
        })
    }
}
