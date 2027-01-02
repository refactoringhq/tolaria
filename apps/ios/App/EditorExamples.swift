import SwiftUI

/// Use the same TextKit renderer as the open note, with no draft, vault or save actions.
struct EditorExamples: View {
    @State private var raw = false

    var body: some View {
        NoteTextView(
            text: .constant(Self.sample), focused: .constant(false), sourceMode: raw, readOnly: true,
            openLink: { _ in }, currentMode: { raw }, attach: { _ in }, insertedTimestamp: { _ in }
        )
        .accessibilityIdentifier("note.jump.sample")
        .navigationTitle(tr("tableOfContents.examples"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button(tr(raw ? "editor.toolbar.rawReturn" : "editor.toolbar.rawOpen"),
                       phosphor: raw ? "eye" : "code") { raw.toggle() }
                    .accessibilityIdentifier("note.jump.source")
            }
        }
    }

    private static let sample = """
    # \(tr("tableOfContents.examples"))

    **\(MarkdownAction.bold.label)** · *\(MarkdownAction.italic.label)* · ~~\(MarkdownAction.strikethrough.label)~~
    ==\(MarkdownAction.highlight.label)== · `\(MarkdownAction.code.label)` · [[\(MarkdownAction.wikilink.label)]]

    ## \(MarkdownAction.heading2.label)
    ### \(MarkdownAction.heading3.label)
    #### \(MarkdownAction.heading4.label)
    ##### \(MarkdownAction.heading5.label)
    ###### \(MarkdownAction.heading6.label)

    > \(MarkdownAction.quote.label)

    - \(MarkdownAction.bulletList.label)
      - \(MarkdownAction.indent.label)
    1. \(MarkdownAction.orderedList.label)
    - [ ] \(MarkdownAction.taskList.label)
    - [x] \(tr("common.done"))

    ***

    ## \(MarkdownAction.table.label)

    | \(MarkdownAction.date.label) | \(MarkdownAction.time.label) |
    | --- | ---: |
    | 2027-01-02 | 09:00 |
    | 2027-01-03 | 10:30 |

    ## \(MarkdownAction.codeBlock.label)

    ```swift
    let values = [1, 2, 3]
    print(values.reduce(0, +))
    ```

    ## \(MarkdownAction.mathBlock.label)

    $a^2 + b^2 = c^2$

    $$
    c = \\sqrt{a^2 + b^2}
    $$

    ## \(MarkdownAction.mermaid.label)

    ```mermaid
    flowchart LR
      A --> B
      A --> C
      B --> D
      C --> D
    ```

    ## \(MarkdownAction.whiteboard.label)

    ```tldraw id="sample" height="160"
    {"store":{
      "a":{"typeName":"shape","type":"geo","x":0,"y":0,"props":{"w":140,"h":95,"color":"blue"}},
      "b":{"typeName":"shape","type":"geo","x":100,"y":45,"props":{"geo":"ellipse","w":105,"h":105,"color":"orange"}}
    }}
    ```
    """
}
