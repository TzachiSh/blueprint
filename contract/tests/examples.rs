//! The types and the examples say the same, and nothing that somebody wrote gets lost on the way through.

use blueprint_contract::{ASKS, PLAN, VERSION, asks, plan};
use serde_json::{Value, json};

fn examples() -> Vec<Value> {
    serde_json::from_str(include_str!("../examples.json")).unwrap()
}

#[test]
fn every_example_goes_through_the_types_unchanged() {
    for example in examples() {
        let ask: asks::Ask = serde_json::from_value(example["ask"].clone()).unwrap();
        assert_eq!(serde_json::to_value(ask).unwrap(), example["ask"]);
        let answer: asks::Answer = serde_json::from_value(example["answer"].clone()).unwrap();
        assert_eq!(serde_json::to_value(answer).unwrap(), example["answer"]);
    }
}

#[test]
fn both_schemas_have_the_version_of_the_contract() {
    let asks: Value = serde_json::from_str(ASKS).unwrap();
    let plan: Value = serde_json::from_str(PLAN).unwrap();
    assert_eq!(asks["$defs"]["V"]["const"], VERSION);
    assert_eq!(plan["properties"]["v"]["const"], VERSION);
}

#[test]
fn a_field_that_nobody_knows_is_kept() {
    let read = examples().into_iter().find(|e| e["ask"]["do"] == "read");
    let mut written = read.unwrap()["answer"]["result"]["plan"].clone();
    written["new"] = json!("kept");
    written["steps"][0]["new"] = json!({ "also": ["kept"] });
    let typed: plan::Plan = serde_json::from_value(written.clone()).unwrap();
    assert_eq!(serde_json::to_value(typed).unwrap(), written);
}
