import { describe, expect, it } from "vitest";
import { examplePlan } from "../engine/defaults";
import type { Plan } from "../engine/types";
import { normalizePlan } from "../storage";
import { hasRetired, questionText, quitQuestion } from "./question";

const TODAY = new Date(2026, 11, 19); // Dec 19, 2026

/** Made-up people: Pat born Aug 1, 1970; Sam born Jun 1, 1957. */
function plan(fields: { spouse: boolean; patAt: number; samAt?: number }): Plan {
  const p = examplePlan();
  p.hasSpouse = fields.spouse;
  p.people.p1 = { ...p.people.p1, name: "Pat", birthYear: 1970, birthMonth: 8, birthDay: 1, retireAge: fields.patAt };
  p.people.p2 = { ...p.people.p2, name: "Sam", birthYear: 1957, birthMonth: 6, birthDay: 1, retireAge: fields.samAt ?? 70 };
  return p;
}
const ask = (p: Plan) => questionText(quitQuestion(p, TODAY));

describe("the header's question", () => {
  it("asks about one person's retirement age", () => {
    expect(ask(plan({ spouse: false, patAt: 65 }))).toBe("Can I Quit at 65");
  });

  it("asks about both ages for a couple still working", () => {
    expect(ask(plan({ spouse: true, patAt: 65, samAt: 73 }))).toBe("Can We Quit at 65 and 73");
  });

  it("says one age when both are the same", () => {
    expect(ask(plan({ spouse: true, patAt: 72, samAt: 72 }))).toBe("Can We Quit at 72");
  });

  it("asks about the one still working when the other has retired", () => {
    // Sam turned 68 on Jun 1, 2025: retired.
    expect(ask(plan({ spouse: true, patAt: 65, samAt: 68 }))).toBe("Can I Quit at 65");
  });

  it("falls back to Yet when everyone has retired", () => {
    expect(ask(plan({ spouse: false, patAt: 55 }))).toBe("Can I Quit Yet");
    expect(ask(plan({ spouse: true, patAt: 55, samAt: 60 }))).toBe("Can We Quit Yet");
  });

  it("counts retirement from the birthday at that age", () => {
    const pat = plan({ spouse: false, patAt: 56 }).people.p1; // turns 56 on Aug 1, 2026
    expect(hasRetired(pat, new Date(2026, 6, 31))).toBe(false);
    expect(hasRetired(pat, new Date(2026, 7, 1))).toBe(true);
  });

  it("asks the app's own question on the untouched example", () => {
    expect(ask(examplePlan())).toBe("Can I Quit Yet");
    // Saved and reloaded, as on a return visit.
    expect(ask(normalizePlan(JSON.parse(JSON.stringify(examplePlan()))))).toBe("Can I Quit Yet");
  });

  it("asks about the ages once the example is changed", () => {
    const p = examplePlan();
    p.people.p1.salary += 1;
    expect(ask(p)).toBe("Can We Quit at 65 and 64");
  });

  it("ignores an age that's blank or still being typed", () => {
    expect(ask(plan({ spouse: false, patAt: 0 }))).toBe("Can I Quit Yet");
  });
});
