//! Tokenizer for Obsidian Bases filter expressions (see `base_expression`).

use super::base_expression::ParseResult;

#[derive(Debug, Clone, PartialEq)]
pub(super) enum Token {
    Ident(String),
    Str(String),
    Num(String),
    Dot,
    Comma,
    LParen,
    RParen,
    Not,
    And,
    Or,
    Compare(CompareOp),
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum CompareOp {
    Eq,
    NotEq,
    Greater,
    Less,
    GreaterEq,
    LessEq,
}

pub(super) fn tokenize(source: &str) -> ParseResult<Vec<Token>> {
    let chars: Vec<char> = source.chars().collect();
    let mut tokens = Vec::new();
    let mut index = 0;
    while index < chars.len() {
        if chars[index].is_whitespace() {
            index += 1;
            continue;
        }
        let (token, next) = read_token(&chars, index)?;
        tokens.push(token);
        index = next;
    }
    Ok(tokens)
}

fn read_token(chars: &[char], index: usize) -> ParseResult<(Token, usize)> {
    let current = chars[index];
    if let Some(token) = punctuation_token(current) {
        return Ok((token, index + 1));
    }
    if current == '"' || current == '\'' {
        return read_string(chars, index);
    }
    if current.is_ascii_digit() {
        return Ok(read_while(chars, index, is_number_char, Token::Num));
    }
    if is_ident_start(current) {
        return Ok(read_while(chars, index, is_ident_char, Token::Ident));
    }
    read_operator(chars, index)
}

fn punctuation_token(current: char) -> Option<Token> {
    match current {
        '.' => Some(Token::Dot),
        ',' => Some(Token::Comma),
        '(' => Some(Token::LParen),
        ')' => Some(Token::RParen),
        _ => None,
    }
}

fn read_string(chars: &[char], start: usize) -> ParseResult<(Token, usize)> {
    let quote = chars[start];
    let mut value = String::new();
    let mut index = start + 1;
    while index < chars.len() {
        match chars[index] {
            '\\' if index + 1 < chars.len() => {
                value.push(chars[index + 1]);
                index += 2;
            }
            current if current == quote => return Ok((Token::Str(value), index + 1)),
            current => {
                value.push(current);
                index += 1;
            }
        }
    }
    Err(())
}

fn read_while(
    chars: &[char],
    start: usize,
    accepts: fn(char) -> bool,
    build: fn(String) -> Token,
) -> (Token, usize) {
    let end = chars[start..]
        .iter()
        .position(|current| !accepts(*current))
        .map_or(chars.len(), |offset| start + offset);
    (build(chars[start..end].iter().collect()), end)
}

fn is_number_char(current: char) -> bool {
    current.is_ascii_digit() || current == '.'
}

fn is_ident_start(current: char) -> bool {
    current.is_alphabetic() || current == '_'
}

fn is_ident_char(current: char) -> bool {
    current.is_alphanumeric() || current == '_'
}

const OPERATORS: &[(&str, Token)] = &[
    ("==", Token::Compare(CompareOp::Eq)),
    ("!=", Token::Compare(CompareOp::NotEq)),
    (">=", Token::Compare(CompareOp::GreaterEq)),
    ("<=", Token::Compare(CompareOp::LessEq)),
    ("&&", Token::And),
    ("||", Token::Or),
    (">", Token::Compare(CompareOp::Greater)),
    ("<", Token::Compare(CompareOp::Less)),
    ("!", Token::Not),
];

fn read_operator(chars: &[char], index: usize) -> ParseResult<(Token, usize)> {
    let rest: String = chars[index..chars.len().min(index + 2)].iter().collect();
    OPERATORS
        .iter()
        .find(|(symbol, _)| rest.starts_with(symbol))
        .map(|(symbol, token)| (token.clone(), index + symbol.len()))
        .ok_or(())
}
