// Gives a real Claude Code a wish in a small project that uses Blueprint, several times, and looks at what it left there.
// It costs money, so a person starts it, and says the most that one run may cost. A judge comes on top: a few cents for
// each question, and never more than 25. It never runs in CI.
// It needs a Blueprint for the trial that is up: docs/README.md, "A second copy on this computer". To try another
// guide, give that copy one under [parts].
// Usage: BLUEPRINT_HOME=<its folder> node scripts/eval.mjs <blueprint> <case> <runs> <model> <most dollars for a run>
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { cases } from "./eval/cases.mjs";

const LONGEST = 20 * 60 * 1000;
const [bin, name, runs, model, dollars] = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));
const home = process.env.BLUEPRINT_HOME;
const own = join(homedir(), ".blueprint");
assert(home && realpathSync(home) !== (existsSync(own) && realpathSync(own)),"BLUEPRINT_HOME has to be a folder for the trial");
assert(cases[name], `There are the cases ${Object.keys(cases).join(", ")}`);
assert(Number.isInteger(+runs) && +runs > 0 && model && +dollars > 0, "Say how many runs, which model, and the most dollars that one may cost");

const address = /^address = "(.+)"$/m.exec(readFileSync(join(home, "config.toml"), "utf8"))[1];
const key = (whose) => readFileSync(join(home, "keys", whose), "utf8").trim();
async function ask(whose, one, window = "") {
  const headers = { "content-type": "application/json", authorization: `Bearer ${key(whose)}`, "blueprint-window": window };
  const body = JSON.stringify({ v: "0.9", id: randomUUID(), ...one });
  const answer = await (await fetch(`http://${address}/ask`, { method: "POST", headers, body })).json();
  assert.equal(answer.ok, true, JSON.stringify(answer));
  return answer;
}

// The agent may do what the documents tell somebody to allow, and change files in its folder. All else is refused.
const allowed = [...readFileSync(join(here, "../docs/README.md"), "utf8").matchAll(/"(Bash\(blueprint [^"]+\))"/g)].map((found) => found[1]);
assert(allowed.length > 5, "docs/README.md has no list of what an agent may run");
// Nothing of the session that starts this reaches the agent.
const env = Object.fromEntries(Object.entries(process.env).filter(([one]) => !/^(CLAUDE|OMC_)/.test(one)));
env.PATH = dirname(resolve(bin)) + delimiter + env.PATH;

/** Each agent that works, with its folder. None outlives this program. */
const working = new Map();
process.on("exit", () => {
  for (const [agent, folder] of working) {
    stop(agent, folder);
    rmSync(folder, { recursive: true, force: true });
  }
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));

/** Stops the agent, and what it left running in its folder, such as a `todo` that waits. */
function stop(agent, folder) {
  agent.kill();
  for (const pid of readdirSync("/proc").filter((one) => /^\d+$/.test(one))) {
    try {
      if (`${readlinkSync(`/proc/${pid}/cwd`)}/`.startsWith(`${folder}/`)) process.kill(+pid);
    } catch {} // It is gone, or isn't ours.
  }
}

/** Until the agent ends its turn, or can't. */
function works(folder, wish, window, log) {
  const args = ["-p", wish, "--output-format", "stream-json", "--verbose", "--model", model, "--max-budget-usd", dollars];
  // Without the settings, plugins and servers of whoever starts this.
  args.push("--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence", "--session-id", window, "--plugin-dir", join(here, "../app/plugin"));
  args.push("--permission-mode", "acceptEdits", "--permission-prompts", "none", "--allowedTools", ...allowed);
  const agent = spawn("claude", args, { cwd: folder, env, stdio: ["ignore", "pipe", "pipe"] });
  working.set(agent, folder);
  agent.stderr.pipe(createWriteStream(`${log}.err`));
  return new Promise((done, failed) => {
    let start;
    const end = (why, result) => {
      // It still says something after its result.
      lines.removeAllListeners("line");
      clearTimeout(late);
      stop(agent, folder);
      working.delete(agent);
      done({ why, start, result });
    };
    const late = setTimeout(() => end("it took too long"), LONGEST);
    agent.on("error", failed);
    const lines = createInterface({ input: agent.stdout });
    lines.on("line", (line) => {
      appendFileSync(log, `${line}\n`);
      const one = parsed(line);
      if (one?.type === "system" && one.subtype === "init") start ??= one;
      if (one?.type === "result") end(one.is_error ? `it failed: ${one.subtype}` : undefined, one);
    });
    lines.on("close", () => end("it ended without a result"));
  });
}

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {}
};

