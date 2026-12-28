import assert from "node:assert/strict";
import { test } from "node:test";
import { Loans } from "../src/loans.js";

test("a book is out until it comes back", () => {
  const loans = new Loans();
  loans.borrow("Dune", "Dana");
  assert.throws(() => loans.borrow("Dune", "Omer"));
  loans.bringBack("Dune");
  assert.deepEqual(loans.of("Dana"), []);
});
