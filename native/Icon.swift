import AppKit
let path=CommandLine.arguments[1]
for n in [16,32,128,256,512] {
    for scale in [1,2] {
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
        let name="icon_\(n)x\(n)"+(scale==2 ? "@2x":"")+".png"
        try image.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:path).appendingPathComponent(name))
    }
}
