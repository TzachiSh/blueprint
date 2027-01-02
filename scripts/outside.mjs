// Looks at a Blueprint that runs, from outside: over HTTP and through the real CLI. scripts/up.sh starts one with
// settings, keys and data of its own, and runs the four parts of this in order.
// Usage: BLUEPRINT_HOME=<a folder for the trial> node scripts/outside.mjs <blueprint> before | away | after | stop <pid>
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { connect, createServer as createTcp } from "node:net";
import { fileURLToPath } from "node:url";
import { everywhere, game, waiting } from "./text.mjs";

const [bin, part, pid] = process.argv.slice(2);
const home = process.env.BLUEPRINT_HOME;
// It answers and approves with made-up keys. In the owner's own Blueprint nobody does that.
assert(home && realpathSync(home) !== join(homedir(), ".blueprint"), "BLUEPRINT_HOME has to be a folder for the trial");
const file = (name) => readFileSync(join(home, name), "utf8");
const address = /^address = "(.+)"$/m.exec(file("config.toml"))[1];
const key = (whose) => file(`keys/${whose}`).trim();
const sentence = "Forty-one zebras asked for it";
const project = "made-up";
const folder = join(home, "a folder", "of it");
const kept = join(home, "before.json");
/** What came of the ask that is sent a byte a second. */
let slow;

/** One request, with these headers as they are. */
function http(method, path, headers = {}, body = undefined) {
  const [host, port] = address.split(":");
  return new Promise((resolve, reject) => {
    const sent = request({ host, port, method, path, headers: { host: address, ...headers } }, (got) => {
      let text = "";
      got.setEncoding("utf8").on("data", (more) => (text += more));
      got.on("end", () => resolve({ status: got.statusCode, headers: got.headers, text }));
    });
    sent.on("error", reject).end(body);
  });
}
const json = { "content-type": "application/json" };

/** One ask with this key, as the page would send it. */
async function ask(whose, ask, more = {}) {
  const headers = { ...json, authorization: `Bearer ${whose}`, ...more };
  const got = await http("POST", "/ask", headers, JSON.stringify({ v: "0.9", id: randomUUID(), ...ask }));
  return JSON.parse(got.text);
}
async function ok(whose, one) {
  const answer = await ask(whose, one);
  assert.equal(answer.ok, true, JSON.stringify(answer));
  return answer;
}

