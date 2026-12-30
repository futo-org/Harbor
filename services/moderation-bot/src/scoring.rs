//! Which report categories an Azure Content Safety response calls for.

use polycentric_sdk::proto::ReportCategory;
use serde_json::Value;

/// Top of Azure's default (FourSeverityLevels) severity scale.
const MAX_SEVERITY: i64 = 6;

/// A report category and the Azure category + inclusive severity band that
/// triggers it.
struct Rule {
    report: ReportCategory,
    category: &'static str,
    min: i64,
    max: i64,
}

/// `Sexual` maps to two bands; the remaining categories use a single
/// `>= 4` threshold.
const RULES: &[Rule] = &[
    Rule {
        report: ReportCategory::Hate,
        category: "Hate",
        min: 4,
        max: MAX_SEVERITY,
    },
    Rule {
        report: ReportCategory::SelfHarm,
        category: "SelfHarm",
        min: 4,
        max: MAX_SEVERITY,
    },
    Rule {
        report: ReportCategory::SexuallySuggestive,
        category: "Sexual",
        min: 2,
        max: 4,
    },
    Rule {
        report: ReportCategory::SexuallyExplicit,
        category: "Sexual",
        min: 5,
        max: MAX_SEVERITY,
    },
    Rule {
        report: ReportCategory::Violence,
        category: "Violence",
        min: 4,
        max: MAX_SEVERITY,
    },
];

/// The categories to report the scored content for. `response` holds the
/// Azure results: `{"text": <result or null>, "images": [<result>...]}`.
pub fn report_categories(response: &Value) -> Vec<ReportCategory> {
    RULES
        .iter()
        .filter(|rule| (rule.min..=rule.max).contains(&max_severity(response, rule.category)))
        .map(|rule| rule.report)
        .collect()
}

/// Highest severity reported for `category` across the text result and all
/// image results. Absent/malformed entries contribute nothing.
fn max_severity(response: &Value, category: &str) -> i64 {
    let text = response.get("text").into_iter();
    let images = response
        .get("images")
        .and_then(Value::as_array)
        .map(|a| a.as_slice())
        .unwrap_or(&[])
        .iter();

    text.chain(images)
        .map(|result| severity_in(result, category))
        .max()
        .unwrap_or(0)
}

/// Severity for `category` within a single Azure analysis result's
/// `categoriesAnalysis` array, or 0 if not present.
fn severity_in(result: &Value, category: &str) -> i64 {
    result
        .get("categoriesAnalysis")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|entry| entry.get("category").and_then(Value::as_str) == Some(category))
        .and_then(|entry| entry.get("severity").and_then(Value::as_i64))
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn analysis(pairs: &[(&str, i64)]) -> Value {
        json!({
            "categoriesAnalysis": pairs
                .iter()
                .map(|(c, s)| json!({ "category": c, "severity": s }))
                .collect::<Vec<_>>()
        })
    }

    #[test]
    fn reports_by_the_highest_severity_seen() {
        let response = json!({
            "text": analysis(&[("Hate", 2), ("Sexual", 2)]),
            "images": [analysis(&[("Hate", 4)]), analysis(&[("Sexual", 6), ("Violence", 3)])],
        });
        assert_eq!(
            report_categories(&response),
            [ReportCategory::Hate, ReportCategory::SexuallyExplicit]
        );
    }

    #[test]
    fn reports_nothing_below_the_thresholds() {
        let response = json!({ "text": analysis(&[("Hate", 3), ("Sexual", 1)]), "images": [] });
        assert!(report_categories(&response).is_empty());
        assert!(report_categories(&json!({ "text": null, "images": [] })).is_empty());
    }
}
