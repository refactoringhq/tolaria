import Foundation
import XCTest
@testable import TolariaCore

final class HostedDestinationTests: XCTestCase {
    func testEveryBrowserActionHasAFixedFirstPartyPage() throws {
        let pages: [HostedDestination: String] = [
            .signIn: "/login",
            .signUp: "/signup",
            .recovery: "/reset-passphrase",
            .manage: "/account",
            .profile: "/account#you",
            .sessions: "/account#sessions",
            .shared: "/shared"
        ]
        XCTAssertEqual(Set(HostedDestination.allCases), Set(pages.keys))
        for (destination, page) in pages {
            let url = try XCTUnwrap(destination.url)
            XCTAssertEqual(url.absoluteString, "https://tolaria.lucaron.in" + page)
            XCTAssertNil(url.query)
            XCTAssertNil(url.user)
            XCTAssertNil(url.password)
        }
    }
}
