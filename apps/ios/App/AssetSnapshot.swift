import SwiftUI

struct AssetSnapshot: Sendable {
    let vaultID: String
    let file: PreparedFile
    var image: CGImage?
    var text: String?
    var sheet = false
    var draft: DraftBuffer?
    var csv: CSVDocument?

    init(asset: AssetReference, vault: Vault) throws {
        vaultID = vault.id
        file = try PreparedFile(asset: asset, root: vault.root)
        try Task.checkCancellation()
        if asset.kind == .image {
            image = AssetImage.thumbnail(file, maxDimension: 4096)
        } else if asset.kind == .text {
            let bytes = try file.textBytes()
            guard !bytes.contains(0), let raw = String(data: bytes, encoding: .utf8) else { return }
            draft = asset.draft(data: bytes)
            let note = Note(path: asset.path, source: raw, modified: .distantPast)
            sheet = note.displaysAsSheet
            text = sheet ? note.body : raw
            if !sheet, let draft, asset.name.lowercased().hasSuffix(".csv") {
                csv = CSVDocument(file: draft.text)
            }
        }
    }
}
