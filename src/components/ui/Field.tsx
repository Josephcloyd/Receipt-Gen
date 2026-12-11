import { useId, type ReactNode } from "react";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  isRequired?: boolean;
  className?: string;
  /** Receives the generated id and aria props to spread on the control. */
  children: (control: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
};

/** Label + control + hint/error, wired up for screen readers. */
export function Field({ label, hint, error, isRequired, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`field ${className ?? ""}`}>
      <label htmlFor={id} className="field__label">
        {label}
        {isRequired && (
          <span className="field__req" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && !error && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  isRequired?: boolean;
  type?: "text" | "email" | "url" | "tel" | "date" | "time" | "password";
  inputMode?: "text" | "decimal" | "numeric" | "email" | "tel" | "url";
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  className?: string;
  list?: string;
};

export function TextField({ label, value, onChange, hint, error, isRequired, className, ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} isRequired={isRequired} className={className}>
      {(control) => (
        <input
          {...control}
          {...input}
          className="input"
          value={value}
          required={isRequired}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

type TextAreaFieldProps = Omit<TextFieldProps, "type" | "inputMode" | "list"> & { rows?: number };

export function TextAreaField({ label, value, onChange, hint, error, isRequired, className, rows = 3, ...rest }: TextAreaFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} isRequired={isRequired} className={className}>
      {(control) => (
        <textarea
          {...control}
          {...rest}
          className="input input--area"
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

type SelectFieldProps<T extends string> = {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  hint?: string;
  className?: string;
};

export function SelectField<T extends string>({ label, value, options, onChange, hint, className }: SelectFieldProps<T>) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(control) => (
        <select {...control} className="input input--select" value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

type CheckboxProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
};

export function Checkbox({ label, checked, onChange, hint }: CheckboxProps) {
  const id = useId();
  return (
    <div className="check">
      <input id={id} type="checkbox" className="check__box" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id} className="check__label">
        {label}
        {hint && <span className="check__hint">{hint}</span>}
      </label>
    </div>
  );
}
