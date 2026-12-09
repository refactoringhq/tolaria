use super::*;

struct MarkdownEntryData {
    filename: String,
    title: String,
    is_a: Option<String>,
    snippet: String,
    relationships: std::collections::HashMap<String, Vec<String>>,
    belongs_to: Vec<String>,
    related_to: Vec<String>,
    modified_at: Option<u64>,
    created_at: Option<u64>,
    file_size: u64,
    template: Option<String>,
    word_count: u32,
    outgoing_links: Vec<String>,
    properties: std::collections::HashMap<String, serde_json::Value>,
    has_h1: bool,
}

struct MarkdownBody {
    title: String,
    has_h1: bool,
    snippet: String,
    word_count: u32,
}

impl MarkdownBody {
    fn from_content(content: &str, filename: &str) -> Self {
        Self {
            title: derive_markdown_title_from_content(content, filename),
            has_h1: parsing::extract_h1_title(content).is_some(),
            snippet: extract_snippet(content),
            word_count: count_body_words(content),
        }
    }
}

pub(crate) fn parse_md_file_in_vault(
    path: &Path,
    vault_root: &Path,
    git_dates: Option<(u64, u64)>,
) -> Result<VaultEntry, String> {
    let content = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {}", path.display(), e))?;
    let filename = filename_from_path(path);

    let matter = Matter::<YAML>::new();
    let parsed = matter.parse(&content);
    let (frontmatter, mut relationships, properties) = extract_fm_and_rels(parsed.data, &content);

    let body = MarkdownBody::from_content(&content, &filename);
    let outgoing_links = extract_outgoing_links_in_vault(&parsed.content, path, vault_root);
    let (fs_modified, fs_created, file_size) = read_file_metadata(path)?;
    let (modified_at, created_at) = resolve_entry_dates(fs_modified, fs_created, git_dates);
    let is_a = resolve_is_a(frontmatter.is_a.clone());
    let template = resolve_template(&frontmatter, is_a.as_deref(), &body.title, &parsed.content);

    insert_type_relationship(&mut relationships, is_a.as_deref());

    let belongs_to = preferred_relationship_refs(&relationships, "belongs_to", "Belongs to");
    let related_to = preferred_relationship_refs(&relationships, "related_to", "Related to");

    build_entry(
        path,
        frontmatter,
        MarkdownEntryData {
            filename,
            title: body.title,
            is_a,
            snippet: body.snippet,
            relationships,
            belongs_to,
            related_to,
            modified_at,
            created_at,
            file_size,
            template,
            word_count: body.word_count,
            outgoing_links,
            properties,
            has_h1: body.has_h1,
        },
    )
}

fn resolve_template(
    frontmatter: &Frontmatter,
    is_a: Option<&str>,
    title: &str,
    body: &str,
) -> Option<String> {
    TypeTemplateSource {
        explicit_template: frontmatter
            .template
            .clone()
            .map(|value| value.into_scalar().unwrap_or_default()),
        is_a,
        title,
        body,
    }
    .resolve()
}

fn build_entry(
    path: &Path,
    frontmatter: Frontmatter,
    data: MarkdownEntryData,
) -> Result<VaultEntry, String> {
    let entry = VaultEntry {
        path: path.to_string_lossy().to_string(),
        filename: data.filename,
        title: data.title,
        is_a: data.is_a,
        snippet: data.snippet,
        relationships: data.relationships,
        belongs_to: data.belongs_to,
        related_to: data.related_to,
        modified_at: data.modified_at,
        created_at: data.created_at,
        file_size: data.file_size,
        template: data.template,
        word_count: data.word_count,
        outgoing_links: data.outgoing_links,
        properties: data.properties,
        has_h1: data.has_h1,
        file_kind: "markdown".to_string(),
        ..VaultEntry::default()
    };
    Ok(apply_markdown_frontmatter(entry, frontmatter))
}
