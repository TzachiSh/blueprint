// The screen where the owner approves: what stands on it, what opens, and what becomes of a yes.
import { chromium, expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, example, letters, plan, Trial } from "./trial.ts";

const trial = new Trial();
test.describe.configure({ mode: "parallel" });

const line = (says: string) => ({ says, step: "list", no_check: "Only a trial" });
const small = (n: number) => ({ about: `Small thing ${n}`, decided: `Way ${n}`, name: `Way ${n}`, why: "The shortest", instead: [{ says: `Other ${n}`, name: `Other ${n}`, means: "Longer", good: "Freer", bad: "Slower" }], weight: "small", settles: ["orders/list"] });
/** A plan with only what one needs, and `short` and the rest on top of it. */
const plain = (more: object) => ({
  title: "Orders in a list", about: "One list of all orders", why: "The owner asked on Dec 28", today: "Orders stand in five places", build: "Small. One agent",
  "steps/list": { title: "The list" }, "things/orders": { name: "Orders", label: "feature", about: "What people bought", state: "changes", uses: [] }, "contract/orders/list": line("All orders stand in one list"), ...more,
});
const EIGHT = Array.from({ length: 8 }, (_, n) => n + 1);
const reasons = (all: number[]) => all.map((n) => ({ line: `orders/l${n}`, name: `Name ${n}`, why: `Reason ${n}` }));
const pop = (page: Page) => page.getByRole("dialog");
const gone = (page: Page) => page.getByRole("region", { name: "Gone or different" }).getByRole("article");

