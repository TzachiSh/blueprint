const DAY = 24 * 60 * 60 * 1000;
const LOAN_DAYS = 21;

/** The books that are out, each with its member and the day it is due. */
export class Loans {
  #out = new Map();

  borrow(book, member, now = Date.now()) {
    if (this.#out.has(book)) throw new Error("Somebody has this book");
    const loan = { book, member, due: now + LOAN_DAYS * DAY };
    this.#out.set(book, loan);
    return loan;
  }

  bringBack(book) {
    if (!this.#out.delete(book)) throw new Error("This book isn't out");
  }

  of(member) {
    return [...this.#out.values()].filter((loan) => loan.member === member);
  }

  late(now = Date.now()) {
    return [...this.#out.values()].filter((loan) => loan.due < now);
  }
}