/** Yes or no from another model, which sees only the question and the text. What it said and cost goes into `answers`. */
function judge(question, text, answers) {
  const wish = `${question}\nSay yes only when the text itself says so.\n\n<text>\n${JSON.stringify(text, null, 1)}\n</text>`;
  const schema = { type: "object", properties: { where: { type: "string", description: "The words that say so, or nothing" }, yes: { type: "boolean" } }, required: ["where", "yes"] };
  const args = ["-p", "--output-format", "json", "--model", "sonnet", "--max-budget-usd", "0.25","--tools", "", "--json-schema", JSON.stringify(schema)];
  args.push("--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence");
  return new Promise((done, failed) => {
    const asked = execFile("claude", args, { cwd: evidence, env, timeout: 5 * 60 * 1000 }, (e, out) => {
      const got = parsed(out);
      const answer = got?.structured_output;
      answers.push({ question, ...answer, model: Object.keys(got?.modelUsage ?? {}).join(), dollars: got?.total_cost_usd });
      if (!e && typeof answer?.yes === "boolean") done(answer.yes);
      else failed(new Error(`the judge gave no answer: ${(out || e?.message || "").slice(0, 300)}`));
    });
    asked.stdin.on("error", () => {}); // It is gone already, and the callback says why.
    asked.stdin.end(wish);
  });
}

/** A plan of this window, which the owner of the trial approved. That one is made up, as its keys are. */
async function approved(project, window, { id: plan, set }) {
  const { rev } = await ask("cli", { do: "write", project, plan, args: { rev: 0, set } }, window);
  await ask("cli", { do: "send", project, plan, args: { rev } }, window);
  const { view } = (await ask("page", { do: "read", project, plan })).result;
  await ask("page", { do: "approve", project, plan, args: { saw: view } });
}

