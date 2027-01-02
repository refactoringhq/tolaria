import SwiftUI
import TolariaGit

extension GitPulse.Preview {
    func comparison() -> VersionComparison? {
        guard let old = Self.source(before), let new = Self.source(after),
              let changes = VersionComparison(previous: old, current: new), !changes.rows.isEmpty else { return nil }
        return changes
    }

    private static func source(_ preview: GitPreview?) -> String? {
        switch preview {
        case .deleted: ""
        case .text(let text, truncated: false): text
        default: nil
        }
    }
}

struct PulseDiff: View {
    let changes: VersionComparison

    var body: some View {
        Section {
            ForEach(changes.rows) { row in
                PulseDiffLine(row: row)
                    .listRowInsets(EdgeInsets())
                    .listRowSeparator(.hidden)
            }
        }
        .accessibilityIdentifier("pulse.diff")
    }
}

private struct PulseDiffLine: View {
    @Environment(\.colorScheme) private var scheme
    let row: VersionComparison.Row

    private struct Style {
        let mark: String
        let ink: Color
        let fill: Color
    }

    private var style: Style {
        let dark = scheme == .dark
        switch row.kind {
        case .context: return Style(mark: "", ink: .primary, fill: .clear)
        case .removed:
            return Style(mark: "−", ink: Phosphor.color(dark ? "#FFBCC9" : "#A22035"),
                         fill: Phosphor.color(dark ? "#42232C" : "#FFF0EE"))
        case .added:
            return Style(mark: "+", ink: Phosphor.color(dark ? "#A5EEDC" : "#07674E"),
                         fill: Phosphor.color(dark ? "#103933" : "#E4F8EF"))
        }
    }

    var body: some View {
        let colors = style
        HStack(alignment: .firstTextBaseline, spacing: 7) {
            Text(verbatim: colors.mark).frame(width: 12)
            Text(verbatim: row.text)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if row.kind != .context && row.ending != "\n" {
                Text(verbatim: ending).font(.caption2).foregroundStyle(.secondary)
            }
        }
        .font(.system(.footnote, design: .monospaced))
        .foregroundStyle(colors.ink)
        .padding(.horizontal, 12)
        .padding(.vertical, row.kind == .context ? 4 : 10)
        .background(colors.fill)
    }

    private var ending: String {
        switch row.ending {
        case "\r\n": "CRLF"
        case "\r": "CR"
        default: "∅"
        }
    }
}
