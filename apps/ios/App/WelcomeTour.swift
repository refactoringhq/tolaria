import SwiftUI

/// The spotlight follows the displayed control through changes in window
/// width, sheet presentation, list width and Dynamic Type.
private struct WelcomeTargets: PreferenceKey {
    static let defaultValue: [WelcomeTourStep: Anchor<CGRect>] = [:]

    static func reduce(value: inout [WelcomeTourStep: Anchor<CGRect>],
                       nextValue: () -> [WelcomeTourStep: Anchor<CGRect>]) {
        value.merge(nextValue()) { _, latest in latest }
    }
}

extension View {
    func welcomeTarget(_ step: WelcomeTourStep) -> some View {
        anchorPreference(key: WelcomeTargets.self, value: .bounds) { [step: $0] }
    }
}

struct WelcomeOverlay: ViewModifier {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced

    func body(content: Content) -> some View {
        content
            .accessibilityHidden(model.welcomeStep != nil)
            .allowsHitTesting(model.welcomeStep == nil)
            .overlayPreferenceValue(WelcomeTargets.self) { targets in
                if let step = model.welcomeStep {
                    GeometryReader { proxy in
                        WelcomeTour(step: step, size: proxy.size, target: targets[step].map { proxy[$0] })
                    }
                    .workspaceSheet()
                    .accessibilityAddTraits(.isModal)
                    .transition(.opacity)
                }
            }
            .animation(reduced ? nil : .easeOut(duration: 0.18), value: model.welcomeStep)
    }
}

private struct WelcomeTour: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var openedGuide: String?
    let step: WelcomeTourStep
    let size: CGSize
    let target: CGRect?

    var body: some View {
        if step == .welcome {
            WelcomeIntroduction {
                if model.pages.isEmpty && model.editor == nil { model.show(model.scope, archived: model.showArchived) }
                model.welcomeStep = .capture
            }
        } else {
            let position = LessonPosition(size: size, target: target, largeText: textSize.isAccessibilitySize)
            ZStack(alignment: .topLeading) {
                shade(position.target)
                if let target = position.target { halo(target) }
                TolariaCard(cornerRadius: 21) {
                    ViewThatFits(in: .vertical) {
                        lesson.fixedSize(horizontal: false, vertical: true)
                        ScrollView { lesson }
                    }
                }
                .frame(width: position.region.width, height: position.region.height, alignment: position.alignment)
                .offset(x: position.region.minX, y: position.region.minY)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("welcome.card")
            }
            .frame(width: size.width, height: size.height, alignment: .topLeading)
        }
    }

    private func shade(_ target: CGRect?) -> some View {
        Path { path in
            path.addRect(CGRect(origin: .zero, size: size).insetBy(dx: -160, dy: -160))
            if let target {
                let radius = step == .capture ? target.height / 2 : 14
                path.addRoundedRect(in: target, cornerSize: CGSize(width: radius, height: radius))
            }
        }
        .fill(Color(red: 0.07, green: 0.11, blue: 0.18).opacity(0.45), style: FillStyle(eoFill: true))
        .contentShape(Rectangle())
        .accessibilityHidden(true)
    }

    private func halo(_ rect: CGRect) -> some View {
        Button(action: activate) {
            let ring = RoundedRectangle(cornerRadius: step == .capture ? rect.height / 2 : 14)
            ring.stroke(.blue.opacity(0.28), lineWidth: 9)
                .overlay { ring.stroke(.white, lineWidth: 3) }
                .overlay { ring.stroke(Color.accentColor.opacity(0.65), lineWidth: 2).padding(-2) }
                .frame(width: rect.width, height: rect.height)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .position(x: rect.midX, y: rect.midY)
        .accessibilityLabel(tr(step.targetLabel))
        .accessibilityIdentifier("welcome.target")
        .disabled(model.busy)
    }

    private var lesson: some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack {
                let progress = tr("mobile.native.tourProgress")
                Text(progress.replacingOccurrences(of: "{step}", with: step.rawValue.formatted()))
                    .font(.custom("InterVariable-TextSemiBold", size: 14, relativeTo: .subheadline))
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 46)
                HStack {
                    if let previous = step.previous {
                        Button { move(to: previous) } label: {
                            PhosphorMark("caret-left", size: 17)
                                .frame(width: 34, height: 34)
                                .background(Color(uiColor: .secondarySystemFill), in: Circle())
                                .frame(width: 44, height: 44)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(tr("command.navigation.goBack"))
                        .accessibilityIdentifier("welcome.back")
                        .disabled(model.busy)
                    }
                    Spacer()
                    WelcomeCloseButton()
                }
            }
            .padding(.horizontal, 5)
            .padding(.top, 4)
            VStack(alignment: .leading, spacing: 6) {
                Text(tr(step.title))
                    .font(.custom("InterTight-Bold", size: 23, relativeTo: .title2))
                    .accessibilityAddTraits(.isHeader)
                Text(tr(step.message))
                    .font(.custom("InterVariable-Text", size: 15, relativeTo: .body))
                    .lineSpacing(4)
                    .foregroundStyle(.secondary)
                Group {
                    if textSize.isAccessibilitySize {
                        VStack(spacing: 6) { actions }
                    } else {
                        HStack(spacing: 8) { actions }
                    }
                }
                .padding(.top, 10)
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 14)
        }
    }

    @ViewBuilder private var actions: some View {
        Button {
            if step.isLast { openSearch() } else { model.finishWelcomeTour() }
        } label: {
            Text(tr(step.isLast ? "mobile.native.tryQuickFind" : "mobile.native.skipTour"))
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .font(.custom("InterVariable-TextMedium", size: 15, relativeTo: .body))
        .accessibilityIdentifier(step.isLast ? "welcome.trySearch" : "welcome.skipTour")
        .disabled(step.isLast && model.busy)
        Button(action: advance) {
            Text(tr(step.isLast ? "mobile.native.openInbox" : "mobile.native.nextStep"))
                .font(.custom("InterVariable-TextSemiBold", size: 15, relativeTo: .body))
                .frame(maxWidth: .infinity, minHeight: 32)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.roundedRectangle(radius: 13))
        .disabled(model.busy)
        .accessibilityIdentifier("welcome.action")
    }

    private func advance() {
        if let next = step.next {
            move(to: next)
        } else {
            model.finishWelcomeTour()
            model.show(.inbox)
        }
    }

    private func move(to next: WelcomeTourStep) {
        guard !model.busy else { return }
        if next == .connect {
            openExampleIfAvailable()
        } else if let openedGuide, model.editor?.note.path == openedGuide {
            self.openedGuide = nil
            model.show(model.scope, archived: model.showArchived)
        }
        model.welcomeStep = next
    }

    /// Never pick an arbitrary personal note on replay, or replace a live draft.
    private func openExampleIfAvailable() {
        guard model.editor == nil, model.active?.id == "getting-started", model.pages.last == .list,
              let guide = model.library["the-properties-panel.md"], !guide.archived else { return }
        openedGuide = guide.path
        model.open(guide)
    }

    private func activate() {
        switch step {
        case .capture:
            model.finishWelcomeTour()
            model.create()
        case .connect:
            model.finishWelcomeTour()
            model.editor?.inspector = true
        case .find: openSearch()
        case .welcome: break
        }
    }

    private func openSearch() {
        model.finishWelcomeTour()
        model.presented = .search
    }
}