for (const [name, viewport] of Object.entries({ wide: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeEach(async ({ page }, { testId }) => {
      agent = await trial.project(`approval-${name}-${testId}`);
      await trial.known(page);
    });
    const yes = async (plan: string) => trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } });
    const again = async (plan: string, set: object, more: { remove?: string[]; handled?: object[] } = {}) => {
      const { rev } = await agent.read(plan);
      const wrote = await agent.run({ do: "write", plan, args: { rev, set, ...(more.remove && { remove: more.remove }) } });
      await agent.run({ do: "send", plan, args: { rev: wrote.rev, ...(more.handled && { handled: more.handled }) } });
    };
    /** Eight lines were approved. Six of them are gone and two are different, with a reason for each but `without`. */
    const changed = async (plan: string, without: number[] = []) => {
      await agent.sends(plan, plain({ ...Object.fromEntries(EIGHT.map((n) => [`contract/orders/l${n}`, line(`Old ${n}`)])), short: { gets: "The first list", lost: [] } }));
      await yes(plan);
      const set = { "contract/orders/l7": line("New 7"), "contract/orders/l8": line("New 8"), short: { gets: "A better list", lost: [], was: reasons(EIGHT.filter((n) => !without.includes(n))) } };
      await again(plan, set, { remove: EIGHT.slice(0, 6).map((n) => `contract/orders/l${n}`) });
      return `${trial.page}/#/${agent.project}/${plan}/plan`;
    };
    const inSight = async (page: Page, text: string) => {
      const box = (await page.getByText(text).filter({ visible: true }).first().boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      return box;
    };
    const stage = async (plan: string) => (await agent.read(plan)).stage;

    test("what they get and accept stands first, and the small decisions are counted", async ({ page }) => {
      // The contract calls it "then".
      // oxlint-disable-next-line unicorn/no-thenable
      const shows = [{ now: "Five places", then: "One list" }, { of: "On the phone", now: "Nothing", then: "The same list" }];
      const at = await agent.sends("first", plain({
        ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`decisions/d${n}`, small(n)])),
        "setup/key": { what: "Make a key for the mail service", how: "In its settings", name: "your mail key" },
        short: { gets: "All orders in one list", shows, limit: "The list is empty until Sunday", lost: [] },
      }));
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("heading", { level: 1, name: "All orders in one list" })).toBeVisible();
      for (const text of ["You get", "You accept", "Five places", "One list", "your mail key", "The list is empty until Sunday", "6 things", "Nothing is lost for good"]) await inSight(page, text);
      await expect(page.getByRole("button", { name: /The agent chose 6 things.*Way 1/ })).toBeVisible();
      await page.getByRole("button", { name: /Five places/ }).click();
      await expect(pop(page).getByText("The same list", { exact: true })).toBeVisible();
    });

    test("a plan without the short texts has its title, and what Blueprint counts", async ({ page }) => {
      const at = await agent.sends("older", plain({ "decisions/d1": { ...small(1), name: undefined } }));
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("heading", { level: 1, name: "Orders in a list" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "You get" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "The agent chose: Way 1" })).toBeVisible();
      await inSight(page, "The agent didn’t say if something can’t be undone");
      for (const one of await page.getByRole("heading").filter({ visible: true }).all()) expect((await one.textContent())?.trim()).not.toBe("");
      await expect(approve(page)).toBeEnabled();
    });

    test("each of eight changes stands in the open, with the reason and the way back", async ({ page }) => {
      await page.goto(await changed("eight"));
      await expect(gone(page)).toHaveCount(8);
      for (const [nth, n] of EIGHT.entries()) {
        const one = gone(page).nth(nth);
        for (const text of [`Name ${n}`, `Old ${n}`, n > 6 ? `New ${n}` : "It is gone", `Reason ${n}`]) await expect(one.getByText(text)).toBeVisible();
        await expect(one.getByRole("button", { name: "Put it back" })).toBeVisible();
      }
      await expect(page.getByText(/^Replaces your .+ plan$/)).toBeVisible();
      await gone(page).nth(2).getByRole("button", { name: "Put it back" }).click();
      await expect.poll(async () => (await agent.todo("eight")).map((one: { on?: string; words?: string }) => [one.on, one.words])).toContainEqual(["contract/orders/l3", "Put it back"]);
      await expect(approve(page)).toBeDisabled();
      await expect(page.locator(".bar")).toContainText("The agent works on what you said");
    });

    for (const [press, does] of [["Leave it out", "approves"], ["Put it back", "waits"]] as const) {
      test(`a change without a reason stands on top, until “${press}”`, async ({ page }) => {
        await page.goto(await changed("silent", [4]));
        const waits = page.locator("#waits");
        await inSight(page, "The agent gave no reason.");
        await expect(waits.getByText("Old 4")).toBeVisible();
        await expect(gone(page)).toHaveCount(7);
        await expect(approve(page)).toBeDisabled();
        await waits.getByRole("button", { name: press }).click();
        if (does === "approves") await expect(approve(page)).toBeEnabled();
        else {
          await expect(page.locator(".bar")).toContainText("The agent works on what you said");
          await expect(approve(page)).toBeDisabled();
        }
      });
    }

    for (const first of ["", "Leave it out"]) {
      test(`the agent says done to “Put it back”${first && " after “Leave it out”"} and changes nothing: they see that it isn’t back`, async ({ page }) => {
        const at = await changed("done", [4]);
        await page.goto(at);
        const waits = page.locator("#waits");
        if (first) {
          await waits.getByRole("button", { name: first }).click();
          await expect(approve(page)).toBeEnabled();
          await page.reload();
          await expect(gone(page)).toHaveCount(8);
          await expect(waits).toHaveCount(0);
        }
        const card = page.getByRole("article").filter({ hasText: "Old 4" });
        await card.getByRole("button", { name: "Put it back" }).click();
        await expect(card.getByRole("button", { name: "Sent" })).toHaveAttribute("aria-pressed", "true");
        await expect.poll(async () => (await agent.read("done")).lines.filter(({ by }: { by: string }) => by === "owner").length).toBe(1);
        const { n } = (await agent.read("done")).lines.find(({ by }: { by: string }) => by === "owner");
        await again("done", { build: "Middle. One agent" }, { handled: [{ n, did: "done", how: "It is back" }] });
        await page.reload();
        await expect(waits.getByText("Old 4")).toBeVisible();
        await expect(waits).toContainText("It is gone");
        await expect(approve(page)).toBeDisabled();
        // Nothing but the owner's word lets it go.
        await waits.getByRole("button", { name: "Leave it out" }).click();
        await expect(approve(page)).toBeEnabled();
      });
    }

    test("“Keep the change” takes one that is only different", async ({ page }) => {
      await page.goto(await changed("keep", [7]));
      const waits = page.locator("#waits");
      await expect(waits.getByText("New 7")).toBeVisible();
      await expect(waits.getByRole("button", { name: "Leave it out" })).toHaveCount(0);
      await waits.getByRole("button", { name: "Keep the change" }).click();
      await expect(approve(page)).toBeEnabled();
    });

    /** They wrote line 7 themselves, and the agent did that or not. */
    const theirs = async (plan: string, did: "done" | "not", set: object = {}) => {
      await agent.sends(plan, plain({ "contract/orders/l7": line("Old 7"), short: { gets: "The first list", lost: [] } }));
      await yes(plan);
      const on = "contract/orders/l7";
      await trial.ask("page", { do: "say", project: agent.project, plan, args: { on, says: "My own 7", saw: (await agent.read(plan)).marks[on] } });
      const { n } = (await agent.read(plan)).lines.at(-1);
      await again(plan, { build: "Middle. One agent", ...set }, { handled: [{ n, did, how: "Because of the law" }] });
      return `${trial.page}/#/${agent.project}/${plan}/plan`;
    };
    const seven = (says: string, detail?: string) => ({ "contract/orders/l7": { ...line(says), ...(detail && { detail }) } });

    test("their own sentence that reads differently has its own words, the reason, and an answer", async ({ page }) => {
      const at = await theirs("wrote", "done");
      await again("wrote", { ...seven("New 7", "Another detail"), short: { gets: "A list", lost: [], was: reasons([7]) } });
      await page.goto(at);
      const waits = page.locator("#waits");
      await inSight(page, "You wrote \"My own 7\"");
      await expect(waits.getByRole("article")).toHaveCount(1);
      await expect(waits.getByText("Reason 7")).toBeVisible();
      for (const name of ["Keep the change", "Leave it out", "Put it back"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
      await expect(waits.getByRole("button", { name: "Answer it" })).toBeVisible();
      await expect(gone(page)).toHaveCount(0);
      await expect(approve(page)).toBeDisabled();
      await waits.getByRole("button", { name: "Take it" }).click();
      await expect(approve(page)).toBeEnabled();
    });

    test("a text that they approved in place of their own sentence is what counts from then on", async ({ page }) => {
      const at = await theirs("instead", "not", seven("Theirs 7"));
      await page.goto(at);
      await page.locator("#waits").getByRole("button", { name: "All right" }).click();
      await expect(approve(page)).toBeEnabled();
      await yes("instead");
      await again("instead", seven("New 7"));
      await page.reload();
      const waits = page.locator("#waits");
      await expect(waits.getByText("Theirs 7")).toBeVisible();
      await expect(waits.getByText("New 7")).toBeVisible();
      await waits.getByRole("button", { name: "Keep the change" }).click();
      await expect(approve(page)).toBeEnabled();
    });

    test("a sentence that wasn’t done, and a change beside it, each have their own answer", async ({ page }) => {
      await page.goto(await theirs("both", "not", seven("Theirs 7", "Another detail")));
      const waits = page.locator("#waits");
      await expect(waits.getByRole("article")).toHaveCount(2);
      await waits.getByRole("button", { name: "Keep the change" }).click();
      await expect(waits.getByRole("button", { name: "Keep the change" })).toHaveAttribute("aria-pressed", "true");
      await expect(approve(page)).toBeDisabled();
      await waits.getByRole("button", { name: "All right" }).click();
      await expect(approve(page)).toBeEnabled();
    });

    const LEFT = "You left it like this";
    test("what they asked back and the agent didn’t do is never told as left by them, and each answer names its requirement", async ({ page }) => {
      const at = await changed("asked", [1, 2, 3]);
      await page.goto(at);
      const waits = page.locator("#waits").getByRole("article");
      for (const n of [1, 2, 3]) {
        const one = waits.filter({ hasText: `Old ${n}` });
        await one.getByRole("button", { name: "Put it back" }).click();
        await expect(one.getByRole("button", { name: "Sent" })).toBeVisible();
      }
      const mine = async () => (await agent.read("asked")).lines.filter((one: { by: string; closed: boolean }) => one.by === "owner" && !one.closed) as { n: number }[];
      await expect.poll(async () => (await mine()).length).toBe(3);
      await again("asked", { build: "Middle. One agent" }, { handled: (await mine()).map(({ n }) => ({ n, did: "not", how: "The law forbids it" })) });
      await page.reload();
      await expect(waits).toHaveCount(3);
      for (const n of [1, 2, 3]) await expect(waits.nth(n - 1)).toContainText(`Old ${n}`);
      const isTold = async () => {
        for (const n of [1, 2, 3]) {
          const one = gone(page).filter({ hasText: `Old ${n}` });
          await expect(one).toContainText("You asked for it back");
          await expect(one).toContainText("The law forbids it");
        }
        await expect(page.getByText(LEFT)).toHaveCount(0);
      };
      await isTold();
      for (const n of [0, 1, 2]) {
        await waits.nth(n).getByRole("button", { name: "All right" }).click();
        await expect(waits.nth(n).getByRole("button", { name: "All right" })).toHaveAttribute("aria-pressed", "true");
      }
      await expect(approve(page)).toBeEnabled();
      await page.reload();
      await expect(waits).toHaveCount(0);
      await isTold();
    });

    test("what the agent did names its requirement too", async ({ page }) => {
      await changed("did");
      const on = ["contract/orders/l7", "contract/orders/list"];
      for (const one of on) await trial.ask("page", { do: "say", project: agent.project, plan: "did", args: { on: one, words: "Shorter, please" } });
      const all = (await agent.read("did")).lines.filter(({ by }: { by: string }) => by === "owner");
      await again("did", { build: "Middle. One agent" }, { handled: all.map(({ n }: { n: number }) => ({ n, did: "done", how: "It is shorter" })) });
      await page.goto(`${trial.page}/#/${agent.project}/did/plan`);
      const answered = page.locator(".answered").getByRole("article");
      await expect(answered.nth(0)).toContainText("New 7");
      await expect(answered.nth(1)).toContainText("All orders stand in one list");
    });

    test("a change that nobody told them of has no reason, and no answer of theirs", async ({ page }) => {
      const at = await changed("before", [4, 7]);
      // As a plan is that was sent before Blueprint wrote such lines.
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do !== "read") return route.continue();
        const got = await (await route.fetch()).json();
        got.result.lines = got.result.lines.filter(({ by }: { by: string }) => by !== "agent");
        await route.fulfill({ json: got });
      });
      await page.goto(at);
      await expect(gone(page)).toHaveCount(8);
      for (const text of ["Old 4", "Old 7"]) {
        const one = gone(page).filter({ hasText: text });
        await expect(one).toContainText("The agent gave no reason.");
        await expect(one.getByRole("button", { name: "Put it back" })).toBeVisible();
      }
      await expect(page.getByText(LEFT)).toHaveCount(0);
    });

    test("“Show it” leads to a sentence that they wrote anew and didn’t send, when its line is gone", async ({ page }) => {
      const at = `${await agent.sends("anew", plain({ "contract/orders/export": line("The list can be exported"), "setup/key": { what: "Make a key", how: "In its settings" } }))}/plan`;
      // Another one stands there too, so that not just any words do.
      for (const [on, opens, words] of [["setup/key", "Say something", "About the key"], ["contract/orders/export", "Rewrite it", "The list can be exported as a table"]] as const) {
        await page.goto("about:blank");
        await page.goto(`${at}/whole/${encodeURIComponent(on)}`);
        await pop(page).getByRole("button", { name: opens }).filter({ visible: true }).click();
        await pop(page).getByRole("textbox").filter({ visible: true }).fill(words);
      }
      await again("anew", { build: "Middle. One agent" }, { remove: ["contract/orders/export", "setup/key"] });
      await page.goto("about:blank");
      await page.goto(at);
      const first = page.locator(".approval .unsent").first();
      await expect(first).toBeVisible();
      const words = await first.locator("p").first().innerText();
      await page.getByRole("button", { name: "Show it" }).click();
      await page.waitForTimeout(500);
      await expect(page.getByText(words, { exact: true }).filter({ visible: true }).first()).toBeInViewport({ ratio: 1 });
      await expect(pop(page)).toHaveCount(0);
    });

    test("a slow second press on what the agent chose is no look at a decision, and to go on from one is", async ({ page }) => {
      const at = await agent.sends("slow", plain({ "decisions/d1": small(1), "decisions/d2": small(2), "decisions/d3": small(3) }));
      const seen = async () => Object.keys((await agent.read("slow")).seen);
      for (const part of [0.1, 0.5, 0.9]) {
        await page.goto("about:blank");
        await page.goto(`${at}/plan`);
        const { x, y, width, height } = (await page.getByRole("button", { name: /The agent chose/ }).boundingBox())!;
        await page.mouse.click(x + width / 2, y + height * part);
        await expect(pop(page)).toBeVisible();
        await page.waitForTimeout(800);
        await page.mouse.click(x + width / 2, y + height * part);
        await page.waitForTimeout(1000);
        expect(await seen(), `${part} of its height`).toEqual([]);
      }
      const leaves = { d1: () => pop(page).getByRole("button", { name: "Back" }).click(), d2: () => page.keyboard.press("Escape"), d3: () => page.mouse.click(2, 2) };
      const all: string[] = [];
      for (const [key, leave] of Object.entries(leaves)) {
        await page.goto("about:blank");
        await page.goto(`${at}/plan/chose/${encodeURIComponent(`chose/${key}`)}`);
        await expect(pop(page).getByRole("heading", { level: 2, name: `Small thing ${key.slice(1)}` })).toBeVisible();
        await leave();
        all.push(key);
        await expect.poll(async () => (await seen()).sort()).toEqual(all);
      }
    });

    test("a press that isn’t saved is told by the name of its button", async ({ page, context }) => {
      await page.goto(await changed("named", [4, 7]));
      const waits = page.locator("#waits");
      await expect(waits.getByRole("article")).toHaveCount(2);
      for (const [text, name] of [["Old 4", "Leave it out"], ["Old 7", "Keep the change"]] as const) {
        await context.setOffline(true);
        await waits.getByRole("article").filter({ hasText: text }).getByRole("button", { name }).click();
        await expect(page.getByRole("alert").filter({ visible: true })).toContainText(`“${name}”`, { timeout: 20_000 });
        await expect(page.getByRole("alert").filter({ visible: true })).not.toContainText("All right");
        await context.setOffline(false);
      }
    });

    test("a reason that they approved before was for an earlier change", async ({ page }) => {
      const at = await changed("twice");
      await yes("twice");
      await again("twice", { "contract/orders/l7": line("Newer 7"), short: { gets: "A better list", lost: [], was: reasons(EIGHT) } });
      await page.goto(at);
      await expect(page.locator("#waits").getByText("Newer 7")).toBeVisible();
      await expect(page.getByText("Reason 7").filter({ visible: true })).toHaveCount(0);
    });

    test("two things that can’t be undone stand right above Approve, and a lasting decision with them", async ({ page }) => {
      const lost = [{ what: "Orders before 2020", when: "on Sunday" }, { what: "The names of buyers", when: "on Sunday" }];
      const at = await agent.sends("lost", plain({ short: { gets: "A fast list", lost } }));
      await page.goto(`${at}/plan`);
      const top = (await approve(page).boundingBox())!.y;
      for (const { what } of lost) {
        const { y, height } = await inSight(page, what);
        expect(y + height).toBeLessThanOrEqual(top);
      }
      await expect(page.locator(".strip")).toContainText("Can’t be undone, on Sunday");
      const lasts = await agent.sends("lasts", plain({ "decisions/d1": { ...small(1), lasting: true, lost: "The old numbers" }, short: { gets: "A fast list", lost: [] } }));
      await page.goto(`${lasts}/plan`);
      await expect(page.locator(".strip")).toContainText("The old numbers");
    });

    test("what opens stands in the middle, closes in four ways, and keeps what was typed", async ({ page }) => {
      const at = await agent.sends("opens", example());
      await page.goto(`${at}/plan`);
      const opens = page.getByRole("button", { name: "Whole plan" });
      const ways = {
        cross: () => pop(page).getByRole("button", { name: "Close" }).click(),
        beside: () => page.mouse.click(4, viewport.height / 2),
        Escape: () => page.keyboard.press("Escape"),
        Back: () => page.goBack(),
      };
      for (const [way, closes] of Object.entries(ways)) {
        await opens.click();
        await expect(pop(page), way).toBeVisible();
        const { x, y, width, height } = (await pop(page).boundingBox())!;
        expect(Math.abs(x + width / 2 - viewport.width / 2)).toBeLessThan(2);
        expect(Math.abs(y + height / 2 - viewport.height / 2)).toBeLessThan(2);
        // Nothing behind it is under the finger.
        expect(await approve(page).evaluate((one) => {
          const { x, y, width, height } = one.getBoundingClientRect();
          return one.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        })).toBe(false);
        await closes();
        await expect(pop(page), way).toHaveCount(0);
        await expect(page).toHaveURL(`${at}/plan`);
      }
      // One subject at a time: a row turns to its page, and Back turns back.
      await opens.click();
      await pop(page).getByRole("button", { name: /A deleted user can't sign in/ }).click();
      await expect(pop(page).getByRole("heading", { level: 2 }).filter({ visible: true })).toHaveText("A deleted user can't sign in");
      await expect(pop(page).getByText("It says that there is no such user")).toBeVisible();
      await pop(page).getByRole("button", { name: "Back" }).click();
      await expect(pop(page).getByRole("heading", { level: 2, name: "An admin can delete a user" })).toBeVisible();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      await pop(page).getByRole("textbox").fill("Why not today?");
      await page.keyboard.press("Escape");
      await expect(approve(page)).toBeDisabled();
      await expect(page.locator(".bar")).toContainText("You didn’t send what you wrote under Ask.");
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      await expect(pop(page).getByRole("textbox")).toHaveValue("Why not today?");
      await pop(page).getByRole("button", { name: "Send it to the agent" }).click();
      await expect.poll(async () => (await agent.todo("opens")).map((one: { words?: string }) => one.words)).toContain("Why not today?");
    });

    test("a double press on the cross presses nothing that lies behind it", async ({ browser }) => {
      const context = await browser.newContext({ viewport, hasTouch: name === "phone", isMobile: name === "phone" });
      const page = await context.newPage();
      await trial.known(page);
      const at = await changed("cross");
      const cross = pop(page).getByRole("button", { name: "Close" });
      const back = gone(page).nth(6).getByRole("button", { name: "Put it back" });
      const press = async (x: number, y: number) => {
        if (name === "phone") return page.touchscreen.tap(x, y);
        await page.mouse.move(x, y);
        for (const clickCount of [1, 2]) {
          await page.mouse.down({ clickCount });
          await page.mouse.up({ clickCount });
          await page.waitForTimeout(120);
        }
      };
      await page.goto(`${at}/ask`);
      const { x, y, width, height } = (await cross.boundingBox())!;
      const [X, Y] = [x + width / 2, y + height / 2];
      await cross.click();
      // The page is scrolled so that a button lies right there. Its place in a line is put right too: any text may be that long.
      await expect(pop(page)).toHaveCount(0);
      await back.evaluate((one, [x, y]) => {
        const to = () => one.getBoundingClientRect();
        scrollBy(0, to().y + to().height / 2 - y!);
        one.style.translate = `${x! - to().x - to().width + 24}px ${y! - to().y - to().height / 2}px`;
      }, [X, Y]);
      const isThere = () => back.evaluate((one, [x, y]) => one.contains(document.elementFromPoint(x!, y!)), [X, Y]);
      expect(await isThere()).toBe(true);
      await page.evaluate(() => void (location.hash += "/ask"));
      await expect(cross).toBeVisible();
      await press(X, Y);
      if (name === "phone") {
        await page.waitForTimeout(120);
        await press(X, Y);
      }
      await expect(pop(page)).toHaveCount(0);
      expect(await isThere()).toBe(true);
      await page.waitForTimeout(1000);
      expect((await agent.read("cross")).lines).toEqual([]);
      // By itself that button does work.
      await back.click();
      await expect.poll(async () => (await agent.read("cross")).lines.length).toBe(1);
      await context.close();
    });

    test("nothing shows below the bar, at any height and zoom", async ({ browser }) => {
      test.setTimeout(90_000);
      const at = await changed("edge", [4]);
      for (const deviceScaleFactor of [1, 1.1, 1.25]) {
        const context = await browser.newContext({ viewport, deviceScaleFactor });
        const page = await context.newPage();
        await trial.known(page);
        await page.goto(at);
        await expect(gone(page)).toHaveCount(7);
        for (const height of [500, 617, 733, 900, 901, 1200]) {
          await page.setViewportSize({ width: viewport.width, height });
          for (const part of [0, 0.37, 1]) {
            const bottom = await page.evaluate((part) => {
              scrollTo(0, part * document.documentElement.scrollHeight);
              return document.querySelector(".bar .box")!.getBoundingClientRect().bottom;
            }, part);
            const picture = (await page.screenshot()).toString("base64");
            // Every line of the picture below the bar has one color.
            const lines = await page.evaluate(async ([picture, from]) => {
              const image = new Image();
              image.src = `data:image/png;base64,${picture}`;
              await image.decode();
              const canvas = new OffscreenCanvas(image.width, image.height);
              const context = canvas.getContext("2d")!;
              context.drawImage(image, 0, 0);
              const wrong: number[] = [];
              for (let y = from as number; y < image.height; y++) {
                const { data } = context.getImageData(0, y, image.width, 1);
                // One step of 255 is only how the browser rounds.
                if (data.some((value, n) => Math.abs(value - data[n % 4]!) > 1)) wrong.push(y - image.height);
              }
              return wrong;
            }, [picture, Math.ceil((bottom + 2) * deviceScaleFactor)] as const);
            expect(lines, `${height} high, zoom ${deviceScaleFactor}, at ${part}`).toEqual([]);
          }
        }
        await context.close();
      }
    });

    test("another way for a small decision reaches the agent at once", async ({ page }) => {
      const at = await agent.sends("way", plain({ "decisions/d1": small(1), "decisions/d2": small(2), short: { gets: "A list", lost: [] } }));
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: /The agent chose 2 things/ }).click();
      await pop(page).getByRole("button", { name: /Way 2/ }).click();
      // They looked at it once they go on from it.
      await pop(page).getByRole("button", { name: "Back" }).click();
      await expect.poll(async () => Object.keys((await agent.read("way")).seen)).toEqual(["d2"]);
      await pop(page).getByRole("button", { name: /Way 2/ }).click();
      await pop(page).getByRole("button", { name: "Another way" }).click();
      await pop(page).getByRole("button", { name: "Other 2", exact: true }).click();
      await expect.poll(async () => (await agent.todo("way")).map((one: { words?: string }) => one.words)).toContain("Other 2");
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("button", { name: /The agent chose 1 thing, you 1/ })).toBeVisible();
      await expect(approve(page)).toBeDisabled();
    });

    test("Undo takes a yes back, also after two quick presses on Approve", async ({ page }) => {
      const at = await agent.sends("undo", example());
      await page.goto(`${at}/plan`);
      await approve(page).dblclick();
      await expect(page.getByRole("button", { name: /^Undo/ })).toBeVisible();
      await page.getByRole("button", { name: /^Undo/ }).click();
      await expect(approve(page)).toBeEnabled();
      await page.waitForTimeout(5500);
      expect(await stage("undo")).toBe("with the owner");
    });

    test("what is open stops the five seconds, and they begin again", async ({ page }) => {
      const at = await agent.sends("holds", example());
      await page.goto(`${at}/plan`);
      await approve(page).click();
      await page.getByRole("button", { name: "Whole plan" }).click();
      await page.waitForTimeout(6000);
      expect(await stage("holds")).toBe("with the owner");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: /^Undo/ })).toBeVisible();
      await page.waitForTimeout(3000);
      expect(await stage("holds")).toBe("with the owner");
      await expect.poll(() => stage("holds")).toBe("approved");
    });

    test("after five seconds it says what the building waits for, and offers Stop", async ({ page }) => {
      const at = await agent.sends("after", example());
      await page.goto(`${at}/plan`);
      await approve(page).click();
      await expect(page.locator(".bar")).toContainText("Approved. Waits for the switch at the mail service.", { timeout: 10_000 });
      await page.getByRole("checkbox", { name: /the switch at the mail service/ }).click();
      await expect(page.locator(".bar")).toContainText("Approved. The agent can begin.");
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect.poll(() => stage("after")).toBe("with the owner");
    });

    test("whoever leaves within the five seconds has approved", async ({ page, context }) => {
      for (const [id, leaves] of Object.entries({
        back: async (tab: Page) => void (await tab.goBack()),
        plans: (tab: Page) => tab.getByRole("link", { name: "Plans" }).click(),
        closes: (tab: Page) => tab.close({ runBeforeUnload: true }),
        reloads: async (tab: Page) => void (await tab.reload()),
        // As with another app on a phone, or its screen turned off.
        hides: (tab: Page) => tab.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { value: "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
        }),
      })) {
        const at = await agent.sends(id, example());
        const tab = await context.newPage();
        await trial.known(tab);
        await tab.goto(`${trial.page}/#/`);
        await tab.goto(`${at}/plan`);
        await approve(tab).click();
        await tab.waitForTimeout(1000);
        expect(await stage(id), id).toBe("with the owner");
        await leaves(tab);
        await expect.poll(() => stage(id), { message: id, timeout: 3000 }).toBe("approved");
        await tab.close();
      }
      await page.close();
    });

    test("what they wrote on a line that is taken out stays, and Show it leads there", async ({ page }) => {
      const at = `${await agent.sends("typed", plain({ "contract/orders/export": line("The list can be exported") }))}/plan`;
      await page.goto(`${at}/whole/${encodeURIComponent("contract/orders/export")}`);
      await pop(page).getByRole("button", { name: "Say something" }).click();
      await pop(page).getByRole("textbox", { name: "About this line" }).fill("As a table, please");
      await again("typed", {}, { remove: ["contract/orders/export"] });
      await page.goto(at);
      await page.reload();
      await expect(approve(page)).toBeDisabled();
      await page.getByRole("button", { name: "Show it" }).click();
      const field = pop(page).getByRole("textbox", { name: "About what was taken out" });
      await pop(page).getByRole("button", { name: "Say something" }).click();
      await expect(field).toHaveValue("As a table, please");
      await expect(pop(page).getByText("The list can be exported").filter({ visible: true }).first()).toBeVisible();
      await pop(page).getByRole("button", { name: "Send it to the agent" }).filter({ visible: true }).click();
      await expect.poll(async () => (await agent.read("typed")).lines.map(({ on, words }: { on: string; words: string }) => [on, words])).toEqual([["contract/orders/export", "As a table, please"]]);
    });

    test("a Put it back that isn’t saved leads to its button, also on a line that is gone", async ({ page }) => {
      const at = await changed("lost");
      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.continue()));
      await page.goto(at);
      const card = gone(page).filter({ hasText: "Old 2" });
      await card.getByRole("button", { name: "Put it back" }).click();
      await expect(page.locator(".bar")).toContainText("Something isn’t saved.");
      await page.evaluate(() => scrollTo(0, 0));
      await page.unroute("**/ask");
      await page.getByRole("button", { name: "Show it" }).click();
      await expect(card.getByRole("button", { name: "Put it back" })).toBeInViewport({ ratio: 1 });
      await card.getByRole("button", { name: "Put it back" }).click();
      await expect.poll(async () => (await agent.read("lost")).lines.map(({ on, words }: { on: string; words: string }) => [on, words])).toEqual([["contract/orders/l2", "Put it back"]]);
    });

    test("only what was shown counts as seen, and what is taken out has its place", async ({ page }) => {
      const wrote = { "contract/orders/strong": line("Every order is there"), "contract/orders/export": line("The list can be exported"), "decisions/sort": { ...small(1), decided: "The newest first", name: "The newest first", settles: ["orders/list"] } };
      const at = `${await agent.sends("seen", plain(wrote))}/plan`;
      const whole = async () => {
        await page.getByRole("button", { name: "Whole plan" }).click();
        await expect(pop(page).getByText("This is what you approve.")).toBeVisible();
      };
      await page.goto(at);
      await whole();
      await again("seen", { "contract/orders/strong": line("Most orders are there") });
      await page.goto(at);
      await page.reload();
      await expect(page.getByRole("button", { name: "Whole plan" })).toBeVisible();
      // They never opened the second version, and the third says nothing about what became weaker in it.
      await again("seen", { build: "Middle. One agent" }, { remove: ["contract/orders/export", "decisions/sort"] });
      await page.reload();
      for (const text of ["The list can be exported", "Small thing 1: the newest first"]) await expect(gone(page).filter({ hasText: text })).toContainText("Taken out");
      // Those two stand on the screen. Only the third one doesn't.
      await expect(page.getByText("2 more places new since you saw it")).toBeVisible();
      await expect(page.getByText(/you approved (is|are) gone or different/)).toHaveCount(0);
      await whole();
      await expect(pop(page).locator(".changes")).toContainText("Most orders are there");
      for (const text of ["The list can be exported", "the newest first"]) {
        await pop(page).locator(".to-page").filter({ hasText: text }).filter({ hasText: "Taken out" }).click();
        await expect(pop(page).getByRole("heading", { level: 2 }).filter({ visible: true })).toContainText(text);
        await expect(pop(page).getByRole("button", { name: "Put it back" }).filter({ visible: true })).toBeVisible();
        // Below the finger another row may lie by now, so the plan is opened anew.
        await page.goto(at);
        await whole();
      }
    });

    test("a large decision that they didn’t look at stands under what the agent chose", async ({ page }) => {
      const at = `${await agent.sends("large", plan())}/plan`;
      await trial.ask("page", { do: "say", project: agent.project, plan: "large", args: { on: "decisions/who", seen: true, saw: (await trial.ask("page", { do: "read", project: agent.project, plan: "large" })).result.marks["decisions/who"] } });
      await page.goto(at);
      const row = page.getByRole("button", { name: /^The agent chose/ });
      await expect(row).toContainText("2 things");
      await expect(row).toContainText("The orders of a deleted user stay, without the name");
      await row.click();
      await pop(page).getByRole("button", { name: /The orders of a deleted user/ }).click();
      await expect(pop(page).getByText("They are deleted too").filter({ visible: true }).first()).toBeVisible();
      await page.goBack();
      await expect.poll(async () => Object.keys((await agent.read("large")).seen).sort()).toEqual(["orders", "who"]);
      // The list doesn't get shorter while they read it.
      await expect(pop(page).getByRole("button", { name: /The orders of a deleted user/ })).toBeVisible();
    });

    test("the list says of a yes what became of it, for the version that waits", async ({ page, context }) => {
      test.setTimeout(60_000);
      const card = (tab: Page, plan: string) => tab.locator(`a[href="#/${agent.project}/${plan}"]`);
      const presses = async (tab: Page, plan: string) => {
        await tab.goto(`${await agent.sends(plan, example())}/plan`);
        await approve(tab).click();
        await tab.waitForTimeout(1000);
      };
      // It arrived while the page closed. The next version waits for a yes like any other.
      const tab = await context.newPage();
      await trial.known(tab);
      await presses(tab, "closed");
      await tab.close({ runBeforeUnload: true });
      await expect.poll(() => stage("closed")).toBe("approved");
      await again("closed", { about: "Another one" });
      await page.goto(`${trial.page}/#/`);
      await expect(card(page, "closed")).toContainText("Waits for your yes");
      const marks = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)), `blueprint/said/${agent.project}/closed/`);
      await expect.poll(marks).toEqual([]);
      await page.reload();
      await expect(card(page, "closed")).toContainText("Waits for your yes");

      // Blueprint can't save it.
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.do !== "approve") return route.continue();
        await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "store", says: "it is away", instead: "again" } } });
      });
      await presses(page, "store");
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(card(page, "store")).toContainText("Your yes didn’t go out");
      await page.unroute("**/ask");

      // The agent sent another plan before the yes went out.
      await presses(page, "anew");
      await again("anew", { about: "Another one" });
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(card(page, "anew")).toContainText("Your yes didn’t count");
      expect(await stage("anew")).toBe("with the owner");
      // The same, and they close the tab.
      const other = await context.newPage();
      await trial.known(other);
      await presses(other, "shut");
      await again("shut", { about: "Another one" });
      await other.close({ runBeforeUnload: true });
      await page.goto(`${trial.page}/#/`);
      await page.reload();
      await expect(card(page, "shut")).toContainText("Your yes didn’t count");
      // Once they opened that one, it waits like any other.
      await page.goto(`${trial.page}/#/${agent.project}/anew/plan`);
      await expect(page.locator(".bar")).toContainText("nothing is approved");
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(card(page, "anew")).toContainText("Waits for your yes");
    });

    test("a yes that got lost leaves no mark when it was given elsewhere, or the plan is dropped", async ({ page, browser }) => {
      const context = await browser.newContext({ viewport });
      const other = await context.newPage();
      await trial.known(other);
      const card = (plan: string) => page.locator(`a[href="#/${agent.project}/${plan}"]`);
      for (const [plan, does] of [["given", async (at: string) => { await other.goto(`${at}/plan`); await approve(other).click(); }], ["dropped", () => trial.ask("page", { do: "drop", project: agent.project, plan: "dropped" })]] as const) {
        const at = await agent.sends(plan, example());
        await page.route("**/ask", (route) => (route.request().postDataJSON().do === "approve" ? route.abort() : route.continue()));
        await page.goto(`${at}/plan`);
        await approve(page).click();
        await page.getByRole("link", { name: "Plans" }).click();
        await expect(card(plan)).toContainText("Your yes didn’t go out");
        await page.unroute("**/ask");
        await does(at);
        await expect.poll(() => stage(plan), { timeout: 9000 }).toBe(plan === "given" ? "approved" : "dropped");
        if (plan === "given") await again(plan, { about: "Another one" });
        await page.reload();
        await expect(card(plan)).toContainText(plan === "given" ? "Waits for your yes" : "Dropped");
        const kept = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)), `blueprint/said/${agent.project}/${plan}/`);
        await expect.poll(kept).toEqual([]);
      }
      await context.close();
    });

    test("each lasting decision stands above Approve, unless the agent wrote the very same there", async ({ page }) => {
      const lasting = (n: number, lost: string) => ({ ...small(n), lasting: true, lost });
      const lost = [{ what: "Orders stay, the names are deleted" }];
      const texts = ["Orders are deleted", "It is so", "Two", "Three", "Four"];
      const at = await agent.sends("hard", plain({ ...Object.fromEntries([...texts, "Orders stay, the names are deleted"].map((text, n) => [`decisions/d${n}`, lasting(n, text)])), short: { gets: "A list", lost } }));
      await page.goto(`${at}/plan`);
      const strip = page.locator(".strip");
      for (const text of ["Orders stay, the names are deleted", "Orders are deleted", "It is so", "Two", "and 2 more"]) await expect(strip.getByText(text, { exact: true })).toHaveCount(1);
      await strip.click();
      for (const text of ["Orders stay, the names are deleted", ...texts]) await expect(pop(page).getByRole("heading", { level: 3, name: text, exact: true })).toHaveCount(1);
    });

    for (const what of ["yes", "look for what became of it"]) {
      test(`a ${what} that hangs leaves only its own plan open in the list`, async ({ page }, { testId }) => {
        const other = await trial.project(`other-${testId}`);
        await other.sends("other", { ...example(), title: "The other" });
        const at = await agent.sends("hangs", { ...example(), title: `Hangs ${testId}` });
        await agent.sends("beside", { ...example(), title: "The one beside" });
        const card = (project: string, plan: string) => page.locator(`a[href="#/${project}/${plan}"]`);
        await page.goto(`${at}/plan`);
        let isLeft = false;
        let goOn = () => {};
        const held = new Promise<void>((done) => (goOn = done));
        const hangs = what === "yes" ? "approve" : "read";
        await page.route("**/ask", async (route) => {
          if (isLeft && route.request().postDataJSON().do === hangs) await held;
          await route.continue();
        });
        await approve(page).click();
        isLeft = true;
        await page.getByRole("link", { name: "Plans" }).click();
        await expect(card(other.project, "other")).toContainText("Waits for your yes", { timeout: 6000 });
        await expect(card(agent.project, "beside")).toContainText("Waits for your yes");
        // The list itself says by now that it is approved.
        await expect(card(agent.project, "hangs")).toContainText(what === "yes" ? "Your yes is on its way" : "Waits for your setup");
        if (what === "yes") await expect(page.locator("#now")).not.toContainText(`Hangs ${testId}`);
        // News of the others still comes.
        await other.sends("more", { ...example(), title: "One more" });
        // Playwright scrolls a long list before it presses there, though the bar is in view, and the rows pass where Plans stood.
        const showsNew = async () => {
          const button = page.getByRole("button", { name: "Show the new one" });
          await expect(button).toBeInViewport({ ratio: 1, timeout: 12_000 });
          const { x, y, width, height } = (await button.boundingBox())!;
          await page.mouse.click(x + width / 2, y + height / 2);
        };
        await showsNew();
        await expect(card(other.project, "more")).toBeVisible();
        goOn();
        if (what === "yes") await showsNew();
        await expect(card(agent.project, "hangs")).toContainText("Waits for your setup");
      });
    }

    test("a yes goes out before the list asks for anything", async ({ page }) => {
      for (const n of [1, 2, 3, 4]) await agent.sends(`more${n}`, example());
      await page.goto(`${await agent.sends("first", example())}/plan`);
      await approve(page).click();
      // Of the plan, a look may still be under way. Only the list asks for all projects, and for what waits.
      const asks: string[] = [];
      page.on("request", (one) => {
        const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
        if (ask?.do === "approve" || ask?.do === "todo" || (ask?.do === "list" && !ask.project)) asks.push(ask.do);
      });
      await page.getByRole("link", { name: "Plans" }).click();
      await expect(page.locator("#now")).toBeVisible();
      expect(asks).toContain("todo");
      expect(asks[0]).toBe("approve");
    });

    test("the button for a newer plan comes where nothing else can be pressed, wherever the page is scrolled to", async ({ page }) => {
      const at = await changed("newer");
      await page.goto(at);
      await expect(gone(page)).toHaveCount(8);
      const button = page.getByRole("button", { name: "Show the new one" });
      const place = await page.locator(".newer button").evaluate((one) => {
        const { left, top, width, height } = one.getBoundingClientRect();
        return { left, top, width, height };
      });
      for (let to = 0; to < 1500; to += 40) {
        const under = await page.evaluate(([{ left, top, width, height }, to]) => {
          scrollTo(0, to);
          return [0.1, 0.5, 0.9].flatMap((x) => [0.1, 0.5, 0.9].map((y) => document.elementFromPoint(left + x * width, top + y * height)?.closest("a, button, input, label")?.textContent)).filter(Boolean);
        }, [place, to] as const);
        expect(under, `scrolled by ${to}`).toEqual([]);
      }
      await again("newer", { about: "Another one" });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await button.boundingBox()).toEqual({ x: place.left, y: place.top, width: place.width, height: place.height });
    });

    test("a press that fails in a popup is told in the popup", async ({ page }) => {
      await page.goto(`${await agent.sends("fails", example())}/plan/drop`);
      const button = pop(page).getByRole("button", { name: "Drop it for good" });
      const before = await button.boundingBox();
      await page.route("**/ask", (route) => (route.request().postDataJSON().do === "drop" ? route.abort() : route.continue()));
      await button.click();
      const told = pop(page).getByRole("alert").filter({ visible: true });
      await expect(told).toContainText("Not saved: that you drop the plan.");
      await expect(told).toBeInViewport({ ratio: 1 });
      expect(await button.boundingBox()).toEqual(before);
    });

    test("however long what can’t be undone is, Approve and Undo stay in view, and the rest is counted", async ({ page }) => {
      const long = (n: number) => `${n} ${"All of the orders and invoices of every customer from the years before are deleted from each of the places where they stand today. ".repeat(3)}`;
      for (const n of [1, 4, 7]) {
        const lost = Array.from({ length: n }, (_, k) => ({ what: long(k + 1) }));
        await page.goto(`${await agent.sends(`long${n}`, plain({ short: { gets: "A list", lost } }))}/plan`);
        // Nobody comes from one plan to the next without a press.
        await page.reload();
        const strip = page.locator(".strip");
        for (const height of [500, 640, viewport.height]) {
          await page.setViewportSize({ width: viewport.width, height });
          await expect(approve(page)).toBeInViewport({ ratio: 1 });
          await expect.poll(async () => {
            const shown = await strip.locator(".ln").filter({ visible: true }).count();
            const more = Number(/(?:and )?(\d+) (?:more|things?)$/m.exec(await strip.innerText())?.[1] ?? 0);
            return shown + more;
          }).toBe(n);
          await expect(strip).toBeInViewport({ ratio: 1 });
        }
        await approve(page).click();
        await expect(page.locator(".bar .undo")).toBeInViewport({ ratio: 1 });
        await page.locator(".bar .undo").click();
        await strip.click();
        await expect(pop(page).getByRole("heading", { level: 3 }).filter({ visible: true })).toHaveCount(n);
      }
    });

    test("what they type within the five seconds takes the yes back, until it is sent or thrown away", async ({ page }) => {
      await page.goto(`${await agent.sends("asks", example())}/plan`);
      await approve(page).click();
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      await pop(page).getByRole("textbox", { name: "About the whole plan" }).fill("What about the bills?");
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect(page.locator(".bar")).toContainText("You didn’t send what you wrote under Ask.");
      await expect(approve(page)).toBeDisabled();
      await page.waitForTimeout(6000);
      expect(await stage("asks")).toBe("with the owner");
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      await pop(page).getByRole("button", { name: "Throw it away" }).filter({ visible: true }).click();
      await pop(page).getByRole("button", { name: "Close" }).click();
      await expect(approve(page)).toBeEnabled();
    });

    test("a page that was hidden within the five seconds says Approved, and offers Stop", async ({ page }) => {
      await page.goto(`${await agent.sends("shown", example())}/plan`);
      const bar = page.locator(".bar");
      await approve(page).click();
      await expect(bar.getByRole("button", { name: /Undo/ })).toBeVisible();
      const turns = (state: string) => page.evaluate((state) => {
        Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
      await turns("hidden");
      await turns("visible");
      // The five seconds aren't over yet.
      await expect(bar.getByRole("button", { name: /Undo/ })).toHaveCount(0, { timeout: 2500 });
      await expect(bar).toContainText("Approved. Waits for the switch at the mail service.", { timeout: 2500 });
      expect(await stage("shown")).toBe("approved");
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect.poll(() => stage("shown")).toBe("with the owner");
    });

    test("what the agent answered stands on top, and what it didn’t do waits for a word", async ({ page }) => {
      const at = await agent.sends("answer", example());
      for (const [on, words] of [["plan", "Shorter, please"], ["contract/delete-user/undo", "Without this"]]) await trial.ask("page", { do: "say", project: agent.project, plan: "answer", args: { on, words } });
      const [a, b] = (await agent.read("answer")).lines;
      await again("answer", { about: "Shorter" }, { handled: [{ n: a.n, did: "done", how: "It is one sentence now" }, { n: b.n, did: "not", how: "The law asks for it" }] });
      await page.goto(`${at}/plan`);
      const waits = page.locator("#waits");
      for (const text of ["Without this", "The law asks for it"]) await expect(waits.getByText(text)).toBeVisible();
      await expect(page.locator(".answered")).toContainText("It is one sentence now");
      await expect(approve(page)).toBeDisabled();
      await waits.getByRole("button", { name: "All right" }).click();
      await expect(approve(page)).toBeEnabled();
    });
  });
}

