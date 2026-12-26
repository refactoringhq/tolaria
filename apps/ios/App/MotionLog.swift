#if DEBUG
import Foundation

// Each debug process gets a fresh file. Serialize off the main thread, in display-link order.
struct MotionLog {
    private let queue = DispatchQueue(label: "md.tolaria.motion")
    private let handle: FileHandle

    init?() {
        let file = "tolaria-motion-\(UUID().uuidString).log"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(file)
        guard FileManager.default.createFile(atPath: url.path, contents: nil),
              let handle = try? FileHandle(forWritingTo: url) else {
            print("TOLARIA_MOTION_ERROR create")
            return nil
        }
        self.handle = handle
        print("TOLARIA_MOTION_LOG \(file)")
    }

    func write(_ frames: [MotionFrame]) {
        queue.async { [handle] in
            do {
                let text = try frames.map { try $0.line() }.joined()
                try handle.write(contentsOf: Data(text.utf8))
            } catch {
                print("TOLARIA_MOTION_ERROR write")
            }
        }
    }
}
#endif
