import AppKit
import AVFoundation

enum Aerial {
    static let base = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/com.apple.wallpaper")
    static let folders = [base.appendingPathComponent("aerials/videos"), URL(fileURLWithPath:"/Library/Application Support/com.apple.idleassetsd/Customer/4KSDR240FPS")]
    static func files() -> [URL] {
        folders.flatMap { (try? FileManager.default.contentsOfDirectory(at:$0,includingPropertiesForKeys:nil)) ?? [] }.filter { $0.pathExtension.lowercased()=="mov" }
    }
    static func current() -> URL? {
        guard let data = try? Data(contentsOf:base.appendingPathComponent("Store/Index.plist")),
              let dict = try? PropertyListSerialization.propertyList(from:data,format:nil) as? NSDictionary else {return nil}
        for key in ["AllSpacesAndDisplays","SystemDefault"] {
            for mode in ["Linked","Desktop"] {
                if let choices = dict.value(forKeyPath:"\(key).\(mode).Content.Choices") as? [[String:Any]],
                   let config = choices.first?["Configuration"] as? Data,
                   let item = try? PropertyListSerialization.propertyList(from:config,format:nil) as? [String:Any],
                   let id = item["assetID"] as? String,
                   let url = files().first(where:{$0.deletingPathExtension().lastPathComponent==id}) { return url }
            }
        }
        return nil
    }
    static func prepare(_ file:URL, in dir:URL) async throws {
        let asset = AVURLAsset(url:file)
        let generator = AVAssetImageGenerator(asset:asset)
        generator.maximumSize = CGSize(width:2560,height:1440)
        let (image,_) = try await generator.image(at:.zero)
        // High-frame-rate Aerials otherwise produce very large extension transfers.
        let compatible = await AVAssetExportSession.compatibility(ofExportPreset:AVAssetExportPresetHEVC1920x1080,with:asset,outputFileType:.mp4)
        let preset = compatible
            ? AVAssetExportPresetHEVC1920x1080 : AVAssetExportPreset1920x1080
        guard let track = try await asset.loadTracks(withMediaType:.video).first,
              let jpg = NSBitmapImageRep(cgImage:image).representation(using:.jpeg,properties:[.compressionFactor:0.9]),
              let session = AVAssetExportSession(asset:asset,presetName:preset) else {throw CocoaError(.fileReadCorruptFile)}
        let temp = dir.appendingPathComponent(UUID().uuidString+".mp4")
        defer {try? FileManager.default.removeItem(at:temp)}
        let duration = try await asset.load(.duration)
        session.timeRange = CMTimeRange(start:.zero,duration:min(duration,CMTime(seconds:31,preferredTimescale:600)))
        let composition=AVMutableVideoComposition()
        composition.renderSize=try await track.load(.naturalSize)
        composition.frameDuration=CMTime(value:1,timescale:30)
        let instruction=AVMutableVideoCompositionInstruction()
        instruction.timeRange=session.timeRange
        instruction.layerInstructions=[AVMutableVideoCompositionLayerInstruction(assetTrack:track)]
        composition.instructions=[instruction]
        session.videoComposition=composition
        session.shouldOptimizeForNetworkUse=true
        try await session.export(to:temp,as:.mp4)
        let target = dir.appendingPathComponent("aerial.mp4")
        if FileManager.default.fileExists(atPath:target.path) {
            _ = try FileManager.default.replaceItemAt(target,withItemAt:temp)
        } else {try FileManager.default.moveItem(at:temp,to:target)}
        try jpg.write(to:dir.appendingPathComponent("aerial.jpg"),options:.atomic)
        try "window.hasAerial=true".write(to:dir.appendingPathComponent("desktop.js"),atomically:true,encoding:.utf8)
    }
}

extension Aerial {
    struct Choice: Identifiable {
        let url: URL
        let name: String
        let thumbnail: URL
        var id: String {url.path}
    }

    static func choices(language: String) -> [Choice] {
        let local = base.appendingPathComponent("aerials")
        let legacy = folders[1].deletingLastPathComponent()
        var names = [String:String]()
        for dir in [local.appendingPathComponent("manifest"), legacy] {
            guard let raw = try? Data(contentsOf:dir.appendingPathComponent("entries.json")),
                  let root = try? JSONSerialization.jsonObject(with:raw) as? [String:Any],
                  let assets = root["assets"] as? [[String:Any]] else {continue}
            let resources = dir.appendingPathComponent("TVIdleScreenStrings.bundle/Contents/Resources")
            var strings = [String:String]()
            for file in ["Localizable.nocache.loctable","Localizable.loctable","\(language).lproj/Localizable.strings"] {
                guard let bytes = try? Data(contentsOf:resources.appendingPathComponent(file)),
                      let dict = try? PropertyListSerialization.propertyList(from:bytes,format:nil) as? [String:Any] else {continue}
                strings = (dict[language] as? [String:String]) ?? (dict as? [String:String]) ?? [:]
                if !strings.isEmpty {break}
            }
            for asset in assets {
                guard let id = asset["id"] as? String else {continue}
                let name = strings[asset["localizedNameKey"] as? String ?? ""] ?? asset["accessibilityLabel"] as? String
                if let name, !name.isEmpty, names[id] == nil { names[id] = name }
            }
        }
        let paths = files().sorted {$0.path < $1.path}
        var seen = Set<String>()
        return paths.compactMap { url -> Choice? in
            let id = url.deletingPathExtension().lastPathComponent
            guard let size = try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize, size > 0,
                  seen.insert(id).inserted else {return nil}
            let fallback = (language == "ru" ? "Пейзаж " : "Aerial ") + String(seen.count)
            return Choice(url:url,name:names[id] ?? fallback,thumbnail:local.appendingPathComponent("thumbnails/"+id+".png"))
        }.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }
}
