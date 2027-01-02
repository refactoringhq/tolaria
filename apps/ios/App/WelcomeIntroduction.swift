import SwiftUI

struct WelcomeIntroduction: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.colorScheme) private var scheme
    @ScaledMetric(relativeTo: .largeTitle) private var leading: CGFloat = -7
    let explore: () -> Void

    private var sampleVault: Bool { model.active?.id == "getting-started" }

    private var blue: Color { Phosphor.color(scheme == .dark ? "#78A4FF" : "#155DFF") }

    var body: some View {
        GeometryReader { bounds in
            let phone = bounds.size.width < 600
            let height = phone || textSize >= .xxLarge ? bounds.size.height : min(574, bounds.size.height)
            ZStack(alignment: phone ? .bottom : .center) {
                Color.black.opacity(phone ? 0.30 : 0.39).ignoresSafeArea()
                intro(height: height, phone: phone)
                    .frame(width: phone ? bounds.size.width : 438, height: height)
                    .background {
                        RadialGradient(colors: [blue.opacity(0.08), .clear],
                                       center: .top, startRadius: 0, endRadius: 330)
                            .background(Color(uiColor: .systemBackground))
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                    .shadow(color: .black.opacity(0.16), radius: 24, y: 10)
                    .overlay(alignment: .topTrailing) {
                        WelcomeCloseButton().padding(6)
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("welcome.card")
            }
        }
        .tint(blue)
        .ignoresSafeArea(edges: .bottom)
    }

    private func intro(height: CGFloat, phone: Bool) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                WelcomePapers()
                    .padding(.bottom, 18)
                headline
                    .foregroundStyle(scheme == .dark ? Color.white : Phosphor.color("#191B22"))
                    .font(.custom("InterTight-Bold", size: phone ? 42 : 40, relativeTo: .largeTitle))
                    .tracking(textSize.isAccessibilitySize ? 0 : -0.85)
                    .frame(maxWidth: 276)
                    .padding(.bottom, 10)
                    .accessibilityAddTraits(.isHeader)
                Text(tr("mobile.native.welcomeIntro"))
                    .font(.custom("InterVariable-Text", size: 15, relativeTo: .body))
                    .lineSpacing(4)
                    .foregroundStyle(scheme == .dark ? Color.secondary : Phosphor.color("#626574"))
                    .frame(maxWidth: 286)
                    .padding(.bottom, 16)
                Spacer(minLength: 0)
                actions(phone: phone)
            }
            .multilineTextAlignment(.center)
            .padding(.top, phone ? 36 : 56)
            .padding(.horizontal, phone ? 21 : 26)
            .padding(.bottom, phone ? 27 : 18)
            .frame(maxWidth: .infinity, minHeight: height)
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    private var headline: some View {
        let title = tr("onboarding.welcome.title")
        let suffix = " Tolaria"
        return VStack(spacing: leading) {
            if title.hasSuffix(suffix), !textSize.isAccessibilitySize {
                Text(String(title.dropLast(suffix.count)))
                Text(verbatim: "Tolaria")
            } else {
                Text(title)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
    }

    private func actions(phone: Bool) -> some View {
        VStack(spacing: 10) {
            Button { open(.welcomeSetup) } label: {
                Text(tr("mobile.native.getStarted"))
                    .font(.custom("InterVariable-TextSemiBold", size: 15, relativeTo: .body))
                    .frame(maxWidth: .infinity, minHeight: 34)
            }
            .buttonStyle(.borderedProminent)
            .buttonBorderShape(.roundedRectangle(radius: 13))
            .accessibilityIdentifier("welcome.start")
            Button(action: explore) {
                Text(tr(sampleVault ? "mobile.native.exploreSamples" : "mobile.native.welcomeTour"))
                    .frame(maxWidth: .infinity, minHeight: 34)
            }
            .buttonStyle(.bordered)
            .tint(scheme == .dark ? blue : Phosphor.color(phone ? "#637695" : "#A1C2FF"))
            .foregroundStyle(blue)
            .buttonBorderShape(.roundedRectangle(radius: 13))
            .accessibilityIdentifier("welcome.explore")
            Button(tr("mobile.native.hostedSignIn")) { open(.welcomeAccount) }
                .frame(minHeight: 44)
                .accessibilityIdentifier("welcome.account")
        }
        .font(.custom("InterVariable-TextMedium", size: 15, relativeTo: .body))
    }

    private func open(_ destination: Presentation) {
        model.finishWelcomeTour()
        model.presented = destination
    }
}

struct WelcomeCloseButton: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Button { model.finishWelcomeTour() } label: {
            PhosphorMark("x", size: 16)
                .frame(width: 34, height: 34)
                .background(Color(uiColor: .secondarySystemFill), in: Circle())
                .frame(width: 44, height: 44)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(tr("window.close"))
        .accessibilityIdentifier("welcome.skip")
        .keyboardShortcut(.cancelAction)
    }
}

/// The three paper leaves share the brand blue, warm yellow and teal of the Studio illustration.
private struct WelcomePapers: View {
    var body: some View {
        ZStack {
            paper(LinearGradient(colors: [Phosphor.color("#6297FF"), Phosphor.color("#155DFF")],
                                 startPoint: .topLeading, endPoint: .bottomTrailing))
                .rotationEffect(.degrees(-16)).offset(x: -23, y: 6)
            paper(Color(red: 1, green: 0.87, blue: 0.53))
                .overlay {
                    VStack(spacing: 11) {
                        ForEach(0..<8, id: \.self) { _ in
                            Rectangle().fill(.orange.opacity(0.36)).frame(height: 1)
                        }
                    }
                }
                .rotationEffect(.degrees(17)).offset(x: 25, y: 5)
            paper(Color.white)
                .overlay {
                    TolariaDrop().fill(Phosphor.color("#155DFF"), style: FillStyle(eoFill: true))
                        .frame(width: 34, height: 47)
                }
                .rotationEffect(.degrees(-4)).offset(y: -2)
            PhosphorMark("sparkle", size: 26)
                .foregroundStyle(.tint)
                .offset(x: 70, y: -57)
            PhosphorMark("check", size: 18)
                .foregroundStyle(.white)
                .frame(width: 30, height: 30)
                .background(Phosphor.color("#00AC88"), in: Circle())
                .overlay { Circle().strokeBorder(.white, lineWidth: 2) }
                .shadow(color: .teal.opacity(0.26), radius: 5, y: 3)
                .offset(x: -76, y: 46)
        }
        .frame(width: 186, height: 146)
        .dynamicTypeSize(.large)
        .accessibilityHidden(true)
    }

    private func paper(_ tint: some ShapeStyle) -> some View {
        RoundedRectangle(cornerRadius: 14, style: .continuous)
            .fill(tint)
            .frame(width: 86, height: 118)
            .shadow(color: .indigo.opacity(0.18), radius: 9, y: 5)
    }
}
