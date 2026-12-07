import { type PositionFacts, shortName } from "@/core";
import { dollars, percent, price, quantity, result } from "../format";
import styles from "./account.module.css";

export function Positions({ positions }: { positions: readonly PositionFacts[] }) {
  return (
    <table className={`figures ${styles.table}`}>
      <caption className="visually-hidden">Open positions, nearest to liquidation first</caption>
      <thead>
        <tr>
          <th scope="col">Position</th>
          <th scope="col">To liquidation</th>
          <th scope="col">Price now</th>
          <th scope="col">Liquidated at</th>
          <th scope="col">Profit or loss</th>
        </tr>
      </thead>
      <tbody>
        {positions.map((position) => (
          <tr key={`${position.symbol}-${position.side}-${position.entryPrice}`}>
            <th scope="row">
              {shortName(position)} {position.side}
              <span>
                {quantity(position.size)} worth {dollars(position.notionalUsd)}
              </span>
            </th>
            <td data-label="To liquidation">{position.distancePct === null ? "Not in danger" : percent(position.distancePct)}</td>
            <td data-label="Price now">{price(position.markPrice)}</td>
            <td data-label="Liquidated at">{position.liquidationPrice === null ? "None" : price(position.liquidationPrice)}</td>
            <td data-label="Profit or loss">{result(position.pnlUsd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
