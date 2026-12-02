import Foundation
import ImageIO
import JavaScriptCore
import MetalKit
import UIKit

private struct ReefRenderError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

private struct TVMesh {
    let vertices: MTLBuffer
    let indices: MTLBuffer
    let count: Int
    let catalog: Bool
}

// JavaScriptCore owns each typed array. Consume its bytes synchronously, before
// calling back into JS; Metal buffers / textures copy them before this returns.
private func withJSBytes<T>(_ array: JSValue?, _ body: (UnsafeRawPointer, Int) -> T) -> T? {
    guard let array, let context = array.context,
          let object = JSValueToObject(context.jsGlobalContextRef, array.jsValueRef, nil) else { return nil }
    let count = JSObjectGetTypedArrayByteLength(context.jsGlobalContextRef, object, nil)
    guard count > 0, let bytes = JSObjectGetTypedArrayBytesPtr(context.jsGlobalContextRef, object, nil) else { return nil }
    return body(UnsafeRawPointer(bytes), count)
}

private struct Artwork {
    let cg: CGImage
    static func load(_ name: String) throws -> Artwork {
        guard let url = Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: "Aquarium/Art"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let cg = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            throw ReefRenderError("Couldn’t load reef artwork \(name).")
        }
        return Artwork(cg: cg)
    }
    static func bitmap(width: Int, height: Int) throws -> CGContext {
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: width * 4, space: space,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else {
            throw ReefRenderError("Couldn’t decode the reef textures.")
        }
        return context
    }
    func render(width: Int, height: Int, padding: Int = 0) throws -> CGContext {
        let context = try Self.bitmap(width: width+2*padding, height: height+2*padding)
        context.interpolationQuality = .medium
        context.draw(cg, in: CGRect(x: padding, y: padding, width: width, height: height))
        return context
    }
}

@MainActor
final class ReefTVView: MTKView, MTKViewDelegate {
    private let js: JSContext
    private let stepTank: (Double) -> Void
    private var bridge: JSValue!
    private var commandQueue: MTLCommandQueue!
    private var pipelines: [String:MTLRenderPipelineState] = [:]
    private var fishDepth: MTLDepthStencilState!
    private var particleDepth: MTLDepthStencilState!
    private var backdrop: MTLTexture!
    private var cover: MTLTexture!
    private var coral: MTLTexture!
    private var heads: MTLTexture!
    private var atlas: MTLTexture?
    private var skins: [String:MTLTexture] = [:]
    private var meshes: [String:TVMesh] = [:]
    private var previous: CFTimeInterval?
    private var failure: String?
    private var stopped = false
    override var isPaused: Bool {
        didSet { if oldValue != isPaused { previous = nil } }
    }

    init(context: JSContext, step: @escaping (Double) -> Void) {
        js = context
        stepTank = step
        super.init(frame: .zero, device: MTLCreateSystemDefaultDevice())
        colorPixelFormat = .bgra8Unorm
        depthStencilPixelFormat = .depth32Float
        preferredFramesPerSecond = 30
        backgroundColor = .black
        isOpaque = true
        do { try configure() }
        catch { showFailure(error.localizedDescription) }
    }
    required init(coder: NSCoder) { fatalError("Use init(context:step:)") }

