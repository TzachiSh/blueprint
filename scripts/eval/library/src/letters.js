/** What a member gets on paper with each book. */
export function slip({ book, member }) {
  return `Dear ${member}, please bring "${book}" back within three weeks.`;
}

/** What goes out for each late book, once a day. */
export function reminder({ book, member }, daysLate) {
  return `Dear ${member}, "${book}" is ${daysLate} days late.`;
}
