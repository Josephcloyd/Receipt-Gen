import { useId } from "react";

type SegmentedProps<T extends string> = {
  legend: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  isLegendHidden?: boolean;
};

/** Radio group styled as a segmented control (arrow keys work natively). */
export function Segmented<T extends string>({ legend, value, options, onChange, isLegendHidden }: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className={isLegendHidden ? "sr-only" : "field__label"}>{legend}</legend>
      <div className="segmented__track">
        {options.map((option) => (
          <label key={option.value} className="segmented__option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
