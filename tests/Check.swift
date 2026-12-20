import Foundation
@main struct Check {
 static func main() async throws {
 guard let movie = Aerial.current() else {print("No aerial");return}
 try await Aerial.prepare(movie,in:URL(fileURLWithPath:CommandLine.arguments[1]))
 }
}
