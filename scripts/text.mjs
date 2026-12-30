// Whether the CLI's text is true. It plays random games with a real Blueprint, and after each turn it compares the text of
// `todo`, `read` and `list` with their `--json`. scripts/outside.mjs runs it.
// `rules` has every sentence that Blueprint says there, and when it is true. One that isn't there fails: whoever adds a
// sentence says here when it is true.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual as same } from "node:util";

const isOver = (stage) => stage === "done" || stage === "dropped";
const isEmpty = (x) => x === undefined || x === null || x === "" || (typeof x === "object" && Object.keys(x).length === 0);
/** What stands in this plan at a place, as `write` names it. */
function at(plan, place) {
  const cut = place.indexOf("/");
  if (cut < 0) return plan[place];
  const [all, key] = [plan[place.slice(0, cut)], place.slice(cut + 1)];
  if (Array.isArray(all)) return all.find((one) => one.key === key);
  return typeof all === "object" ? all[key] : undefined;
}
/** Where the first of these lines was said. */
function placeOf(item, S) {
  let [on, n] = [item.on, item.line];
  for (let of; (of = S.lines.find((one) => `line/${one.n}` === on && one.n < n)); ) [on, n] = [of.on, of.n];
  return on;
}
const answered = (item, S) => S.lines.find((one) => `line/${one.n}` === item.on && one.n < item.line);

// A rule: under what it stands, the sentence, and what it is about. Nothing when it isn't true. What it gives is
// `[kind, one]`, for the sentences under it, or `true`. `all` is the JSON, and `S` what `read` gives of the plan.
const field = (kind, says, get) => [kind, new RegExp(`^${says}: ([^]*)$`), ([, text], one) => get(one) === text];
const head = (kind, places) => [kind, /^- (\S+?)(?: \((.*?)\))?: ([^]*)$/, ([, key, aside, text], _, { S }) => {
  for (const place of places) {
    const one = at(S.plan, `${place}/${key}`);
    const [says, more] = {
      decisions: [one?.about, [one?.weight, one?.lasting && "can't be undone"]],
      contract: [one?.says, []],
      steps: [one?.title, []],
      setup: [one?.what, []],
      things: [one?.name, [one?.label, one?.state]],
    }[place];
    if (one && says === text && (aside ?? "") === more.filter(Boolean).join(", ")) return [place, one];
  }
}];
const part = (title, kind, is = () => true) => ["top", new RegExp(`^${title}$`), (_, __, all) => is(all) && [kind, all]];
const sameAsNow = (saw, S, place) => saw === S.marks[place];
const work = ({ todo }) => todo.result.some(({ what }) => what.some((item) => ["line", "write and send", "build", "have another agent review"].some((name) => name in item)));
const mine = ({ todo, list }) => list.result.filter((one) => one.has === "w1");
const elsewhere = ({ todo, list }) => list.result.filter((one) => one.has !== "w1" && !isOver(one.stage)).length;
const waits = (all) => mine(all).filter((one) => !isOver(one.stage) && !all.todo.result.some((x) => x.plan === one.plan)).map((one) => one.plan);
const living = (all) => mine(all).some((one) => one.stage !== "dropped");
const openLines = ({ todo, S }) => todo.result.find((one) => one.plan === S.plan.id).what.filter((item) => "line" in item);

const words = (kind) => [kind, /^(\d+)\. The (owner|agent) on (.+?)(, a way that they took|, their own sentence|, where the owner wrote a sentence)?: ([^]*)$/, ([, n, by, on, how, words], _, { S }) => {
  const one = S.lines[n - 1];
  const was = one.chosen ? ", a way that they took" : !one.rewritten ? undefined : one.by === "owner" ? ", their own sentence" : ", where the owner wrote a sentence";
  return one.by === by && one.on === on && one.words === words && how === was && ["line", one];
}];

