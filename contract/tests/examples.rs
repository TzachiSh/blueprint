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

#[test]
fn no_answer_is_without_an_id() {
    for id in [json!(null), json!("")] {
        let answer = json!({ "id": id, "ok": true });
        assert!(serde_json::from_value::<asks::Answer>(answer).is_err());
    }
}

/// What stands beside `ok`, through the type and out again. Nothing when it doesn't fit.
fn through<T: serde::de::DeserializeOwned + serde::Serialize>(gives: &Value) -> Option<Value> {
    let typed: T = serde_json::from_value(gives.clone()).ok()?;
    serde_json::to_value(typed).ok()
}

#[test]
fn every_answer_is_what_its_ask_gives() {
    let schema: Value = serde_json::from_str(blueprint_contract::ASKS).unwrap();
    let mut seen = std::collections::BTreeSet::new();
    for example in examples() {
        let mut gives = example["answer"].clone();
        let name = example["ask"]["do"].as_str().unwrap();
        let asks = schema["$defs"].as_object().unwrap().values();
        let ask = asks
            .into_iter()
            .find(|ask| ask["properties"]["do"]["const"] == name);
        if gives["ok"] == false || ask.unwrap().get("x-gives").is_none() {
            continue;
        }
        gives
            .as_object_mut()
            .unwrap()
            .retain(|k, _| k != "id" && k != "ok");
        let fits = |one: &Value| match one.as_str().unwrap() {
            "ListGives" => through::<asks::ListGives>(&gives),
            "ProjectsGives" => through::<asks::ProjectsGives>(&gives),
            "ReadGives" => through::<asks::ReadGives>(&gives),
            "EachGives" => through::<asks::EachGives>(&gives),
            "TodoGives" => through::<asks::TodoGives>(&gives),
            "ThingsGives" => through::<asks::ThingsGives>(&gives),
            "ThingGives" => through::<asks::ThingGives>(&gives),
            "SearchGives" => through::<asks::SearchGives>(&gives),
            "ConnectionsGives" => through::<asks::ConnectionsGives>(&gives),
            other => panic!("no type for {other}"),
        };
        let gave: Vec<Value> = ask.unwrap()["x-gives"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(fits)
            .collect();
        assert_eq!(gave, [gives], "{name}");
        seen.insert(name.to_string());
    }
    let all = ["connections", "list", "read", "search", "things", "todo"];
    assert!(seen.iter().eq(all), "{seen:?}");
}
