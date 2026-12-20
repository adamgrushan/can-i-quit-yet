// The header's question, from the plan: who's asking ("I" or "We") and at
// what ages they plan to quit.
//
//   One person, still working          Can I Quit at 65?
//   Two people, both still working     Can We Quit at 65 and 73?  (one age if the same)
//   Two people, one already retired    Can I Quit at 65?          (the other's age)
//   Everyone already retired           Can I / We Quit Yet?
//   The example, untouched             Can I Quit Yet?
//
// The example is what a first visit opens on, so it asks the app's own
// question. Any change makes it the visitor's plan, asked about by age.

import { isExamplePlan } from "../engine/defaults";
import { activePeople } from "../engine/project";
import type { Person, Plan } from "../engine/types";

/** They've retired once their birthday at the retirement age has passed (when their salary stops). */
export function hasRetired(p: Person, today: Date): boolean {
  const retireDate = new Date(p.birthYear + p.retireAge, p.birthMonth - 1, p.birthDay);
  return retireDate.getTime() <= today.getTime();
}

function usableAge(age: number): boolean {
  return age > 0 && age < 130;
}

export function quitQuestion(plan: Plan, today: Date = new Date()): string {
  if (isExamplePlan(plan)) return "Can I Quit Yet?";
  // Retirement ages still ahead, in order; none means "Yet".
  const ahead = activePeople(plan)
    .map((id) => plan.people[id])
    .filter((p) => usableAge(p.retireAge) && !hasRetired(p, today))
    .map((p) => p.retireAge);
  const who = !plan.hasSpouse || ahead.length === 1 ? "I" : "We";
  const ages = ahead.length === 2 && ahead[0] === ahead[1] ? [ahead[0]] : ahead;
  return `Can ${who} Quit ${ages.length ? `at ${ages.join(" and ")}` : "Yet"}?`;
}
