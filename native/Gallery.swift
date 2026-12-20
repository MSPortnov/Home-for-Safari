import SwiftUI
import AVFoundation

struct AerialCard: View {
    let choice: Aerial.Choice
    let selected: Bool
    @ViewState private var image: NSImage?
    var body: some View {
        VStack(alignment:.leading,spacing:7) {
            ZStack(alignment:.topTrailing) {
                Color.secondary.opacity(0.1)
                if let image {
                    Image(nsImage:image).resizable().scaledToFill().frame(width:212,height:118).clipped()
                }
                if selected {
                    Image(systemName:"checkmark.circle.fill").symbolRenderingMode(.palette)
                        .foregroundStyle(.white,Color.accentColor).font(.title2).padding(7)
                }
            }.frame(width:212,height:118).clipShape(RoundedRectangle(cornerRadius:12))
            Text(choice.name).font(.headline).multilineTextAlignment(.leading).frame(width:212,alignment:.leading)
        }.task(id:choice.id){
            if let thumb = NSImage(contentsOf:choice.thumbnail) {
                image = thumb
            } else {
                let generator=AVAssetImageGenerator(asset:AVURLAsset(url:choice.url))
                generator.maximumSize=CGSize(width:424,height:240)
                if let frame=try? await generator.image(at:.zero).image {
                    image=NSImage(cgImage:frame,size:.zero)
                }
            }
        }
    }
}
