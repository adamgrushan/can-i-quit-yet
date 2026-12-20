import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CUT_MS, sceneSvg, type Cast, type HeaderState } from "../brand/cartoons";
import { MenuSheet } from "../mobile/Sheet";

const ART_LABEL: Record<Cast, Record<HeaderState, string>> = {
  one: {
    wait: "An older person waits on a couch, a walker parked beside it.",
    yes: "They cheer, one hand on their walker, as confetti falls.",
    no: "They slump over their walker at an office desk as the chart drops.",
  },
  two: {
    wait: "The couple waits on a couch, walkers parked beside them.",
    yes: "The couple cheers, a hand on each walker, as confetti falls.",
    no: "The couple slumps over their walkers at an office desk as the chart drops.",
  },
};

const ANSWER: Record<Exclude<HeaderState, "wait">, string> = { yes: "YES!", no: "NOT YET." };


interface Props {
  state: HeaderState;
  /** A spouse is in the plan: the couple in the cartoon; else one person. */
  couple: boolean;
  /** The question, without its "?": "Can We Quit at 65 and 73" (see brand/question.ts). */
  question: string;
  /** Goes up by one on each Calculate, so the cartoon replays. */
  run: number;
  onCalculate: () => void;
  /** Save, Open, Example and Blank, at the right of the header. */
  actions: ReactNode;
  /** Phone only: the actions wait in a menu that opens from a "Menu" button. */
  menu?: { open: boolean; onOpen: () => void; onClose: () => void };
}

/**
 * The couple asks the question in a speech balloon. Calculate sits right
 * after it; pressing it plays the cartoon's walk from the waiting room to
 * the answer. When it gets there, the header's wall changes color and YES!
 * or NOT YET. takes the button's place.
 */
export function Header({ state, couple, question, run, onCalculate, actions, menu }: Props) {
  const cast: Cast = couple ? "two" : "one";
  const art = useMemo(() => ({ __html: sceneSvg(state, cast) }), [state, cast]);
  const answerRef = useRef<HTMLSpanElement>(null);
  // What the header shows: the waiting room until the cartoon gets to the answer.
  const [shown, setShown] = useState<HeaderState>(state);

  useEffect(() => {
    const instant = state === "wait" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (instant) {
      setShown(state);
      return;
    }
    setShown("wait");
    const timer = window.setTimeout(() => setShown(state), CUT_MS[state]);
    return () => window.clearTimeout(timer);
  }, [state, run]);

  // Keep keyboard focus where the Calculate button was.
  useEffect(() => {
    if (shown !== "wait" && run > 0) answerRef.current?.focus();
  }, [shown, run]);

  return (
    <header className="topbar" data-s={shown}>
      <div
        key={`${state}-${cast}-${run}`}
        className={state === "wait" ? "cartoon" : "cartoon play"}
        role="img"
        aria-label={ART_LABEL[cast][state]}
        dangerouslySetInnerHTML={art}
      />
      <div className={`ask${question.length > 16 ? " long" : ""}`}>
        <h1 className="balloon">
          <span className="wordmark">
            {question}?
          </span>
        </h1>
        <span className="slot" aria-live="polite">
          {state === "wait" ? (
            <button type="button" className="calculate" onClick={onCalculate}>
              Calculate
            </button>
          ) : shown === "wait" ? null : (
            <span ref={answerRef} tabIndex={-1} className={`answer answer-${shown}`}>
              {ANSWER[shown]}
            </span>
          )}
        </span>
      </div>
      {menu ? (
        <>
          <button type="button" className="menu-button" aria-haspopup="dialog" onClick={menu.onOpen}>
            Menu
          </button>
          <MenuSheet open={menu.open} title="Your plan" onClose={menu.onClose}>
            <div className="actions">{actions}</div>
          </MenuSheet>
        </>
      ) : (
        <div className="actions">{actions}</div>
      )}
    </header>
  );
}
