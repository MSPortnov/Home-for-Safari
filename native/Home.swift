import Combine
// Command Line Tools may lack the SwiftUI State macro plugin. Use the property wrapper.
typealias ViewState<T> = SwiftUI.State<T>
import SwiftUI
import SafariServices
import Carbon

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool { false }
}

@main struct Home: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    private let app=Standalone()
    private let loginLaunch = NSAppleEventManager.shared().currentAppleEvent?
        .paramDescriptor(forKeyword:AEKeyword(keyAEPropData))?.enumCodeValue == OSType(keyAELaunchedAsLogInItem)

    var body: some Scene {
        WindowGroup("Home for Safari", id:"home") {
            Setup(app:app).handlesExternalEvents(preferring:["*"],allowing:["*"])
        }
            .windowResizability(.contentSize)
            .defaultLaunchBehavior(loginLaunch ? .suppressed : .presented)
            .commands { CommandGroup(replacing:.newItem) {} }
    }
}

struct Setup: View {
    @ObservedObject var app:Standalone
    private let dir = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Home for Safari/Start")
    private var page: URL { dir.appendingPathComponent("index.html") }
    private var clip: URL { dir.appendingPathComponent("aerial.mp4") }
    private let ru = Locale.preferredLanguages.first?.hasPrefix("ru") == true
    private func tr(_ a:String,_ b:String)->String {ru ? a:b}
    @Environment(\.dismiss) private var dismiss
    @ViewState private var directPicker=false
    @ViewState private var gallery=false
    @ViewState private var pickerError=""
    @ViewState private var choices=[Aerial.Choice]()
    @ViewState private var query=""
    @AppStorage("source") private var source=""
    @ViewState private var busy=false
    @ViewState private var ready=false
    @ViewState private var status=""
    @ViewState private var hasClip=false
    @AppStorage("match") private var match=false
    @ViewState private var attempted=""
    private let timer=Timer.publish(every:30,on:.main,in:.common).autoconnect()

