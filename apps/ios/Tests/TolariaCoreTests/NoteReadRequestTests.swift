import XCTest
@testable import TolariaCore

@MainActor
final class NoteReadRequestTests: XCTestCase {
    func testBackDuringSavePreventsEvenStartingTheRead() async {
        let request = NoteReadRequest()
        request.cancel()
        let outcome = await result(request) {
            XCTFail("Opened the file after the user left")
            return ""
        }
        XCTAssertTrue(outcome is CancellationError)
    }

    func testCancellationDoesNotWaitForAnUninterruptibleFileRead() async throws {
        let request = NoteReadRequest()
        let (input, response) = AsyncStream<CheckedContinuation<String, Error>>.makeStream()
        let first = Task {
            await result(request) {
                try await withCheckedThrowingContinuation { response.yield($0) }
            }
        }
        var events = input.makeAsyncIterator()
        let read = await events.next()
        request.cancel()
        request.cancel()
        let outcome = await first.value
        XCTAssertTrue(outcome is CancellationError)
        let next = try await NoteReadRequest().load { "Current selection" }
        read?.resume(returning: "Retired selection")
        response.finish()
        XCTAssertEqual(next, "Current selection")
    }

    func testTimeoutAllowsRetryAndAnEmptyNoteIsValid() async throws {
        let request = NoteReadRequest()
        do {
            _ = try await request.load(timeout: .zero) {
                try await Task.sleep(for: .seconds(5))
                return "Late"
            }
            XCTFail("Expected timeout")
        } catch {
            XCTAssertEqual((error as? CocoaError)?.code, .fileReadUnknown)
        }
        let empty = try await NoteReadRequest().load { "" }
        XCTAssertEqual(empty, "")
    }

    func testARealReadErrorRemainsAvailableForRetry() async {
        let error = await result(NoteReadRequest()) { throw CocoaError(.fileReadCorruptFile) }
        XCTAssertEqual((error as? CocoaError)?.code, .fileReadCorruptFile)
    }

    private func result(
        _ request: NoteReadRequest, reading: @escaping @Sendable () async throws -> String
    ) async -> Error? {
        do {
            _ = try await request.load(reading)
            return nil
        } catch {
            return error
        }
    }
}
