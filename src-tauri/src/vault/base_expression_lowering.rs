//! Lowers parsed Bases operands (properties, calls, constants) to Tolaria filter nodes.

use super::base_expression::ParseResult;
use super::base_expression_tokens::CompareOp;
use super::views::{FilterCondition, FilterNode, FilterOp};

#[derive(Debug, Clone, PartialEq)]
pub(super) enum Literal {
    Str(String),
    Num(String),
    Bool(bool),
    Date(String),
}

#[derive(Debug, Clone, PartialEq)]
pub(super) enum Operand {
    Property(Vec<String>),
    Call {
        path: Vec<String>,
        args: Vec<Operand>,
    },
    Literal(Literal),
}

pub(super) fn bare_path_operand(path: Vec<String>) -> Operand {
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

pub(super) fn comparison_node(
    left: Operand,
    op: CompareOp,
    right: Operand,
) -> ParseResult<FilterNode> {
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

pub(super) fn truthy_node(operand: Operand) -> ParseResult<FilterNode> {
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
