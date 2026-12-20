import AppKit
let path=CommandLine.arguments[1]
let output=URL(fileURLWithPath:path).deletingLastPathComponent()
for n in [16,32,128,180,256,512] {
    for scale in (n == 180 ? [1] : [1,2]) {
        let w=n*scale
        let image=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:w,pixelsHigh:w,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:image)!
        NSGraphicsContext.current!.cgContext.scaleBy(x:CGFloat(w)/100,y:CGFloat(w)/100)
        let box=NSBezierPath(roundedRect:NSRect(x:6,y:6,width:88,height:88),xRadius:21,yRadius:21)
        NSGradient(starting:NSColor(red:0.04,green:0.21,blue:0.86,alpha:1),ending:NSColor(red:0.2,green:0.85,blue:1,alpha:1))!.draw(in:box,angle:64)
        NSColor.white.setStroke()
        let roof=NSBezierPath()
        roof.move(to:NSPoint(x:20,y:51));roof.line(to:NSPoint(x:50,y:76));roof.line(to:NSPoint(x:80,y:51))
        roof.lineWidth=6;roof.lineCapStyle = .round;roof.lineJoinStyle = .round;roof.stroke()
        NSColor.white.setFill()
        for x in [30,53] {for y in [22,40]{
            NSBezierPath(roundedRect:NSRect(x:x,y:y,width:17,height:13),xRadius:3,yRadius:3).fill()
        }}
        if w == 180 {
            try image.representation(using:.png,properties:[:])!.write(to:output.appendingPathComponent("apple-touch-icon.png"))
            continue
        }
        let name="icon_\(n)x\(n)"+(scale==2 ? "@2x":"")+".png"
        try image.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:path).appendingPathComponent(name))
    }
}

// ICO directory followed by PNG images for standard and Retina tabs.
let sizes=[16,32,64]
var ico=Data([0,0,1,0,UInt8(sizes.count),0])
var payload=Data()
for size in sizes {
    let file=size==64 ? "icon_32x32@2x.png" : "icon_\(size)x\(size).png"
    let png=try Data(contentsOf:URL(fileURLWithPath:path).appendingPathComponent(file))
    ico.append(contentsOf:[UInt8(size),UInt8(size),0,0,1,0,32,0])
    for number in [png.count,6+16*sizes.count+payload.count] {
        withUnsafeBytes(of:UInt32(number).littleEndian){ico.append(contentsOf:$0)}
    }
    payload.append(png)
}
ico.append(payload)
try ico.write(to:output.appendingPathComponent("favicon.ico"))
