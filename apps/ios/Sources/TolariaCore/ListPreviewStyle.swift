/// The user's line count wins over device defaults. Hide images at accessibility sizes
/// without overwriting the preference used when the text size comes back down.
struct ListPreviewStyle {
    let lineLimit: Int
    let showsImages: Bool

    init(lines: Int, images: Bool, tablet: Bool, accessibilityText: Bool) {
        let standard = tablet ? 2 : 1
        let fallback = accessibilityText ? 3 : standard
        lineLimit = (1...3).contains(lines) ? lines : fallback
        showsImages = images && !accessibilityText
    }
}
