import AppKit

// Open only the containing application, without navigating the Safari tab.
@MainActor enum AppLink {
    static func open(_ destination:String?) async -> Bool {
        guard let destination, ["settings","wallpapers"].contains(destination),
              let url=URL(string:"homeforsafari://"+destination) else{return false}
        var app=Bundle.main.bundleURL
        if app.pathExtension=="appex" {
            app=app.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        }
        guard app.pathExtension=="app" else{return false}
        do {
            _=try await NSWorkspace.shared.open([url],withApplicationAt:app,configuration:.init())
            return true
        } catch {return false}
    }
}
