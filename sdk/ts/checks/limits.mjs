// What whoever uses the sdk hears when the address is wrong, and when nobody answers.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { Client } from "../src/index.ts";

test("what no ask can go out with is said at once", () => {
  for (const [address, why] of [
    [" ", /doesn't begin with http/],
    ["127.0.0.1:4780", /doesn't begin with http/],
    ["localhost:4780", /doesn't begin with http/],
    ["nonsense", /doesn't begin with http/],
    ["http://", /is wrong/],
    ["http://127.0.0.1:port", /is wrong/],
    ["http://127.0.0.1:4780?x", /`\?`/],
    ["http://me:secret@127.0.0.1:4780", /a password/],
  ])
    assert.throws(() => new Client(address, "key"), (e) => why.test(e.message) && !e.message.includes("secret"), address);
  assert.throws(() => new Client("", "sec\nret"), (e) => /The key/.test(e.message) && !e.message.includes("ret"));
  // The page's own server, and a service behind TLS.
  for (const address of ["", "http://127.0.0.1:4780/", "https://blueprint.test"]) new Client(address, "key");
});

test("an ask that nobody needs any more ends at once, and doesn't go again", async () => {
  let came = 0;
  // The first one is held. All others lose their connection, so the sdk would send them again.
  const server = createServer((from) => ++came > 1 && from.socket.destroy());
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    const client = new Client(`http://127.0.0.1:${server.address().port}`, "key");
    for (const all of [1, 2]) {
      const ends = new AbortController();
      const asked = assert.rejects(client.ask({ do: "list" }, { ends: ends.signal }), { name: "AbortError" });
      while (came < all) await new Promise((done) => setTimeout(done, 10));
      // Time for the second one to lose its connection. It goes again 500 ms after that.
      await new Promise((done) => setTimeout(done, 200));
      ends.abort();
      await asked;
      await new Promise((done) => setTimeout(done, 700));
      assert.equal(came, all);
    }
    // One that is over before it begins doesn't go out at all.
    await assert.rejects(client.ask({ do: "list" }, { ends: AbortSignal.abort() }), { name: "AbortError" });
    await new Promise((done) => setTimeout(done, 700));
    assert.equal(came, 2);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("an answer that never comes ends after the time that was given, and is asked for once", async () => {
  const came = [];
  const server = createServer((from) => came.push(from.url));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    // With a `/` at the end it is the same address.
    const client = new Client(`http://127.0.0.1:${server.address().port}/`, "key", { longest: 500 });
    const ends = async (asks, path, longest) => {
      const began = performance.now();
      // Without a limit nothing would end it, and this check neither.
      const late = new Promise((done) => setTimeout(done, longest + 5000, "late").unref());
      await assert.rejects(() => Promise.race([asks(), late]), { name: "TimeoutError" });
      const took = performance.now() - began;
      assert.ok(took > longest - 50, `${took} ms`);
      assert.deepEqual(came.splice(0), [path]);
    };
    await ends(() => client.ask({ do: "list" }), "/ask", 500);
    await ends(() => client.ask({ do: "todo", project: "p", args: { wait: 1 } }), "/ask", 1500);
    await ends(() => client.enter("code"), "/enter", 500);
    await ends(() => client.health(), "/health", 500);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("an error of a newer Blueprint comes as it is, with a code and a field that nobody knows here", async () => {
  const why = { code: "from_a_newer_one", field: "f", says: "Something happened", instead: "Do this", details: { fact: 7 }, more: { of: "it" } };
  const server = createServer((_, to) => to.end(JSON.stringify({ id: "one", ok: false, why })));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    const client = new Client(`http://127.0.0.1:${server.address().port}`, "key");
    assert.deepEqual(await client.ask({ do: "list" }), { id: "one", ok: false, why });
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