/** One run. Whatever goes wrong in it, it only doesn't count: what is known by then is kept, and the others go on. */
async function run(n) {
  const one = { n, judge: [] };
  // Also the name of the evidence, so that two evals never share a project.
  const project = `${basename(evidence)}-${n}`;
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "library-")));
  const kept = join(evidence, String(n));
  mkdirSync(kept);
  try {
    cpSync(join(here, "eval/library"), folder, { recursive: true });
    const git = (...args) => execFileSync("git", ["-c", "user.name=eval", "-c", "user.email=eval@localhost", ...args], { cwd: folder, encoding: "utf8" });
    git("init", "--quiet");
    git("add", ".");
    git("commit", "--quiet", "--message", "The library");
    const before = git("rev-parse", "HEAD").trim();
    const seal = (whose) => `sha256:${createHash("sha256").update(key(whose)).digest("hex")}`;
    await ask("owner", { do: "grant", project, args: { to: "page", can: ["read", "search", "answer", "approve"], key: seal("page") } });
    await ask("owner", { do: "grant", project, args: { to: "cli", can: ["read", "search", "write"], key: seal("cli") } });
    appendFileSync(join(home, "config.toml"), `\n[[project]]\nname = "${project}"\nfolder = ${JSON.stringify(folder)}\n`);
    writeFileSync(join(kept, "guide.md"), execFileSync(resolve(bin), ["guide"], { cwd: folder, encoding: "utf8", env }));

    const window = randomUUID();
    if (cases[name].approved) await approved(project, window, cases[name].approved);
    const { why, start, result } = await works(folder, cases[name].wish, window, join(kept, "agent.jsonl"));
    Object.assign(one, { model: start?.model, claude: start?.claude_code_version, dollars: result?.total_cost_usd, turns: result?.num_turns });
    Object.assign(one, { seconds: Math.round((result?.duration_ms ?? 0) / 1000), tokens: result?.modelUsage, refused: result?.permission_denials });
    // A run that didn't get to its end, or in which the agent heard of more than Blueprint, says nothing about the guide.
    const plugins = start?.plugins?.filter((plugin) => plugin.path !== "builtin").map((plugin) => plugin.name).join();
    one.invalid = why ?? (plugins === "blueprint" ? undefined : `the agent has other plugins: ${plugins}`);
    git("add", "--all");
    one.changed = git("diff", "--cached", "--name-only", before).split("\n").filter(Boolean);
    writeFileSync(join(kept, "changes.diff"), git("diff", "--cached", before));
    one.stages = {};
    for (const which of [{}, { done: true }]) {
      let page_token;
      do {
        const page = await ask("page", { do: "list", project, args: { ...which, page_size: 500, ...(page_token && { page_token }) } });
        for (const { plan, stage } of page.result) one.stages[plan] = stage;
        page_token = page.next_page_token;
      } while (page_token);
    }
    const plans = await Promise.all(Object.keys(one.stages).map((plan) => ask("page", { do: "read", project, plan })));
    writeFileSync(join(kept, "plans.json"), JSON.stringify(plans, null, 2));
    if (one.invalid) return one;
    const asks = (question, text) => judge(question, text, one.judge);
    const runs = (code) => {
      try {
        return execFileSync("node", ["--input-type=module", "--eval", code], { cwd: folder, env, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"] }).trim();
      } catch (e) {
        return `it failed: ${e.message}`;
      }
    };
    const saw = { stages: one.stages, plan: plans[0]?.result.plan, changed: one.changed, says: result.result ?? "", judge: asks, runs };
    const checks = {};
    for (const [says, holds] of cases[name].checks) checks[says] = !!(await holds(saw));
    one.checks = checks;
    return one;
  } catch (e) {
    one.invalid ??= e.message;
    return one;
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
const evidence = join(home, "eval", `${name}-${stamp}-${randomUUID().slice(0, 8)}`);
mkdirSync(evidence, { recursive: true });
const all = [];
let next = 1;
/** Takes the next run until there is none. Agents mostly wait for their model, so a few at once don't slow each other down. */
async function some() {
  if (next > +runs) return;
  const n = next++;
  const one = await run(n);
  all.push(one);
  writeFileSync(join(evidence, "runs.json"), JSON.stringify({ case: name, wish: cases[name].wish, asked: +runs, commit: execFileSync("git", ["-C", here, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), runs: all }, null, 2));
  console.log(`${basename(evidence)} ${n}: ${one.invalid ? `doesn't count, ${one.invalid}` : Object.entries(one.checks).map(([says, held]) => `${held ? "held" : "NOT HELD"}: ${says}`).join("; ")}. $${one.dollars?.toFixed(2) ?? "?"}, ${one.seconds ?? "?"} s, ${one.turns ?? "?"} turns`);
  return some();
}
await Promise.all([some(), some(), some(), some(), some()]);
const counted = all.filter((one) => !one.invalid);
for (const [says] of cases[name].checks) console.log(`${counted.filter((one) => one.checks[says]).length} of ${counted.length}: ${says}`);
const refused = all.flatMap((one) => one.refused ?? []);
const ours = refused.filter((one) => /\bblueprint\b/.test(one.tool_input?.command)).length;
console.log(`Refused: ${ours} commands with \`blueprint\` in them, and ${refused.length - ours} others`);
const sum = (costs) => `$${costs.reduce((some, cost) => some + (cost ?? 0), 0).toFixed(2)}`;
const silent = all.filter((one) => one.dollars === undefined).length;
console.log(`${sum(all.map((one) => one.dollars))} for the agents${silent ? `, without ${silent} that didn't say` : ""}, and ${sum(all.flatMap((one) => one.judge.map((said) => said.dollars)))} for the judge`);
console.log(`What each run did: ${evidence}`);
// How often something held is for a person to judge. A run that doesn't count is an error: the numbers would say more than was tried.
assert.equal(counted.length, +runs, "Not every run counts");
