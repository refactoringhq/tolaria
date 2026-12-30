import SwiftUI

/// Progressive spotlight onboarding inspired by Things 3: starts with a calm
/// centered Welcome card, then highlights Tolaria's core workflow step by step
/// with crisp blue rounded halos and anchored pointer popovers.
struct WelcomeTour: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    let step: WelcomeTourStep

    var body: some View {
        ZStack {
            Color(uiColor: .systemGroupedBackground)
                .ignoresSafeArea()
            VStack(spacing: 0) {
                stage
                    .frame(maxWidth: 400, maxHeight: .infinity)
                    .padding(.horizontal, 20)
                progressDots
                    .padding(.bottom, 18)
            }
        }
        .workspaceSheet()
        .accessibilityAddTraits(.isModal)
        .background {
            Button(tr("mobile.native.welcomeSkip")) { model.finishWelcomeTour() }
                .keyboardShortcut(.cancelAction)
                .frame(width: 0, height: 0)
                .clipped()
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder private var stage: some View {
        switch step {
        case .welcome:
            welcomeCard
        case .inbox:
            inboxSpotlight
        case .structure:
            structureSpotlight
        case .vaults:
            vaultsSpotlight
        }
    }

    private var welcomeCard: some View {
        VStack(spacing: 14) {
            Spacer()
            TolariaCard(cornerRadius: 28) {
                VStack(spacing: 18) {
                    HStack(spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(Color.accentColor)
                            PhosphorMark("files", size: 22).foregroundStyle(.white)
                        }
                        .frame(width: 40, height: 40)
                        Text(verbatim: "Tolaria")
                            .font(.largeTitle.weight(.bold))
                            .tracking(-0.8)
                    }
                    .padding(.top, 6)
                    Text(tr("mobile.native.welcomeBody"))
                        .font(.body)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    ctaButton(tr("mobile.native.welcomeStart"))
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 26)
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("welcome.card")
            skipButton
            Spacer()
        }
    }

    private var inboxSpotlight: some View {
        VStack(spacing: 0) {
            Spacer().frame(maxHeight: 54)
            spotlightGroup(highlighted: true) {
                WelcomeSpotlightRow(title: tr("sidebar.nav.inbox"), icon: "tray", tint: .accentColor,
                                    count: model.count(for: .inbox))
            }
            WelcomePointerCard(
                title: tr("mobile.native.welcomeInboxTitle"),
                bodyText: tr("mobile.native.welcomeInboxBody"),
                actionLabel: tr("onboarding.ai.continue"),
                beakAlignment: .center,
                action: advance
            )
            .padding(.top, 10)
            skipButton.padding(.top, 12)
            Spacer()
        }
    }

    private var structureSpotlight: some View {
        VStack(spacing: 8) {
            Spacer().frame(maxHeight: 36)
            spotlightGroup(highlighted: false) {
                WelcomeSpotlightRow(title: tr("sidebar.nav.inbox"), icon: "tray", tint: .accentColor,
                                    count: model.count(for: .inbox))
            }
            spotlightGroup(highlighted: true) {
                VStack(spacing: 0) {
                    WelcomeSpotlightRow(title: tr("sidebar.nav.allNotes"), icon: "files", tint: .accentColor,
                                        count: model.count(for: .all))
                    WelcomeSpotlightRow(title: sidebarHeading("sidebar.group.favorites"), icon: "star", tint: .orange,
                                        filled: true, count: model.favoriteRows.count)
                    WelcomeSpotlightRow(title: sidebarHeading("sidebar.group.views"), icon: "funnel-simple",
                                        tint: .green, count: model.savedViews.count)
                    WelcomeSpotlightRow(title: sidebarHeading("sidebar.group.types"), icon: "cube", tint: .purple,
                                        count: model.typeCatalog.visible.count)
                }
            }
            WelcomePointerCard(
                title: tr("mobile.native.welcomeStructureTitle"),
                bodyText: tr("mobile.native.welcomeStructureBody"),
                actionLabel: tr("onboarding.ai.continue"),
                beakAlignment: .center,
                action: advance
            )
            .padding(.top, 4)
            skipButton.padding(.top, 6)
            Spacer()
        }
    }

    private var vaultsSpotlight: some View {
        VStack(spacing: 0) {
            HStack {
                PhosphorMark("gear-six", size: 20)
                    .foregroundStyle(.secondary.opacity(0.55))
                    .frame(width: 40, height: 40)
                Spacer()
                HStack(spacing: 7) {
                    PhosphorMark("folder-open", size: 19).foregroundStyle(.tint)
                    Text(verbatim: model.active?.label ?? tr("menu.vault"))
                        .font(.body.weight(.semibold))
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .background(Color(uiColor: .secondarySystemGroupedBackground), in: Capsule())
                .overlay { Capsule().strokeBorder(Color.accentColor, lineWidth: 2) }
                .shadow(color: Color.accentColor.opacity(0.18), radius: 8, y: 2)
            }
            .padding(.top, 12)
            WelcomePointerCard(
                title: tr("mobile.native.welcomeVaultsTitle"),
                bodyText: tr("mobile.native.welcomeVaultsBody"),
                actionLabel: tr("mobile.native.welcomeFinish"),
                beakAlignment: .trailing,
                action: advance
            )
            .padding(.top, 10)
            Spacer()
        }
    }

    private func spotlightGroup<Content: View>(highlighted: Bool, @ViewBuilder content: () -> Content) -> some View {
        content()
            .padding(.horizontal, 6)
            .padding(.vertical, 4)
            .background(
                highlighted ? Color(uiColor: .secondarySystemGroupedBackground).opacity(0.9) : Color.clear,
                in: RoundedRectangle(cornerRadius: 16, style: .continuous)
            )
            .overlay {
                if highlighted {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(Color.accentColor, lineWidth: 2)
                }
            }
            .shadow(color: highlighted ? Color.accentColor.opacity(0.14) : .clear, radius: 10, y: 2)
    }

    private func ctaButton(_ title: String) -> some View {
        Button(action: advance) {
            Text(title)
                .font(.body.weight(.semibold))
                .frame(maxWidth: .infinity, minHeight: 38)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .accessibilityIdentifier("welcome.action")
    }

    private var skipButton: some View {
        Button(tr("mobile.native.welcomeSkip")) {
            withAnimation(reduced ? nil : .snappy(duration: 0.24)) { model.finishWelcomeTour() }
        }
        .font(.subheadline.weight(.medium))
        .foregroundStyle(.secondary)
        .frame(minHeight: 44)
        .accessibilityIdentifier("welcome.skip")
    }

    private var progressDots: some View {
        HStack(spacing: 6) {
            ForEach(WelcomeTourStep.allCases, id: \.self) { item in
                Capsule()
                    .fill(item == step ? Color.accentColor : Color(uiColor: .tertiaryLabel))
                    .frame(width: item == step ? 20 : 6, height: 6)
            }
        }
        .animation(reduced ? nil : .snappy(duration: 0.24), value: step)
        .accessibilityHidden(true)
    }

    private func advance() {
        withAnimation(reduced ? nil : .spring(response: 0.34, dampingFraction: 0.86)) {
            if let next = step.next {
                model.welcomeStep = next
            } else {
                model.finishWelcomeTour()
            }
        }
    }
}

private struct WelcomeSpotlightRow: View {
    let title: String
    let icon: String
    let tint: Color
    var filled = false
    let count: Int

    var body: some View {
        HStack(spacing: 12) {
            PhosphorMark(icon, size: 22, filled: filled)
                .foregroundStyle(tint)
                .frame(width: 28)
            Text(title).font(.body.weight(.semibold))
            Spacer()
            if count > 0 {
                Text(count, format: .number)
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 10)
    }
}

private struct WelcomePointerCard: View {
    @Environment(\.colorScheme) private var scheme
    let title: String
    let bodyText: String
    let actionLabel: String
    let beakAlignment: HorizontalAlignment
    let action: () -> Void

    private var surface: Color {
        scheme == .dark ? Color(uiColor: .secondarySystemGroupedBackground) : Color(uiColor: .systemBackground)
    }

    var body: some View {
        VStack(alignment: beakAlignment, spacing: -1) {
            PointerBeak()
                .fill(surface)
                .frame(width: 22, height: 11)
                .padding(.horizontal, beakAlignment == .trailing ? 38 : 0)
            TolariaCard(cornerRadius: 26) {
                VStack(alignment: .leading, spacing: 10) {
                    Text(title)
                        .font(.headline)
                    Text(bodyText)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    Button(action: action) {
                        Text(actionLabel)
                            .font(.body.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 38)
                    }
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .padding(.top, 6)
                    .accessibilityIdentifier("welcome.action")
                }
                .padding(20)
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("welcome.card")
        }
    }
}

private struct PointerBeak: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.addQuadCurve(
            to: CGPoint(x: rect.midX, y: rect.minY),
            control: CGPoint(x: rect.midX - rect.width * 0.16, y: rect.maxY)
        )
        path.addQuadCurve(
            to: CGPoint(x: rect.maxX, y: rect.maxY),
            control: CGPoint(x: rect.midX + rect.width * 0.16, y: rect.maxY)
        )
        path.closeSubpath()
        return path
    }
}
