import Foundation

// Only Local.json is shared between the app and its Safari extension.
// iCloud is handled by the host app, never by the extension.
struct SettingsStore {
    static var directory:URL {
        let home=String(cString:getpwuid(getuid()).pointee.pw_dir)
        return URL(fileURLWithPath:home).appendingPathComponent("Library/Application Support/Home for Safari/Sync")
    }
    static var drive:URL {
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs")
    }
    let dir:URL
    init(_ dir:URL=Self.directory){self.dir=dir}
    var file:URL {dir.appendingPathComponent("Local.json")}
    static let maximum=8*1024*1024
    struct Snapshot:Codable {
        let revision:String
        let updated:Double
        let state:String
        init(_ text:String) throws {
            revision=UUID().uuidString;updated=Date().timeIntervalSince1970;state=text
            try validate()
        }
        func validate() throws {
            guard UUID(uuidString:revision) != nil,updated.isFinite,state.utf8.count<=SettingsStore.maximum,
                  let object=try JSONSerialization.jsonObject(with:Data(state.utf8)) as? [String:Any],
                  object["items"] is [[String:Any]], object["prefs"] is [String:Any]
            else {throw CocoaError(.fileReadCorruptFile)}
        }
        func write(_ url:URL) throws{
            try JSONEncoder().encode(self).write(to:url,options:.atomic)
        }
    }
    private func load(_ url:URL)throws->Snapshot?{
        guard FileManager.default.fileExists(atPath:url.path) else{return nil}
        let attrs=try FileManager.default.attributesOfItem(atPath:url.path)
        guard attrs[.type] as? FileAttributeType == .typeRegular,
              (attrs[.size] as? NSNumber)?.intValue ?? Int.max < Self.maximum*2 else{throw CocoaError(.fileReadCorruptFile)}
        let snapshot=try JSONDecoder().decode(Snapshot.self,from:Data(contentsOf:url))
        try snapshot.validate()
        return snapshot
    }
    func setup()throws{
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
    }
    // Serialize across the containing app and native extension processes.
    private func locked<T>(_ work:()throws->T)throws->T{
        let fd=open(dir.appendingPathComponent("write.lock").path,O_CREAT|O_RDWR,0o600)
        guard fd>=0 else{throw CocoaError(.fileWriteNoPermission)}
        defer{close(fd)}
        guard flock(fd,LOCK_EX)==0 else{throw CocoaError(.fileWriteUnknown)}
        defer{flock(fd,LOCK_UN)}
        return try work()
    }
    func reply(_ request:[String:String])throws->[String:String]{
        try locked {
            let current=try load(file)
            let revision=current?.revision ?? ""
            if request["op"]=="save" {
                guard request["revision"]==revision else{return ["error":"conflict","revision":revision]}
                guard let text=request["state"] else{throw CocoaError(.fileReadCorruptFile)}
                if text==current?.state{return ["revision":revision]}
                let next=try Snapshot(text)
                try current?.write(dir.appendingPathComponent("Previous.json"))
                try next.write(file)
                return ["revision":next.revision]
            }
            if request["revision"]==revision||current==nil{return ["revision":revision]}
            return ["revision":revision,"state":current!.state]
        }
    }
    // Coordinate with the iCloud Drive file provider. Never replace a file
    // whose contents haven't downloaded or whose format is invalid.
    func sync(drive:URL=Self.drive)throws{
        let fs=FileManager.default
        guard fs.fileExists(atPath:drive.path) else{throw CocoaError(.fileNoSuchFile)}
        let folder=drive.appendingPathComponent("Home for Safari")
        try fs.createDirectory(at:folder,withIntermediateDirectories:true)
        let cloud=folder.appendingPathComponent("Settings.json")
        if fs.isUbiquitousItem(at:cloud){
            let values=try cloud.resourceValues(forKeys:[.ubiquitousItemDownloadingStatusKey])
            if values.ubiquitousItemDownloadingStatus != .current {
                try fs.startDownloadingUbiquitousItem(at:cloud)
                throw CocoaError(.fileReadUnknown)
            }
        }
        var error:NSError?,failure:Error?
        NSFileCoordinator().coordinate(writingItemAt:cloud,options:[],error:&error){url in
            do{
                try locked {
                    let local=try load(file), remote=try load(url)
                    if local?.revision==remote?.revision{return}
                    if let remote,remote.updated > (local?.updated ?? 0) {
                        try local?.write(dir.appendingPathComponent("BeforeCloud.json"))
                        try remote.write(file)
                    }else if let local{
                        try remote?.write(dir.appendingPathComponent("PreviousCloud.json"))
                        try local.write(url)
                    }
                }
            }catch{failure=error}
        }
        if let error{throw error}
        if let failure{throw failure}
    }
}
