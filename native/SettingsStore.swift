import Foundation

// Local.json and cached backups are shared between the app and its Safari extension.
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
    static let quietPeriod:TimeInterval=24*60*60
    struct Snapshot:Codable {
        let revision:String
        let updated:Double
        let state:String
        func isStable(at time:TimeInterval)->Bool {time-updated >= SettingsStore.quietPeriod}
        func isBackedUp(in entries:[Snapshot])->Bool {
            entries.contains{$0.revision==revision || $0.state==state}
        }
        init(_ text:String,at time:TimeInterval) throws {
            revision=UUID().uuidString;updated=time;state=text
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
    private var history:URL {dir.appendingPathComponent("Backups.json")}
    private var enabled:URL {dir.appendingPathComponent("CloudEnabled")}
    func setCloudEnabled(_ on:Bool)throws {
        try locked {
            if on {try Data().write(to:enabled,options:.atomic)}
            else if FileManager.default.fileExists(atPath:enabled.path){try FileManager.default.removeItem(at:enabled)}
        }
    }
    private func backups(_ url:URL)throws->[Snapshot] {
        let fs=FileManager.default
        guard fs.fileExists(atPath:url.path) else{return []}
        let attrs=try fs.attributesOfItem(atPath:url.path)
        guard attrs[.type] as? FileAttributeType == .typeRegular,
              (attrs[.size] as? NSNumber)?.intValue ?? Int.max <= Self.maximum*6 else{throw CocoaError(.fileReadCorruptFile)}
        let entries=try JSONDecoder().decode([Snapshot].self,from:Data(contentsOf:url))
        guard entries.count<=3 else{throw CocoaError(.fileReadCorruptFile)}
        for entry in entries {try entry.validate()}
        return entries
    }
    private func latest(_ entries:[Snapshot])->[Snapshot] {
        var seen=Set<String>()
        return Array(entries.sorted {
            $0.updated == $1.updated ? $0.revision > $1.revision : $0.updated > $1.updated
        }.filter{seen.insert($0.revision).inserted}.prefix(3))
    }
    private func remember(_ snapshot:Snapshot)throws {
        let entries=try backups(history)
        if snapshot.isBackedUp(in:entries){return}
        try JSONEncoder().encode(latest(entries+[snapshot])).write(to:history,options:.atomic)
    }
    func reply(_ request:[String:String],now:TimeInterval=Date().timeIntervalSince1970)throws->[String:String]{
        try locked {
            if request["op"]=="backups" {
                let entries=try backups(history)
                return Dictionary(uniqueKeysWithValues:entries.map{($0.revision,String($0.updated))})
            }
            if request["op"]=="backup" {
                guard let entry=try backups(history).first(where:{$0.revision==request["id"]}) else{return ["error":"missing"]}
                return ["state":entry.state]
            }
            let current=try load(file)
            let revision=current?.revision ?? ""
            if request["op"]=="save" {
                guard request["revision"]==revision else{return ["error":"conflict","revision":revision]}
                guard let text=request["state"] else{throw CocoaError(.fileReadCorruptFile)}
                if text==current?.state{return ["revision":revision]}
                let next=try Snapshot(text,at:now)
                if let current,FileManager.default.fileExists(atPath:enabled.path) {
                    // The Mac may have slept through the deadline before this edit.
                    if current.isStable(at:now){try remember(current)}
                }else{try current?.write(dir.appendingPathComponent("Previous.json"))}
                try next.write(file)
                return ["revision":next.revision]
            }
            if request["revision"]==revision||current==nil{return ["revision":revision]}
            return ["revision":revision,"state":current!.state]
        }
    }
    // Coordinate with the iCloud Drive file provider. Never replace a file
    // whose contents haven't downloaded or whose format is invalid.
    func sync(drive:URL=Self.drive,now:TimeInterval=Date().timeIntervalSince1970)throws{
        let fs=FileManager.default
        guard fs.fileExists(atPath:drive.path) else{throw CocoaError(.fileNoSuchFile)}
        let folder=drive.appendingPathComponent("Home for Safari")
        try fs.createDirectory(at:folder,withIntermediateDirectories:true)
        let cloud=folder.appendingPathComponent("Settings.json")
        try coordinate(cloud) {url in
            let local=try load(file), remote=try load(url)
            if local?.revision==remote?.revision{return}
            if let remote,remote.updated > (local?.updated ?? 0) {
                try remote.write(file)
            }else if let local {
                try local.write(url)
            }
        }
        try coordinate(folder.appendingPathComponent("Backups.json")) {url in
            let local=try backups(history),remote=try backups(url)
            // Recheck the winning revision under the lock, even on an idle sync.
            var entries=local+remote
            if let current=try load(file),current.isStable(at:now),!current.isBackedUp(in:entries){entries.append(current)}
            let merged=latest(entries)
            let ids=merged.map{$0.revision}
            if ids != local.map({$0.revision}) {try JSONEncoder().encode(merged).write(to:history,options:.atomic)}
            if ids != remote.map({$0.revision}) {try JSONEncoder().encode(merged).write(to:url,options:.atomic)}
        }
    }
    private func coordinate(_ cloud:URL,_ work:(URL)throws->Void)throws {
        let fs=FileManager.default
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
                try locked {try work(url)}
            }catch{failure=error}
        }
        if let error{throw error}
        if let failure{throw failure}
    }
}
