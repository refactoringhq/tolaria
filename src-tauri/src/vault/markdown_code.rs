struct FenceLine<'a> {
    raw: &'a str,
    text: &'a str,
}

impl FenceLine<'_> {
    fn indentation_and_rest(&self) -> (usize, &str) {
        let rest = self.text.trim_start_matches(' ');
        (self.text.len() - rest.len(), rest)
    }

    fn opening(&self) -> Option<(char, usize)> {
        let (indentation, rest) = self.indentation_and_rest();
        let marker = rest.chars().next()?;
        let length = rest
            .chars()
            .take_while(|character| *character == marker)
            .count();
        (indentation <= 3
            && length >= 3
            && matches!(marker, '`' | '~')
            && !(marker == '`' && rest[length..].contains('`')))
        .then_some((marker, length))
    }

    fn closes(&self, marker: char, minimum: usize) -> bool {
        let (indentation, rest) = self.indentation_and_rest();
        let length = rest
            .chars()
            .take_while(|character| *character == marker)
            .count();
        indentation <= 3 && length >= minimum && rest[length..].trim().is_empty()
    }
}

pub(super) fn strip_fenced_code(content: &str) -> String {
    let mut output = String::with_capacity(content.len());
    let mut fence: Option<(char, usize)> = None;
    for raw in content.split_inclusive('\n') {
        let line = FenceLine {
            raw,
            text: raw.trim_end_matches(['\r', '\n']),
        };
        match fence {
            Some((marker, minimum)) if line.closes(marker, minimum) => fence = None,
            Some(_) => {}
            None => match line.opening() {
                Some(opening) => fence = Some(opening),
                None => output.push_str(line.raw),
            },
        }
    }
    output
}
