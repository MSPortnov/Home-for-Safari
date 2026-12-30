import Foundation
import SafariServices

// Only fixed filenames and bounded byte offsets cross the extension boundary.
enum WallpaperBridge {
    static func reply(_ request: [String:Any]) throws -> [String:Any] {
        guard let user = getpwuid(getuid()),let home = user.pointee.pw_dir else {return ["error":"home"]}
        let dir = URL(fileURLWithPath:String(cString:home)).appendingPathComponent("Library/Application Support/Home for Safari/Start")
        let movie = dir.appendingPathComponent("aerial.mp4")
        let poster = dir.appendingPathComponent("aerial.jpg")
        func metadata(_ url:URL) throws -> (Int,String) {
            let attrs=try FileManager.default.attributesOfItem(atPath:url.path)
            guard attrs[.type] as? FileAttributeType == .typeRegular,
                  let size=attrs[.size] as? NSNumber, size.intValue>0,
                  let modified=attrs[.modificationDate] as? Date else {throw CocoaError(.fileReadCorruptFile)}
            return (size.intValue,"\(size)-\(modified.timeIntervalSince1970)")
        }
        let (size,revision)=try metadata(movie)
        let (imageSize,imageRevision)=try metadata(poster)
        let version=revision+"-"+imageRevision
        if request["op"] as? String == "info" {
            return ["version":version,"size":size,"imageSize":imageSize]
        }
        guard request["version"] as? String == version,
              let kind=request["op"] as? String, ["poster","movie"].contains(kind),
              let offset=request["offset"] as? Int,offset>=0,offset<(kind=="poster" ? imageSize:size)
        else {return ["error":"stale"]}
        let file=try FileHandle(forReadingFrom:kind=="poster" ? poster:movie)
        defer {try? file.close()}
        try file.seek(toOffset:UInt64(offset))
        guard let bytes=try file.read(upToCount:512*1024),!bytes.isEmpty else {throw CocoaError(.fileReadCorruptFile)}
        return ["chunk":bytes.base64EncodedString()]
    }
}

@objc(Handler)
final class Handler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context:NSExtensionContext) {
        let item=context.inputItems.first as? NSExtensionItem
        let request=item?.userInfo?[SFExtensionMessageKey] as? [String:Any] ?? [:]
        let reply=NSExtensionItem()
        if request["op"] as? String=="openApp" {
            let destination=request["destination"] as? String
            Task { @MainActor in
                let opened=await AppLink.open(destination)
                reply.userInfo=[SFExtensionMessageKey:["opened":opened]]
                context.completeRequest(returningItems:[reply])
            }
            return
        }
        if let message=request as? [String:String],let op=message["op"],["load","save","backups","backup"].contains(op) {
            let response=(try? SettingsStore().reply(message)) ?? ["error":"storage"]
            reply.userInfo=[SFExtensionMessageKey:response]
            context.completeRequest(returningItems:[reply])
            return
        }
        if request["op"] as? String == "renderHeader",let raw=request["url"] as? String,let target=URL(string:raw) {
            Task { @MainActor in
                let result=await RenderedHeader.scan(target) ?? ["error":"header"]
                reply.userInfo=[SFExtensionMessageKey:result]
                context.completeRequest(returningItems:[reply])
            }
            return
        }
        if let op = request["op"] as? String, ["sitePage","siteImage","siteStyle","styleLinks"].contains(op) {
            Task {
                let value = (try? await SiteAssets.fetch(request)) ?? ["error":"asset"]
                reply.userInfo = [SFExtensionMessageKey:value]
                context.completeRequest(returningItems:[reply])
            }
            return
        }
        let response:[String:Any]
        do {response=try WallpaperBridge.reply(request)}
        catch {
            let code=(error as NSError).code
            response=["error":code==NSFileReadNoSuchFileError ? "missing":"unavailable"]
        }
        reply.userInfo=[SFExtensionMessageKey:response]
        context.completeRequest(returningItems:[reply])
    }
}
