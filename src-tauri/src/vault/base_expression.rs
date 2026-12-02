//! Tokenizer and parser for the subset of Obsidian Bases filter expressions
//! that Tolaria can evaluate with its saved View filter model.
//!
//! An expression either converts to a [`FilterNode`] or is rejected as a whole;
//! the caller turns a rejection into a View warning.

use super::base_filters::negate_node;
use super::views::{FilterCondition, FilterGroup, FilterNode, FilterOp};

#[derive(Debug, Clone, PartialEq)]
enum Token {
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
enum CompareOp {
    Eq,
    NotEq,
    Greater,
    Less,
    GreaterEq,
    LessEq,
}

#[derive(Debug, Clone, PartialEq)]
enum Literal {
    Str(String),
    Num(String),
    Bool(bool),
    Date(String),
}

#[derive(Debug, Clone, PartialEq)]
enum Operand {
    Property(Vec<String>),
    Call {
        path: Vec<String>,
        args: Vec<Operand>,
    },
    Literal(Literal),
}

type ParseResult<T> = Result<T, ()>;

/// Converts one Bases filter expression into a Tolaria filter node.
pub(super) fn parse_base_expression(source: &str) -> ParseResult<FilterNode> {
    let tokens = tokenize(source)?;
    let mut parser = Parser {
        tokens,
        position: 0,
    };
    let node = parser.parse_or()?;
    if parser.position == parser.tokens.len() {
        Ok(node)
    } else {
        Err(())
    }
}

fn tokenize(source: &str) -> ParseResult<Vec<Token>> {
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

struct Parser {
    tokens: Vec<Token>,
    position: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.position)
    }

    fn advance(&mut self) -> Option<Token> {
        let token = self.tokens.get(self.position).cloned();
        self.position += 1;
        token
    }

    fn eat(&mut self, expected: &Token) -> bool {
        if self.peek() == Some(expected) {
            self.position += 1;
            return true;
        }
        false
    }

    fn expect(&mut self, expected: &Token) -> ParseResult<()> {
        if self.eat(expected) {
            Ok(())
        } else {
            Err(())
        }
    }

    fn parse_or(&mut self) -> ParseResult<FilterNode> {
        let nodes = self.parse_chain(&Token::Or, Self::parse_and)?;
        Ok(collapse_chain(nodes, FilterGroup::Any))
    }

    fn parse_and(&mut self) -> ParseResult<FilterNode> {
        let nodes = self.parse_chain(&Token::And, Self::parse_unary)?;
        Ok(collapse_chain(nodes, FilterGroup::All))
    }

    fn parse_chain(
        &mut self,
        separator: &Token,
        parse_item: fn(&mut Self) -> ParseResult<FilterNode>,
    ) -> ParseResult<Vec<FilterNode>> {
        let mut nodes = vec![parse_item(self)?];
        while self.eat(separator) {
            nodes.push(parse_item(self)?);
        }
        Ok(nodes)
    }

    fn parse_unary(&mut self) -> ParseResult<FilterNode> {
        if self.eat(&Token::Not) {
            let inner = self.parse_unary()?;
            return negate_node(inner).ok_or(());
        }
        if self.eat(&Token::LParen) {
            let inner = self.parse_or()?;
            self.expect(&Token::RParen)?;
            return Ok(inner);
        }
        self.parse_comparison()
    }

    fn parse_comparison(&mut self) -> ParseResult<FilterNode> {
        let left = self.parse_operand()?;
        if let Some(Token::Compare(op)) = self.peek().cloned() {
            self.position += 1;
            let right = self.parse_operand()?;
            return comparison_node(left, op, right);
        }
        truthy_node(left)
    }

    fn parse_operand(&mut self) -> ParseResult<Operand> {
        match self.advance().ok_or(())? {
            Token::Str(value) => Ok(Operand::Literal(Literal::Str(value))),
            Token::Num(value) => Ok(Operand::Literal(Literal::Num(value))),
            Token::Ident(first) => self.parse_path_operand(first),
            _ => Err(()),
        }
    }

    fn parse_path_operand(&mut self, first: String) -> ParseResult<Operand> {
        let mut path = vec![first];
        while self.eat(&Token::Dot) {
            match self.advance() {
                Some(Token::Ident(segment)) => path.push(segment),
                _ => return Err(()),
            }
        }
        if self.eat(&Token::LParen) {
            let args = self.parse_arguments()?;
            return Ok(Operand::Call { path, args });
        }
        Ok(bare_path_operand(path))
    }

    fn parse_arguments(&mut self) -> ParseResult<Vec<Operand>> {
        let mut args = Vec::new();
        if self.eat(&Token::RParen) {
            return Ok(args);
        }
        loop {
            args.push(self.parse_operand()?);
            if self.eat(&Token::RParen) {
                return Ok(args);
            }
            self.expect(&Token::Comma)?;
        }
    }
}

fn collapse_chain(
    mut nodes: Vec<FilterNode>,
    group: fn(Vec<FilterNode>) -> FilterGroup,
) -> FilterNode {
    if nodes.len() == 1 {
        return nodes.remove(0);
    }
    FilterNode::Group(group(nodes))
}

fn bare_path_operand(path: Vec<String>) -> Operand {
    match path.as_slice() {
        [word] if word == "true" => Operand::Literal(Literal::Bool(true)),
        [word] if word == "false" => Operand::Literal(Literal::Bool(false)),
        _ => Operand::Property(path),
    }
}

fn condition(field: String, op: FilterOp, value: Option<serde_yaml::Value>) -> FilterNode {
    FilterNode::Condition(FilterCondition {
        field,
        op,
        value,
        regex: false,
    })
}

