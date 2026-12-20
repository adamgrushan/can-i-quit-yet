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
import type { Person, PersonId, Plan } from "../engine/types";

export interface Question {
  who: "I" | "We";
  /** Retirement ages still ahead, in order; empty means "Yet". */
  ages: number[];
}

/** They've retired once their birthday at the retirement age has passed (when their salary stops). */
export function hasRetired(p: Person, today: Date): boolean {
  const retireDate = new Date(p.birthYear + p.retireAge, p.birthMonth - 1, p.birthDay);
  return retireDate.getTime() <= today.getTime();
}

const usableAge = (age: number) => Number.isFinite(age) && age > 0 && age < 130;

export function quitQuestion(plan: Plan, today: Date = new Date()): Question {
  if (isExamplePlan(plan)) return { who: "I", ages: [] };
  const ids: PersonId[] = plan.hasSpouse ? ["p1", "p2"] : ["p1"];
  const ahead = ids
    .map((id) => plan.people[id])
    .filter((p) => usableAge(p.retireAge) && !hasRetired(p, today))
    .map((p) => p.retireAge);
  if (!plan.hasSpouse) return { who: "I", ages: ahead };
  if (ahead.length === 2) return { who: "We", ages: ahead[0] === ahead[1] ? [ahead[0]] : ahead };
  if (ahead.length === 1) return { who: "I", ages: ahead };
  return { who: "We", ages: [] };
}

/** "Can We Quit at 65 and 73", without the question mark (the header draws its own). */
export function questionText(q: Question): string {
  return `Can ${q.who} Quit ${q.ages.length ? `at ${q.ages.join(" and ")}` : "Yet"}`;
}
