//! What the owner said last doesn't change in silence, on the smallest store.

mod on_file;

use blueprint_checks::last_word::{self, Seen};
use on_file::new;

#[tokio::test]
async fn wanted_back_and_it_isnt() {
    last_word::wanted_back_and_it_isnt(|part: &str| new(&format!("back-{part}"))).await;
}

#[tokio::test]
async fn a_false_done_is_heard_on_any_line() {
    last_word::a_false_done_is_heard_on_any_line(|part| new(&format!("any-{part}"))).await;
}

#[tokio::test]
async fn back_takes_the_place_of_their_sentence() {
    last_word::back_takes_the_place_of_their_sentence(|part| new(&format!("sentence-{part}")))
        .await;
}

#[tokio::test]
async fn a_decision_that_they_want_back() {
    last_word::a_decision_that_they_want_back(|part| new(&format!("decision-{part}"))).await;
}

#[tokio::test]
async fn a_way_that_they_took_and_the_agent_turns_back() {
    last_word::a_way_that_they_took_and_the_agent_turns_back(|part| new(&format!("took-{part}")))
        .await;
}

#[tokio::test]
async fn what_holds_doesnt_end_without_a_word() {
    last_word::what_holds_doesnt_end_without_a_word(|part| new(&format!("ends-{part}"))).await;
}

#[tokio::test]
async fn the_way_that_counts_is_their_last() {
    last_word::the_way_that_counts_is_their_last(|part| new(&format!("counts-{part}"))).await;
}

#[tokio::test]
async fn what_they_want_there_answers_the_open_line() {
    last_word::what_they_want_there_answers_the_open_line(|part| new(&format!("answers-{part}")))
        .await;
}

#[tokio::test]
async fn back_to_the_way_that_they_took() {
    last_word::back_to_the_way_that_they_took(|part| new(&format!("way-{part}"))).await;
}

#[tokio::test]
async fn a_reason_from_before_the_way() {
    last_word::a_reason_from_before_the_way(|part| new(&format!("overruled-{part}"))).await;
}

#[tokio::test]
async fn a_step_goes_without_a_reason() {
    last_word::a_step_goes_without_a_reason(|part| new(&format!("step-{part}"))).await;
}

#[tokio::test]
async fn taken_out_before_an_approval_and_wanted_back() {
    last_word::taken_out_before_an_approval_and_wanted_back(|part| {
        new(&format!("unapproved-{part}"))
    })
    .await;
}

#[tokio::test]
async fn a_wish_is_for_one_place() {
    last_word::a_wish_is_for_one_place(|part| new(&format!("one-{part}"))).await;
}

#[tokio::test]
async fn what_was_said_before_counts_only_for_that() {
    last_word::what_was_said_before_counts_only_for_that(|part| new(&format!("before-{part}")))
        .await;
}

#[tokio::test]
async fn another_place_was_taken_out() {
    last_word::another_place_was_taken_out(&new("another_place_was_taken_out")).await;
}

#[tokio::test]
async fn nothing_to_want_back() {
    last_word::nothing_to_want_back(&new("nothing")).await;
}

#[tokio::test]
async fn an_approved_text_takes_the_place_of_their_sentence() {
    last_word::an_approved_text_takes_the_place_of_their_sentence(|part| {
        new(&format!("approved-{part}"))
    })
    .await;
}

#[tokio::test]
async fn an_approval_that_they_stopped_still_counts() {
    last_word::an_approval_that_they_stopped_still_counts(|part| new(&format!("still-{part}")))
        .await;
}

#[tokio::test]
async fn the_same_sentence_again_is_a_new_one() {
    last_word::the_same_sentence_again_is_a_new_one(&new("again")).await;
}

#[tokio::test]
async fn the_next_change_is_another_one() {
    last_word::the_next_change_is_another_one(|part| new(&format!("next-{part}"))).await;
}

/// A short sample. A long one with new seeds: `LIVES=1000-9000 cargo test --test last_word whole_life`
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_lines_whole_life() {
    let seeds = std::env::var("LIVES").unwrap_or("0-24".into());
    let (from, to) = seeds.split_once('-').unwrap();
    let mut all = Seen::default();
    let seeds: Vec<u64> = (from.parse().unwrap()..to.parse().unwrap()).collect();
    let mut games = tokio::task::JoinSet::new();
    for worker in 0..4 {
        let seeds: Vec<u64> = seeds.iter().skip(worker).step_by(4).copied().collect();
        let store = format!("life-{from}-{worker}");
        games.spawn(async move {
            let mut all = Vec::new();
            for seed in seeds {
                all.push(last_word::a_lines_whole_life(&new(&store), seed).await);
            }
            all
        });
    }
    for seen in games.join_all().await.into_iter().flatten() {
        all.approved += seen.approved;
        all.stopped += seen.stopped;
        all.heard += seen.heard;
        all.reasoned += seen.reasoned;
        all.theirs += seen.theirs;
        all.older += seen.older;
        all.ends += seen.ends;
        all.gone += seen.gone;
        all.secret += seen.secret;
        all.wanted += seen.wanted;
        all.in_vain += seen.in_vain;
        all.unsaid += seen.unsaid;
    }
    println!("{all:?}");
    let each = [
        all.stopped,
        all.heard,
        all.reasoned,
        all.theirs,
        all.older,
        all.ends,
        all.gone,
        all.secret,
        all.wanted - all.in_vain,
        all.in_vain,
        all.unsaid,
    ];
    assert!(each.iter().all(|n| *n > 0), "{all:?}");
}
