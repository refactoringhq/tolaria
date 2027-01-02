/// Retry the original route. A fresh visit clears Forward history.
struct ReadRetry {
    let vault: String
    let path: String
    let query: String
    let backward: Bool?
    var neighborhood = false
    var steps = 1
    var linked = false
    var headingLink: NoteLink?

    func resume(in history: NavigationHistory, open: (String) -> Void, travel: (Bool) -> Void) {
        guard let backward else { return open(query) }
        var proposed = history
        let destination = backward ? proposed.back(steps: steps)?.path : proposed.nextNote
        if destination == path { travel(backward) }
    }
}
