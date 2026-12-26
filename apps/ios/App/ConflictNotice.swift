import SwiftUI

struct ConflictNotice: View {
    @Environment(Workspace.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.dynamicTypeSize) private var size

    private var visible: ConflictNotices.Notice? {
        guard let notice = model.conflicts.pending, notice.vaultID == model.active?.id,
              model.foreground, !model.loading, !model.busy, model.presented == nil,
              model.failed == nil, model.feedback == nil, !model.syncInteraction.defersTransfer,
              model.editor?.export == nil, model.editor?.inspector != true,
              model.editor?.focused != true else { return nil }
        return notice
    }

    var body: some View {
        let notice = visible
        Group {
            if let notice {
                card(notice)
                    .id(notice.id)
                    .transition(reduced ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                    .task(id: voiceOver || size.isAccessibilitySize) { await announce(notice) }
            }
        }
        .padding(.horizontal, 12)
        .padding(.bottom, 58)
        .animation(reduced ? .easeOut(duration: 0.15) : .snappy(duration: 0.32), value: notice)
    }

    private func announce(_ notice: ConflictNotices.Notice) async {
        UIAccessibility.post(notification: .announcement, argument: tr("mobile.native.conflictNotice"))
        guard !voiceOver, !size.isAccessibilitySize else { return }
        do { try await Task.sleep(for: .seconds(10)) } catch { return }
        guard !Task.isCancelled, visible == notice else { return }
        model.conflicts.dismiss(notice)
    }

    private func card(_ notice: ConflictNotices.Notice) -> some View {
        ViewThatFits(in: .vertical) {
            content(notice).fixedSize(horizontal: false, vertical: true)
            ScrollView { content(notice) }.frame(maxHeight: 240)
        }
        .padding(.leading, 14)
        .padding(.trailing, 4)
        .frame(maxWidth: 480)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: .black.opacity(0.12), radius: 8, y: 3)
        .accessibilityElement(children: .contain)
    }

    private func content(_ notice: ConflictNotices.Notice) -> some View {
        HStack(alignment: .top, spacing: 10) {
            if !size.isAccessibilitySize {
                Image(systemName: "exclamationmark.icloud")
                    .font(.title3.weight(.medium))
                    .foregroundStyle(.orange)
                    .accessibilityHidden(true)
                    .padding(.top, 12)
            }
            VStack(alignment: .leading, spacing: 0) {
                Text(tr("mobile.native.conflictNotice"))
                    .font(.subheadline.weight(.medium))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 12)
                    .accessibilityIdentifier("vault-sync-notice")
                Button {
                    guard visible == notice, model.conflicts.dismiss(notice) else { return }
                    model.state.telemetry.capture(.conflictNotice(.review))
                    model.presented = .sync
                } label: {
                    Text(tr("mobile.sync.review"))
                        .font(.subheadline.bold())
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityIdentifier("vault-notice-manage")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button {
                guard model.conflicts.dismiss(notice) else { return }
                model.state.telemetry.capture(.conflictNotice(.dismiss))
            } label: {
                Image(systemName: "xmark.circle.fill")
                    .symbolRenderingMode(.hierarchical)
                    .font(.title3)
                    .foregroundStyle(.secondary)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(tr("update.dismiss"))
            .accessibilityIdentifier("vault-notice-dismiss")
        }
    }
}