    var body: some View {
        VStack(spacing:0) {
            if directPicker {
                picker.onExitCommand {dismiss()}
            } else {
                settings
            }
        }
        .navigationTitle(directPicker ? tr("Обои Mac","Mac wallpapers") : "Home for Safari")
        .onAppear { install(); refreshChoices() }
        .onOpenURL { url in
            guard url.scheme=="homeforsafari",["settings","wallpapers"].contains(url.host ?? "") else{return}
            gallery=false
            directPicker=url.host=="wallpapers"
            if directPicker {resetPicker()}
            NSApp.activate()
        }
        .sheet(isPresented:$gallery){picker}
        .onReceive(timer){_ in sync()}
    }
    private var settings: some View {
        VStack(alignment:.leading,spacing:18) {
            HStack(spacing:16) {
                Image(nsImage:NSApp.applicationIconImage).resizable().frame(width:74,height:74)
                VStack(alignment:.leading,spacing:5){
                    Text("Home for Safari").font(.largeTitle.bold())
                    Text(tr("Ваше избранное и обои Mac","Your favorites and Mac wallpapers")).foregroundStyle(.secondary)
                }
            }
            instructions
            options
            HStack {
                if busy {ProgressView().controlSize(.small)}
                Text(status).foregroundStyle(.secondary).lineLimit(3)
            }.frame(height:40)
            Divider()
            footer
        }.padding(26).frame(width:540)
    }
    private func refreshChoices(){
        choices=Aerial.choices(language:ru ? "ru":"en")
    }
    private func resetPicker(){
        query=""
        pickerError=""
        refreshChoices()
    }
    private var picker: some View {
        VStack(alignment:.leading,spacing:14) {
            HStack {
                Text(tr("Обои Mac","Mac wallpapers")).font(.title.bold())
                Spacer()
                Button(tr("Обновить","Refresh")){refreshChoices()}
                if !directPicker {
                    Button(tr("Закрыть","Close")){gallery=false}.keyboardShortcut(.cancelAction)
                }
            }
            if choices.isEmpty {
                Text(tr("В настройках macOS откройте «Обои» и загрузите пейзаж, город или подводную съёмку. Затем нажмите «Обновить».","Download an aerial in macOS System Settings → Wallpaper, then click Refresh."))
            } else {
                TextField(tr("Поиск по названию","Search by name"),text:$query).textFieldStyle(.roundedBorder)
                ScrollView {
                    LazyVGrid(columns:[GridItem(.fixed(212)),GridItem(.fixed(212))],spacing:18) {
                        ForEach(choices.filter{query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)}){ item in
                            Button {
                                gallery=false
                                match=false
                                if !hasClip || item.id != source {
                                    prepare(item.url,closePicker:directPicker)
                                } else if directPicker {
                                    dismiss()
                                }
                            } label:{
                                AerialCard(choice:item,selected:hasClip && item.id==source)
                            }.buttonStyle(.plain).disabled(busy || !ready)
                        }
                    }
                }.frame(height:300)
            }
            if directPicker {
                if busy {ProgressView(tr("Подготовка видео…","Preparing video…")).controlSize(.small)}
                else if !pickerError.isEmpty || !ready {
                    Text(ready ? pickerError : status).foregroundStyle(.red)
                }
            }
            Button(tr("Загрузить другие обои в macOS…","Get more wallpapers in macOS…")){
                NSWorkspace.shared.open(URL(string:"x-apple.systempreferences:com.apple.Wallpaper-Settings.extension")!)
            }
        }.padding(24).frame(width:514)
    }
    private func install(){
        do{
            try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
            for name in ["index.html","icon.png","home-32.png","favicon.ico","apple-touch-icon.png","style.css","tabs.js","app.js","defaults.js","logos.js","desktop.js"] {
                let dest=dir.appendingPathComponent(name)
                if name=="desktop.js" && FileManager.default.fileExists(atPath:dest.path){continue}
                let src=Bundle.main.resourceURL!.appendingPathComponent("web/"+name)
                try Data(contentsOf:src).write(to:dest,options:.atomic)
            }
            ready=true
            hasClip=FileManager.default.fileExists(atPath:clip.path)
            status=tr("Страница готова. Настройки доступны внизу вкладки.","Page ready. Settings are at the bottom of the tab.")
            sync()
        }catch{status=error.localizedDescription}
    }
    private func sync(){
        guard match,ready,!busy else{return}
        guard let url=Aerial.current() else{status=tr("Текущий Aerial не найден. Выберите обои из галереи.","No current aerial found. Choose from the gallery.");return}
        if hasClip && url.path==source{return}
        if attempted != url.path {attempted=url.path;prepare(url)}
    }
    private func prepare(_ url:URL,closePicker:Bool=false){
        pickerError=""
        busy=true
        status=tr("Подготовка видео…","Preparing video…")
        Task {
            defer {busy=false}
            do{
                try await Aerial.prepare(url,in:dir)
                source=url.path
                refreshChoices()
                hasClip=true
                status=tr("Готово. Обновите страницу в Safari.","Done. Reload the page in Safari.")
                if closePicker && directPicker {dismiss()}
            }catch{
                status=error.localizedDescription
                if closePicker {pickerError=status}
            }
        }
    }
    private var instructions: some View {
        GroupBox {
            VStack(alignment:.leading,spacing:9) {
                Text(tr("Автоматическое переключение","Automatic switching")).font(.headline)
                Text(tr("Без расширения Safari открывает локальную страницу. Для первой настройки отключите расширение, откройте страницу и назначьте её домашней для новых окон и вкладок. Затем можно включить расширение.","Safari uses the local homepage when the extension is off. For initial setup, disable the extension, open the page and set it as the homepage for new windows and tabs. Then you can enable the extension."))
                HStack {
                    Button(tr("Открыть в Safari","Open in Safari")){app.open()}.buttonStyle(.borderedProminent)
                    Button(tr("Скопировать адрес","Copy address")){
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(LocalServer.home.absoluteString,forType:.string)
                    }
                }.disabled(!app.online)
                Toggle(tr("Запускать при входе в macOS","Open at login"),isOn:Binding(get:{app.login},set:app.setLogin))
                Toggle(tr("Синхронизация через iCloud Drive","Sync via iCloud Drive"),isOn:Binding(get:{app.cloud},set:app.setCloud))
                if !app.cloudStatus.isEmpty{Text(app.cloudStatus).font(.caption).foregroundStyle(.secondary)}
                if !app.notice.isEmpty{Text(app.notice).font(.caption).foregroundStyle(.orange)}
            }.frame(maxWidth:.infinity,alignment:.leading).padding(8)
        }
    }
    private var options: some View {
            GroupBox {
                VStack(alignment:.leading,spacing:12){
                    Text(tr("2. Apple Aerials","2. Apple Aerials")).font(.headline)
                    Text(tr("Выберите скачанные обои macOS. Приложение сохранит локальный фрагмент до 31 секунды и статичный кадр. После обработки обновите вкладку.","Choose a downloaded macOS aerial. A local clip of up to 31 seconds and a still image will be saved. Reload the tab when ready."))
                    Toggle(tr("Как на рабочем столе, пока приложение открыто","Follow desktop while this app is open"),isOn:$match)
                        .onChange(of:match){_,on in if on {attempted="";sync()} }
                    HStack {
                        Button(tr("Выбрать обои…","Choose wallpaper…")){resetPicker();gallery=true}
                        if hasClip,let item=choices.first(where:{$0.id==source}){
                            Text(item.name).foregroundStyle(.secondary)
                        }
                    }
                }.frame(maxWidth:.infinity,alignment:.leading).padding(10)
            }.disabled(!ready || busy)
    }
    private var footer: some View {
            HStack {
                Button(tr("Завершить","Quit")){NSApp.terminate(nil)}
                Button(tr("Локальный HTML","Local HTML")){app.open(page)}
                Spacer()
                Button(tr("Настройки расширения Safari","Safari extension settings")){
                    SFSafariApplication.showPreferencesForExtension(withIdentifier:"ru.mportnov.HomeForSafari.Extension"){err in
                        if err != nil {DispatchQueue.main.async{status=tr("Тестовое расширение недоступно. Используйте домашнюю страницу.","Test extension unavailable. Use the homepage.")}}
                    }
                }
            }
    }
}
