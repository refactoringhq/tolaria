//! Parser for the subset of Obsidian Bases filter expressions that Tolaria can
//! evaluate with its saved View filter model.
//!
//! An expression either converts to a [`FilterNode`] or is rejected as a whole;
//! the caller turns a rejection into a View warning.

use super::base_expression_lowering::{
    bare_path_operand, comparison_node, truthy_node, Literal, Operand,
};
use super::base_expression_tokens::{tokenize, Token};
use super::base_filters::negate_node;
use super::views::{FilterGroup, FilterNode};

pub(super) type ParseResult<T> = Result<T, ()>;

/// Deepest `!`, parenthesis or call nesting accepted, so a hostile `.base` file cannot
/// exhaust the stack.
const MAX_NESTING: usize = 32;

/// Converts one Bases filter expression into a Tolaria filter node.
pub(super) fn parse_base_expression(source: &str) -> ParseResult<FilterNode> {
    let tokens = tokenize(source)?;
    let mut parser = Parser {
        tokens,
        position: 0,
        depth: 0,
    };
    let node = parser.parse_or()?;
    if parser.position == parser.tokens.len() {
        Ok(node)
    } else {
        Err(())
    }
}

struct Parser {
    tokens: Vec<Token>,
    position: usize,
    depth: usize,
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

    fn nested<T>(&mut self, parse: fn(&mut Self) -> ParseResult<T>) -> ParseResult<T> {
        if self.depth >= MAX_NESTING {
            return Err(());
        }
        self.depth += 1;
        let result = parse(self);
        self.depth -= 1;
        result
    }

    fn parse_unary(&mut self) -> ParseResult<FilterNode> {
        if self.eat(&Token::Not) {
            let inner = self.nested(Self::parse_unary)?;
            return negate_node(inner).ok_or(());
        }
        if self.eat(&Token::LParen) {
            let inner = self.nested(Self::parse_or)?;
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
            let args = self.nested(Self::parse_arguments)?;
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
