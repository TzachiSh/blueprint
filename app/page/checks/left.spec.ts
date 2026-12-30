// The list of many projects is left before its asks are answered. The browser sends six at a time, so whatever comes next would wait for them.
import { createServer, type IncomingMessage, request } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, expect, test } from "@playwright/test";
import { plan, Trial, whole } from "./trial.ts";

const PROJECTS = 110;
const AT_ONCE = 6;

for (const isRefused of [false, true]) test(`the plan doesn't wait behind the asks of the list that the owner left${isRefused ? ", also after one of them was refused" : ""}`, async () => {
  const trial = new Trial();
  const agent = await trial.project(`left-${test.info().testId}`);
  const at = await agent.sends("one", plan());
  const { host, port } = new URL(trial.page);
  /** What came of the page, in that order, and what answers those that are held. */
  const came: string[] = [];
  const held: { passes: () => void; refuses: () => void }[] = [];
  let isHeld = true;

  const between = createServer(async (from, to) => {
    const text = Buffer.concat(await Array.fromAsync(from as AsyncIterable<Buffer>));
    const ask = from.url === "/ask" ? JSON.parse(text.toString()) : undefined;
    // All those projects are this one.
    const body = ask?.project ? Buffer.from(JSON.stringify({ ...ask, project: agent.project })) : text;
    const passes = () => {
      const on = request({ host: "127.0.0.1", port, path: from.url, method: from.method, headers: { ...from.headers, "content-length": body.length } }, async (got: IncomingMessage) => {
        let has = Buffer.concat(await Array.fromAsync(got as AsyncIterable<Buffer>));
        if (ask?.do === "list" && !ask.project) {
          const all = JSON.parse(has.toString());
          all.projects = Object.fromEntries(Array.from({ length: PROJECTS }, (_, n) => [`other-${n}`, all.projects[agent.project]]));
          has = Buffer.from(JSON.stringify(all));
        }
        to.writeHead(got.statusCode ?? 500, { ...got.headers, "content-length": has.length }).end(has);
      });
      on.on("error", () => to.destroy());
      on.end(body);
    };
    if (!ask?.project) return passes();
    came.push(`${ask.do} ${ask.project}`);
    const why = { code: "store_busy", field: "store", says: "it is away, or busy", instead: "try again" };
    const refuses = () => to.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ v: ask.v, id: ask.id, ok: false, why }));
    if (isHeld) held.push({ passes, refuses });
    else passes();
  });
  await new Promise<void>((done) => between.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${host} 127.0.0.1:${(between.address() as AddressInfo).port}`] });
  try {
    const page = await browser.newPage();
    await trial.known(page);
    await page.goto(`${trial.page}/#/`);
    await expect.poll(() => came.length).toBe(AT_ONCE);
    if (isRefused) {
      const heard = page.waitForResponse((one) => one.request().postDataJSON()?.project !== undefined);
      held.shift()?.refuses();
      await (await heard).finished();
      // The page has drawn what became of it.
      await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    }
    const before = came.length;
    await page.goto(`${at}/plan`);
    await expect.poll(() => came.slice(before, before + AT_ONCE), { timeout: 15_000 }).toContain(`read ${agent.project}`);

    isHeld = false;
    for (const { passes } of held) passes();
    await expect(whole(page)).toBeVisible();
    // An ask that was ended is no fault, and none of those that waited went out in its place.
    await expect(page.locator(".trouble")).toHaveCount(0);
    expect(came.filter((one) => /other-/.test(one))).toHaveLength(before);

    // The list is whole when the owner comes back.
    await page.goto(`${trial.page}/#/`);
    await expect(page.getByRole("heading", { name: /^other-/ })).toHaveCount(PROJECTS, { timeout: 15_000 });
    await expect(page.locator(".trouble")).toHaveCount(0);
  } finally {
    await browser.close();
    between.close();
    between.closeAllConnections();
  }
});
