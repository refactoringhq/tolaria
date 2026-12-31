//! A small block-level Markdown reader: enough structure for a Word document.

/// One block of the note, in reading order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    Heading {
        level: u8,
        text: String,
    },
    Paragraph(String),
    ListItem {
        marker: String,
        depth: usize,
        text: String,
    },
    Quote(String),
    Code(Vec<String>),
    Rule,
}

#[derive(Default)]
struct BlockReader {
    blocks: Vec<Block>,
    paragraph: Vec<String>,
    code: Option<CodeFence>,
}

struct CodeFence {
    fence: String,
    lines: Vec<String>,
}

/// Splits a Markdown body (frontmatter already removed) into blocks.
pub fn read_blocks(body: &str) -> Vec<Block> {
    let mut reader = BlockReader::default();
    for line in body.lines() {
        reader.read_line(line);
    }
    reader.finish()
}

impl BlockReader {
    fn read_line(&mut self, line: &str) {
        if self.read_code_line(line) {
            return;
        }
        let line = Line::new(line);
        if line.trimmed.is_empty() {
            self.flush_paragraph();
            return;
        }
        match structural_block(&line) {
            Some(Structural::Block(block)) => self.push(block),
            Some(Structural::FenceOpen(fence)) => self.open_fence(fence),
            None => self.paragraph.push(line.trimmed.to_string()),
        }
    }

    fn read_code_line(&mut self, line: &str) -> bool {
        let Some(code) = self.code.as_mut() else {
            return false;
        };
        if line.trim_start().starts_with(code.fence.as_str()) {
            let lines = std::mem::take(&mut code.lines);
            self.code = None;
            self.blocks.push(Block::Code(lines));
        } else {
            code.lines.push(line.to_string());
        }
        true
    }

    fn open_fence(&mut self, fence: String) {
        self.flush_paragraph();
        self.code = Some(CodeFence {
            fence,
            lines: Vec::new(),
        });
    }

    fn push(&mut self, block: Block) {
        self.flush_paragraph();
        self.blocks.push(block);
    }

    fn flush_paragraph(&mut self) {
        if self.paragraph.is_empty() {
            return;
        }
        let text = self.paragraph.join(" ");
        self.paragraph.clear();
        self.blocks.push(Block::Paragraph(text));
    }

    fn finish(mut self) -> Vec<Block> {
        if let Some(code) = self.code.take() {
            self.blocks.push(Block::Code(code.lines));
        }
        self.flush_paragraph();
        self.blocks
    }
}

/// One source line, with and without its surrounding whitespace.
struct Line<'a> {
    indent: usize,
    trimmed: &'a str,
}

impl<'a> Line<'a> {
    fn new(raw: &'a str) -> Self {
        let indent = raw.len() - raw.trim_start().len();
        Line {
            indent,
            trimmed: raw.trim(),
        }
    }
}

enum Structural {
    Block(Block),
    FenceOpen(String),
}

type BlockReaderFn = fn(&Line<'_>) -> Option<Block>;

const BLOCK_READERS: [BlockReaderFn; 5] = [heading, rule, quote, list_item, table_row];

fn structural_block(line: &Line<'_>) -> Option<Structural> {
    if let Some(fence) = fence_marker(line) {
        return Some(Structural::FenceOpen(fence));
    }
    BLOCK_READERS
        .into_iter()
        .find_map(|read| read(line))
        .map(Structural::Block)
}

fn fence_marker(line: &Line<'_>) -> Option<String> {
    ["```", "~~~"]
        .into_iter()
        .find(|fence| line.trimmed.starts_with(fence))
        .map(str::to_string)
}

fn is_heading_rest(rest: &str) -> bool {
    rest.is_empty() || rest.starts_with(' ')
}

fn heading(line: &Line<'_>) -> Option<Block> {
    let trimmed = line.trimmed;
    let level = trimmed
        .chars()
        .take_while(|character| *character == '#')
        .count();
    let rest = trimmed.get(level..).filter(|rest| is_heading_rest(rest))?;
    if !(1..=6).contains(&level) {
        return None;
    }
    let text = rest.trim().trim_end_matches('#').trim_end().to_string();
    Some(Block::Heading {
        level: level as u8,
        text,
    })
}

fn is_rule_character(character: char) -> bool {
    matches!(character, '-' | '*' | '_')
}

fn rule(line: &Line<'_>) -> Option<Block> {
    let compact: String = line
        .trimmed
        .chars()
        .filter(|character| !character.is_whitespace())
        .collect();
    let first = compact.chars().next()?;
    let uniform = compact.chars().all(|character| character == first);
    (compact.len() >= 3 && is_rule_character(first) && uniform).then_some(Block::Rule)
}

fn quote(line: &Line<'_>) -> Option<Block> {
    let text = line.trimmed.strip_prefix('>')?;
    Some(Block::Quote(text.trim().to_string()))
}

fn list_item(line: &Line<'_>) -> Option<Block> {
    let (marker, text) = bullet_item(line).or_else(|| ordered_item(line))?;
    Some(Block::ListItem {
        marker,
        depth: line.indent / 2,
        text: task_text(text),
    })
}

fn bullet_item<'a>(line: &Line<'a>) -> Option<(String, &'a str)> {
    ["- ", "* ", "+ "]
        .into_iter()
        .find_map(|prefix| line.trimmed.strip_prefix(prefix))
        .map(|text| ("•".to_string(), text))
}

fn ordered_item<'a>(line: &Line<'a>) -> Option<(String, &'a str)> {
    let trimmed = line.trimmed;
    let digits = trimmed.chars().take_while(char::is_ascii_digit).count();
    if digits == 0 || digits > 9 {
        return None;
    }
    let rest = &trimmed[digits..];
    let text = rest
        .strip_prefix(". ")
        .or_else(|| rest.strip_prefix(") "))?;
    Some((format!("{}.", &trimmed[..digits]), text))
}

fn task_text(text: &str) -> String {
    if let Some(rest) = text.strip_prefix("[ ] ") {
        return format!("☐ {rest}");
    }
    match text
        .strip_prefix("[x] ")
        .or_else(|| text.strip_prefix("[X] "))
    {
        Some(rest) => format!("☑ {rest}"),
        None => text.to_string(),
    }
}

fn table_row(line: &Line<'_>) -> Option<Block> {
    let trimmed = line.trimmed;
    let is_row = trimmed.starts_with('|') && trimmed.ends_with('|');
    is_row.then(|| Block::Code(vec![trimmed.to_string()]))
}
