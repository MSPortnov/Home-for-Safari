import Foundation

// The extension asks only for a public home page or an image on that site.
// Never reuse the browser's authenticated session or forward redirects to a third party.
final class SiteAssets: NSObject, URLSessionTaskDelegate {
    private let origin: URL
    private let asset: Bool
    private init(origin: URL, asset:Bool) { self.origin = origin; self.asset = asset }

    // Permit a site's named static hosts, including the same brand on a
    // different TLD. A page redirect cannot use the asset exception.
    static func staticHost(_ host:String, for domain:String) -> Bool {
        let parts = host.split(separator:".")
        let labels = domain.split(separator:".")
        guard parts.count >= 3,labels.count >= 2,
              let prefix=parts.first,["www","static","cdn","assets","img","images","media"].contains(String(prefix)),
              let tld=parts.last,tld.allSatisfy({$0.isLetter}),!["local","internal","localhost","lan","home"].contains(String(tld))
        else{return false}
        let brand=labels[labels.count-2]
        return host.hasSuffix("."+domain) ||
            (brand.count>=4 && parts.count==3 && parts[1]==brand && brand.contains(where:{$0.isLetter}))
    }

    private func accepts(_ url: URL) -> Bool {
        guard url.user == nil, url.password == nil, url.fragment == nil,
              let domain = origin.host?.lowercased(), let host = url.host?.lowercased(),
              url.scheme == origin.scheme || (origin.scheme == "http" && url.scheme == "https")
        else { return false }
        if asset, url.scheme=="https", url.port==nil,origin.port==nil,
           Self.staticHost(host,for:domain.hasPrefix("www.") ? String(domain.dropFirst(4)):domain){return true}
        let alternate = domain.hasPrefix("www.") ? String(domain.dropFirst(4)) : "www." + domain
        return (domain == host || host == alternate) && url.port == origin.port
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        guard let next = request.url, accepts(next) else { completionHandler(nil); return }
        completionHandler(URLRequest(url: next))
    }

    // Safari receives a bounded reply even if the header follows a large CSS/JS bundle.
    static func compactPage(_ data:Data) throws -> Data {
        let replyLimit=480*1024
        guard data.count>replyLimit else {return data}
        let html=String(decoding:data,as:UTF8.self)
        let blocks=try NSRegularExpression(pattern:#"(?is)<(script|style)\b[^>]*>.*?</\1\s*>"#)
        let source=html as NSString
        var position=0
        var output=""
        for block in blocks.matches(in:html,range:NSRange(location:0,length:source.length)){
            let range=block.range
            output += source.substring(with:NSRange(location:position,length:range.location-position))
            let section=source.substring(with:range)
            if source.substring(with:block.range(at:1)).lowercased()=="style"{
                if range.length<32768 {output+=section}
                else {
                    let relevant=section.split(separator:"}").filter{
                        let selector=$0.prefix(while:{$0 != "{"}).lowercased()
                        return selector.contains("logo") || selector.contains("wordmark")
                    }
                    output+="<style>"+relevant.prefix(80).joined(separator:"}")+"}</style>"
                }
            }else if section.prefix(256).lowercased().contains("application/ld+json") && range.length<65536{
                output+=section
            }
            position=NSMaxRange(range)
        }
        output+=source.substring(from:position)
        return Data(output.utf8.prefix(replyLimit))
    }

    static func fetch(_ request: [String:Any]) async throws -> [String:Any] {
        guard let base = request["origin"] as? String, let origin = URL(string:base),
              ["https","http"].contains(origin.scheme), origin.host != nil,
              origin.path.isEmpty || origin.path == "/", origin.query == nil,
              let raw = request["url"] as? String, raw.utf8.count <= 4096,
              let url = URL(string:raw) else {throw URLError(.badURL)}
        let page = request["op"] as? String == "sitePage"
        let style = request["op"] as? String == "siteStyle"
        let links = request["op"] as? String == "styleLinks"
        let scope=SiteAssets(origin:origin,asset:!page && !links)
        if links {
            guard url.host==origin.host,url.scheme==origin.scheme,["js","mjs"].contains(url.pathExtension.lowercased()) else{throw URLError(.badURL)}
        }
        guard scope.accepts(origin), scope.accepts(url),
              !page || (url.path == "/" && url.query == nil) else {throw URLError(.badURL)}
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 25
        let session = URLSession(configuration:config, delegate:scope, delegateQueue:nil)
        defer { session.invalidateAndCancel() }
        var req = URLRequest(url:url)
        req.setValue(links ? "text/javascript,application/javascript" : page ? "text/html,application/xhtml+xml" : (style ? "text/css" : "image/*"), forHTTPHeaderField:"Accept")
        let (bytes,response) = try await session.bytes(for:req)
        // Some public error pages include the normal site header. Inspect only
        // the HTML already returned, without credentials or follow-up authentication.
        guard let http = response as? HTTPURLResponse,
              (200...299).contains(http.statusCode) || (page && [401,403].contains(http.statusCode)),
              let finalURL = http.url, scope.accepts(finalURL) else {throw URLError(.badServerResponse)}
        let type = http.mimeType?.lowercased() ?? ""
        let limit = page ? 2*1024*1024 : 480*1024
        if links {
            guard ["text/javascript","application/javascript","application/x-javascript"].contains(type) else{throw URLError(.cannotDecodeContentData)}
        } else if page {
            guard ["text/html","application/xhtml+xml"].contains(type) else {throw URLError(.cannotDecodeContentData)}
        } else if style {
            guard type=="text/css" else {throw URLError(.cannotDecodeContentData)}
        } else {
            guard (type.hasPrefix("image/") || type == "application/octet-stream"),
                  http.expectedContentLength <= limit else {throw URLError(.cannotDecodeContentData)}
        }
        var data = Data()
        for try await byte in bytes {
            if data.count == limit {
                if page || style || links { break }
                throw URLError(.dataLengthExceedsMaximum)
            }
            data.append(byte)
        }
        guard !data.isEmpty else {throw URLError(.zeroByteResource)}
        if links {
            // Return literal CSS paths only. Never execute site code or expose its source.
            let text=String(decoding:data,as:UTF8.self)
            let regex=try NSRegularExpression(pattern:#"(?i)["']((?:/|[.]{1,2}/)?[a-z0-9_./-]{1,512}[.]css)(?=[?"'])"#)
            let paths=regex.matches(in:text,range:NSRange(text.startIndex...,in:text)).prefix(12).map{(text as NSString).substring(with:$0.range(at:1))}
            return ["paths":paths]
        }
        if page {data=try compactPage(data)}
        return ["bytes":data.base64EncodedString(),"type":type,"url":finalURL.absoluteString]
    }
}
