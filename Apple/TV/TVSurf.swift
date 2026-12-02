import AVFoundation
import Foundation

final class TVSurf {
    private let audioQueue = DispatchQueue(label: "studio.reefglass.ocean-audio")
    private var player: AVAudioPlayer?
    private var stop: DispatchWorkItem?

    func set(_ audible: Bool, immediately: Bool, onError: @escaping (Error) -> Void) {
        audioQueue.async {
            do { try self.update(audible, immediately: immediately) }
            catch { DispatchQueue.main.async { onError(error) } }
        }
    }

    private func update(_ audible: Bool, immediately: Bool) throws {
        stop?.cancel()
        stop = nil
        if audible {
            if player == nil { player = try AVAudioPlayer(data: Self.waveFile()) }
            guard let player else { return }
            try AVAudioSession.sharedInstance().setCategory(.ambient)
            player.numberOfLoops = -1
            if !player.isPlaying {
                player.volume = 0
                guard player.play() else { throw TVTankError(detail: "Ocean waves could not start.") }
            }
            player.setVolume(0.125, fadeDuration: 1.5)
        } else if let player {
            if immediately {
                player.pause()
            } else {
                player.setVolume(0, fadeDuration: 0.35)
                let item = DispatchWorkItem { [weak player] in player?.pause() }
                stop = item
                audioQueue.asyncAfter(deadline: .now() + 0.4, execute: item)
            }
        }
    }

    // Wrap the original G.711 bytes as a WAV so Core Audio decodes the full loop.
    // The recording is encoded at eight times listening volume, as in water.js.
    private static func waveFile() throws -> Data {
        guard let url = Bundle.main.url(forResource: "water-recording", withExtension: "js", subdirectory: "Aquarium/Art")
        else { throw TVTankError(detail: "The ocean recording is missing.") }
        let source = try Data(contentsOf: url, options: .mappedIfSafe)
        let marker = Data("const reefWaterRecording='".utf8)
        guard let start = source.range(of: marker)?.upperBound,
              let end = source[start...].firstIndex(of: 39),
              let encoded = Data(base64Encoded: source[start..<end]), !encoded.isEmpty, encoded.count.isMultiple(of: 2)
        else { throw TVTankError(detail: "The ocean recording could not be read.") }

        var file = Data()
        file.reserveCapacity(58 + encoded.count)
        func text(_ s: String) { file.append(contentsOf: s.utf8) }
        func word<T: FixedWidthInteger>(_ n: T) {
            var little = n.littleEndian
            withUnsafeBytes(of: &little) { file.append(contentsOf: $0) }
        }
        let size = UInt32(encoded.count)
        text("RIFF"); word(size + 50); text("WAVE"); text("fmt "); word(UInt32(18))
        word(UInt16(7)); word(UInt16(2)); word(UInt32(24_000)); word(UInt32(48_000))
        word(UInt16(2)); word(UInt16(8)); word(UInt16(0))
        text("fact"); word(UInt32(4)); word(size / 2)
        text("data"); word(size); file.append(encoded)
        return file
    }
}
