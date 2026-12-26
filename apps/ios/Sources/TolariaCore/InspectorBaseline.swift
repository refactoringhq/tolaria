import Foundation

struct InspectorBaseline {
    private let header: Data

    init(_ source: String) {
        header = Data(MarkdownDocument(source).yaml.utf8)
    }

    /// The editor can remain active while the inspector is open on an iPad.
    /// Keep a byte snapshot of the header so editing prose never invalidates a form.
    func matches(_ source: String) -> Bool {
        let current = MarkdownDocument(source)
        return !current.unclosed && header.elementsEqual(current.yaml.utf8)
    }
}