test("a yes that couldn’t go out is told in the list and on the plan", async ({ browser }) => {
  const other = Trial.first("6");
  await other.start();
  try {
    const agent = await other.project("away");
    const at = await agent.sends("yes", example());
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await other.known(page);
    await page.goto(`${at}/plan`);
    await expect(approve(page)).toBeEnabled();
    await other.stop();
    await approve(page).click();
    await page.close({ runBeforeUnload: true });
    await other.start();
    const list = await context.newPage();
    await other.known(list);
    await list.goto(`${other.page}/#/`);
    await expect(list.getByText("Your yes didn’t go out")).toHaveCount(1);
    await list.getByRole("button", { name: "Approve it again" }).click();
    await expect(list.locator(".bar")).toContainText("Your yes didn’t go out. Press again.");
    await approve(list).click();
    await expect.poll(async () => (await agent.read("yes")).stage, { timeout: 10_000 }).toBe("approved");
    await context.close();
  } finally {
    await other.stop();
  }
});

test("with letters of twice the size the bar is whole in a window of 320, with Undo and without", async () => {
  const browser = await chromium.launch({ args: ["--blink-settings=defaultFontSize=32"] });
  const agent = await trial.project("letters");
  const page = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await trial.known(page);
  await page.goto(`${await agent.sends("bar", example())}/plan`);
  const inside = async () => {
    for (const one of await page.locator(".bar button").filter({ visible: true }).all()) {
      const cut = await one.evaluate((one) => {
        const { left, right } = one.getBoundingClientRect();
        return left < 0 || right > document.documentElement.clientWidth || one.scrollWidth > one.clientWidth + 1;
      });
      expect(cut, (await one.textContent()) ?? "").toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  };
  await expect(approve(page)).toBeVisible();
  await inside();
  await approve(page).click();
  await expect(page.locator(".bar .undo")).toBeVisible();
  await inside();
  await browser.close();
});

for (const [width, height, letters] of [[844, 390, 16], [1280, 460, 16], [1440, 900, 32], [390, 844, 32], [320, 640, 32]] as const) {
  test(`in a window of ${width} by ${height} with letters of ${letters} the bar keeps its place, and a slow second press on Approve does nothing`, async () => {
    const browser = await chromium.launch({ args: [`--blink-settings=defaultFontSize=${letters}`] });
    const agent = await trial.project(`low-${width}-${letters}`);
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await trial.known(page);
    const said: string[] = [];
    page.on("request", (one) => {
      const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
      if (ask && !["read", "list", "todo"].includes(ask.do)) said.push(ask.do);
    });
    const lost = ["The names of buyers", "All orders from before 2020", "The old numbers of the bills", "Every address that was typed by hand"].map((what) => ({ what }));
    await page.goto(`${await agent.sends("low", { ...example(), short: { gets: "A list", lost } })}/plan`);
    const place = async () => {
      const { x, y, width, height } = (await page.locator(".act .yes").boundingBox())!;
      return [x, y, width, height].map(Math.round);
    };
    await expect(approve(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".strip")).toBeInViewport({ ratio: 1 });
    const at = await place();
    for (const part of [0.4, 1, 0]) {
      await page.evaluate((part) => scrollTo(0, part * document.documentElement.scrollHeight), part);
      expect(await place(), `scrolled to ${part}`).toEqual(at);
    }
    // Most of a low window is for the plan.
    const isWide = width >= 40 * letters;
    await page.evaluate(() => scrollTo(0, 300));
    const line = (await page.locator(".way-back").boundingBox())!;
    const left = (await page.locator(".bar .box").boundingBox())!.y - Math.max(0, line.y + line.height);
    expect(left / height).toBeGreaterThan(isWide ? 0.45 : 0.2);
    // The button for a newer plan is in view wherever they scrolled to, and moves nothing.
    const { rev } = await agent.read("low");
    const fresh = page.getByRole("button", { name: "Show the new one" });
    await expect(fresh).toHaveCount(0);
    const written = await agent.run({ do: "write", plan: "low", args: { rev, set: { about: "Another one" } } });
    await agent.run({ do: "send", plan: "low", args: { rev: written.rev } });
    await expect(fresh).toHaveCount(1);
    await expect(fresh).toBeInViewport({ ratio: 1 });
    expect(await place()).toEqual(at);
    await fresh.click();
    await expect(approve(page)).toBeEnabled();
    expect(await place()).toEqual(at);
    const [x, y] = [at[0]! + at[2]! / 2, at[1]! + at[3]! / 2];
    await page.mouse.click(x, y);
    await expect(page.locator(".bar .undo")).toBeInViewport({ ratio: 1 });
    for (const wait of [700, 1500, 5000]) {
      await page.waitForTimeout(wait);
      expect(await place()).toEqual(at);
      await page.mouse.click(x, y);
    }
    await expect.poll(async () => (await agent.read("low")).stage).toBe("approved");
    expect(said).toEqual(["approve"]);
    expect(page.url()).toContain("/low/plan");
    await browser.close();
  });
}

test("whoever presses Next or To the end once more, late, finds nothing to press there, in any window", async () => {
  test.setTimeout(120_000);
  const agent = await trial.project("late");
  const lost = [{ what: "The names of buyers" }, { what: "All orders from before 2020" }];
  const BUTTONS = "a, button, input, label";
  for (const letters of [16, 32]) {
    const browser = await chromium.launch({ args: [`--blink-settings=defaultFontSize=${letters}`] });
    for (const [width, height] of [[320, 640], [360, 740], [390, 844], [463, 900], [464, 900], [600, 900], [819, 1100], [820, 1100], [844, 390], [1024, 768], [1199, 700], [1280, 720], [1280, 460], [1440, 900], [1920, 1080]] as const) {
      const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
      await trial.known(page);
      const id = `late-${width}-${height}-${letters}`;
      const at = await agent.sends(id, { ...example(), short: { gets: "A list", lost } });
      // Something that they typed, so that "Show it" stands there too.
      await page.goto(`${at}/plan/whole/${encodeURIComponent("contract/delete-user/ask")}`);
      await pop(page).getByRole("button", { name: "Say something" }).click();
      await pop(page).getByRole("textbox").fill("What about the bills?");
      await page.goto(`${at}/decide/orders`);
      const places = [];
      for (const one of [page.getByRole("button", { name: "Next", exact: true }), page.getByRole("link", { name: "To the end" })]) places.push((await one.boundingBox())!);
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.locator(".act .jump")).toBeVisible();
      const met = await page.evaluate(([places, BUTTONS]) => places.flatMap((a) => [...document.querySelectorAll<HTMLElement>(BUTTONS)].filter((one) => {
        const b = one.getBoundingClientRect();
        const isThere = getComputedStyle(one).visibility === "visible" && !!one.closest(".bar") && b.width > 0;
        return isThere && Math.min(a.x + a.width, b.right) - Math.max(a.x, b.left) > 1 && Math.min(a.y + a.height, b.bottom) - Math.max(a.y, b.top) > 1;
      }).map((one) => one.textContent)), [places, BUTTONS] as const);
      expect(met, `${width} by ${height}, letters of ${letters}`).toEqual([]);
      await page.close();
    }
    await browser.close();
  }
});

