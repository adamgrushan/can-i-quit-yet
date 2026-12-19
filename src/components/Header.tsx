import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CUT_MS, questionMarkSvg, sceneSvg, type HeaderState } from "../brand/cartoons";

const ART_LABEL: Record<HeaderState, string> = {
  wait: "The couple waits on a couch, walkers parked beside them.",
  yes: "Confetti falls and the couple dances.",
  no: "The couple droops at an office desk while the clock ticks.",
};

const ANSWER: Record<Exclude<HeaderState, "wait">, string> = { yes: "YES!", no: "NOT YET." };

const QUESTION_MARK = questionMarkSvg();

interface Props {
  state: HeaderState;
  /** Goes up by one on each Calculate, so the cartoon replays. */
  run: number;
  onCalculate: () => void;
  /** Save, Open, Example and Blank, at the right of the header. */
  actions: ReactNode;
}

/**
 * The couple asks the question in a speech balloon. Calculate sits right
 * after it; pressing it plays the cartoon's walk from the waiting room to
 * the answer. When it gets there, the header's wall changes color and YES!
 * or NOT YET. takes the button's place.
 */
export function Header({ state, run, onCalculate, actions }: Props) {
  const art = useMemo(() => ({ __html: sceneSvg(state) }), [state]);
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
        key={`${state}-${run}`}
        className={state === "wait" ? "cartoon" : "cartoon play"}
        role="img"
        aria-label={ART_LABEL[state]}
        dangerouslySetInnerHTML={art}
      />
      <div className="ask">
        <h1 className="balloon">
          <span className="wordmark">
            Can I <span className="we">(We)</span> Quit Yet
            <span dangerouslySetInnerHTML={{ __html: QUESTION_MARK }} />
            <span className="sr-only">?</span>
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
      <div className="actions">{actions}</div>
    </header>
  );
}
