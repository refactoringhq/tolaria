// Run on macOS against one portrait recording of the Buoys.png double-tap test.
// XCTest waits for animations, so its endpoint screenshots cannot prove Reduce Motion.
import AVFoundation
import Foundation

enum Motion: String {
    case reduced, standard

    func accepts(_ intermediateFrames: Int) -> Bool {
        self == .reduced ? intermediateFrames == 0 : intermediateFrames >= 3
    }
}

enum RecordingError: Error {
    case missingVideo, unreadableFrame, incompleteRecording, unexpectedAnimation
}

func orangeRun(in row: UnsafePointer<UInt8>, width: Int) -> Int {
    var count = 0
    var longest = 0
    for index in 0..<width {
        let pixel = row + 4 * index
        let orange = pixel[2] > 208 && (109...194).contains(pixel[1]) && pixel[0] < 76
        count = orange ? count + 1 : 0
        longest = max(longest, count)
    }
    return longest
}

func markerWidth(in image: CVPixelBuffer) throws -> Int {
    guard CVPixelBufferLockBaseAddress(image, .readOnly) == kCVReturnSuccess else {
        throw RecordingError.unreadableFrame
    }
    defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(image) else { throw RecordingError.unreadableFrame }
    let width = CVPixelBufferGetWidth(image)
    let height = CVPixelBufferGetHeight(image)
    let bytes = CVPixelBufferGetBytesPerRow(image)
    let lines = stride(from: height * 4 / 10, through: height * 6 / 10, by: max(1, height / 50))
    return lines.map { line in
        orangeRun(in: (base + line * bytes).assumingMemoryBound(to: UInt8.self), width: width)
    }.max() ?? 0
}

func measure(_ url: URL) async throws -> [Int] {
    let asset = AVURLAsset(url: url)
    guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw RecordingError.missingVideo
    }
    let reader = try AVAssetReader(asset: asset)
    let settings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    output.alwaysCopiesSampleData = false
    reader.add(output)
    guard reader.startReading() else { throw RecordingError.missingVideo }
    var widths = [Int]()
    while let sample = output.copyNextSampleBuffer() {
        guard let image = CMSampleBufferGetImageBuffer(sample) else { throw RecordingError.unreadableFrame }
        widths.append(try markerWidth(in: image))
    }
    guard reader.status == .completed else { throw RecordingError.incompleteRecording }
    return widths
}

func verify(_ widths: [Int], motion: Motion) throws {
    // At fit the marker spans 140/480 of the viewport. At 2.5× around x = 65%,
    // the left edge is at 190/480 and the right edge is clipped by the viewport.
    guard let peak = widths.max(), peak > 100 else { throw RecordingError.incompleteRecording }
    let fit = Double(peak) * 140 / 290
    let small = widths.indices.filter { abs(Double(widths[$0]) - fit) <= fit * 0.025 }
    let large = widths.indices.filter { Double(widths[$0]) >= Double(peak) * 0.985 }
    guard let first = large.first, let last = large.last,
          let start = small.last(where: { $0 < first }),
          let end = small.first(where: { $0 > last }) else { throw RecordingError.incompleteRecording }
    let counts = [first - start - 1, end - last - 1]
    print(motion.rawValue, "intermediate frames in and out", counts)
    guard counts.allSatisfy(motion.accepts) else { throw RecordingError.unexpectedAnimation }
}

guard CommandLine.arguments.count == 3, let motion = Motion(rawValue: CommandLine.arguments[1]) else {
    print("Usage: CheckPictureZoom reduced|standard recording.mp4")
    exit(2)
}
do {
    let url = URL(fileURLWithPath: CommandLine.arguments[2])
    try await verify(measure(url), motion: motion)
} catch {
    print("Check failed", error)
    exit(1)
}