const rules = [
  // An entry of the plan, wherever it stands.
  field("decisions", "Decided", (one) => one.decided),
  field("decisions", "Why", (one) => one.why),
  field("decisions", "Today", (one) => one.today),
  field("decisions", "Lines that say it", (one) => one.settles.join(", ")),
  ["decisions", /^Or: ([^]*)$/, ([, says], one) => ["way", one.instead.find((way) => way.says === says)]],
  field("way", "That means", (way) => way.means),
  field("contract", "Detail", (one) => one.detail),
  field("contract", "Example", (one) => one.check.does),
  field("contract", "Gives", (one) => one.check.gives),
  field("contract", "No example, because", (one) => one.no_check),
  field("contract", "Its step", (one) => one.step),
  ["contract", /^Setting (.*?): (.*)$/, ([, name, type], one) => one.setting.name === name && one.setting.type === type],
  field("contract", "Its default", (one) => one.setting.default),
  ["contract", /^It is (a|no) secret$/, ([, is], one) => one.setting.secret === (is === "a")],
  ["contract", /^It is so today, and has to stay so$/, (_, one) => one.already === true],
  ["contract", /^This line ends: it holds no more$/, (_, one) => one.ends === true],
  ["contract", /^The owner wrote this sentence$/, (_, one, { S }) => S.wrote[one.key].says === one.says],
  ["contract", /^The owner wrote here: ([^]*)$/, ([, says], one, { S }) => S.wrote[one.key].says === says && says !== one.says],
  field("steps", "After", (one) => one.depends_on.join(", ")),
  field("steps", "Files, a guess", (one) => one.files.join(", ")),
  field("steps", "Inside, a guess", (one) => one.inside),
  ["steps", /^Check: ([^]*)$/, ([, does], one) => one.checks.some((check) => check.does === does)],
  ["steps", /^Gives: ([^]*)$/, ([, gives], one) => one.checks.some((check) => check.gives === gives)],
  head("steps", ["contract"]),
  field("setup", "How", (one) => one.how),
  ["setup", /^The owner doesn't say yet that it is there$/, (_, one, { S }) => !S.ready[one.key]],
  ["setup", /^The owner said that it is there$/, (_, one, { S }) => sameAsNow(S.ready[one.key].saw, S, `setup/${one.key}`)],
  ["setup", /^The owner said that it is there, and it was written anew since\. It counts once they say it again$/, (_, one, { S }) => S.ready[one.key] && !sameAsNow(S.ready[one.key].saw, S, `setup/${one.key}`)],
  field("things", "What it is", (one) => one.about),
  field("things", "Uses", (one) => one.uses.join(", ")),

  // `read`
  ["read", /^(\S+): ([^]*)$/, ([, id, title], _, { S }) => S.plan.id === id && S.plan.title === title],
  ["read", /^It is (.+), rev (\d+)\. Window (\S+) has it\.$/, ([, stage, rev, has], _, { S }) => S.stage === stage && S.rev === +rev && S.has === has],
  ["read", /^The owner stopped the build\.$/, (_, __, { S }) => S.stopped !== null],
  ["read", /^The owner dropped it, for good\.$/, (_, __, { S }) => S.dropped !== null],
  ["read", /^Not as approved in rev (\d+)\. There it was, as `blueprint write` takes it:$/, ([, rev], _, { S }) => S.changed.length > 0 && S.approved.rev === +rev && ["changed", S]],
  ["changed", /^- (.+?)(, not in the plan now)?: (.*)$/, ([, place, gone, was], S) => {
    const old = at(S.approved.plan, place);
    const isThen = was === "not in the plan then" ? old === undefined : same(asPrinted(JSON.parse(was)), old);
    return S.changed.includes(place) && isThen && !!gone === (at(S.plan, place) === undefined);
  }],
  ["read", /^Taken out, (\S+): ([^]*)$/, ([, key, was], _, { S }) => S.gone.some((one) => (one.line ?? one.decision) === key && one.was === was)],
  ["read", /^To build now: (.*)$/, ([, keys], _, { S }) => S.next.join(", ") === keys],
  ...[["About", "about"], ["Why", "why"], ["Today", "today"], ["How it is built", "build"]].map(([title, name]) => part(title, "text", ({ S }) => S.plan[name] !== undefined)),
  ["text", /^([^]*)$/, ([, text], { S }) => ["about", "why", "today", "build"].some((name) => S.plan[name] === text)],
  part("Decisions", "list"), part("Steps, each with its lines of the contract", "list"), part("What only the owner can set up", "list"), part("Things", "list"),
  part("Lines of the contract whose step isn't there", "stray"),
  head("list", ["decisions", "steps", "setup", "things"]),
  head("stray", ["contract"]),
  part("It assumes", "assumes"),
  ["assumes", /^- ([^]*)$/, ([, text], { S }) => S.plan.assumes.includes(text)],
  ["top", /^Also in the plan$/, (_, __, { S }) => ["raw", { extensions: S.plan.extensions, odd: S.plan.odd }]],
  part("How the steps stand", "stands", ({ S }) => Object.keys({ ...S.reports, ...S.started }).length > 0),
  ["stands", /^(\S+): (built|stuck|accepted)$/, ([, step, state], { S }) => S.reports[`steps/${step}`] === state],
  ["stands", /^(\S+), somebody works on it: ([^]*)$/, ([, step, text], { S }) => S.started[step].text === text],
  part("What was reported", "told"),
  ["told", /^- (\S+), (\S+): ([^]*)$/, ([, step, state, text], { S }) => ["report", S.told.find((one) => one.step === step && one.state === state && one.text === text)]],
  field("report", "Its cause", (one) => one.cause),
  field("report", "Its change", (one) => one.change),
  field("report", "It handled the lines", (one) => one.handled.join(", ")),
  part("What was said", "said"),
  words("said"),
  ["line", /^(open|closed|done|not|taken back)(?:: ([^]*))?$/, ([, did, how], one) => (one.did ?? (one.closed ? "closed" : "open")) === did && one.how === how],

  // `read` with a part, `P`. Under its place stands what `todo` shows of a place that the owner wrote on.
  ["part", /^(.+?), plan (\S+): ([^]*)$/, ([, project, plan, title], _, { P }) => P.project === project && P.plan === plan && (P.title ?? "") === title],
  ["part", /^It is (.+), rev (\d+)\.$/, ([, stage, rev], _, { P }) => P.stage === stage && P.rev === +rev],
  ["part", /^Why: ([^]*)$/, ([, why], _, { P }) => P.why === why],
  ["part", /^(\S+)$/, ([, on], _, { P }) => P.part === on && ["owner", on]],
  ["owner", /^It was taken out\. The last that it said:$/, (_, __, { P }) => P.gone === true],
  ["owner", /^(\S+):(?: [^]*)?$/, ([, key], _, { P }) => P.gone === true && P.part.endsWith(key) && ["raw", P.is]],
  ["owner", /^It isn't as approved\. There it said:$/, (_, __, { P }) => P.was !== undefined && ["was", P.was]],
  ["was", /^- (\S+): ([^]*)$/, ([, key, says], one) => one.key === key && one.says === says && ["contract", one]],
  words("owner"),
  part("Around it", "around", ({ P }) => Object.keys(P.around).length > 0),
  head("around", ["decisions", "contract", "steps", "things"]),
  ["around", /^(\S+):(?: [^]*)?$/, ([, key], _, { P }) => ["raw", Object.entries(P.around).find(([on]) => on === key || on.endsWith(`/${key}`))[1]]],
  words("around"),
  part("What was said on it", "said", ({ P }) => P.part.startsWith("line/")),
  part("Open words on it", "said", ({ P }) => !P.part.startsWith("line/")),

  // `list`
  ["lists", /^- (\S+) \((.+), with window (\S+), (\d+) of (\d+) steps accepted\): (.*)$/, ([, id, stage, has, accepted, steps, title], _, { list }) => {
    const one = list.result.find((one) => one.plan === id);
    return one.stage === stage && one.has === has && one.accepted === +accepted && one.steps === +steps && (one.title ?? "").split(/\s+/).join(" ").trim() === title;
  }],
  ["lists", /^There is no plan yet\.$/, (_, __, { list }) => list.result.length === 0 && !list.unreadable],
  ["lists", /^These can't be read: (.*)$/, ([, ids], _, { list }) => list.unreadable.join(", ") === ids],

  // `todo`
  ["todos", /^(\S+) is (done|dropped) now\.$/, ([, id, stage], _, all) => mine(all).some((one) => one.plan === id && one.stage === stage)],
  ["todos", /^(\S+) is (.+?), rev (\d+): ([^]*)$/, ([, id, stage, rev, title], _, all) => {
    const S = all.screens[id];
    if (S?.stage !== stage || S.rev !== +rev || (S.plan.title ?? "") !== title) return false;
    all.S = S;
    return true;
  }],
  ["todos", /^The owner stopped the build\.$/, (_, __, { S }) => S.stopped !== null],
  ["todos", /^The owner on (.+)$/, ([, on], _, all) => openLines(all).some((item) => placeOf(item, all.S) === on) && ["owner", on]],
  ["owner", /^(\d+)(, they took this way|, they wrote this sentence into the contract)?: ([^]*)$/, ([, n, how, words], on, all) => {
    const item = openLines(all).find((item) => item.line === +n);
    const was = item.chosen ? ", they took this way" : item.rewritten ? ", they wrote this sentence into the contract" : undefined;
    return item.words === words && how === was && placeOf(item, all.S) === on && ["item", item];
  }],
  ["item", /^(That answers you|That is on their own words): ([^]*)$/, ([, whose, words], item, { S }) => {
    const of = answered(item, S);
    return of.words === words && (of.by === "agent") === (whose === "That answers you");
  }],
  ["owner", /^It is on the whole plan\. `blueprint read` gives that\.$/, (_, on) => on === "plan"],
  ["owner", /^That place isn't in the plan now\.$/, (_, on, { S }) => on !== "plan" && at(S.plan, on) === undefined],
  ["owner", /^It is empty now\.$/, (_, on, { S }) => at(S.plan, on) !== undefined && isEmpty(at(S.plan, on))],
  // An entry begins under it at the same depth. Else it is shown by its names.
  ["owner", /^It says now:(?: ([^]*))?$/, ([, text], on, { S }) => !isEmpty(at(S.plan, on)) && (text === undefined ? on.includes("/") || ["raw", at(S.plan, on)] : same([at(S.plan, on)].flat().join(", "), text))],
  ["owner", /^- (\S+?)(?: \((.*?)\))?: ([^]*)$/, (m, on, all) => {
    const one = head("", [on.split("/")[0]])[2](m, undefined, all);
    return one && one[1] === at(all.S.plan, on) && one;
  }],
  ["owner", /^client:$/, (_, on, { S }) => on === "extensions/client" && ["raw", S.plan.extensions.client]],
  head("decisions", ["contract"]),
  ["decisions", /^- (\S+): that line isn't in the plan now$/, ([, key], one, { S }) => one.settles.includes(key) && at(S.plan, `contract/${key}`) === undefined],
  part("Then", "then"),
  ["then", /^Write what this changes, with `blueprint write`\. After it, or when nothing changes:$/, (_, __, { S }) => S.stage !== "approved"],
  ["then", /^It is still approved\. Go on with the step, and name these in your next report on it:$/, (_, __, { S }) => S.stage === "approved"],
  ["then", /^When they change what was agreed, `blueprint write` it first, `blueprint send` it, and wait for the approval\.$/, (_, __, { S }) => S.stage === "approved"],
  ["then", /^blueprint report (\S+) '\{"rev":(\d+),"step":"(\S+)","state":"built" or "stuck","text":"<what you made of them>","handled":\[(.*)\]\}'$/, ([, id, rev, step, lines], _, all) =>
    id === all.S.plan.id && +rev === all.S.rev && all.S.stage === "approved" && same(lines.split(",").map(Number), openLines(all).filter((item) => item.about === `steps/${step}`).map((item) => item.line))],
  ["then", /^blueprint send (\S+) '\{"rev":<the newest>,"handled":\[(.*)\]\}'$/, ([, id, handled], _, all) => {
    const named = [...handled.matchAll(/"n":(\d+),"did":"done" or "not"/g)].map(([, n]) => +n);
    return id === all.S.plan.id && same(named, openLines(all).map((item) => item.line));
  }],
  ["todos", /^It is yours: `blueprint write`, and when it is whole, `blueprint send`\.$/, (_, __, { S }) => S.stage === "writing"],
  part("Build now", "build", ({ S }) => S.next.length > 0),
  part("It waits for the owner to set up", "setups", ({ S }) => S.not_ready.length > 0),
  ["build", ...head("", ["steps"]).slice(1, 2), (m, _, all) => all.S.next.includes(m[1]) && head("", ["steps"])[2](m, _, all)],
  ["setups", ...head("", ["setup"]).slice(1, 2), (m, _, all) => all.S.not_ready.includes(m[1]) && head("", ["setup"])[2](m, _, all)],
  // A step that came back, with what each review said of it.
  ["steps", /^(It came back|Its cause): ([^]*)$/, ([, what, text], one, { S }) => S.told.some((told) => told.step === one.key && told.state === "back" && told[what === "Its cause" ? "cause" : "text"] === text)],
  part("Where the steps stand", "stand", ({ S }) => S.stage === "approved"),
  ["stand", /^(have another agent review|waits for the owner|accepted): (.*)$/, ([, name, keys], _, all) => {
    const state = { "have another agent review": "built", "waits for the owner": "stuck", accepted: "accepted" }[name];
    return same(keys.split(", "), all.S.plan.steps.map((one) => one.key).filter((key) => all.S.reports[`steps/${key}`] === state && (state !== "stuck" || !all.S.next.includes(key))));
  }],
  ["todos", /^There is nothing for you to do now( in the plans that can be read)?\.$/, ([, of], _, all) => !work(all) && !!of === !!all.todo.unreadable],
  ["todos", /^It is the owner's turn on: (.*)$/, ([, ids], _, all) => same(ids.split(", ").sort(), waits(all).sort())],
  ["todos", /^(?:Another window has|Other windows have) (\d+) more plans?\. Leave (?:it|them) alone\.$/, ([, n], _, all) => elsewhere(all) === +n],
  ["todos", /^These can't be read: (.*)$/, ([, ids], _, { todo }) => todo.unreadable.join(", ") === ids],
  ["todos", /^To hear of them: `blueprint todo --wait 3600`, in the background\. It needs no `mark`\.$/, (_, __, all) => living(all)],
  ["todos", /^Something changed each time while this read, so it can't say how your plans stand\. Ask `blueprint todo` again\.$/, (_, __, all) => all.isRestless],
  ["todos", /^You have no plan to wait for\.$/, (_, __, all) => !living(all) && !all.todo.unreadable],
];

const printable = (text) => text.replace(/[\0-\x08\x0a-\x1f\x7f-\x9f]/g, (c) => (c === "\n" ? c : `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));
/** The same, with each text as it is printed. */
function asPrinted(x) {
  if (typeof x === "string") return printable(x);
  if (Array.isArray(x)) return x.map(asPrinted);
  return x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([name, one]) => [name, asPrinted(one)])) : x;
}
/** Each line of each text in it. */
const linesIn = (x) => (typeof x === "string" ? x.split("\n") : x && typeof x === "object" ? Object.values(x).flatMap(linesIn) : []);

/** Looks up each sentence, and gives back those that are there: `[kind of what it is under, sentence, that one]`. */
function sentences(kind, text, all) {
  const said = [];
  const above = [];
  let last = -1;
  for (const line of text.split("\n").filter(Boolean)) {
    const depth = line.search(/\S/) / 2;
    // Two deeper than the one before: it is another line of the same text.
    if (depth === last + 2 && above[last]?.kind !== "raw") above[last].text += `\n${line.trim()}`;
    else {
      last = depth;
      above.length = depth;
      above[depth] = { depth, text: line.trim(), under: above[depth - 1] };
      said.push(above[depth]);
    }
  }
  for (const one of said) {
    const under = one.under;
    if (under?.kind === "raw") {
      Object.assign(one, { kind: "raw", of: under.of });
      continue;
    }
    // An entry stands beside `It says now:`, and the lines of a decision under it.
    const kinds = under ? [under.kind] : [kind, "top"];
    const fits = rules.filter(([kind, re]) => kinds.includes(kind) && re.test(one.text));
    assert.ok(fits.length > 0, `No rule says when this is true, under ${under?.text ?? kind}: ${one.text}`);
    let found;
    for (const [, re, is] of fits) {
      try {
        found ||= is(re.exec(one.text), under?.of, all);
      } catch {
        // What it speaks of isn't there.
      }
    }
    assert.ok(found, `This isn't true: ${one.text}`);
    [one.kind, one.of] = found === true ? ["", undefined] : found;
    one.S = all.S;
  }
  // What is shown by its names is all there.
  for (const one of said.filter((one) => one.kind === "raw" && one.under?.kind !== "raw")) {
    const below = said.filter((x) => x.of === one.of).map((x) => x.text).join("\n");
    for (const text of linesIn(one.of)) assert.ok(below.includes(text), `It leaves out ${text}`);
  }
  for (const one of said) {
    const under = (re) => said.filter((x) => x.under === one && re.test(x.text)).length;
    const n = (re, wanted, what) => assert.equal(under(re), wanted ? 1 : 0, `${what} of ${one.text}`);
    if (one.kind === "setup") n(/^The owner /, true, "what the owner said");
    if (one.kind === "contract") {
      n(/^This line ends/, one.of.ends === true, "that it ends");
      n(/^It is so today/, one.of.already === true, "that it is so already");
      n(/^The owner wrote/, one.S?.wrote[one.of.key], "what the owner wrote");
    }
  }
  return said;
}

/** One part and what is around it, in the form of the whole plan, so that the same rules hold for both. */
function asScreen(P) {
  const S = { plan: {}, lines: [], told: P.told ?? [], reports: P.reports ?? {}, started: {}, wrote: {}, today: {}, marks: { [P.part]: P.saw }, ready: P.ready ? { [P.part.slice(6)]: { saw: P.saw } } : {}, stage: P.stage };
  for (const [on, one] of [...Object.entries(P.around), ...(P.gone ? [] : [[P.part, P.is]])]) {
    const [, field, key] = /^(.+?)(?:\/(.*))?$/.exec(on);
    if (field === "line") S.lines[key - 1] = one;
    else if (field === "extensions") S.plan.extensions = { [key]: one };
    else if (key) (S.plan[field] ??= []).push(one);
    else S.plan[field] = one;
  }
  for (const one of P.lines) S.lines[one.n - 1] = one;
  return S;
}

/** The text and the JSON of the same moment. `plan` is the one that `read` was asked for. */
function compare(kind, text, json, plan) {
  const all = asPrinted(json);
  all.S = kind === "part" ? asScreen(all.P) : all.screens[plan];
  if (json.isRestless) return assert.equal(sentences(kind, text, all).length, 1);
  const said = sentences(kind, text, all);
  const has = (re, what) => assert.ok(said.some((one) => re.test(one.text)), `It doesn't say ${what}`);
  const is = (kind, one) => assert.ok(said.some((x) => x.kind === kind && x.of === one), `It leaves out ${kind}: ${JSON.stringify(one)}`);
  if (kind === "read") {
    const { S } = all;
    for (const name of ["decisions", "contract", "steps", "setup", "things"]) for (const one of S.plan[name] ?? []) is(name, one);
    for (const one of S.lines) is("line", one);
    for (const one of S.told) is("report", one);
    for (const [place, state] of Object.entries(S.reports)) has(new RegExp(`^${place.slice(6)}: ${state}$`), `how ${place} stands`);
    for (const step of Object.keys(S.started)) has(new RegExp(`^${step}, somebody works on it: `), `that somebody works on ${step}`);
    for (const place of S.changed) assert.ok(said.some((one) => one.under?.kind === "changed" && one.text.startsWith(`- ${place}`)), `It leaves out what was approved at ${place}`);
    if (S.stopped) has(/^The owner stopped/, "that they stopped it");
    if (S.dropped) has(/^The owner dropped/, "that they dropped it");
  }
  if (kind === "part") {
    const { P } = all;
    for (const [on, one] of [[P.part, P.is], ...Object.entries(P.around)]) if (!isEmpty(one)) assert.ok(said.some((x) => x.of === one || x.under?.kind === "owner" && x.text.startsWith("It says now: ")), `It leaves out ${on}`);
    for (const one of P.lines) is("line", one);
    for (const one of P.told ?? []) is("report", one);
    if (P.was) is("contract", P.was);
    for (const [place, state] of Object.entries(P.reports ?? {})) has(new RegExp(`^${place.slice(6)}: ${state}$`), `how ${place} stands`);
  }
  if (kind === "lists") {
    for (const one of all.list.result) assert.ok(text.includes(`- ${one.plan} (`), one.plan);
    if (all.list.unreadable) has(/^These can't be read/, "what can't be read");
  }
  if (kind === "todos") {
    for (const { plan, what } of all.todo.result) {
      for (const item of what.filter((item) => "line" in item)) {
        is("item", item);
        const on = said.findIndex((one) => one.kind === "owner" && one.of === placeOf(item, all.screens[plan]) && said.some((x) => x.under === one && x.of === item));
        const place = said.filter((one) => one.under === said[on]);
        assert.ok(place.some((one) => /^(It says now|It is empty now|That place isn't|It is on the whole plan)/.test(one.text)), `It doesn't show where line ${item.line} is`);
      }
      const build = what.find((item) => item.build)?.build ?? [];
      for (const key of build) is("steps", at(all.screens[plan].plan, `steps/${key}`));
    }
    for (const one of mine(all)) if (isOver(one.stage)) has(new RegExp(`^${one.plan} is ${one.stage} now`), `that ${one.plan} is over`);
    if (waits(all).length) has(/^It is the owner's turn/, "whose turn it is");
    if (!work(all)) has(/^There is nothing for you/, "that there is no work");
    if (all.todo.unreadable) has(/^These can't be read/, "what can't be read");
  }
}

/** Numbers that are the same for the same seed. */
function dice(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { chance: (p) => next() < p, pick: (all) => all[Math.floor(next() * all.length)] };
}

/**
 * Stands between the CLI and Blueprint, with a home of its own. `twist` changes an answer. So there is a plan that can't
 * be read, and one that is done, which nothing brings about yet from outside. `before` runs before an ask goes on.
 */
async function between(outside, name) {
  const it = { twist: undefined, before: undefined };
  const server = createServer(async (from, to) => {
    let text = "";
    for await (const more of from) text += more;
    const ask = JSON.parse(text);
    await it.before?.(ask);
    const { host, "content-length": _, ...headers } = from.headers;
    const got = await fetch(`http://${outside.address}${from.url}`, { method: from.method, headers, body: text });
    const answer = await got.json();
    if (answer.ok) it.twist?.(ask, answer);
    to.end(JSON.stringify(answer));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  it.home = join(outside.home, name);
  mkdirSync(it.home, { recursive: true, mode: 0o700 });
  cpSync(join(outside.home, "keys"), join(it.home, "keys"), { recursive: true });
  const settings = readFileSync(join(outside.home, "config.toml"), "utf8");
  writeFileSync(join(it.home, "config.toml"), settings.replace(`address = "${outside.address}"`, `address = "127.0.0.1:${server.address().port}"`));
  it.close = () => (server.close(), server.closeAllConnections());
  return it;
}

/** What the core can't be brought to from outside. The text and the JSON get the same. */
const twists = {
  unread: (id) => (ask, answer) => {
    if (!["todo", "list"].includes(ask.do)) return;
    answer.result = answer.result.filter((one) => one.plan !== id);
    if (answer.stages) delete answer.stages[id];
    answer.unreadable = [id];
  },
  done: (id) => (ask, answer) => {
    if (ask.do === "read" && ask.plan === id) Object.assign(answer.result, { stage: "done", next: [], not_ready: [] });
    if (ask.do === "list") for (const one of answer.result) if (one.plan === id) one.stage = "done";
    if (ask.do !== "todo") return;
    answer.stages[id] = "done";
    for (const one of answer.result) if (one.plan === id) one.what = one.what.filter((item) => "line" in item);
    answer.result = answer.result.filter((one) => one.what.length);
  },
};

/** What one window reads and does, and what the owner does, in this project. */
function sides(outside, project, home) {
  const run = (...args) => outside.cli([...args, "--project", project], "", { CLAUDE_CODE_SESSION_ID: "w1", BLUEPRINT_HOME: home });
  const json = async (...args) => JSON.parse((await run(...args, "--json")).out);
  const text = async (...args) => {
    const got = await run(...args);
    assert.equal(got.code, 0, `blueprint ${args.join(" ")}: ${got.out}${got.err}`);
    return got.out;
  };
  const agent = (what, plan, args, window = "w1") => outside.ask(outside.key("cli"), { id: randomUUID(), do: what, project, plan, args }, { "blueprint-window": window });
  const owner = (what, plan, args) => outside.ask(outside.key("page"), { do: what, project, plan, args });
  const screen = async (plan) => (await owner("read", plan)).result;
  /** Everything that the texts are compared with. */
  const all = async () => {
    const [todo, list] = [await json("todo"), await json("list")];
    const screens = {};
    for (const { plan } of list.result.filter((one) => one.has === "w1")) screens[plan] = (await json("read", plan)).result;
    return { todo, list, screens };
  };
  return { run, json, text, agent, owner, screen, all };
}

/** One game, by its seed. */
export async function game(outside, project, seed, turns) {
  const { chance, pick } = dice(seed);
  const proxy = await between(outside, `${project} proxy`);
  const { json, text, agent, owner, screen, all } = sides(outside, project, proxy.home);
  const log = [];
  let n = 0;
  const word = () => `Z${++n}${pick(["", " it's \"so\"", " a: b", "\nmore of it", " \\ \u007f"])}`;
  const ids = ["one", "two"];
  const lines = ["thing/a", "thing/b", "project/c"];
  const line = () => ({
    says: word(), step: pick(["first", "first", "second", "nowhere"]),
    ...(chance(0.3) ? { no_check: word() } : { check: { does: word(), gives: word() } }),
    ...(chance(0.3) && { detail: word() }), ...(chance(0.2) && { ends: true }), ...(chance(0.15) && { already: true }),
    ...(chance(0.2) && { setting: { name: `N${++n}`, type: "yes or no", default: `D${n}`, secret: false } }),
  });
  const fresh = {
    decisions: () => ({ about: word(), decided: word(), why: word(), weight: pick(["large", "small"]), settles: [pick(lines)], ...(chance(0.3) && { lasting: true, today: word() }), ...(chance(0.7) && { instead: [{ says: word(), means: word() }] }) }),
    contract: line,
    steps: () => ({ title: word(), ...(chance(0.3) && { inside: word() }), ...(chance(0.4) && { checks: [{ does: word(), gives: word() }] }), ...(chance(0.3) && { depends_on: ["first"], files: ["a.rs", "b.rs"] }) }),
    setup: () => ({ what: word(), ...(chance(0.6) && { how: word() }) }),
    things: () => ({ name: word(), label: "entity", state: pick(["there", "changes", "new"]), about: word(), uses: pick([[], ["mail", "user"]]) }),
    extensions: () => pick([{ mode: word() }, { mode: word(), deep: { list: [word(), word()], none: "" } }]),
  };
  const places = ["decisions/way", "decisions/other", ...lines.map((key) => `contract/${key}`), "steps/first", "steps/second", "setup/account", "things/thing", "extensions/client", "why", "today", "assumes", "odd"];
  const value = (place) => {
    const name = place.split("/")[0];
    if (fresh[name]) return fresh[name]();
    return name === "assumes" ? pick([[], [word()], [word(), word()]]) : chance(0.2) ? "" : word();
  };
  const whole = () => ({
    title: word().replace("\n", " "), about: word(), why: word(), today: word(), build: word(), assumes: pick([[], [word()]]), "things/thing": fresh.things(), "setup/account": fresh.setup(),
    "steps/first": { title: word(), checks: [{ does: word(), gives: word() }] }, "contract/thing/a": { says: word(), step: "first", no_check: word() },
    "contract/project/c": { says: word(), step: "first", no_check: word() },
    "decisions/way": { ...fresh.decisions(), settles: ["thing/a"], instead: [{ says: word(), means: word() }] },
  });
  /** The same entry with a small difference, which is where what was said and what is there come apart. */
  const nearly = (S, place) => {
    const { key, ...one } = structuredClone(at(S.plan, place) ?? {});
    if (!key) return value(place);
    if (place.startsWith("contract/")) return pick([{ ...one, ends: true }, { ...one, says: word() }, { ...one, detail: word() }, { ...one, says: S.wrote[key]?.says ?? one.says }]);
    if (place.startsWith("setup/")) return { ...one, how: word() };
    return value(place);
  };
  const moves = {
    async write(id, S) {
      if (!S) return agent("write", id, { rev: 0, set: chance(0.8) ? whole() : { title: "Z" } });
      const place = pick(places);
      if (chance(0.3)) return agent("write", id, { rev: S.rev, set: {}, remove: [place] });
      return agent("write", id, { rev: S.rev, set: { [place]: chance(0.6) ? nearly(S, place) : value(place) } });
    },
    /** It handles what is open. When that is refused, it says the other thing. */
    async send(id, S) {
      const open = S.lines.filter((one) => one.by === "owner" && !one.closed);
      const did = Object.fromEntries(open.map((one) => [one.n, pick(["done", "not"])]));
      for (let tries = 0; tries < 4; tries++) {
        const got = await agent("send", id, { rev: S.rev, handled: open.map((one) => ({ n: one.n, did: did[one.n], how: word() })) });
        const other = ["way_not_written", "sentence_changed", "sentence_stands"].includes(got.why?.code);
        const wrong = other && /line (\d+):/.exec(got.why.says)?.[1];
        if (got.ok || !wrong) return got;
        did[wrong] = did[wrong] === "done" ? "not" : "done";
      }
    },
    /** From here the plan is whole again, so that it gets to the owner. */
    async whole(id, S) {
      await agent("write", id, { rev: S.rev, set: whole(), remove: places.slice(1).filter((place) => /^(decisions|contract|steps)/.test(place) && !(place in whole()) && at(S.plan, place)) });
      return moves.send(id, await screen(id));
    },
    words: (id, S) => owner("say", id, { on: pick([...places, "plan", "contract", "decisions", "steps", "extensions", "nothing/here", "line/99", ...S.lines.map((one) => `line/${one.n}`)]), words: word() }),
    /** On the newest of the agent, again and again. */
    answers(id, S) {
      const mine = S.lines.filter((one) => one.by === "agent" && !one.closed).at(-1);
      return mine && owner("say", id, { on: `line/${mine.n}`, words: word() });
    },
    sentence(id, S) {
      const key = pick(S.plan.contract ?? [])?.key;
      return key && owner("say", id, { on: `contract/${key}`, says: word(), saw: S.marks[`contract/${key}`] });
    },
    choose(id, S) {
      const one = pick(S.plan.decisions ?? []);
      return one && owner("say", id, { on: `decisions/${one.key}`, choose: one.instead?.[0]?.says ?? one.decided, saw: S.marks[`decisions/${one.key}`] });
    },
    ready: (id, S) => owner("say", id, { on: "setup/account", ready: chance(0.8), saw: S.marks["setup/account"] ?? "x" }),
    async stop(id, S) {
      await moves.whole(id, S);
      await moves.approve(id);
      return owner("say", id, { on: "plan", stop: true });
    },
    async approve(id) {
      if (chance(0.5)) await owner("say", id, { on: "setup/account", ready: true, saw: (await screen(id)).marks["setup/account"] ?? "x" });
      for (const one of (await screen(id)).lines) if (one.by === "agent" && !one.closed) await owner("say", id, { on: `line/${one.n}`, taken: true });
      return owner("approve", id, { saw: (await screen(id)).view });
    },
    /** One that `todo` names, as it asks for it, or any other. It names each answer of the owner on that step. */
    async report(id, S) {
      if (S.stage !== "approved") {
        await moves.whole(id, S);
        await moves.approve(id);
        S = await screen(id);
      }
      const built = S.plan.steps?.find((one) => S.reports[`steps/${one.key}`] === "built")?.key;
      const step = chance(0.8) ? (built ?? S.next[0]) : pick(S.plan.steps ?? [])?.key;
      const stuck = S.lines.filter((one) => one.on === `steps/${step}`).map((one) => `line/${one.n}`);
      const handled = S.lines.filter((one) => one.by === "owner" && !one.closed && stuck.includes(one.on)).map((one) => one.n);
      const state = step === built ? pick(["accepted", "accepted", "back"]) : pick(["started", "built", "stuck", "stuck"]);
      return step && agent("report", id, { rev: S.rev, step, state, text: word(), cause: word(), ...(state !== "started" && handled.length && { handled }) });
    },
    drop: (id) => chance(0.15) && owner("drop", id),
    other: () => agent("write", `other-${++n}`, { rev: 0, set: { title: `Z${n}` } }, "w2"),
    /** With what the text says and nothing else, the agent has the approved plan again. */
    async back(id, S) {
      if (S.stage === "dropped" || !S.changed.length) return;
      const put = { rev: S.rev, set: {}, remove: [] };
      const said = await text("read", id);
      for (const [, place, gone, was] of said.split("Not as approved")[1]?.matchAll(/^ {2}- (.+?)(, not in the plan now)?: (.*)$/gm) ?? []) {
        if (!S.changed.includes(place)) continue;
        if (was !== "not in the plan then") put.set[place] = JSON.parse(was);
        else if (!gone) put.remove.push(place);
      }
      const got = await agent("write", id, put);
      assert.equal(got.ok, true, `With this nobody can put back what was approved: ${JSON.stringify([put, got.why])}`);
      assert.deepEqual((await screen(id)).changed, []);
      return got;
    },
  };
  try {
    const often = Object.entries({ write: 6, send: 3, whole: 2, words: 3, answers: 3, sentence: 3, choose: 1, ready: 3, stop: 1, approve: 5, report: 8, drop: 1, other: 1, back: 2 }).flatMap(([name, n]) => Array(n).fill(name));
    for (let turn = 0; turn < turns; turn++) {
      const id = pick(ids);
      const S = await screen(id);
      // Before the first one there is no plan at all.
      const move = turn === 0 ? "nothing" : S ? pick(often) : "write";
      const got = await moves[move]?.(id, S);
      log.push(`${turn}: ${move} ${id} ${got?.ok ?? "-"}`);
      const after = await screen(id);
      const twist = !after || after.stage === "dropped" ? undefined : pick([undefined, undefined, undefined, "unread", "done"]);
      if (twist) log.push(`   ${id} is ${twist}`);
      proxy.twist = twist && twists[twist](id);
      // The owner speaks while the CLI asks for what its text takes. It says how it is after that, or before.
      let speaks = !twist && after && after.stage !== "dropped" && chance(0.3);
      proxy.before = async (ask) => {
        if (!speaks || ask.do !== "read") return;
        speaks = false;
        log.push(`   the owner speaks on ${id}`);
        await owner("say", id, { on: pick(places), words: word() });
      };
      const said = { todos: await text("todo") };
      proxy.before = undefined;
      const now = await all();
      said.lists = await text("list");
      log.push(said.todos);
      compare("todos", said.todos, now);
      log[log.length - 1] = "";
      log.push(said.lists);
      compare("lists", said.lists, now);
      log[log.length - 1] = "";
      if (now.screens[id]) {
        said.read = await text("read", id);
        log.push(said.read);
        compare("read", said.read, now, id);
        log[log.length - 1] = "";
        // One part of it, by the id that the page copies.
        const { plan, lines, gone } = now.screens[id];
        const on = pick([...places.filter((place) => place !== "odd" && !isEmpty(at(plan, place))), ...lines.map((one) => `line/${one.n}`), ...gone.map((one) => (one.line ? `contract/${one.line}` : `decisions/${one.decision}`)), "title"]);
        said.part = await text("read", `${project}/${id}#${on}`);
        log.push(said.part);
        compare("part", said.part, { ...now, P: (await json("read", id, "--part", on)).result });
        log[log.length - 1] = "";
      }
      proxy.twist = undefined;
    }
  } catch (e) {
    e.message = `game ${seed}: ${e.message}\n${log.filter(Boolean).slice(-14).join("\n")}`;
    throw e;
  } finally {
    proxy.close();
  }
}

/** Of the plans of a window that are over, a wait tells once it is over itself. It never makes the agent ask in a circle. */
export async function waiting(outside, project) {
  const proxy = await between(outside, `${project} proxy`);
  const { run, text, agent, owner, all } = sides(outside, project, proxy.home);
  const wait = (seconds, ...more) => run("todo", "--wait", String(seconds), ...more);
  try {
    for (const id of ["one", "two"]) await agent("write", id, { rev: 0, set: { title: `Z ${id}` } });
    // The third is with another window, and what becomes of it is no news here.
    await agent("write", "other", { rev: 0, set: { title: "Z" } }, "w2");
    for (const id of ["one", "two"]) await owner("drop", id);
    for (const more of [[], ["--json"]]) {
      const got = await wait(2, ...more);
      assert.ok(got.took >= 1900, `It asks in a circle: ${got.took} ms`);
      if (!more.length) compare("todos", got.out, await all());
    }
    const others = wait(3);
    await new Promise((done) => setTimeout(done, 1000));
    await owner("drop", "other");
    assert.ok((await others).took >= 2900, "It came back for a plan of another window");
    // Words open one that is done. Nothing brings about `done` yet, so the proxy says it.
    await agent("write", "three", { rev: 0, set: { title: "Z three" } });
    proxy.twist = twists.done("three");
    const done = wait(30);
    await new Promise((done) => setTimeout(done, 1500));
    await owner("say", "three", { on: "plan", words: "Zagain" });
    const got = await done;
    assert.ok(got.took > 1400 && got.took < 6000, `${got.took} ms`);
    assert.match(got.out, /Zagain/);
    compare("todos", got.out, await all());
    // One is over and another one is open: it says both.
    proxy.twist = undefined;
    const both = await text("todo");
    assert.match(both, /^one is dropped now\.$/m);
    assert.match(both, /^three is writing, rev 1/m);
    // Somebody writes each time that it reads. In another window that is nothing to it. On its own plan it comes to rest
    // too, and says that it can't tell.
    let asks = 0;
    const each = (speaks) => (proxy.before = async (ask) => (asks++, ask.do === "read" && (await speaks())));
    each(() => agent("write", `other-${asks}`, { rev: 0, set: { title: "Z" } }, "w2"));
    const besides = await text("todo");
    // `todo`, `read`, `list`, and `todo` once more.
    assert.equal(asks, 4);
    proxy.before = undefined;
    compare("todos", besides, await all());
    asks = 0;
    each(() => owner("say", "three", { on: "plan", words: "Zmore" }));
    const restless = await text("todo");
    assert.ok(asks < 40, `${asks} asks`);
    proxy.before = undefined;
    compare("todos", restless, { ...(await all()), isRestless: true });
    // As soon as they pause, everything that they said is there.
    compare("todos", await text("todo"), await all());
  } finally {
    proxy.close();
  }
}
