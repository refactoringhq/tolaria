import SwiftUI

/// The editable source remains the accessible fallback and the only persisted representation.
struct MarkdownPreview: View {
    let kind: PreviewKind
    let source: String
    @Environment(\.colorScheme) private var scheme
    @State private var result: (request: PreviewRequest, image: UIImage)?

    var body: some View {
        let request = PreviewRequest(kind: kind, source: source, dark: scheme == .dark)
        ZStack {
            if let result, result.request == request {
                Image(uiImage: result.image)
                    .resizable()
                    .scaledToFit()
                    .frame(maxWidth: result.image.size.width, maxHeight: heightLimit)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .accessibilityHidden(true)
            }
        }
        .allowsHitTesting(false)
        .task(id: request) { await update(request) }
    }

    private var heightLimit: CGFloat {
        switch kind {
        case .inlineMath: 52
        case .displayMath: 130
        case .mermaid: 220
        }
    }

    private func update(_ request: PreviewRequest) async {
        result = nil
        guard request.isValid else { return }
        do {
            try await Task.sleep(for: .milliseconds(260))
        } catch {
            return
        }
        guard let image = await PreviewRenderer.image(for: request), !Task.isCancelled else { return }
        result = (request, image)
    }
}
