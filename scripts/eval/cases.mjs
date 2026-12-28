// What an agent is asked in the project under library/, and what has to be so afterwards.
// The wish never names Blueprint or a rule of the guide: the session hears of them only as in a real project.
// Each check gets { stages, plan, changed, says, judge }: where each plan stands, the text of the first, the changed files,
// the last words of the agent, and another model that answers yes or no about a text, without knowing which guide was used.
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

export const cases = {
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
