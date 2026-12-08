"use client";

import { STEPS } from "./steps";

type Props = {
  current: number;
  /** Number of open issues per step index. */
  issueCounts: readonly number[];
  onSelect: (index: number) => void;
};

export function Stepper({ current, issueCounts, onSelect }: Props) {
  return (
    <nav className="stepper no-print" aria-label="Receipt steps">
      <ol className="stepper__list">
        {STEPS.map((step, index) => {
          const count = issueCounts[index] ?? 0;
          const state = index === current ? "current" : index < current ? "done" : "todo";
          return (
            <li key={step.id} className="stepper__item" data-state={state}>
              <button
                type="button"
                className="stepper__btn"
                aria-current={index === current ? "step" : undefined}
                onClick={() => onSelect(index)}
              >
                <span className="stepper__num" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="stepper__label">{step.label}</span>
                {count > 0 && (
                  <span className="stepper__badge">
                    {count}
                    <span className="sr-only"> {count === 1 ? "issue" : "issues"}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
