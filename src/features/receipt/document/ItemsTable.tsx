import type { DerivedLine } from "../model/derive";
import type { ReceiptView } from "./view";

interface ItemsTableProps {
  readonly view: ReceiptView;
  readonly lines: readonly DerivedLine[];
}

/** Fixed column widths so rows measure the same off-screen and on each page. */
function Columns({ roll }: { roll: boolean }) {
  return roll ? (
    <colgroup>
      <col style={{ width: "64%" }} />
      <col style={{ width: "36%" }} />
    </colgroup>
  ) : (
    <colgroup>
      <col style={{ width: "50%" }} />
      <col style={{ width: "12%" }} />
      <col style={{ width: "19%" }} />
      <col style={{ width: "19%" }} />
    </colgroup>
  );
}

function Head({ view }: { view: ReceiptView }) {
  const { label } = view;
  return (
    <thead data-m="thead">
      {view.roll ? (
        <tr>
          <th scope="col">{label("description")}</th>
          <th scope="col" className="num">
            {label("amount")}
          </th>
        </tr>
      ) : (
        <tr>
          <th scope="col">{label("description")}</th>
          <th scope="col" className="num">
            {label("qty")}
          </th>
          <th scope="col" className="num">
            {label("unitPrice")}
          </th>
          <th scope="col" className="num">
            {label("amount")}
          </th>
        </tr>
      )}
    </thead>
  );
}

function Row({ line, roll }: { line: DerivedLine; roll: boolean }) {
  if (roll) {
    return (
      <tr data-m="row">
        <td>
          {line.description || " "}
          <br />
          <small>
            {line.qtyText} × {line.unitPriceText}
          </small>
        </td>
        <td className="num">{line.amountText}</td>
      </tr>
    );
  }
  return (
    <tr data-m="row">
      <td>{line.description || " "}</td>
      <td className="num">{line.qtyText}</td>
      <td className="num">{line.unitPriceText}</td>
      <td className="num">{line.amountText}</td>
    </tr>
  );
}

export function ItemsTable({ view, lines }: ItemsTableProps) {
  return (
    <table className="rcpt-table">
      <Columns roll={view.roll} />
      <Head view={view} />
      <tbody>
        {lines.map((line) => (
          <Row key={line.id} line={line} roll={view.roll} />
        ))}
      </tbody>
    </table>
  );
}
