/// Retry the original route. A fresh visit clears Forward history.
struct ReadRetry {
    let vault: String
    let path: String
    let backward: Bool?
    var neighborhood = false
    var steps = 1
    var linked = false
    var headingLink: NoteLink?
    var visit = QuickFindVisit()

    func resume(in history: NavigationHistory, open: (QuickFindVisit) -> Void, travel: (Bool) -> Void) {
        guard let backward else { return open(visit) }
        var proposed = history
        let destination = backward ? proposed.back(steps: steps)?.path : proposed.nextNote
        if destination == path { travel(backward) }
    }
}