private extension WelcomeTourStep {
    var title: String {
        switch self {
        case .welcome, .capture: "mobile.native.tourCapture"
        case .connect: "mobile.native.tourConnect"
        case .find: "mobile.native.tourFind"
        }
    }

    var message: String {
        switch self {
        case .welcome, .capture: "mobile.native.tourCaptureHint"
        case .connect: "mobile.native.tourConnectHint"
        case .find: "mobile.native.tourFindHint"
        }
    }

    var targetLabel: String {
        switch self {
        case .welcome, .capture: "command.note.newNote"
        case .connect: "inspector.title.properties"
        case .find: "mobile.native.quickFind"
        }
    }
}

private struct LessonPosition {
    let target: CGRect?
    let region: CGRect
    let alignment: Alignment

    init(size: CGSize, target: CGRect?, largeText: Bool) {
        let bounds = CGRect(origin: .zero, size: size)
        let width = min(max(0, size.width - 28), largeText ? 480 : 340)
        let center = CGRect(x: (size.width - width) / 2, y: 10, width: width, height: max(0, size.height - 20))
        guard let target, bounds.contains(target), target.width > 20, target.height > 8, !largeText else {
            self.target = nil
            region = center
            alignment = .center
            return
        }
        let halo = target.insetBy(dx: -3, dy: min(-3, (target.height - 44) / 2))
        let above = halo.midY > size.height / 2
        let minY = above ? center.minY : halo.maxY + 16
        let maxY = above ? halo.minY - 16 : center.maxY
        let left = min(max(14, halo.midX - width / 2), size.width - 14 - width)
        self.target = halo
        region = CGRect(x: left, y: minY, width: width, height: max(0, maxY - minY))
        alignment = above ? .bottom : .top
    }
}