test("whoever presses Show it once more, late, finds nothing to press there, in any window", async () => {
  test.setTimeout(180_000);
  const agent = await trial.project("shows");
  const at = await agent.sends("shows", example());
  for (const percent of [100, 200]) {
    const browser = await chromium.launch();
    for (const [width, height] of [[320, 640], [360, 740], [390, 780], [390, 844], [600, 900], [820, 1100], [844, 390], [1024, 768], [1280, 720], [1280, 800], [1440, 900], [1920, 1080]] as const) {
      for (const [on, opens] of [["contract/delete-user/ask", "Rewrite it"], ["contract/delete-user/ask", "Say something"], ["setup/mail", "Say something"], ["decisions/orders", "Say something"]] as const) {
        const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
        await trial.known(page);
        if (percent !== 100) await letters(page, percent);
        await page.goto(`${at}/plan/whole/${encodeURIComponent(on)}`);
        await pop(page).getByRole("button", { name: opens }).click();
        await pop(page).getByRole("textbox").fill("Ask me twice");
        await page.goto(`${at}/plan`);
        const jump = page.locator(".act .jump");
        const a = (await jump.boundingBox())!;
        await jump.click();
        await expect(pop(page).getByRole("button", { name: opens })).toBeVisible();
        await expect(pop(page).getByText("You didn’t send what you wrote.").filter({ visible: true })).toHaveCount(1);
        // The words themselves are in view, as text, and above the buttons. The field comes with its button.
        const words = pop(page).getByText("Ask me twice", { exact: true }).filter({ visible: true });
        // The browser scrolls to whole pixels, so a part of one may be missing.
        await expect(words).toBeInViewport({ ratio: 0.95 });
        const isCovered = await words.evaluate((one) => one.getBoundingClientRect().bottom > one.closest(".page")!.querySelector("footer")!.getBoundingClientRect().top + 1);
        expect(isCovered, `${on}, ${width} by ${height}, ${percent} %`).toBe(false);
        await expect(pop(page).getByRole("textbox")).toHaveCount(0);
        const met = [];
        for (const one of await page.locator(".pop").locator("button, textarea").filter({ visible: true }).all()) {
          const b = (await one.boundingBox())!;
          if (Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1) met.push(await one.textContent());
        }
        expect(met, `${on}, ${width} by ${height}, ${percent} %`).toEqual([]);
        await pop(page).getByRole("button", { name: opens }).click();
        await expect(pop(page).getByRole("textbox")).toHaveValue("Ask me twice");
        await page.context().close();
      }
    }
    await browser.close();
  }
});

