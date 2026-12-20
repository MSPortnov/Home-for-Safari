import SwiftUI
import ServiceManagement

@MainActor final class Standalone:ObservableObject {
    static let base=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Home for Safari")
    @Published var online=false
    @Published var notice=""
    @Published var cloudStatus=""
    @Published var login=SMAppService.mainApp.status == .enabled
    @Published var cloud=UserDefaults.standard.bool(forKey:"cloudSync")
    @Published var enabled=UserDefaults.standard.object(forKey:"localMode") as? Bool ?? true
    let ru=Locale.preferredLanguages.first?.hasPrefix("ru")==true
    func tr(_ a:String,_ b:String)->String {ru ? a:b}
    private var service:LocalServer?
    private var syncing=false
    private var timer:Timer?
    init(){
        do{try SettingsStore().setup();try SettingsStore().setCloudEnabled(cloud)}catch{notice=error.localizedDescription}
        if enabled{start()}
        sync()
        timer=Timer.scheduledTimer(withTimeInterval:15,repeats:true){ [weak self] _ in
            Task { @MainActor in self?.sync() }
        }
    }
    func start(){
        guard service==nil else{return}
        do{
            let file=Self.base.appendingPathComponent("LocalAccess")
            if !FileManager.default.fileExists(atPath:file.path){
                let secret=UUID().uuidString+UUID().uuidString
                guard FileManager.default.createFile(atPath:file.path,contents:Data(secret.utf8),attributes:[.posixPermissions:0o600])
                else{throw CocoaError(.fileWriteUnknown)}
            }
            let key=try String(contentsOf:file,encoding:.utf8)
            guard key.count==72 else{throw CocoaError(.fileReadCorruptFile)}
            let server=LocalServer(root:Bundle.main.resourceURL!.appendingPathComponent("web"),media:Self.base.appendingPathComponent("Start"),key:key)
            service=server
            try server.start{[weak self,weak server] ok in
                Task { @MainActor in
                    guard let self,let server,self.service===server else{return}
                    self.online=ok
                    if !ok{self.notice=self.tr("Порт 49173 недоступен. Перезапустите приложение.","Port 49173 unavailable. Restart this app.")}
                    else{self.notice=""}
                }
            }
        }catch{service=nil;notice=error.localizedDescription}
    }
    func mode(_ on:Bool){
        enabled=on
        UserDefaults.standard.set(on,forKey:"localMode")
        if on{start()}else{service?.stop();service=nil;online=false;notice=""}
    }
    func setLogin(_ on:Bool){
        do{
            if on{try SMAppService.mainApp.register()}else{try SMAppService.mainApp.unregister()}
            notice=SMAppService.mainApp.status == .requiresApproval ? tr("Разрешите вход в Системных настройках → Объекты входа.","Allow the app in System Settings → Login Items."):""
        }catch{notice=error.localizedDescription}
        login=SMAppService.mainApp.status == .enabled
    }
    func setCloud(_ on:Bool){
        do{try SettingsStore().setCloudEnabled(on)}catch{notice=error.localizedDescription;return}
        cloud=on
        UserDefaults.standard.set(on,forKey:"cloudSync")
        cloudStatus=""
        sync()
    }
    func sync(){
        guard cloud,!syncing else{return}
        syncing=true
        Task {
            let success=await Task.detached(priority:.utility){ () -> Bool in
                do{try SettingsStore().sync();return true}catch{return false}
            }.value
            syncing=false
            if cloud{
                cloudStatus=success ? tr("iCloud Drive · Избранное, оформление и иконки без видео","iCloud Drive · Favorites, settings and icons without video"):tr("Ожидание iCloud Drive. Локальные данные сохранены.","Waiting for iCloud Drive. Local data is safe.")
            }
        }
    }
    func open(_ target:URL?=nil){
        guard let url=target ?? (online ? service?.paired:nil),
              let safari=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.apple.Safari") else{return}
        NSWorkspace.shared.open([url],withApplicationAt:safari,configuration:NSWorkspace.OpenConfiguration())
    }
}
