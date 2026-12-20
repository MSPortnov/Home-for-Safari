import Foundation
@main struct Test {
    static func main() throws {
        let info=try WallpaperBridge.reply(["op":"info"])
        let version=info["version"] as! String
        for (kind,key,path) in [("movie","size","aerial.mp4"),("poster","imageSize","aerial.jpg")] {
            let file=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Home for Safari/Start/"+path)
            let original=try Data(contentsOf:file,options:.mappedIfSafe)
            var pos=0
            while pos < info[key] as! Int {
                let piece=try WallpaperBridge.reply(["op":kind,"version":version,"offset":pos])
                let data=Data(base64Encoded:piece["chunk"] as! String)!
                precondition(data==original[pos..<pos+data.count])
                pos+=data.count
            }
            print(kind,pos)
        }
        for kind in ["../app.js","movie"] {
            let response=try WallpaperBridge.reply(["op":kind,"version":version,"offset":-1])
            precondition(response["chunk"]==nil)
        }
    }
}