/** The real CLI, in the folder of the project. `code` is its exit code. */
function cli(args, stdin = "", env = { CLAUDE_CODE_SESSION_ID: "w1" }, cwd = folder) {
  return new Promise((resolve) => {
    const began = Date.now();
    const run = execFile(bin, args, { cwd, env: { ...process.env, ...env } }, (e, out, err) =>
      resolve({ code: e ? e.code : 0, out, err, took: Date.now() - began }),
    );
    run.stdin.on("error", () => {});
    run.stdin.end(stdin);
  });
}
/** The answer as a program takes it. `ask` gives no other. */
async function said(args, stdin) {
  const got = await cli(args[0] === "ask" ? args : [...args, "--json"], stdin);
  assert.equal(got.code, 0, `blueprint ${args.join(" ")}: ${got.out}${got.err}`);
  return JSON.parse(got.out);
}
const see = () => ok(key("page"), { do: "read", project, plan: "zebras" }).then((got) => got.result);
const say = (args) => ok(key("page"), { do: "say", project, plan: "zebras", args });
/** The example of the contract that writes a whole plan. */
const whole = () => {
  const examples = JSON.parse(readFileSync(new URL("../contract/examples.json", import.meta.url), "utf8"));
  return examples.find((e) => e.ask.do === "write" && e.ask.args.set.build);
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lets the page and the CLI into this project, as `add` does after the owner said yes. Nobody sits at a terminal here. */
async function add(project, folder) {
  const seal = (key) => `sha256:${createHash("sha256").update(key).digest("hex")}`;
  const grant = (to, can) => ok(key("owner"), { do: "grant", project, args: { to, can, key: seal(key(to)) } });
  await grant("page", ["read", "search", "answer", "approve"]);
  await grant("cli", ["read", "search", "write"]);
  appendFileSync(join(home, "config.toml"), `\n[[project]]\nname = "${project}"\nfolder = ${JSON.stringify(folder)}\n`);
}

/** The words of an agent in a project of its own: what its window reads, and what the owner does there. */
async function texts(project, window) {
  const folder = join(home, project);
  if (!existsSync(folder)) {
    mkdirSync(folder);
    await add(project, folder);
  }
  const read = async (...args) => {
    const got = await cli(args, "", { CLAUDE_CODE_SESSION_ID: window }, folder);
    assert.equal(got.code, 0, `blueprint ${args.join(" ")}: ${got.out}${got.err}`);
    return got.out;
  };
  const writes = (plan, set, window) => ask(key("cli"), { do: "write", project, plan, args: { rev: 0, set } }, { "blueprint-window": window });
  const owner = (what, plan, args) => ok(key("page"), { do: what, project, plan, args });
  const seen = (plan) => owner("read", plan).then((got) => got.result);
  return { read, writes, owner, seen };
}

/**
 * A plan with all that contract/plan.schema.json has, and a field that nobody knows in each place. Each text is one of
 * its own. `words` has them, by their place in the schema. A list whose items take one of some fields has an item for each.
 */
function everything() {
  const { properties } = JSON.parse(readFileSync(new URL("../contract/plan.schema.json", import.meta.url), "utf8"));
  const words = {};
  const word = (path) => (words[path] = `Z${path.replace(/\W/g, "")}Z`);
  // The keys, and what is no text.
  const fixed = {
    "things.label": "entity", "things.state": "changes", "things.uses": [], "contract.step": "step", "contract.ends": false,
    "contract.setting.secret": false, "decisions.weight": "large", "decisions.settles": ["thing/line"], "steps.depends_on": [],
  };
  const fill = (of, path) => {
    if (path in fixed) return fixed[path];
    if (of.type === "boolean") return true;
    if (of.type === "string") return word(path);
    if (of.type === "array") {
      const { oneOf, ...item } = of.items;
      if (!oneOf) return [fill(item, path)];
      const either = oneOf.flatMap((way) => way.required);
      return oneOf.map(({ required }) => {
        const has = Object.entries(item.properties).filter(([name]) => required.includes(name) || !either.includes(name));
        return fill({ ...item, properties: Object.fromEntries(has) }, `${path}.${required.join()}`);
      });
    }
    const all = Object.entries(of.properties).filter(([name]) => name !== "key" || path.includes("."));
    return { ...Object.fromEntries(all.map(([name, one]) => [name, fill(one, `${path}.${name}`)])), odd: word(`${path}.odd`) };
  };
  const keys = { decisions: "decision", things: "thing", contract: "thing/line", steps: "step", setup: "setup" };
  const set = { odd: word("odd"), "extensions/client": { odd: word("extensions.odd") } };
  for (const [name, of] of Object.entries(properties)) {
    if (["v", "id", "extensions"].includes(name)) continue;
    if (keys[name]) set[`${name}/${keys[name]}`] = fill(of.items, name);
    else set[name] = fill(of, name);
  }
  return { set, words };
}

/**
 * Another Blueprint on the store of the first one, with its keys and a project of this name. What it sends to Dolt goes
 * through `does`, which says what becomes of that connection: "answers" loses its answers, "both" also what is sent, and a
 * number holds this back for so many milliseconds. Nothing: all goes through. It also gets the connection, to break it.
 * Its port is free until the checks in the browser.
 */
async function behind(name, does) {
  const at = join(home, name);
  const [, there] = /^store = .+@.+:(\d+)\//m.exec(file("config.toml"));
  const open = new Set();
  const between = createTcp((from) => {
    const to = connect(there, "127.0.0.1");
    let silent;
    const dies = () => (silent = "both");
    open.add(dies);
    from.on("close", () => open.delete(dies));
    from.on("data", (sent) => {
      const becomes = silent ?? does(sent, from);
      if (typeof becomes === "number") {
        from.pause();
        // This check doesn't wait for one that is held longer than it needs.
        setTimeout(() => (to.write(sent), from.resume()), becomes).unref();
        return;
      }
      silent = becomes;
      if (silent !== "both") to.write(sent);
    });
    to.on("data", (got) => silent || from.write(got));
    for (const [one, other] of [[from, to], [to, from]]) one.on("error", () => {}).on("close", () => other.destroy());
  });
  await new Promise((done) => between.listen(0, "127.0.0.1", done));
  const here = address.replace(/.$/, "5");
  mkdirSync(at);
  symlinkSync(join(home, "keys"), join(at, "keys"));
  const settings = file("config.toml").replace(address, here).replace(/^(store = .+@.+:)\d+/m, `$1${between.address().port}`);
  writeFileSync(join(at, "config.toml"), settings);
  const send = (one, signal) =>
    fetch(`http://${here}/ask`, { method: "POST", signal, headers: { ...json, authorization: `Bearer ${key("page")}` }, body: JSON.stringify({ v: "0.9", id: randomUUID(), ...one }) }).then((got) => got.json());
  await add(name, at);
  const runs = spawn(bin, ["up", "--no-open"], { env: { ...process.env, BLUEPRINT_HOME: at }, stdio: "ignore" });
  const end = async () => {
    if (runs.exitCode === null && runs.signalCode === null) {
      const ended = new Promise((resolve) => runs.once("exit", resolve));
      runs.kill("SIGKILL");
      await ended;
    }
    between.close();
  };
  try {
    for (let tries = 0; (await cli(["health"], "", { BLUEPRINT_HOME: at })).code !== 0; tries++) {
      assert.ok(tries < 80, "it didn't start");
      await pause(250);
    }
  } catch (e) {
    await end();
    throw e;
  }
  return { here, open, send, end };
}

const checks = {
  async "nobody else can read the keys"() {
    const mode = (name) => (statSync(join(home, name)).mode & 0o777).toString(8);
    assert.equal(mode("keys"), "700");
    for (const name of ["keys/owner", "keys/page", "keys/cli", "open.html", "telemetry.jsonl"]) assert.equal(mode(name), "600", name);
    assert.equal(new Set(["owner", "page", "cli"].map(key)).size, 3);
  },

  async "another Host or another Origin is refused, on every route"() {
    const port = address.split(":")[1];
    const page = `http://${address}`;
    const elsewhere = [
      { host: "evil.example" },
      { host: `evil.example:${port}` },
      { host: `localhost:${port}` },
      { origin: "http://evil.example" },
      { origin: "null" },
      { origin: `https://${address}` },
      { origin: `${page}.evil.example` },
      { origin: `http://127.0.0.1:${Number(port) + 4}` },
      { host: "evil.example", origin: page },
      { origin: [page, "http://evil.example"] },
    ];
    const body = JSON.stringify({ v: "0.9", id: "x", do: "list" });
    const routes = [
      ["GET", "/health"],
      ["POST", "/ask", { ...json, authorization: `Bearer ${key("owner")}` }, body],
      ["POST", "/enter", json, "{}"],
      ["OPTIONS", "/ask"],
      ["GET", "/"],
      ["GET", "/index.html"],
      ["GET", "/nothing-here"],
    ];
    for (const [method, path, headers, sent] of routes) {
      for (const from of elsewhere) {
        const got = await http(method, path, { ...headers, ...from }, sent);
        const what = `${method} ${path} ${JSON.stringify(from)}: ${got.status} ${got.text}`;
        assert.equal(got.status, 403, what);
        assert.equal(JSON.parse(got.text).why.field, "connection", what);
        assert.equal(got.headers["access-control-allow-origin"], undefined, what);
      }
      for (const from of [{}, { origin: page }]) {
        const got = await http(method, path, { ...headers, ...from }, sent);
        assert.notEqual(JSON.parse(got.text.startsWith("{") ? got.text : "{}").why?.field, "connection", `${path}: ${got.text}`);
        assert.equal(got.headers["content-security-policy"], "frame-ancestors 'none'", path);
      }
    }
  },

  async "the browser keeps what has its hash in the name, and asks for the rest anew"() {
    const index = await http("GET", "/");
    const assets = index.text.match(/\/assets\/[^"]+/g);
    assert.ok(assets?.length > 0, index.text);
    for (const path of assets) {
      const got = await http("GET", path);
      const since = { "if-modified-since": got.headers["last-modified"] };
      for (const [one, status] of [[got, 200], [await http("GET", path, since), 304]]) {
        assert.equal(one.status, status, path);
        assert.equal(one.headers["cache-control"], "max-age=31536000, immutable", path);
      }
    }
    for (const path of ["/", "/index.html", "/health", "/assets/nothing-here.js"]) {
      assert.equal((await http("GET", path)).headers["cache-control"], "no-cache", path);
    }
  },

  async "a wrong key is refused"() {
    for (const wrong of ["", "wrong", key("page").slice(1), `${key("cli")}0`]) {
      const answer = await ask(wrong, { do: "list" });
      assert.equal(answer.why?.field, "connection", JSON.stringify(answer));
    }
    // What is no ask is refused in the same form.
    for (const [headers, body] of [[json, "{"], [{}, "{}"], [json, `"${"x".repeat(3_000_000)}"`]]) {
      const got = await http("POST", "/ask", headers, body);
      assert.equal(JSON.parse(got.text).ok, false, got.text);
    }
  },

  async "a refusal says by its code which error it is, and the log has the code"() {
    const list = { do: "list" };
    const codes = [];
    const no = async (whose, code) => {
      const id = randomUUID();
      const answer = await ask(whose, { ...list, id });
      assert.equal(answer.why?.code, code, JSON.stringify(answer));
      codes.push([id, code]);
      return answer.why;
    };
    await no("", "key_missing");
    await no("wrong", "key_unknown");
    // Nobody ran `add` here yet. Only whoever has the key that Blueprint made hears that, each in words of their own.
    const page = await no(key("page"), "nobody_in");
    const agent = await no(key("cli"), "nobody_in");
    assert.match(page.says, /^This browser is in/);
    assert.doesNotMatch(agent.says, /browser/);
    // These the server refuses before the core sees them. The bytes of the first one's window are no text.
    const id = randomUUID();
    const window = { ...json, authorization: `Bearer ${key("page")}`, "blueprint-window": "\u00fc" };
    const got = await http("POST", "/ask", window, Buffer.from(JSON.stringify({ v: "0.9", id, ...list })));
    const { why, id: same } = JSON.parse(got.text);
    assert.deepEqual([same, why.code], [id, "window_name"], got.text);
    codes.push([id, why.code]);
    assert.equal(JSON.parse((await http("POST", "/ask", json, "{")).text).why.code, "not_json");
    const lines = file("telemetry.jsonl").trim().split("\n").map((line) => JSON.parse(line));
    for (const [id, code] of codes) {
      const out = lines.filter((line) => line.fields.message === "out" && (line.fields.id ?? line.span?.id) === id);
      assert.deepEqual(out.map((line) => line.fields.code), [code], code);
    }
    assert.ok(lines.some((line) => line.fields.message === "out" && line.fields.code === "not_json"));
    for (const { fields } of lines) for (const name of ["says", "instead", "details"]) assert.ok(!(name in fields), name);
  },

  async "an ask that is too large is refused, and the next one on that connection arrives"() {
    const large = JSON.stringify("x".repeat(3_000_000));
    for (let n = 0; n < 60; n++) {
      const got = await http("POST", "/ask", json, large);
      assert.equal(got.status, 413, got.text);
      assert.equal((await ask(key("owner"), { do: "list" })).ok, true);
    }
  },

  async "one limit for how large an ask is, whoever finds it"() {
    // The first the server refuses by its length, and the second while it reads. Just under the limit it goes on.
    const list = (n) => JSON.stringify({ v: "0.9", id: "large", do: "list", x: "x".repeat(n) });
    const chunked = { ...json, "transfer-encoding": "chunked" };
    for (const [headers, n] of [[json, 2_500_000], [json, 1_500_000], [json, 1_000_000], [chunked, 1_500_000]]) {
      const { why } = JSON.parse((await http("POST", "/ask", headers, list(n))).text);
      assert.deepEqual([why.code, why.says, why.details], ["ask_too_large", "This is larger than 1 MB", { most: 1 }], `${n}`);
    }
    assert.equal(JSON.parse((await http("POST", "/ask", json, list(999_000))).text).why.code, "field_unknown");
    // Whoever is refused still gets the answer, however much they send and also when nobody reads it as an ask.
    for (const headers of [chunked, { "transfer-encoding": "chunked" }, { "content-type": "text/plain" }]) {
      for (let n = 0; n < 30; n++) assert.equal(JSON.parse((await http("POST", "/ask", headers, list(6_000_000))).text).why.code, "ask_too_large");
    }
    // Whoever never stops is cut off.
    const [host, port] = address.split(":");
    const began = Date.now();
    await new Promise((gone) => {
      const ever = connect(port, host).on("error", () => {}).on("close", gone);
      const more = () => {
        while (!ever.destroyed && ever.write(`10000\r\n${"x".repeat(65_536)}\r\n`));
      };
      ever.on("drain", more).write(`POST /ask HTTP/1.1\r\nhost: ${address}\r\ntransfer-encoding: chunked\r\n\r\n`);
      more();
    });
    assert.ok(Date.now() - began < 25_000, "it goes on listening");
  },

  async "the next ask on a connection arrives, whatever the one before was refused for"() {
    const [host, port] = address.split(":");
    const head = (path, type, length) => `POST ${path} HTTP/1.1\r\nhost: ${address}\r\ncontent-type: ${type}\r\n${length}\r\n\r\n`;
    const next = JSON.stringify({ v: "0.9", id: "next", do: "list" });
    const x = (n) => "x".repeat(n);
    const piece = (n) => `${n.toString(16)}\r\n${x(n)}\r\n`;
    const pieces = "transfer-encoding: chunked";
    // The server has the first part, and can refuse it, before the rest comes.
    for (const [what, status, first, rest] of [
      ["too large, in pieces", 413, head("/ask", "application/json", pieces) + piece(1_200_000), `${piece(300_000)}0\r\n\r\n`],
      ["too large, with its length", 413, head("/ask", "application/json", "content-length: 1500000") + x(1_200_000), x(300_000)],
      ["another type, in pieces", 415, head("/ask", "text/plain", pieces) + piece(200_000), `${piece(300_000)}0\r\n\r\n`],
      ["another type, with its length", 415, head("/ask", "text/plain", "content-length: 500000") + x(200_000), x(300_000)],
      ["a path that isn't there", 405, head("/nothing", "application/json", "content-length: 500000") + x(200_000), x(300_000)],
      ["another address", 403, head("/ask", "application/json", "origin: http://example\r\ncontent-length: 500000") + x(200_000), x(300_000)],
    ]) {
      const got = await new Promise((resolve, reject) => {
        const one = connect(port, host);
        let text = "";
        const late = setTimeout(() => one.destroy(new Error(`${what}: no answer`)), 10_000);
        one.on("data", (more) => (text += more).includes('"id":"next"') && one.end()).on("error", reject);
        one.on("close", () => (clearTimeout(late), resolve(text)));
        one.write(first);
        setTimeout(() => one.writable && one.write(rest + head("/ask", "application/json", `content-length: ${next.length}`) + next), 50);
      });
      assert.deepEqual(got.match(/(?<=HTTP\/1\.1 )\d+/g), [String(status), "200"], what);
    }
  },

  async "what the server refuses repeats no key and no code, and is one line in the log"() {
    const code = /#code=(\w+)"/.exec(file("open.html"))[1];
    const size = () => file("telemetry.jsonl").trim().split("\n").length;
    const page = key("page");
    const window = { ...json, authorization: `Bearer ${page}`, "blueprint-window": `${page}\u00fc` };
    for (const [to, headers, body] of [
      ["/ask", json, `{"${page}": "${code}`],
      ["/ask", { ...json, host: `${page}.example` }, "{}"],
      ["/ask", { ...json, origin: `http://${code}.example` }, "{}"],
      ["/ask", window, Buffer.from(JSON.stringify({ v: "0.9", id: "w", do: "list" }))],
      ["/ask", json, JSON.stringify(page.repeat(40_000))],
      ["/enter", json, JSON.stringify({ code: `${code}${page}` })],
      ["/enter", json, `{"code": "${code}`],
      ["/ask", { ...json, authorization: `Bearer ${code}` }, JSON.stringify({ v: page, id: "k", do: "list", [page]: 1 })],
    ]) {
      const before = size();
      const { text } = await http("POST", to, headers, body);
      const answer = JSON.parse(text);
      assert.equal(answer.ok, false, text);
      const last = JSON.parse(file("telemetry.jsonl").trim().split("\n").at(-1));
      assert.ok(answer.id && answer.id === last.fields.id, `${text} isn't in ${JSON.stringify(last)}`);
      for (const one of [page, code]) assert.ok(!text.includes(one), `${to} says ${text}`);
      assert.equal(size() - before, 1, text);
    }
    for (const one of [page, code]) assert.ok(!file("telemetry.jsonl").includes(one), "the log has a key or a code");
  },

  async "the page gets its key for the code, once"() {
    const code = /#code=(\w+)"/.exec(file("open.html"))[1];
    const enter = async (code) => JSON.parse((await http("POST", "/enter", json, JSON.stringify({ code }))).text);
    for (const wrong of ["", "wrong", null, code.slice(1)]) assert.equal((await enter(wrong)).ok, false);
    assert.deepEqual(await enter(code), { ok: true, key: key("page") });
    assert.equal((await enter(code)).ok, false);
  },

  async "a mistake in the settings is named by its line, without what stands there"() {
    const wrong = join(home, "wrong settings");
    mkdirSync(wrong, { recursive: true });
    const address = "mysql://root:made-up-secret@127.0.0.1:1/blueprint";
    const lines = [`store = ${address}`, `store = "${address}`, `events = "${address}" x`, `parts = "${address}"`, `project = ["${address}"]`, "store = 47114711", `"${address}" = 1`, "made-up-secret = 1"];
    for (const line of lines) {
      writeFileSync(join(wrong, "config.toml"), `# made up\n${line}\n`);
      const got = await cli(["health"], "", { BLUEPRINT_HOME: wrong });
      assert.notEqual(got.code, 0);
      assert.ok(got.err.includes(`${join(wrong, "config.toml")}, line 2: `), got.err);
      assert.ok(!/secret|mysql|4711/.test(got.out + got.err), got.err);
    }
  },

  async "a place for the telemetry that can't be is named, with its setting"() {
    const wrong = join(home, "wrong settings");
    const place = join(wrong, "config.toml", "telemetry.jsonl");
    writeFileSync(join(wrong, "config.toml"), `address = "127.0.0.1:0"\ntelemetry = ${JSON.stringify(place)}\n`);
    const got = await cli(["up", "--no-open"], "", { BLUEPRINT_HOME: wrong });
    assert.notEqual(got.code, 0);
    assert.ok(got.err.includes(place) && got.err.includes("`telemetry` in config.toml"), got.err);
  },

  async "a mistake under parts says what there is"() {
    const wrong = join(home, "wrong parts");
    mkdirSync(wrong, { recursive: true });
    const { parts } = JSON.parse(readFileSync(new URL("../contract/examples.json", import.meta.url), "utf8")).find((one) => one.answer?.parts).answer;
    const says = async (line) => {
      writeFileSync(join(wrong, "config.toml"), `${line}\n`);
      const got = await cli(["health"], "", { BLUEPRINT_HOME: wrong });
      assert.notEqual(got.code, 0);
      assert.match(got.err, /config\.toml, line 1: /);
      return got.err;
    };
    const unknown = await says('parts = { gude = "/x" }');
    for (const name of ["gude", "guide", ...Object.keys(parts)]) assert.ok(new RegExp(`\\b${name}\\b`).test(unknown), `${name}: ${unknown}`);
    assert.match(await says("parts = { review = 5 }"), /parts\.review: .*5.*boolean/);
    assert.match(await says("parts = { guide = 5 }"), /parts\.guide: .*5/);
    assert.match(await says('parts = "x"'), /expected a (map|table)/);
    // Each on its own line, also what isn't a text at all.
    for (const [line, name] of [["review = 5", "review"], ["guide = 1979-05-27", "guide"], ['gude = "/x"', "gude"]]) {
      writeFileSync(join(wrong, "config.toml"), `[parts]\nsetup = true\n\n${line}\nstop = true\n`);
      const got = await cli(["health"], "", { BLUEPRINT_HOME: wrong });
      assert.notEqual(got.code, 0, line);
      assert.match(got.err, new RegExp(`config\\.toml, line 4: .*parts\\.${name}\\b`), line);
    }
  },

  async "a second start says that one is running"() {
    const second = await cli(["up", "--no-open"]);
    assert.notEqual(second.code, 0);
    assert.match(second.err, /running already/);
  },

  async "nobody adds a project without a terminal"() {
    const before = file("config.toml");
    const got = await cli(["add"], "\ny\n", {});
    assert.notEqual(got.code, 0);
    assert.match(got.err, /Only the owner does this/);
    assert.equal(file("config.toml"), before);
    const { projects } = await ok(key("owner"), { do: "list" });
    assert.deepEqual(projects, {});
  },

  /** Each session of Claude Code begins with this, so it never fails, and needs nothing that runs. */
  async "hello says its sentence in a project, and nothing elsewhere"() {
    const sentence = readFileSync(new URL("../contract/hello.txt", import.meta.url), "utf8");
    const all = join(home, "hello");
    const at = (...names) => join(all, ...names);
    for (const name of [["settings"], ["shop", "src", "deep"], ["shop-2"], ["real"], ["empty"]]) mkdirSync(at(...name), { recursive: true });
    symlinkSync(at("shop", "src"), at("link-into"));
    symlinkSync(at("real"), at("link-to-real"));
    // Nobody listens on that port.
    const settings = `address = "127.0.0.1:1"\n[[project]]\nname = "shop"\nfolder = ${JSON.stringify(at("shop"))}\n[[project]]\nname = "real"\nfolder = ${JSON.stringify(at("link-to-real"))}\n`;
    writeFileSync(at("settings", "config.toml"), settings);
    const hello = async (from, where = at("settings")) => {
      const got = await cli(["hello"], "", { BLUEPRINT_HOME: where }, from);
      assert.deepEqual([got.code, got.err], [0, ""], from);
      assert.ok(got.took < 1000, `${got.took} ms`);
      return got.out;
    };
    for (const inside of [at("shop"), at("shop", "src", "deep"), at("link-into"), at("link-into", "deep"), at("real")])
      assert.equal(await hello(inside), sentence, inside);
    for (const beside of [at("shop-2"), all, at("settings"), "/"]) assert.equal(await hello(beside), "", beside);
    // Without settings, and with every kind of broken ones.
    assert.equal(await hello(at("shop"), at("empty")), "");
    assert.equal(await hello(at("shop"), at("nowhere")), "");
    for (const broken of [`${settings}x = `, `${settings}\nunknown = 1`, "\0\xff", `address = "0.0.0.0:1"\n${settings.split("\n").slice(1).join("\n")}`]) {
      writeFileSync(at("empty", "config.toml"), broken);
      assert.equal(await hello(at("shop"), at("empty")), "", broken);
    }
  },

  /** Whatever hooks the plugin has, as Claude Code runs them, through `sh`. */
  async "the plugin speaks in a project, and nowhere else, also without blueprint or with an old one"() {
    const plugin = new URL("../app/plugin/", import.meta.url);
    const { hooks } = JSON.parse(readFileSync(new URL("hooks/hooks.json", plugin), "utf8"));
    // At every start: also after /clear and a compaction.
    assert.equal(hooks.SessionStart[0].matcher, undefined);
    const commands = Object.values(hooks).flat().flatMap((one) => one.hooks.map((hook) => hook.command));
    const all = join(home, "hook");
    for (const name of ["none", "old", "new"]) mkdirSync(join(all, name), { recursive: true });
    writeFileSync(join(all, "old", "blueprint"), "#!/bin/sh\necho unknown command >&2; exit 2\n", { mode: 0o755 });
    symlinkSync(realpathSync(bin), join(all, "new", "blueprint"));
    const run = async (path, folder) => {
      const env = { ...process.env, CLAUDE_PLUGIN_ROOT: fileURLToPath(plugin), BLUEPRINT_HOME: join(home, "hello", "settings"), PATH: `${join(all, path)}:/usr/bin:/bin` };
      const one = (command) =>
        new Promise((resolve) => {
          execFile("/bin/sh", ["-c", command], { cwd: join(home, "hello", folder), env }, (e, out, err) => resolve([e ? e.code : 0, out, err]));
        });
      const got = await Promise.all(commands.map(one));
      for (const [code, , err] of got) assert.deepEqual([code, err], [0, ""]);
      return got.map(([, out]) => out).join("");
    };
    assert.equal(await run("none", "shop"), "");
    assert.equal(await run("old", "shop"), "");
    assert.equal(await run("new", "shop-2"), "");
    const said = await run("new", "shop");
    assert.match(said, /blueprint guide/);
    assert.match(said, /blueprint todo --wait .*run_in_background/);
  },

  async "outside a project the CLI says what to do"() {
    const got = await cli(["todo"]);
    assert.notEqual(got.code, 0);
    assert.match(got.err, /blueprint add/);
  },

  async "a plan goes to the owner through the CLI"() {
    await add(project, join(home, "a folder"));

    const guide = await cli(["guide"]);
    assert.match(guide.out, /^# Writing a plan/);
    assert.match(guide.out, /`blueprint --help`/);
    // The commands that it names are typed at its end.
    for (const name of ["read", "todo", "write", "send", "take"]) assert.match(guide.out, new RegExp(`^- \`blueprint ${name}\\b`, "m"));

    const set = { ...whole().ask.args.set, why: sentence };
    const write = ["write", "zebras", "-", "--id", randomUUID()];
    const wrote = await said(write, JSON.stringify({ rev: 0, set }));
    assert.equal(wrote.rev, 1);
    // The same id gets the same answer, and nothing is done twice.
    assert.deepEqual(await said(write, JSON.stringify({ rev: 0, set })), wrote);
    // Each refusal of a connection has the hint that fits it. The home with the wrong key has all else of this one.
    const stranger = join(home, "wrong key");
    mkdirSync(join(stranger, "keys"), { recursive: true, mode: 0o700 });
    writeFileSync(join(stranger, "config.toml"), file("config.toml"));
    for (const name of ["owner", "page", "cli"]) writeFileSync(join(stranger, "keys", name), "made-up", { mode: 0o600 });
    const unknown = await cli(["list", "--json"], "", { BLUEPRINT_HOME: stranger });
    assert.equal(JSON.parse(unknown.out).why.field, "connection");
    assert.match(unknown.err, /blueprint add/);
    const nameless = await cli(["write", "zebras", "-"], JSON.stringify({ rev: 1, set }), { CLAUDE_CODE_SESSION_ID: "" });
    assert.match(nameless.err, /CLAUDE_CODE_SESSION_ID/);
    assert.doesNotMatch(nameless.err, /blueprint add/);
    const refused = await cli(["send", "zebras", "--rev", "9", "--json"]);
    assert.equal(refused.code, 1);
    assert.equal(JSON.parse(refused.out).why.field, "rev");
    const sent = await said(["send", "zebras", '{"rev":1}']);
    assert.equal(sent.page, `http://${address}/#/${project}/zebras`);
    assert.equal((await see()).plan.why, sentence);
  },

  async "a yes with something open names it, and the log has only the code"() {
    const { read, writes, owner, seen } = await texts("something-open", "w1");
    await writes("open", whole().ask.args.set, "w1");
    await read("send", "open", "--rev", "1");
    await owner("say", "open", { on: "plan", words: sentence });
    const id = randomUUID();
    const { why: no } = await ask(key("page"), { id, do: "approve", project: "something-open", plan: "open", args: { saw: (await seen("open")).view } });
    assert.deepEqual([no.code, no.says], ["still_open", `Still open: "${sentence}"`]);
    assert.deepEqual(no.details, { open: [{ line: 1, about: sentence }] });
    const wrong = await writes("wrong", { why: sentence, title: 5 }, "w1");
    assert.equal(wrong.why.code, "wrong_type");
    const log = file("telemetry.jsonl");
    assert.ok(log.split("\n").some((line) => line.includes(id) && line.includes('"still_open"')));
    for (const one of [sentence, "Still open", "is not of type"]) assert.ok(!log.includes(one), one);
  },

  async "an agent is there only as long as its connection"() {
    const w7 = { CLAUDE_CODE_SESSION_ID: "w7" };
    const wrote = await cli(["write", "there", "-"], JSON.stringify({ rev: 0, set: whole().ask.args.set }), w7);
    assert.equal(wrote.code, 0, wrote.err);
    const agent = async () => (await ok(key("page"), { do: "read", project, plan: "there" })).agent;
    const becomes = async (is, within) => {
      const began = Date.now();
      while ((await agent()).is !== is) {
        assert.ok(Date.now() - began < within, `after ${within} ms it isn't ${is}`);
        await pause(50);
      }
      // It stays so now, and `list` says the same.
      const { result } = await ok(key("page"), { do: "list", project });
      assert.deepEqual(result.find((one) => one.plan === "there").agent, await agent());
    };
    await becomes("seen", 0);
    const headers = (window) => ({ ...json, authorization: `Bearer ${key("cli")}`, "blueprint-window": window });
    const { mark } = JSON.parse((await cli(["todo", "--json"], "", w7)).out);
    const waits = spawn(bin, ["todo", "--wait", "60", "--mark", mark], { cwd: folder, env: { ...process.env, ...w7 }, stdio: "ignore" });
    await becomes("listening", 3000);
    // What gives it nothing to do doesn't end its wait. Whoever looks right after each save, as a page does that heard the
    // bell, never sees a gap.
    const others = headers("w8");
    for (let n = 0; n < 20; n++) {
      const id = `beside-${n}`;
      const wrote = await fetch(`http://${address}/ask`, { method: "POST", headers: others, body: JSON.stringify({ v: "0.9", id: randomUUID(), do: "write", project, plan: id, args: { rev: 0, set: { title: "t" } } }) });
      assert.equal((await wrote.json()).ok, true);
      assert.equal((await agent()).is, "listening", `after ${n} plans of another window`);
      await ok(key("page"), { do: "say", project, plan: id, args: { on: "plan", words: "w" } });
      assert.equal((await agent()).is, "listening", `after words on plan ${n} of another window`);
      await ok(key("page"), { do: "drop", project, plan: id });
      assert.equal((await agent()).is, "listening", `after the end of plan ${n} of another window`);
    }
    // It can't say goodbye.
    waits.kill("SIGKILL");
    await becomes("seen", 2000);
    // A client that only stops waiting.
    const stops = new AbortController();
    const newest = JSON.parse((await cli(["todo", "--json"], "", w7)).out).mark;
    const body = JSON.stringify({ v: "0.9", id: randomUUID(), do: "todo", project, args: { wait: 60, mark: newest } });
    const gone = fetch(`http://${address}/ask`, { method: "POST", headers: headers("w7"), body, signal: stops.signal }).catch(() => {});
    await becomes("listening", 3000);
    stops.abort();
    await gone;
    await becomes("seen", 2000);
    await ok(key("page"), { do: "drop", project, plan: "there" });
  },

  async "todo --wait comes back when there is work, and not before"() {
    const waits = said(["todo", "--wait", "30"]);
    await pause(1500);
    await say({ on: "plan", words: "Only forty" });
    const began = Date.now();
    const got = await waits;
    assert.ok(Date.now() - began < 3000, "it came late");
    assert.equal(got.result[0].what[0].words, "Only forty");
    // There is work: at once.
    assert.ok((await cli(["todo", "--wait", "30"])).took < 3000);
    await said(["send", "zebras", "-"], JSON.stringify({ rev: 1, handled: [{ n: 1, did: "done", how: "Forty" }] }));
    await ok(key("page"), { do: "approve", project, plan: "zebras", args: { saw: (await see()).view } });
    // Only the setup is missing, and that is the owner's: no work for the agent.
    const idle = await cli(["todo", "--wait", "2", "--json"]);
    assert.ok(idle.took >= 1900, `${idle.took} ms: ${idle.out}`);
    assert.ok(JSON.parse(idle.out).result[0].what[0]["waits for the setup"], idle.out);
    // The owner drops a plan that the agent waits for: at once too.
    await said(["write", "dropped", "-"], JSON.stringify({ rev: 0, set: whole().ask.args.set }));
    await said(["send", "dropped", '{"rev":1}']);
    const over = said(["todo", "--wait", "30"]);
    await pause(1500);
    const dropped = Date.now();
    await ok(key("page"), { do: "drop", project, plan: "dropped" });
    assert.equal((await over).stages.dropped, "dropped");
    assert.ok(Date.now() - dropped < 3000, "it came late");
    // One that was over before is no news.
    assert.ok((await cli(["todo", "--wait", "1"])).took >= 900);
    const another = await cli(["todo", "--wait", "1"], "", { CLAUDE_CODE_SESSION_ID: "w2" });
    assert.ok(another.took >= 900, another.out);
  },

  async "with a mark todo --wait comes back when it can do something else, or no longer, and without one only for work"() {
    // Its helpers build, and it waits for what comes next.
    const w5 = { CLAUDE_CODE_SESSION_ID: "w5" };
    const { set } = whole().ask.args;
    const built = Object.fromEntries(Object.entries(set).filter(([place]) => !place.startsWith("setup/")));
    assert.equal((await cli(["write", "helpers", "-"], JSON.stringify({ rev: 0, set: built }), w5)).code, 0);
    assert.equal((await cli(["send", "helpers", "--rev", "1"], "", w5)).code, 0);
    const of = { project, plan: "helpers" };
    await ok(key("page"), { do: "approve", ...of, args: { saw: (await ok(key("page"), { do: "read", ...of })).result.view } });
    const { mark, result } = JSON.parse((await cli(["todo", "--json"], "", w5)).out);
    assert.ok(result.find((one) => one.plan === "helpers").what[0].build.length > 0);
    const began = Date.now();
    const marked = [["--wait", "30", "--mark", mark], [JSON.stringify({ wait: 30, mark })]].map(async (how) => {
      const got = JSON.parse((await cli(["todo", ...how, "--json"], "", w5)).out);
      return { got, took: Date.now() - began };
    });
    const work = [["--wait", "5"], ['{"wait":5}']].map((how) => cli(["todo", ...how]));
    await pause(1500);
    // Another window writes a plan: a change, and nothing for this one to do.
    const other = { CLAUDE_CODE_SESSION_ID: "w2" };
    assert.equal((await cli(["write", "of-another", "-"], JSON.stringify({ rev: 0, set: { title: "Another" } }), other)).code, 0);
    for (const got of await Promise.all(work)) assert.ok(got.took >= 4900, `${got.took} ms: ${got.out}`);
    // The owner stops the build.
    const stops = Date.now() - began;
    await ok(key("page"), { do: "say", ...of, args: { on: "plan", stop: true } });
    for (const { got, took } of await Promise.all(marked)) {
      assert.ok(took >= stops && took < stops + 3000, `${took} ms, and the owner stopped it at ${stops} ms`);
      assert.equal(got.stages.helpers, "with the owner");
      assert.ok(!got.result.some((one) => one.plan === "helpers"), JSON.stringify(got.result));
    }
    await ok(key("page"), { do: "drop", ...of });
  },

  async "an agent reads each text of a plan once, and in todo all that its work takes"() {
    const { read, writes, owner, seen } = await texts("in-text", "w1");
    const { set, words } = everything();
    const all = Object.values(words);
    assert.ok(all.length > 35, `${all.length} texts`);
    const once = (text) => {
      const times = Object.entries(words).map(([path, one]) => [path, text.split(one).length - 1]);
      assert.deepEqual(times.filter(([, n]) => n !== 1), [], text);
    };
    const has = (text, parts) => {
      const wanted = Object.entries(words).filter(([path]) => parts.some((part) => path.startsWith(`${part}.`)));
      assert.ok(wanted.length > 3, parts.join());
      assert.deepEqual(wanted.filter(([, one]) => !text.includes(one)).map(([path]) => path), [], text);
    };
    const wrote = await writes("whole", set, "w1");
    assert.equal(wrote.ok, true, JSON.stringify(wrote));
    once(await read("read", "whole"));
    await read("send", "whole", "--rev", "1");
    assert.match(await read("todo"), /owner's turn on: whole/);

    // Words of the owner come with the place that they are on.
    const asked = read("todo", "--wait", "30");
    await pause(1000);
    await owner("say", "whole", { on: "decisions/decision", words: "Make it forty" });
    const words1 = await asked;
    assert.match(words1, /Make it forty/);
    assert.match(words1, /decisions\/decision/);
    has(words1, ["decisions", "contract"]);
    await read("send", "whole", '{"rev":1,"handled":[{"n":1,"did":"not","how":"It is forty"}]}');

    // The approval brings the step, with its lines. Before it, somebody sets up what is missing.
    await owner("say", "whole", { on: "setup/setup", ready: true, saw: (await seen("whole")).marks["setup/setup"] });
    const { n } = (await seen("whole")).lines.find((line) => line.by === "agent");
    await owner("say", "whole", { on: `line/${n}`, taken: true });
    const waits = read("todo", "--wait", "30");
    await pause(1000);
    await owner("approve", "whole", { saw: (await seen("whole")).view });
    const build = await waits;
    assert.match(build, /^Build now$/m);
    has(build, ["steps", "contract"]);
    // The plan is there twice now, as approved and as it is. An agent reads it once.
    once(await read("read", "whole"));

    // Plans of other windows are a number.
    const others = async (from, to) => {
      for (let n = from; n < to; n++) assert.equal((await writes(`other-${n}`, { title: `Another ${n}` }, "w2")).ok, true);
    };
    await others(0, 2);
    const few = await read("todo");
    await others(2, 50);
    const many = await read("todo");
    assert.match(many, /50/);
    assert.equal(many.replace("50", "2"), few);
    assert.equal((await read("list")).trim().split("\n").length, 51);
  },

  async "what the text says is true by the JSON, in random games"() {
    const outside = { cli, ask, key, address, home };
    const first = Math.floor(Math.random() * 1e6);
    for (let seed = first; seed < first + 6; seed++) {
      await add(`game-${seed}`, join(home, `game-${seed}`));
      await game(outside, `game-${seed}`, seed, 30);
    }
  },

  async "a wait tells what ended before it, asks in no circle, hears words on a plan that is done, and comes to rest"() {
    await add("waiting", join(home, "waiting"));
    await waiting({ cli, ask, key, address, home }, "waiting");
  },

  async "in a folder of no project, the list goes through the open plans of all projects"() {
    for (const name of ["everywhere", "without-a-plan"]) await add(name, join(home, name));
    await everywhere({ cli, ask, key, address, home }, "everywhere", "without-a-plan");
  },

  async "each command has an example in its help"() {
    const all = (await cli(["--help"])).out;
    const names = ["guide", "list", "read", "todo", "things", "search", "write", "send", "take", "report"];
    for (const name of names) {
      assert.match(all, new RegExp(`^  ${name} `, "m"));
      const help = (await cli([name, "--help"])).out;
      assert.match(help, new RegExp(`Examples:\\n  # .+\\n  blueprint ${name}`));
      // Claude Code asks the owner about a heredoc. So the JSON is in the command, as a shell takes it.
      for (const [, line] of help.matchAll(/\n  (blueprint .+'\{.*)/g)) JSON.parse(execFileSync("bash", ["-c", `blueprint() { printf %s "\${@: -1}"; }; ${line}`], { encoding: "utf8" }));
      assert.doesNotMatch(help, /<</);
    }
    // In the folder of a project it gives the plans, and the help says so.
    const list = (await cli(["list", "--help"])).out;
    assert.match(list, /Examples:\n  # .*plan.*\n  blueprint list/);
    for (const name of ["done", "page_size", "page_token"]) assert.match(list, new RegExp(`^ +--${name}`, "m"));
    // The examples are of one plan, with another write between these two. So it says where the `rev` is from.
    assert.match((await cli(["send", "--help"])).out, /Examples:\n  # .*`rev`.*`write`.*\n  blueprint send/);
    // What the core can't do yet is said there, and only there.
    const args = { guide: [], list: [], todo: [], things: [], search: ['{"words":"x"}'], report: ["zebras", '{"rev":1,"step":"list","state":"built","text":"x","change":"x"}'] };
    for (const [name, more] of Object.entries(args)) {
      const says = new RegExp(`^  ${name} +Not yet`, "m").test(all);
      const cant = (await cli([name, ...more])).out.includes("can't do that yet");
      assert.equal(says, cant, name);
    }
    // What its key may not do isn't offered.
    for (const name of ["say", "approve", "drop", "grant", "revoke"]) assert.notEqual((await cli([name])).code, 0);
  },

  async "one id is in every line of an ask, and no text and no key"() {
    const id = randomUUID();
    const words = JSON.stringify({ id, do: "write", project, plan: "other", args: { rev: 0, set: { title: sentence } } });
    await said(["ask", "-"], words);
    const lines = file("telemetry.jsonl").trim().split("\n").map((line) => JSON.parse(line));
    const heard = lines.filter((line) => line.span?.id === id).map((line) => line.fields.message);
    assert.deepEqual(heard, ["in", "saved", "out"]);
    for (const line of lines) {
      const ids = [line.fields.id, line.span?.id].filter(Boolean);
      assert.ok(new Set(ids).size <= 1, JSON.stringify(line));
      if (line.target.startsWith("blueprint_core::gateway")) assert.equal(ids.length > 0, true, JSON.stringify(line));
    }
  },

  async "a server that never answers holds nobody for longer than half a minute, and a slow one is waited for"() {
    const got = [];
    // The commands go to servers of this check, each with a home of its own.
    const listen = async (name, answer) => {
      const server = createServer((from, to) => {
        let text = "";
        from.on("data", (more) => (text += more)).on("end", () => {
          const one = text && JSON.parse(text);
          got.push(one);
          if (name === "lost") return from.socket.destroy();
          answer?.(one, (what) => to.end(JSON.stringify({ id: one.id, ok: true, ...what })));
        });
      });
      await new Promise((done) => server.listen(0, "127.0.0.1", done));
      const at = join(home, name);
      mkdirSync(join(at, "keys"), { recursive: true, mode: 0o700 });
      writeFileSync(join(at, "config.toml"), file("config.toml").replace(address, `127.0.0.1:${server.address().port}`));
      for (const name of ["owner", "page", "cli"]) writeFileSync(join(at, "keys", name), "made-up", { mode: 0o600 });
      return { server, run: (args) => Promise.race([cli(args, "", { BLUEPRINT_HOME: at }), pause(45_000).then(() => ({ err: "it still waits" }))]) };
    };
    const silent = await listen("silent");
    const lost = await listen("lost");
    const idle = { result: [], stages: {}, mark: "m" };
    const slow = await listen("slow", (one, answer) => setTimeout(() => answer(idle), one.do === "todo" ? (one.args.wait ?? 0) * 1000 + (one.args.wait ? 26_000 : 0) : 25_000));
    try {
      const looks = [["health"], ["guide"], ["list"], ["read", "zebras"], ["todo"], ["todo", "--wait", "600"], ["ask", JSON.stringify({ do: "list", project })]];
      const changes = [["write", "zebras", '{"rev":0}'], ["send", "zebras", '{"rev":1}'], ["take", "zebras"], ["ask", JSON.stringify({ do: "write", project, plan: "zebras", args: { rev: 0 } })]];
      const waits = slow.run(["todo", "--wait", "8"]);
      const answered = slow.run(["list"]);
      const gaveUp = async (args) => {
        const { code, err, took } = await silent.run(args);
        assert.equal(code, 1, `${args}: ${err}`);
        assert.match(err, /no answer/, args[0]);
        assert.match(err, /blueprint up/, args[0]);
        assert.ok(took > 25_000 && took < 40_000, `${args}: ${took} ms`);
        return err;
      };
      await Promise.all([
        ...looks.map(async (args) => assert.doesNotMatch(await gaveUp(args), /saved|--id/, args[0])),
        ...changes.map(async (args) => {
          // `ask` has no `--id`: there it stands in the JSON.
          const isWhole = args[0] === "ask";
          const how = isWhole ? /exactly as it was, with the old `rev`, and put `"id":"(\w+)"` into its JSON/ : /exactly as it was, with the old `rev`, and add `--id (\w+)`/;
          const sent = isWhole ? "write" : args[0];
          const [, id] = how.exec(await gaveUp(args)) ?? [];
          // It is the id of that ask, and it went out once.
          assert.deepEqual(got.filter((one) => one.id === id).map((one) => one.do), [sent]);
          // A connection that breaks each time says the same.
          const { err } = await lost.run(args);
          assert.match(err, /connection was lost/);
          assert.equal(got.find((one) => one.id === how.exec(err)?.[1])?.do, sent, err);
          if (isWhole) assert.doesNotMatch(err, /--id/);
        }),
      ]);
      for (const args of [["list"], looks.at(-1)]) assert.match((await lost.run(args)).err, /saves nothing/);
      assert.equal((await answered).code, 0, (await answered).err);
      // As long as it was told, and then as long as anybody may take for an answer.
      assert.equal((await waits).code, 0, (await waits).err);
      assert.ok((await waits).took > 33_000);
    } finally {
      for (const { server } of [silent, slow, lost]) server.close(), server.closeAllConnections();
    }
  },

  async "the terminal goes by the code, says how to repeat safely, and shows an error that it doesn't know"() {
    const got = [];
    let answers;
    // A Blueprint of this check. `undefined` breaks the connection.
    const server = createServer((from, to) => {
      let text = "";
      from.on("data", (more) => (text += more)).on("end", () => {
        const one = JSON.parse(text);
        got.push(one);
        const why = answers.length > 1 ? answers.shift() : answers[0];
        why ? to.end(JSON.stringify({ id: one.id, ok: false, why })) : from.socket.destroy();
      });
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const at = join(home, "made-up answers");
    mkdirSync(join(at, "keys"), { recursive: true, mode: 0o700 });
    writeFileSync(join(at, "config.toml"), file("config.toml").replace(address, `127.0.0.1:${server.address().port}`));
    for (const name of ["owner", "page", "cli"]) writeFileSync(join(at, "keys", name), "made-up", { mode: 0o600 });
    const run = async (args, ...all) => {
      answers = all;
      got.length = 0;
      return cli(args, "", { BLUEPRINT_HOME: at });
    };
    const why = (code) => ({ code, field: "f", says: "Something happened", instead: "Do this" });
    const change = ["write", "zebras", '{"rev":0}'];
    try {
      // The sentence is the same each time, and the code says what helps.
      const saved = await run(change, why("maybe_saved"));
      assert.ok(saved.err.includes(`--id ${got[0].id}`), saved.err);
      const inJson = await run(["ask", JSON.stringify({ do: "write", project, plan: "zebras", args: { rev: 0 } })], why("maybe_saved"));
      assert.ok(inJson.err.includes(`"id":"${got[0].id}"`), inJson.err);
      assert.match((await run(change, why("nobody_in"))).err, /blueprint add/);
      assert.match((await run(change, why("window_missing"))).err, /CLAUDE_CODE_SESSION_ID/);
      assert.equal((await run(change, why("store_busy"))).err, "");
      // The first try may have been saved, and only the second one is refused.
      for (const code of ["ask_too_slow", "store_busy", "store_away", "too_many"]) {
        const lost = await run(change, undefined, why(code));
        assert.equal(got.length, 2, code);
        assert.match(lost.err, /may have been saved/, code);
        assert.ok(lost.err.includes(`--id ${got[0].id}`), lost.err);
      }
      // Whoever gives an id repeats an ask. Such a refusal couldn't look it up, so what was sent before is still open.
      const again = ["--id", "from-before"];
      const whole = { do: "write", project, plan: "zebras", args: { rev: 0 }, id: "from-before" };
      for (const code of ["ask_too_slow", "store_busy", "store_away", "too_many", "broke", "maybe_saved"]) {
        const { err } = await run([...change, ...again], why(code));
        assert.match(err, /may have been saved|^Repeat/, code);
        assert.ok(err.includes("--id from-before"), `${code}: ${err}`);
        const json = await run(["ask", JSON.stringify(whole)], why(code));
        assert.ok(json.err.includes('"id":"from-before"'), `${code}: ${json.err}`);
      }
      // It was looked up, and nothing is open.
      assert.equal((await run([...change, ...again], why("id_used"))).err, "");
      // An ask that saves nothing just has its answer.
      assert.match((await run(["list"], undefined, why("store_busy"))).out, /Something happened/);
      // An error and a field that a newer Blueprint may have.
      const newer = { ...why("from_a_newer_one"), details: { fact: 7 }, more: { of: "it" } };
      const text = await run(change, newer);
      assert.match(text.out, /Something happened/);
      assert.match(text.out, /Do this/);
      const program = await run([...change, "--json"], newer);
      assert.deepEqual(JSON.parse(program.out).why, newer);
      for (const one of [text, program]) assert.equal(one.code, 1);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  },

  /** It takes 20 seconds, so it goes on beside the next check. */
  async "somebody begins to send an ask, a byte a second"() {
    const all = JSON.stringify({ v: "0.9", id: randomUUID(), do: "write", project, plan: "too-slow", args: { rev: 0, set: { title: "Slow" } } });
    const [host, port] = address.split(":");
    const began = Date.now();
    slow = new Promise((resolve, reject) => {
      const sends = connect(port, host);
      let text = "";
      const each = setInterval(() => sends.write(" "), 1000);
      const late = setTimeout(() => sends.destroy(new Error("it goes on listening")), 60_000);
      sends.on("data", (more) => (text += more)).on("error", reject);
      sends.on("close", () => (clearInterval(each), clearTimeout(late), resolve({ text, took: Date.now() - began })));
      // All but its last character, and then only spaces.
      sends.write(`POST /ask HTTP/1.1\r\nhost: ${address}\r\ncontent-type: application/json\r\nauthorization: Bearer ${key("cli")}\r\nblueprint-window: w1\r\ncontent-length: ${all.length + 200}\r\n\r\n${all.slice(0, -1)}`);
    });
    slow.catch(() => {});
  },

  /** Something between Blueprint and its store swallows answers, as when a connection dies and nobody hears of it. */
  async "a store that never answers holds up nobody else"() {
    let swallow = () => undefined;
    const { here, open, send, end } = await behind("swallowed", (sent) => swallow(sent));
    const six = (what) => Promise.all(Array.from({ length: 6 }, what));
    const timed = async (what) => {
      const began = Date.now();
      const got = await what;
      return { got, took: Date.now() - began };
    };
    const good = async (when) => {
      const [healthy, health] = await Promise.all([timed(send({ do: "list", project }, AbortSignal.timeout(20_000))), fetch(`http://${here}/health`, { signal: AbortSignal.timeout(20_000) }).then((got) => got.json())]);
      assert.equal(healthy.got.ok, true, `${when}: ${JSON.stringify(healthy.got)}`);
      assert.equal(health.store, true, when);
      assert.ok(healthy.took < 11_000, `${when}: ${healthy.took} ms`);
    };
    try {
      const hangs = { do: "list", project: "swallowed" };
      swallow = (sent) => (sent.includes("swallowed") ? "answers" : undefined);
      const reads = six(() => timed(send(hangs)));
      reads.catch(() => {});
      await pause(300);
      await good("six reads hang");
      for (const { got, took } of await reads) {
        assert.equal(got.why?.field, "store", JSON.stringify(got));
        assert.ok(took < 20_000, `${took} ms`);
      }
      // Whoever asked is gone.
      await six(() => send(hangs, AbortSignal.timeout(300)).catch(() => {}));
      await good("six that nobody waits for");

      const write = (one) => fetch(`http://${here}/ask`, { method: "POST", headers: { ...json, authorization: `Bearer ${key("cli")}`, "blueprint-window": "w1" }, body: JSON.stringify({ v: "0.9", ...one }) }).then((got) => got.json());
      const stored = (plan) => ask(key("page"), { do: "read", project, plan });
      const lost = [
        ["before the commit", (id) => `Once ${id}`, "answers", /"field":"store"/, false],
        // Only the commit has the id of its ask in these words.
        ["the answer of the commit", (id) => `ask "${id}"`, "answers", /"code":"maybe_saved"/, true],
        ["the commit", (id) => `ask "${id}"`, "both", /"code":"maybe_saved"/, false],
      ];
      for (const [what, words, goes, says, isSaved] of lost) {
        const saves = Array.from({ length: 6 }, () => randomUUID()).map((id) => ({ id, do: "write", project, plan: `at-${id.slice(0, 8)}`, args: { rev: 0, set: { title: `Once ${id}` } } }));
        swallow = (sent) => (saves.some(({ id }) => sent.includes(words(id))) ? goes : undefined);
        const saved = Promise.all(saves.map(write));
        saved.catch(() => {});
        await pause(300);
        await good(`six lose ${what}`);
        for (const got of await saved) {
          assert.match(JSON.stringify(got.why), says, what);
          assert.equal(got.why.copy, undefined, "only the owner has a button for it");
        }
        // Dolt goes on with a statement for a moment when its connection is gone.
        await pause(3000);
        for (const { plan } of saves) assert.equal((await stored(plan)).ok, isSaved, `${what}: ${plan}`);
        swallow = () => undefined;
        // The same ask again is told what came of it, however often, and it is saved once.
        for (const one of saves) {
          const again = await write(one);
          assert.equal(again.ok, true, `${what}: ${JSON.stringify(again)}`);
          assert.deepEqual(await write(one), again, what);
          assert.equal((await stored(one.plan)).result.rev, 1, what);
        }
      }

      // Every connection dies at once, also those that nobody uses.
      swallow = () => "both";
      await six(() => send({ do: "list", project }, AbortSignal.timeout(300)).catch(() => {}));
      swallow = () => undefined;
      await good("after all of them died");

      // They die at any moment, again and again, while others ask and save. New ones work at once.
      const until = Date.now() + 40_000;
      const load = Array.from({ length: 8 }, async (_, n) => {
        while (Date.now() < until) {
          const one = n < 6 ? send({ do: "list", project }, AbortSignal.timeout(20_000)) : write({ id: randomUUID(), do: "write", project, plan: `load-${randomUUID().slice(0, 8)}`, args: { rev: 0, set: { title: "Load" } } });
          await one.catch(() => {});
        }
      });
      while (Date.now() < until) {
        await pause(100 + Math.random() * 900);
        for (const dies of open) dies();
      }
      await Promise.all(load);
      // All five are free: four hang, and there is one more for somebody else, who doesn't wait for theirs.
      swallow = (sent) => (sent.includes("swallowed") ? "answers" : undefined);
      const four = Array.from({ length: 4 }, () => send(hangs).catch(() => {}));
      await pause(1000);
      const { got, took } = await timed(send({ do: "list", project }, AbortSignal.timeout(20_000)));
      assert.ok(got.ok && took < 2500, `after many died, one was held: ${took} ms, ${JSON.stringify(got).slice(0, 200)}`);
      await Promise.all(four);
    } finally {
      await end();
    }
  },

  async "the log tells which step at the store hangs, while it hangs and when it ended"() {
    let holds = () => undefined;
    const { here, send, end } = await behind("held", (sent, from) => holds(sent, from));
    // In a line of the log the steps are JSON text.
    const slow = () => {
      const lines = file("held/telemetry.jsonl").trim().split("\n").map((line) => JSON.parse(line).fields);
      return lines.filter((line) => line.steps).map((line) => ({ ...line, steps: JSON.parse(line.steps) }));
    };
    const told = (message, id) => {
      const lines = slow().filter((line) => line.message === message);
      return lines.map((line) => line.steps).filter((steps) => steps.some((step) => step.id === id));
    };
    const todo = { do: "todo", project: "held" };
    const save = (id, plan) =>
      fetch(`http://${here}/ask`, { method: "POST", headers: { ...json, authorization: `Bearer ${key("cli")}`, "blueprint-window": "w1" }, body: JSON.stringify({ v: "0.9", id, do: "write", project: "held", plan, args: { rev: 0, set: { title: sentence } } }) }).then((got) => got.json());
    // One statement is held back for three seconds. The log names it before it goes on, and what came of it.
    const once = async (id, words, asks, step, query) => {
      let held = 0;
      holds = (sent) => (held === 0 && sent.includes(words) ? ((held = Date.now()), 3000) : undefined);
      const answer = asks();
      await pause(2000);
      assert.ok(held > 0 && Date.now() - held < 3000, `${query} wasn't held, or this check was too slow`);
      const [hangs] = told("slow steps hang", id);
      assert.ok(hangs, `${query}: nothing while it hangs`);
      const is = (steps) => steps.find((one) => one.id === id);
      assert.deepEqual([is(hangs).step, is(hangs).query], [step, query]);
      assert.equal((await answer).ok, true, query);
      await pause(500);
      const ended = told("slow steps ended", id).map(is);
      const [one] = ended.filter((one) => one.query === query);
      assert.ok(one?.answered && one.ms >= 2900 && one.ms < 6000, JSON.stringify(ended));
    };
    try {
      // As the two values stand in what is sent. The text of a statement goes to Dolt only once for each connection.
      const plans = "\u0004plan\u0004held";
      const [read, all, commit] = [randomUUID(), randomUUID(), randomUUID()];
      await once(read, plans, () => send({ ...todo, id: read }), "reading", "queries/plans");
      // For all projects their names go to Dolt as a list.
      await once(all, '"held"', () => send({ do: "list", id: all }), "reading", "queries/lines_open");
      await once(commit, `ask "${commit}"`, () => save(commit, "one"), "committing", "queries/commit");

      // The connection breaks while the commit hangs. Dolt gave no answer, and the log says so.
      const broken = randomUUID();
      holds = (sent, from) => {
        if (!sent.includes(`ask "${broken}"`)) return undefined;
        holds = () => undefined;
        setTimeout(() => from.destroy(), 2000);
        return 60_000;
      };
      await save(broken, "broken");
      await pause(500);
      const [ends] = told("slow steps ended", broken).map((steps) => steps.find((one) => one.id === broken));
      assert.deepEqual([ends?.step, ends?.answered], ["committing", false], JSON.stringify(ends));

      // All five connections hang, so a sixth ask waits for one of them. One line has them all.
      holds = (sent) => (sent.includes(plans) ? 3000 : undefined);
      const five = Array.from({ length: 5 }, () => send(todo));
      await pause(300);
      const last = randomUUID();
      const sixth = send({ ...todo, id: last });
      await pause(2500);
      const [steps] = told("slow steps hang", last);
      assert.equal(steps.find((one) => one.id === last).step, "waiting for a connection");
      assert.equal(steps.filter((one) => one.query === "queries/plans").length, 5, JSON.stringify(steps));
      holds = () => undefined;
      for (const got of await Promise.all([...five, sixth])) assert.equal(got.ok, true);

      // Killed in the middle of it: the line is there.
      const cut = randomUUID();
      holds = (sent) => (sent.includes(`ask "${cut}"`) ? 60_000 : undefined);
      save(cut, "two").catch(() => {});
      await pause(2000);
      await end();
      assert.equal(told("slow steps hang", cut)[0]?.[0].step, "committing");

      const log = file("held/telemetry.jsonl");
      for (const secret of [sentence, key("page"), key("cli"), key("owner"), "/checks@", "insert into"]) assert.ok(!log.includes(secret), secret);
      // What is quick is never told alone.
      for (const line of slow()) assert.ok(line.steps[0].ms >= 1000, JSON.stringify(line));
    } finally {
      await end();
    }
  },

  async "it hears that it was too slow, and nothing was saved"() {
    const { text, took } = await slow;
    const { why } = JSON.parse(text.slice(text.indexOf("\r\n\r\n")));
    assert.deepEqual([why.code, why.says, why.details], ["ask_too_slow", "This didn't arrive whole within 20 seconds", { most: 20 }], text);
    assert.match(text, /connection: close/i);
    assert.ok(took > 19_000 && took < 29_000, `${took} ms`);
    assert.equal((await ask(key("page"), { do: "read", project, plan: "too-slow" })).why?.code, "plan_unknown");
  },

  async "what is kept for after the restart"() {
    const again = { id: randomUUID(), do: "write", project, plan: "third", args: { rev: 0, set: { title: "Once" } } };
    const answer = await said(["ask", "-"], JSON.stringify(again));
    writeFileSync(kept, JSON.stringify({ zebras: await see(), again, answer }));
  },
};

/** While Dolt is stopped. */
const away = {
  async "the database is the reason, and not the key"() {
    // As `add` asks, before it says anything about the owner's key.
    for (const [whose, one] of [
      ["owner", { do: "list" }],
      ["page", { do: "say", project, plan: "zebras", args: { on: "plan", words: sentence } }],
    ]) {
      const { why } = await ask(key(whose), one);
      assert.ok(["store_busy", "store_away"].includes(why.code), JSON.stringify(why));
      assert.match(why.says, /database/);
      assert.doesNotMatch(JSON.stringify(why), /key/);
      // Without the database it still knows by the key who reads this: the page's words are for the page only.
      assert[whose === "page" ? "doesNotMatch" : "match"](why.instead, /same ask/);
    }
    // One that was saved before Dolt stopped. Nobody can look that up now, so nobody says that it wasn't.
    const { again } = JSON.parse(readFileSync(kept, "utf8"));
    const repeated = await cli(["ask", JSON.stringify(again)]);
    assert.match(repeated.out, /this try saved nothing/);
    assert.match(repeated.err, /may have been saved/);
    assert.ok(repeated.err.includes(`"id":"${again.id}"`), repeated.err);
    const write = await cli(["write", "fourth", JSON.stringify({ rev: 0, set: { title: sentence } })]);
    assert.match(write.out, /database/);
    assert.match(write.out, /The same ask again/);
    assert.doesNotMatch(write.out + write.err, /blueprint add/);
    // Neither the text that wasn't saved nor the password of the database.
    for (const one of [sentence, "/checks@", "root:checks", key("owner")]) assert.ok(!file("telemetry.jsonl").includes(one), "the log has a text");
  },
};

const after = {
  async "a plan is the same after a restart of Dolt"() {
    const before = JSON.parse(readFileSync(kept, "utf8"));
    for (let tries = 0; ; tries++) {
      if (JSON.parse((await http("GET", "/health")).text).store) break;
      assert.ok(tries < 60, "Dolt didn't come back");
      await pause(500);
    }
    assert.deepEqual(await see(), before.zebras);
    assert.deepEqual(await said(["ask", "-"], JSON.stringify(before.again)), before.answer);
  },
};

const stop = {
  async "whoever waits gets an answer when Blueprint stops"() {
    const { mark } = await said(["todo"]);
    const waits = said(["todo", JSON.stringify({ wait: 600, mark })]);
    await pause(1000);
    const began = Date.now();
    process.kill(Number(pid), "SIGTERM");
    assert.equal((await waits).mark, mark);
    while (existsSync(`/proc/${pid}`) && !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, "utf8"))) {
      assert.ok(Date.now() - began < 4000, "it didn't stop");
      await pause(50);
    }
    assert.ok(!existsSync(join(home, "open.html")));
    const away = await cli(["health"]);
    assert.equal(away.code, 1);
    assert.match(away.err, /Blueprint isn't up/);
  },

  /** That one is stopped. So here is one on the same store that this check kills. */
  async "todo --wait goes on when Blueprint was killed and is there again"() {
    let runs;
    const start = async () => {
      runs = spawn(bin, ["up", "--no-open"], { env: { ...process.env, BLUEPRINT_HOME: home }, stdio: "ignore" });
      for (let tries = 0; (await cli(["health"])).code !== 0; tries++) {
        assert.ok(tries < 80, "it didn't start");
        await pause(250);
      }
    };
    const end = async (signal) => {
      const ended = new Promise((resolve) => runs.once("exit", resolve));
      runs.kill(signal);
      await ended;
    };
    try {
      await start();
      const { read, writes, owner } = await texts("killed", "w1");
      await writes("waits", whole().ask.args.set, "w1");
      await read("send", "waits", "--rev", "1");
      const waits = read("todo", "--wait", "60");
      // When it ends too early, that is said below, where the answer is looked at.
      waits.catch(() => {});
      await pause(1500);
      await end("SIGKILL");
      // Longer than an ask is sent again by itself.
      await pause(8000);
      await start();
      await owner("say", "waits", { on: "plan", words: "Only on Sundays" });
      const began = Date.now();
      assert.match(await waits, /Only on Sundays/);
      assert.ok(Date.now() - began < 3000, "it came late");
      // Nobody is there at the first ask: at once.
      await end("SIGTERM");
      const away = await cli(["todo", "--wait", "60"]);
      assert.equal(away.code, 1);
      assert.match(away.err, /Blueprint isn't up/);
      assert.ok(away.took < 3000, `${away.took} ms`);
    } finally {
      if (runs.exitCode === null && runs.signalCode === null) await end("SIGKILL");
    }
  },

  async "no key and no sentence of a plan was written down"() {
    const secret = [key("owner"), key("page"), key("cli"), sentence, "Only forty", "Forty", "/checks@", "sha256"];
    const files = ["telemetry.jsonl", "up.log"].filter((name) => existsSync(join(home, name)));
    for (const name of files) for (const one of secret) assert.ok(!file(name).includes(one), `${name} has ${one}`);
  },
};

mkdirSync(folder, { recursive: true });
const run = { before: checks, away, after, stop }[part];
assert(run, "before, away, after or stop");
for (const [name, check] of Object.entries(run)) {
  try {
    await check();
    console.log(`ok: ${name}`);
  } catch (e) {
    console.error(`FAILED: ${name}\n${e.stack}`);
    process.exit(1);
  }
}