test("a look that is refused is told once, and not again and again", async ({ page }) => {
  const agent = await trial.project("looks");
  const at = await agent.sends("looks", example());
  await trial.known(page);
  let looks = 0;
  await page.route("**/ask", async (route) => {
    const ask = route.request().postDataJSON();
    if (!ask.args?.seen) return route.continue();
    looks++;
    await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "on", says: "Not now", instead: "again" } } });
  });
  await page.goto(`${at}/plan/whole/${encodeURIComponent("decisions/orders")}`);
  await pop(page).getByRole("button", { name: "Back" }).click();
  await expect.poll(() => looks).toBe(1);
  await page.waitForTimeout(3000);
  expect(looks).toBe(1);
});

test("a popup that somebody opens by its address has its size from the start, however late the letters come", async ({ page }) => {
  const agent = await trial.project("late-letters");
  const at = await agent.sends("letters", example());
  await trial.known(page);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.route("**/*.woff2", async (route) => {
    await page.waitForTimeout(500);
    await route.continue();
  });
  await page.addInitScript(() => {
    const sizes: number[] = [];
    Object.assign(window, { sizes });
    const looks = () => {
      const height = document.querySelector("dialog[open]")?.getBoundingClientRect().height;
      if (height && sizes.at(-1) !== height) sizes.push(height);
      requestAnimationFrame(looks);
    };
    looks();
  });
  await page.goto(`${at}/plan/drop`);
  await expect(pop(page).getByRole("heading", { level: 2, name: "Drop this plan" })).toBeFocused();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { sizes: number[] }).sizes)).toHaveLength(1);
});