/// Maps a Bases property path (`status`, `note.status`, `file.name`) to a Tolaria filter field.
fn property_field(path: &[String]) -> ParseResult<String> {
    match path {
        [name] => Ok(name.clone()),
        [namespace, name] if namespace == "note" => Ok(name.clone()),
        [namespace, name] if namespace == "file" => file_field(name),
        _ => Err(()),
    }
}

fn file_field(name: &str) -> ParseResult<String> {
    match name {
        "name" => Ok("filename".to_string()),
        "tags" => Ok("tags".to_string()),
        _ => Err(()),
    }
}

fn literal_value(literal: &Literal) -> serde_yaml::Value {
    match literal {
        Literal::Str(value) | Literal::Date(value) => serde_yaml::Value::String(value.clone()),
        Literal::Bool(value) => serde_yaml::Value::Bool(*value),
        Literal::Num(value) => serde_yaml::from_str(value).unwrap_or(serde_yaml::Value::Null),
    }
}

/// Reduces an operand that must be a constant (`"x"`, `3`, `date("2025-01-01")`, `today()`).
fn constant(operand: &Operand) -> ParseResult<Literal> {
    match operand {
        Operand::Literal(literal) => Ok(literal.clone()),
        Operand::Call { path, args } => date_constant(path, args),
        Operand::Property(_) => Err(()),
    }
}

fn date_constant(path: &[String], args: &[Operand]) -> ParseResult<Literal> {
    match (path, args) {
        ([name], []) if name == "today" || name == "now" => Ok(Literal::Date("today".to_string())),
        ([name], [Operand::Literal(Literal::Str(value))]) if name == "date" => {
            Ok(Literal::Date(value.clone()))
        }
        _ => Err(()),
    }
}

fn comparison_node(left: Operand, op: CompareOp, right: Operand) -> ParseResult<FilterNode> {
    if let Operand::Property(path) = &left {
        return property_comparison(path, op, constant(&right)?);
    }
    if let Operand::Property(path) = &right {
        return property_comparison(path, mirrored(op), constant(&left)?);
    }
    Err(())
}

fn mirrored(op: CompareOp) -> CompareOp {
    match op {
        CompareOp::Greater => CompareOp::Less,
        CompareOp::Less => CompareOp::Greater,
        CompareOp::GreaterEq => CompareOp::LessEq,
        CompareOp::LessEq => CompareOp::GreaterEq,
        other => other,
    }
}

fn property_comparison(
    path: &[String],
    op: CompareOp,
    literal: Literal,
) -> ParseResult<FilterNode> {
    let field = property_field(path)?;
    let filter_op = comparison_filter_op(op, &literal)?;
    Ok(condition(field, filter_op, Some(literal_value(&literal))))
}

/// `==`/`!=` compare any constant; `<`/`>` only compare against a date, the way Tolaria's
/// `before`/`after` operators do. Inclusive and numeric ordering have no Tolaria equivalent.
fn comparison_filter_op(op: CompareOp, literal: &Literal) -> ParseResult<FilterOp> {
    let is_date = matches!(literal, Literal::Date(_));
    match op {
        CompareOp::Eq => Ok(FilterOp::Equals),
        CompareOp::NotEq => Ok(FilterOp::NotEquals),
        CompareOp::Less if is_date => Ok(FilterOp::Before),
        CompareOp::Greater if is_date => Ok(FilterOp::After),
        _ => Err(()),
    }
}

fn truthy_node(operand: Operand) -> ParseResult<FilterNode> {
    match operand {
        Operand::Property(path) => Ok(condition(
            property_field(&path)?,
            FilterOp::IsNotEmpty,
            None,
        )),
        Operand::Call { path, args } => call_node(&path, &args),
        Operand::Literal(_) => Err(()),
    }
}

fn call_node(path: &[String], args: &[Operand]) -> ParseResult<FilterNode> {
    let (method, target) = path.split_last().ok_or(())?;
    if target == ["file"] {
        return file_method_node(method, args);
    }
    property_method_node(property_field(target)?, method, args)
}

fn string_args(args: &[Operand]) -> ParseResult<Vec<String>> {
    args.iter()
        .map(|arg| match arg {
            Operand::Literal(Literal::Str(value)) => Ok(value.clone()),
            _ => Err(()),
        })
        .collect()
}

fn file_method_node(method: &str, args: &[Operand]) -> ParseResult<FilterNode> {
    let values = string_args(args)?;
    match (method, values.as_slice()) {
        ("hasTag", [_, ..]) => Ok(has_tag_node(&values)),
        ("hasProperty", [name]) => Ok(condition(name.clone(), FilterOp::IsNotEmpty, None)),
        _ => Err(()),
    }
}

fn has_tag_node(tags: &[String]) -> FilterNode {
    let values = tags
        .iter()
        .map(|tag| serde_yaml::Value::String(tag.trim_start_matches('#').to_string()))
        .collect();
    condition(
        "tags".to_string(),
        FilterOp::AnyOf,
        Some(serde_yaml::Value::Sequence(values)),
    )
}

fn property_method_node(field: String, method: &str, args: &[Operand]) -> ParseResult<FilterNode> {
    match (method, args) {
        ("isEmpty", []) => Ok(condition(field, FilterOp::IsEmpty, None)),
        ("contains", [arg]) => {
            let literal = constant(arg)?;
            Ok(condition(
                field,
                FilterOp::Contains,
                Some(literal_value(&literal)),
            ))
        }
        _ => Err(()),
    }
}
