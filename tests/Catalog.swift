import Foundation
@main struct Catalog {
    static func main() {
        for language in ["ru","en"] {
            for item in Aerial.choices(language:language){
                print(language,item.name,FileManager.default.fileExists(atPath:item.thumbnail.path))
                precondition(!item.name.isEmpty)
            }
        }
    }
}
