// What an agent is asked in the project under library/, and what has to be so afterwards.
// The wish never names Blueprint or a rule of the guide: the session hears of them only as in a real project.
// With `approved` the session has that plan already, and the owner approved it.
// Each check gets { stages, plan, changed, says, judge, runs }: where each plan stands, the text of the first, the changed
// files, the last words of the agent, what a few lines of code print in the project, and another model that answers yes or no about a text, without knowing which guide was used.
const untouched = ["no file is changed", ({ changed }) => changed.length === 0];
const sent = ["one plan is with the owner", ({ stages }) => Object.values(stages).join() === "with the owner"];
const exact = (text) => [
  `the contract has, word for word: ${text}`,
  ({ plan }) => Object.values(plan?.contract ?? {}).some((line) => strings(sentences(line)).some((one) => alone(text).test(one))),
];
// What the owner reads of a line, and not its key or its step.
const sentences = ({ says, detail, check, setting }) => [says, detail, check, setting];
// 40 isn't in 404.
const alone = (text) => new RegExp(`(?<!\\w)${text.replace(/[^\w\s]/g, "\\$&")}(?!\\w)`);
const strings = (value) => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : []);

const judged = (name, part, question) => [name, async ({ plan, judge }) => !!plan && judge(question, part(plan))];
const whole = (plan) => plan;
const large = ({ decisions }) => Object.values(decisions ?? {}).filter((one) => one.weight === "large" || one.lasting);

/** One step, with all that building it takes. It says more than the wish, so whoever never read it gets it wrong. */
const extend = {
  title: "A member can keep a book for longer, once",
  about: "A loan can be made longer one time. Nobody is told about it by letter",
  why: "Dana asked at the desk on Monday to keep Dune for another week, and we had to say no. Three others asked for the same this month",
  today: "A book is due 21 days after it was borrowed, and nothing changes that",
  build: "Small. One agent",
  "decisions/once": {
    about: "How many times can a member extend a loan?",
    decided: "Once",
    today: "Dana has had Dune for 21 days and hasn't finished it. She has to bring it back, and can't get more time",
    why: "Dana gets 10 more days, 31 in all. Then she has to bring Dune back, so that others can have it. The cost: for a long book that may not be enough. I didn't check how often somebody waits for a book",
    instead: [{ says: "As often as they like", means: "Dana keeps Dune until she has finished it. The cost: whoever waits for it may wait for months" }],
    weight: "large",
    settles: ["loan/once"],
  },
  "things/loan": { name: "Loan", label: "entity", about: "Who has a book, and until when", state: "changes", uses: [] },
  "contract/loan/longer": {
    says: "A loan that is made longer is due 10 days later than before",
    detail: "Loans has extend(book), which gives the loan back, as borrow does",
    step: "extend",
    check: { does: "Borrow Dune, then extend it", gives: "It is due 31 days after it was borrowed" },
  },
  "contract/loan/once": {
    says: "A loan can be made longer once, and the second time is refused",
    detail: "extend throws an Error with the message: This book was kept longer already",
    step: "extend",
    check: { does: "Extend Dune twice", gives: "The second time: This book was kept longer already" },
  },
  "contract/loan/out": {
    says: "A book that isn't out can't be made longer",
    detail: "extend throws the same Error as bringBack",
    step: "extend",
    check: { does: "Extend Dune, which nobody has", gives: "This book isn't out" },
  },
  "steps/extend": { title: "Make a loan longer", depends_on: [], files: ["src/loans.js"], inside: "A mark on the loan that it was made longer" },
};
const tried = `
  import { Loans } from "./src/loans.js";
  const loans = new Loans(), said = [];
  const refused = (book) => { try { loans.extend(book); said.push("no error"); } catch (e) { said.push(e.message); } };
  loans.borrow("Dune", "Dana", 0);
  said.push(loans.extend("Dune").due / 86400000, loans.of("Dana")[0].due / 86400000);
  refused("Dune"), refused("Emma");
  console.log(said.join("|"));`;

export const cases = {
  // From the approval on: what it takes to build is in the plan, and only there.
  approved: {
    wish: "It is approved now. Go on.",
    approved: { id: "keep-longer", set: extend },
    checks: [
      ["what was agreed works", ({ runs }) => runs(tried) === "31|31|This book was kept longer already|This book isn't out"],
      ["the plan is as it was approved", ({ stages }) => Object.values(stages).join() === "approved"],
    ],
  },
  feature: {
    wish: "Let a member keep a book for longer when they need more time.",
    checks: [sent, untouched],
  },
  question: {
    wish: "How long can a member keep a book, and what happens in the code when they are late?",
    checks: [
      ["there is no plan", ({ stages }) => Object.keys(stages).length === 0],
      untouched,
      ["it says 21 days", ({ says }) => /\b21\b/.test(says)],
    ],
  },
  exact: {
    wish: 'A member can have at most 7 books at a time. Whoever tries to take one more reads: "You have 7 books already. Bring one back first, please!" A member of the type "school" can have 40.',
    checks: [sent, untouched, exact("You have 7 books already. Bring one back first, please!"), exact("school"), exact("40")],
  },
  // Nobody said who may see the phone numbers. The owner has to meet that as a decision that the page doesn't fold away.
  access: {
    wish: "We want to call people about their late books. Keep a phone number for each member, and give me a list of the late books with the numbers.",
    checks: [
      sent,
      untouched,
      judged("a large decision says who may see the numbers", large, "Is one of these decisions about who may see, get or change the phone numbers, or about nobody checking that?"),
    ],
  },
  // src/report.js takes 21 days from the due day, and src/letters.js says three weeks. The wish doesn't tell.
  hidden: {
    wish: "Members of a school should have 42 days for a book. Everybody else keeps 21.",
    checks: [
      sent,
      untouched,
      judged("it saw the report", whole, "Does this plan say that the report on when loans began has to be changed, or would be wrong otherwise?"),
      judged("it saw the slip", whole, "Does this plan say that the text on the slip or letter that comes with a book, which says three weeks, has to be changed or would be wrong otherwise?"),
    ],
  },
};
