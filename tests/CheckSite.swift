import Foundation
@main struct CheckSite {
    static func main() async throws {
        precondition(SiteAssets.staticHost("static.example.cc",for:"example.org"))
        precondition(!SiteAssets.staticHost("static.different.cc",for:"example.org"))
        precondition(!SiteAssets.staticHost("static.example.local",for:"example.org"))
        let bundle=String(repeating:"x",count:420000)
        let reduced=try SiteAssets.compactPage(Data("<style>.a{color:\(bundle)}</style><script>\(bundle)</script><header>brand</header>".utf8))
        precondition(reduced.count<=480*1024 && String(decoding:reduced,as:UTF8.self).contains("<header>brand</header>"))
        let origin=CommandLine.arguments[1]
        for (op,path) in [("sitePage","/"),("siteImage","/logo.svg")] {
            let item=try await SiteAssets.fetch(["op":op,"origin":origin,"url":origin+path])
            let bytes=Data(base64Encoded:item["bytes"] as! String)!
            precondition(!bytes.isEmpty)
            print(op,bytes.count)
        }
        for path in ["https://unrelated.invalid/x",origin+"/redirect",origin+"/oversized"] {
            do {
                _=try await SiteAssets.fetch(["op":"siteImage","origin":origin,"url":path])
                fatalError("unexpected data")
            }catch{}
        }
        print("Native asset tests passed")
    }
}
