// Gives a real Claude Code a wish in a small project that uses Blueprint, several times, and looks at what it left there.
// It costs money, so a person starts it, and says the most that one run may cost. It never runs in CI.
// It needs a Blueprint for the trial that is up: docs/README.md, "A second copy on this computer". To try another
// guide, give that copy one under [parts].
// Usage: BLUEPRINT_HOME=<its folder> node scripts/eval.mjs <blueprint> <case> <runs> <model> <most dollars for a run>
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, cpSync, createWriteStream, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { cases } from "./eval/cases.mjs";

const LONGEST = 20 * 60 * 1000;
const [bin, name, runs, model, dollars] = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));
const home = process.env.BLUEPRINT_HOME;
assert(home && realpathSync(home) !== join(homedir(), ".blueprint"), "BLUEPRINT_HOME has to be a folder for the trial");
assert(cases[name], `There are the cases ${Object.keys(cases).join(", ")}`);
assert(Number.isInteger(+runs) && +runs > 0 && model && +dollars > 0, "Say how many runs, which model, and the most dollars that one may cost");

const address = /^address = "(.+)"$/m.exec(readFileSync(join(home, "config.toml"), "utf8"))[1];
const key = (whose) => readFileSync(join(home, "keys", whose), "utf8").trim();
async function ask(whose, one) {
  const headers = { "content-type": "application/json", authorization: `Bearer ${key(whose)}` };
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
      if (readlinkSync(`/proc/${pid}/cwd`) === folder) process.kill(+pid);
    } catch {} // It is gone, or isn't ours.
  }
}

/** Until the agent ends its turn, or can't. */
function works(folder, wish, log) {
  const args = ["-p", wish, "--output-format", "stream-json", "--verbose", "--model", model, "--max-budget-usd", dollars];
  // Without the settings, plugins and servers of whoever starts this.
  args.push("--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence", "--plugin-dir", join(here, "../app/plugin"));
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
      const one = JSON.parse(line);
      if (one.type === "system" && one.subtype === "init") start ??= one;
      if (one.type === "result") end(one.is_error ? `it failed: ${one.subtype}` : undefined, one);
    });
    lines.on("close", () => end("it ended without a result"));
  });
}

/** Yes or no from another model, which sees only the question and the text. */
let judging = 0;
function judge(question, text) {
  const wish = `${question}\nSay yes only when the text itself says so.\n\n<text>\n${JSON.stringify(text, null, 1)}\n</text>`;
  const schema = { type: "object", properties: { where: { type: "string", description: "The words that say so, or nothing" }, yes: { type: "boolean" } }, required: ["where", "yes"] };
  const args = ["-p", "--output-format", "json", "--model", "sonnet", "--max-budget-usd", "1", "--tools", "", "--json-schema", JSON.stringify(schema)];
  args.push("--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence");
  return new Promise((done, failed) => {
    const asked = execFile("claude", args, { cwd: evidence, env, timeout: 5 * 60 * 1000 }, (e, out) => {
      if (e) return failed(e);
      const got = JSON.parse(out);
      judging += got.total_cost_usd;
      appendFileSync(join(evidence, "judge.jsonl"), `${JSON.stringify({ question, ...got.structured_output })}\n`);
      typeof got.structured_output?.yes === "boolean" ? done(got.structured_output.yes) : failed(new Error(`The judge gave no answer: ${out}`));
    });
    asked.stdin.end(wish);
  });
}

async function run(n) {
  const project = `eval-${stamp}-${n}`;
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

    const { why, start, result } = await works(folder, cases[name].wish, join(kept, "agent.jsonl"));
    const stages = Object.fromEntries((await ask("page", { do: "list", project })).result.map(({ plan, stage }) => [plan, stage]));
    const plans = await Promise.all(Object.keys(stages).map((plan) => ask("page", { do: "read", project, plan })));
    git("add", "--all");
    const saw = { stages, plan: plans[0]?.result.plan, changed: git("diff", "--cached", "--name-only", before).split("\n").filter(Boolean), says: result?.result ?? "", judge };
    writeFileSync(join(kept, "plans.json"), JSON.stringify(plans, null, 2));
    writeFileSync(join(kept, "changes.diff"), git("diff", "--cached", before));
    // A run that didn't get to its end, or in which the agent never heard of Blueprint alone, says nothing about the guide.
    const plugins = start?.plugins?.filter((one) => one.path !== "builtin").map((one) => one.name).join();
    const invalid = why ?? (plugins === "blueprint" ? undefined : `the agent has other plugins: ${plugins}`);
    const checks = {};
    if (!invalid) for (const [says, holds] of cases[name].checks) checks[says] = !!(await holds(saw));
    return {
      n, invalid, model: start?.model, claude: start?.claude_code_version,
      checks,
      dollars: result?.total_cost_usd, seconds: Math.round((result?.duration_ms ?? 0) / 1000), turns: result?.num_turns,
      tokens: result?.modelUsage, refused: result?.permission_denials, stages, changed: saw.changed,
    };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
const evidence = join(home, "eval", `${stamp}-${name}`);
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
  console.log(`${basename(evidence)} ${n}: ${one.invalid ? `doesn't count, ${one.invalid}` : Object.entries(one.checks).map(([says, held]) => `${held ? "held" : "NOT HELD"}: ${says}`).join("; ")}. $${one.dollars?.toFixed(2)}, ${one.seconds} s, ${one.turns} turns`);
  return some();
}
await Promise.all([some(), some(), some(), some(), some()]);
const counted = all.filter((one) => !one.invalid);
for (const [says] of cases[name].checks) console.log(`${counted.filter((one) => one.checks[says]).length} of ${counted.length}: ${says}`);
console.log(`$${all.reduce((sum, one) => sum + (one.dollars ?? 0), judging).toFixed(2)} in all, $${judging.toFixed(2)} of it for the judge. What each run did: ${evidence}`);
// How often something held is for a person to judge. A run that doesn't count is an error: the numbers would say more than was tried.
assert.equal(counted.length, +runs, "Not every run counts");
