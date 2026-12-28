//! What whoever uses the sdk hears when the address is wrong, and when nobody answers.

use blueprint_sdk::{Client, Failed};
use serde_json::json;
use std::time::{Duration, Instant};
use tokio::{net::TcpListener, sync::mpsc, time::timeout};

#[test]
fn what_no_ask_can_go_out_with_is_said_at_once() {
    let says = |address: &str, key: &str, window: &str| match Client::new(address, key, window) {
        Ok(_) => panic!("{address:?} was taken"),
        Err(failed) => failed.to_string(),
    };
    for (address, why) in [
        ("", "is empty"),
        (" ", "is empty"),
        ("127.0.0.1:4780", "doesn't begin with http://"),
        ("localhost:4780", "doesn't begin with http://"),
        ("nonsense", "doesn't begin with http://"),
        ("ftp://127.0.0.1", "doesn't begin with http://"),
        ("https://127.0.0.1:4780", "only http://"),
        ("http://", "empty host"),
        ("http://127.0.0.1:port", "port"),
        ("http://127.0.0.1:4780?x", "`?`"),
        ("http://me:secret@127.0.0.1:4780", "a password"),
    ] {
        let said = says(address, "key", "");
        assert!(said.contains(why), "{address:?}: {said}");
        assert!(!said.contains("secret"), "{said}");
    }
    for (key, window, what) in [("sec\nret", "", "the key"), ("key", "w\n1", "the window")] {
        let said = says("http://127.0.0.1:4780", key, window);
        assert!(said.contains(what) && !said.contains("ret"), "{said}");
    }
    for address in ["http://127.0.0.1:4780", "http://127.0.0.1:4780/"] {
        let client = Client::new(address, "key", "w1").unwrap();
        assert_eq!(client.address(), "http://127.0.0.1:4780");
    }
}

#[tokio::test]
async fn an_answer_that_never_comes_ends_after_the_time_that_was_given() {
    let server = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://{}", server.local_addr().unwrap());
    let (tell, mut came) = mpsc::unbounded_channel();
    tokio::spawn(async move {
        // It takes every connection, and says nothing.
        let mut all = Vec::new();
        loop {
            all.push(server.accept().await.unwrap());
            tell.send(()).unwrap();
        }
    });
    let client = Client::new(&address, "key", "").unwrap();
    let client = client.longest(Duration::from_millis(500));

    let write = json!({ "id": "one", "do": "write", "project": "p", "plan": "p", "args": {} });
    let list = json!({ "do": "list" });
    let todo = json!({ "do": "todo", "project": "p", "args": { "wait": 1 } });
    for (ask, id, longest) in [
        (write, Some("one"), 0.5),
        (list, None, 0.5),
        (todo, None, 1.5),
    ] {
        let began = Instant::now();
        // Without a limit nothing would end it, and this check neither.
        let answer = timeout(Duration::from_secs_f64(longest + 5.0), client.ask(ask));
        let failed = answer.await.expect("it ends").unwrap_err();
        let took = began.elapsed().as_secs_f64();
        assert!(took >= longest, "{took}");
        let said = failed.to_string();
        assert!(
            said.contains(&format!("within {longest} seconds")),
            "{said}"
        );
        assert_eq!(said.contains("may have been saved"), id.is_some(), "{said}");
        assert!(matches!(failed, Failed::Silent(_, _, of) if of.as_deref() == id));
        // It went out once.
        came.try_recv().unwrap();
        assert!(came.try_recv().is_err());
    }
    let health = timeout(Duration::from_secs(5), client.health()).await;
    let said = health.expect("it ends").unwrap_err().to_string();
    assert!(said.contains("within 0.5 seconds"), "{said}");
}
