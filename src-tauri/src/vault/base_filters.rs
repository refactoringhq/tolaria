//! Converts the `filters` tree of an Obsidian Bases file (`and` / `or` / `not`
//! groups of expression strings) into Tolaria's saved View filter model.

use serde::Serialize;

use super::base_expression::parse_base_expression;
use super::views::{FilterCondition, FilterGroup, FilterNode, FilterOp};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BaseViewWarningKind {
    /// The `.base` file is not valid YAML or not a Bases document.
    InvalidFile,
    /// A filter Tolaria cannot evaluate; it matches no notes.
    UnsupportedFilter,
    /// A formula; Tolaria does not evaluate formulas.
    UnsupportedFormula,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct BaseViewWarning {
    pub kind: BaseViewWarningKind,
    pub expression: String,
}

impl BaseViewWarning {
    pub(super) fn new(kind: BaseViewWarningKind, expression: impl Into<String>) -> Self {
        Self {
            kind,
            expression: expression.into(),
        }
    }
}

/// A filter node that never matches. Unsupported filters become this node, so a
/// View never shows notes its `.base` file would have excluded.
pub(super) fn never_matches() -> FilterNode {
    FilterNode::Group(FilterGroup::Any(Vec::new()))
}

fn is_never_matches(node: &FilterNode) -> bool {
    matches!(node, FilterNode::Group(FilterGroup::Any(nodes)) if nodes.is_empty())
}

/// Logical negation of a filter node, or `None` when Tolaria has no exact inverse.
pub(super) fn negate_node(node: FilterNode) -> Option<FilterNode> {
    if is_never_matches(&node) {
        return None;
    }
    match node {
        FilterNode::Condition(condition) => negate_condition(condition).map(FilterNode::Condition),
        FilterNode::Group(group) => negate_group(group).map(FilterNode::Group),
    }
}

fn negate_condition(condition: FilterCondition) -> Option<FilterCondition> {
    let op = inverse_op(&condition.op)?;
    Some(FilterCondition { op, ..condition })
}

/// Operators with an exact logical inverse, as `(op, inverse)` pairs.
const INVERSE_OPS: [(FilterOp, FilterOp); 4] = [
    (FilterOp::Equals, FilterOp::NotEquals),
    (FilterOp::Contains, FilterOp::NotContains),
    (FilterOp::AnyOf, FilterOp::NoneOf),
    (FilterOp::IsEmpty, FilterOp::IsNotEmpty),
];

fn same_op(left: &FilterOp, right: &FilterOp) -> bool {
    std::mem::discriminant(left) == std::mem::discriminant(right)
}

/// `before` / `after` have no inverse: a note without the date matches neither.
fn inverse_op(op: &FilterOp) -> Option<FilterOp> {
    INVERSE_OPS.iter().find_map(|(positive, negative)| {
        if same_op(op, positive) {
            Some(negative.clone())
        } else if same_op(op, negative) {
            Some(positive.clone())
        } else {
            None
        }
    })
}

fn negate_group(group: FilterGroup) -> Option<FilterGroup> {
    match group {
        FilterGroup::All(nodes) => negate_all(nodes).map(FilterGroup::Any),
        FilterGroup::Any(nodes) => negate_all(nodes).map(FilterGroup::All),
    }
}

fn negate_all(nodes: Vec<FilterNode>) -> Option<Vec<FilterNode>> {
    nodes.into_iter().map(negate_node).collect()
}

/// Converts one Bases filter (a string or an `and`/`or`/`not` mapping). Parts that
/// Tolaria cannot evaluate are replaced by [`never_matches`] and reported in `warnings`.
pub(super) fn convert_base_filter(
    value: &serde_yaml::Value,
    warnings: &mut Vec<BaseViewWarning>,
) -> FilterNode {
    match value {
        serde_yaml::Value::String(expression) => convert_expression(expression, warnings),
        serde_yaml::Value::Mapping(mapping) => convert_group(mapping, value, warnings),
        _ => unsupported(value, warnings),
    }
}

fn convert_expression(expression: &str, warnings: &mut Vec<BaseViewWarning>) -> FilterNode {
    parse_base_expression(expression).unwrap_or_else(|()| {
        warnings.push(BaseViewWarning::new(
            BaseViewWarningKind::UnsupportedFilter,
            expression.trim(),
        ));
        never_matches()
    })
}

fn convert_group(
    mapping: &serde_yaml::Mapping,
    value: &serde_yaml::Value,
    warnings: &mut Vec<BaseViewWarning>,
) -> FilterNode {
    let Some((key, children)) = single_group_entry(mapping) else {
        return unsupported(value, warnings);
    };
    let nodes: Vec<FilterNode> = children
        .iter()
        .map(|child| convert_base_filter(child, warnings))
        .collect();
    match key {
        "and" => FilterNode::Group(FilterGroup::All(nodes)),
        "or" => FilterNode::Group(FilterGroup::Any(nodes)),
        _ => negate_children(nodes, value, warnings),
    }
}

fn single_group_entry(mapping: &serde_yaml::Mapping) -> Option<(&str, &serde_yaml::Sequence)> {
    if mapping.len() != 1 {
        return None;
    }
    let (key, children) = mapping.iter().next()?;
    let key = key
        .as_str()
        .filter(|key| ["and", "or", "not"].contains(key))?;
    Some((key, children.as_sequence()?))
}

/// `not: [a, b]` keeps notes that match none of the children.
fn negate_children(
    nodes: Vec<FilterNode>,
    value: &serde_yaml::Value,
    warnings: &mut Vec<BaseViewWarning>,
) -> FilterNode {
    match negate_node(FilterNode::Group(FilterGroup::Any(nodes))) {
        Some(node) => node,
        None => unsupported(value, warnings),
    }
}

fn unsupported(value: &serde_yaml::Value, warnings: &mut Vec<BaseViewWarning>) -> FilterNode {
    let expression = serde_yaml::to_string(value).unwrap_or_default();
    warnings.push(BaseViewWarning::new(
        BaseViewWarningKind::UnsupportedFilter,
        expression.trim(),
    ));
    never_matches()
}
