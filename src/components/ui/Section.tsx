import type { ReactNode } from "react";

type SectionProps = {
  title: string;
  description?: string;
  children: ReactNode;
  aside?: ReactNode;
};

/** A titled group of fields inside a wizard step. */
export function Section({ title, description, children, aside }: SectionProps) {
  return (
    <section className="panel">
      <header className="panel__head">
        <div>
          <h3 className="panel__title">{title}</h3>
          {description && <p className="panel__desc">{description}</p>}
        </div>
        {aside}
      </header>
      <div className="panel__body">{children}</div>
    </section>
  );
}
