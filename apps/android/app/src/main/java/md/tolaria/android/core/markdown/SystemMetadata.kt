package md.tolaria.android.core.markdown

/**
 * Single source of truth for Tolaria system metadata and frontmatter key aliases,
 * matching src/utils/systemMetadata.ts and apps/mobile/src/workspace/localVaultFrontmatter.ts.
 */
object SystemMetadata {
    val systemAliasGroups: Map<String, List<String>> = mapOf(
        "_archived" to listOf("_archived", "archived"),
        "_favorite" to listOf("_favorite", "favorite"),
        "_favorite_index" to listOf("_favorite_index", "favorite_index", "favorite index"),
        "_icon" to listOf("_icon", "icon"),
        "_list_properties_display" to listOf("_list_properties_display"),
        "_organized" to listOf("_organized"),
        "_order" to listOf("_order", "order"),
        "_pinned_properties" to listOf("_pinned_properties"),
        "_sidebar_label" to listOf("_sidebar_label", "sidebar_label", "sidebar label"),
        "_sort" to listOf("_sort", "sort"),
        "_width" to listOf("_width", "width"),
        "_display" to listOf("_display"),
    )

    private val frontmatterAliasGroups: Map<String, List<String>> = systemAliasGroups + mapOf(
        "title" to listOf("title"),
        "type" to listOf("type", "is_a", "is a"),
        "aliases" to listOf("aliases"),
        "status" to listOf("status"),
        "tags" to listOf("tags"),
        "color" to listOf("color", "_color"),
        "template" to listOf("template"),
        "view" to listOf("view"),
        "visible" to listOf("visible"),
        "belongs_to" to listOf("belongs_to", "belongs to"),
        "related_to" to listOf("related_to", "related to"),
    )

    private val mobileWriteKeys = setOf(
        "type", "title", "status", "tags", "_archived", "_favorite", "_favorite_index",
        "_icon", "_order", "_sidebar_label", "_sort", "_width", "_organized",
    )

    private val canonicalByAlias: Map<String, String> = buildMap {
        for ((canonical, aliases) in frontmatterAliasGroups) {
            for (alias in aliases) {
                put(normalizeKey(alias), canonical)
            }
        }
    }

    private val mobileCanonicalByAlias: Map<String, String> = buildMap {
        for ((canonical, aliases) in frontmatterAliasGroups) {
            if (canonical in mobileWriteKeys) {
                for (alias in aliases) {
                    put(normalizeKey(alias), canonical)
                }
            }
        }
    }

    val reservedKeys: Set<String> = setOf(
        "archived", "is_a", "status", "_archived", "_color", "_favorite", "_favorite_index",
        "_icon", "_list_properties_display", "_order", "_organized", "_sidebar_label",
        "_sort", "_width", "_display", "_format", "_sheet", "aliases", "color", "favorite",
        "favorite_index", "icon", "order", "sidebar_label", "sort", "template", "title",
        "type", "tags", "view", "visible", "width",
    )

    fun normalizeKey(key: String): String =
        key.trim().lowercase().replace(Regex("\\s+"), "_")

    fun canonicalKey(key: String): String {
        val norm = normalizeKey(key)
        return canonicalByAlias[norm] ?: norm
    }

    fun canonicalWriteKey(key: String): String {
        val norm = normalizeKey(key)
        return mobileCanonicalByAlias[norm] ?: norm
    }

    fun isWriteAlias(key: String): Boolean =
        mobileCanonicalByAlias.containsKey(normalizeKey(key))

    fun isReservedKey(key: String): Boolean {
        val canonical = canonicalKey(key)
        return canonical.startsWith("_") || canonical in reservedKeys
    }

    fun isRelationshipKey(key: String): Boolean {
        val norm = normalizeKey(key)
        return norm == "belongs_to" || norm == "related_to" || norm == "has"
    }

    fun humanizeKey(key: String): String =
        key.replace(Regex("[_-]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .split(' ')
            .filter { it.isNotEmpty() }
            .joinToString(" ") { word -> word.replaceFirstChar { it.uppercase() } }
}