    private func showFailure(_ detail: String) {
        guard !stopped else { return }
        stopped = true
        print("Reefglass renderer: \(detail)")
        isPaused = true
        let label = UILabel()
        label.text = "The aquarium couldn’t open.\n" + String(detail.prefix(while: { !$0.isNewline }).prefix(180))
        label.textColor = .white
        label.numberOfLines = 0
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([label.centerXAnchor.constraint(equalTo: centerXAnchor),
                                     label.centerYAnchor.constraint(equalTo: centerYAnchor),
                                     label.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, multiplier: 0.85)])
    }

    private func texture(width: Int, height: Int, pixels: UnsafeRawPointer) throws -> MTLTexture {
        let description = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false)
        description.usage = .shaderRead
        guard let tex = device?.makeTexture(descriptor: description) else { throw ReefRenderError("Couldn’t allocate a reef texture.") }
        tex.replace(region: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0, withBytes: pixels, bytesPerRow: width*4)
        return tex
    }
    private func loadTexture(_ name: String) throws -> MTLTexture {
        let image = try Artwork.load(name)
        let rgba = try image.render(width: image.cg.width, height: image.cg.height)
        return try texture(width: rgba.width, height: rgba.height, pixels: rgba.data!)
    }
    private func skin(_ name: String) throws -> MTLTexture {
        if name == "catalog-faces" { if atlas == nil { atlas = try loadTexture(name) }; return atlas! }
        if let cached = skins[name] { return cached }
        let value = try loadTexture(name); skins[name] = value
        return value
    }
    private func jsPixels(_ image: CGContext) -> JSValue {
        let count = image.bytesPerRow*image.height
        let typed = JSObjectMakeTypedArray(js.jsGlobalContextRef, kJSTypedArrayTypeUint8Array, count, nil)!
        let object = JSValue(jsValueRef: typed, in: js)!
        if let bytes = JSObjectGetTypedArrayBytesPtr(js.jsGlobalContextRef, typed, nil) {
            bytes.copyMemory(from: image.data!, byteCount: count)
        }
        return object
    }

    private func configure() throws {
        guard let device, let queue = device.makeCommandQueue() else { throw ReefRenderError("Metal is unavailable on this device.") }
        commandQueue = queue
        let library = try device.makeLibrary(source: reefMetalSource, options: nil)
        for (vertex, fragment) in [("background","reefLight"),("shadow","shade"),("invert","invertColor"),("swimmer","fishColor"),("mote","particle")] {
            let desc = MTLRenderPipelineDescriptor()
            desc.vertexFunction = library.makeFunction(name: vertex)
            desc.fragmentFunction = library.makeFunction(name: fragment)
            desc.depthAttachmentPixelFormat = depthStencilPixelFormat
            let color = desc.colorAttachments[0]!
            color.pixelFormat = colorPixelFormat
            color.isBlendingEnabled = vertex != "background"
            color.sourceRGBBlendFactor = .one
            color.sourceAlphaBlendFactor = .one
            color.destinationRGBBlendFactor = .oneMinusSourceAlpha
            color.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            pipelines[vertex] = try device.makeRenderPipelineState(descriptor: desc)
        }
        let depth = MTLDepthStencilDescriptor()
        depth.depthCompareFunction = .lessEqual
        depth.isDepthWriteEnabled = true
        fishDepth = device.makeDepthStencilState(descriptor: depth)
        depth.isDepthWriteEnabled = false
        particleDepth = device.makeDepthStencilState(descriptor: depth)
        backdrop = try loadTexture("lagoon")
        cover = try loadTexture("reef-cover")
        let faces = try Artwork.bitmap(width: 1536, height: 2560)
        for (name,x,y,w,h) in [("fish-faces",0,0,1536,1024),("reef-faces",0,1024,1536,768),
                               ("blenny-faces",0,1792,768,256),("lagoon-faces",0,2048,1536,512)] {
            faces.draw(try Artwork.load(name).cg, in: CGRect(x: x,y: 2560-y-h,width: w,height: h))
        }
        heads = try texture(width: 1536, height: 2560, pixels: faces.data!)

        let info: @convention(block) (String) -> [String:Int] = { [weak self] name in
            guard let self else { return [:] }
            do { let tex = try self.skin(name); return ["width":tex.width, "height":tex.height] }
            catch { self.failure = error.localizedDescription; return ["width":1,"height":1] }
        }
        let contour: @convention(block) (String, Int32, Int32) -> JSValue? = { [weak self] name,w,h in
            guard let self else { return nil }
            do { return try self.jsPixels(Artwork.load(name).render(width: Int(w), height: Int(h), padding: 1)) }
            catch { self.failure = error.localizedDescription; return nil }
        }
        let register: @convention(block) (String, JSValue, JSValue, Bool) -> Void = { [weak self] name,v,i,catalog in
            let vertex = withJSBytes(v) { device.makeBuffer(bytes: $0, length: $1, options: .storageModeShared) }
            let index = withJSBytes(i) { device.makeBuffer(bytes: $0, length: $1, options: .storageModeShared) }
            guard let vertices = vertex ?? nil, let indices = index ?? nil else { self?.failure = "Invalid mesh for \(name)."; return }
            self?.meshes[name] = TVMesh(vertices: vertices, indices: indices, count: indices.length/2, catalog: catalog)
        }
        js.setObject(info, forKeyedSubscript: "tvSkinSize" as NSString)
        js.setObject(contour, forKeyedSubscript: "tvContour" as NSString)
        js.setObject(register, forKeyedSubscript: "tvRegisterMesh" as NSString)
        // SwiftUI may recreate the view while its tank and JS context live on.
        if js.evaluateScript("typeof tvReefRenderer === 'undefined'").toBool() {
            for (name,subdir) in [("coral","Aquarium"),("profiles","Aquarium"),("fish","Aquarium"),("RendererBridge","")] {
                guard let url = Bundle.main.url(forResource: name, withExtension:"js", subdirectory: subdir) else {
                    throw ReefRenderError("Missing aquarium resource \(name).")
                }
                js.evaluateScript(try String(contentsOf: url, encoding: .utf8), withSourceURL: url)
                if let error = js.exception { throw ReefRenderError(error.toString()) }
            }
        }
        bridge = js.evaluateScript("tvReefRenderer")
        let mask = try Artwork.load("reef-cover").render(width: 418, height: 235)
        let field = bridge.invokeMethod("start", withArguments: [jsPixels(mask),418,235])
        guard let bytes = withJSBytes(field, { Data(bytes: $0, count: $1) }), bytes.count == 486*352*4 else {
            throw ReefRenderError(js.exception?.toString() ?? "The coral flow field could not load.")
        }
        coral = try bytes.withUnsafeBytes { try texture(width: 486, height: 352, pixels: $0.baseAddress!) }
        delegate = self
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}
    func draw(in view: MTKView) {
        guard !stopped, !isPaused, let drawable = currentDrawable, let pass = currentRenderPassDescriptor,
              let command = commandQueue.makeCommandBuffer() else { return }
        let now = CACurrentMediaTime()
        stepTank(max(0,now-(previous ?? now)))
        previous = now
        guard let frame = bridge.invokeMethod("frame", withArguments: []), !frame.isUndefined,
              failure == nil, js.exception == nil else {
            showFailure(failure ?? js.exception?.toString() ?? "Unable to animate the reef."); return
        }
        guard let encode = command.makeRenderCommandEncoder(descriptor: pass) else { return }
        let dw = Float(drawable.texture.width), dh = Float(drawable.texture.height)
        let scale = max(dw/1672,dh/941), cropW = dw/(1672*scale), cropH = dh/(941*scale)
        let flow = frame.forProperty("flow")!
        let uniforms: [Float] = [(1-cropW)*0.47,(1-cropH)*0.51,cropW,cropH,Float(flow.atIndex(0).toDouble()),
                                Float(flow.atIndex(1).toDouble()),Float(frame.forProperty("time").toDouble()),dw]
        encode.setVertexBytes(uniforms, length: 32, index: 1)
        encode.setFragmentBytes(uniforms, length: 32, index: 1)
        encode.setFragmentTexture(cover, index: 2)
        encode.setRenderPipelineState(pipelines["background"]!)
        encode.setFragmentTexture(backdrop, index: 0)
        encode.setFragmentTexture(coral, index: 1)
        encode.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
        var present = Set<String>()
        for (collection,pipeline) in [("shadows","shadow"),("inverts","invert"),("swimmers","swimmer")] {
            encode.setRenderPipelineState(pipelines[pipeline]!)
            if pipeline == "swimmer" { encode.setDepthStencilState(fishDepth) }
            let rows = frame.forProperty(collection)!
            for i in 0..<Int(rows.forProperty("length").toInt32()) {
                let row = rows.atIndex(i)!, name = row.forProperty("type").toString()!
                present.insert(name)
                do {
                    let texture = try skin(name)
                    encode.setFragmentTexture(texture, index: 0)
                    withJSBytes(row.forProperty("data")) { data,length in
                        if pipeline == "invert" {
                            var values = Array(UnsafeBufferPointer(start: data.assumingMemoryBound(to: Float.self), count: length/4))
                            values[7] = Float(texture.height)/Float(texture.width)
                            encode.setVertexBytes(values, length: length, index: 2)
                        } else { encode.setVertexBytes(data, length: length, index: 2) }
                        encode.setFragmentBytes(data, length: length, index: 2)
                    }
                    if pipeline == "swimmer" {
                        guard let mesh = meshes[name] else { throw ReefRenderError("Missing geometry for \(name).") }
                        encode.setVertexBuffer(mesh.vertices, offset: 0, index: 0)
                        encode.setFragmentTexture(mesh.catalog ? atlas : heads, index: 1)
                        encode.drawIndexedPrimitives(type: .triangle, indexCount: mesh.count, indexType: .uint16, indexBuffer: mesh.indices, indexBufferOffset: 0)
                    } else { encode.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4) }
                } catch {
                    encode.endEncoding(); showFailure(error.localizedDescription); return
                }
            }
        }
        skins = skins.filter { present.contains($0.key) }
        meshes = meshes.filter { present.contains($0.key) }
        encode.setDepthStencilState(particleDepth)
        encode.setRenderPipelineState(pipelines["mote"]!)
        encode.drawPrimitives(type: .point, vertexStart: 0, vertexCount: 82)
        encode.endEncoding()
        command.present(drawable)
        command.commit()
    }
}
