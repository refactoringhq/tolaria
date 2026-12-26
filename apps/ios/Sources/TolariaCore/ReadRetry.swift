/// Retry the original route. A fresh visit clears Forward history.
struct ReadRetry {
    let vault: String
    let path: String
    let query: String
    let backward: Bool?
    var neighborhood = false

    func resume(in history: NavigationHistory, open: (String) -> Void, travel: (Bool) -> Void) {
        guard let backward else { return open(query) }
        let destination = backward ? history.previousNote : history.nextNote
        if destination == path { travel(backward) }
    }
}
