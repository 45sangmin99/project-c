import { useState } from "react";
import { Monitor, ChevronRight, Sparkles } from "lucide-react";
import { people, type Game } from "../../../packages/core/catalog";
import {
  compare,
  dimensions,
  fields,
  requirements,
  type Field,
} from "../../../packages/core/specs";
import { Glyph, image, Modal, Steam } from "./shared";

export type Team = { game: Game; ids: number[] };
export function CompareLink({
  game,
  ids,
  onClick,
}: Team & { onClick: () => void }) {
  const count = ids.filter(
    (id) => compare(id, game.id).level === "권장 충족",
  ).length;
  return (
    <button className="spec-link" onClick={onClick}>
      <Monitor size={16} />
      PC 사양 비교{" "}
      <b>
        권장 {count}/{ids.length}명
      </b>
      <ChevronRight size={14} />
    </button>
  );
}
function spec(k: Field, value: string | number | null) {
  return value === null ? (
    <span className="unlisted">미기재</span>
  ) : (
    String(value) + (["free", "ram"].includes(k) ? " GB" : "")
  );
}
export function Specs({ game, ids, close }: Team & { close: () => void }) {
  const req = requirements[game.id],
    rows = ids.map((id) => compare(id, game.id));
  const issues = rows.filter((r) => r.level !== "권장 충족");
  const [selected, pick] = useState(issues[0]?.id ?? ids[0]);
  const advice = issues.map(
    (r) =>
      people[r.id].name +
      "의 " +
      (r.below.length ? r.below : r.gaps)
        .map((k) => dimensions[k])
        .join(" 및 ") +
      " 사양이 " +
      (r.below.length ? "최소" : "권장") +
      " 기준보다 낮아요.",
  );
  if (!issues.length)
    advice.push(ids.length + "명 모두 Steam 권장 사양을 충족해요.");
  else if (issues.every((r) => !r.below.length))
    advice.push("모두 최소 사양은 충족해요. 그래픽 설정을 낮춰 보세요.");
  const badge = (r: (typeof rows)[number]) => (
    <span
      className={
        "verdict " +
        (r.below.length ? "low" : r.gaps.length ? "minimum" : "recommended")
      }
    >
      {r.level}
    </span>
  );
  return (
    <Modal title="PC 사양 비교" wide onClose={close}>
      <div className="comparison">
        <div className="spec-game">
          <img src={image(game.id)} alt="" />
          <div>
            <b>{game.name}</b>
            <small>Windows 64비트 · 예시 PC {ids.length}대</small>
          </div>
          <Steam id={game.id} spec />
        </div>
        <div className="spec-summary">
          <Sparkles size={17} />
          <span>{advice.join(" ")}</span>
        </div>
        <div className="spec-switch">
          {rows.map((r) => (
            <button
              key={r.id}
              aria-pressed={r.id === selected}
              onClick={() => pick(r.id)}
            >
              {people[r.id].name}
              {badge(r)}
            </button>
          ))}
        </div>
        <table aria-label={game.name + " PC 비교"}>
          <thead>
            <tr>
              <th>항목</th>
              <th>최소 사양</th>
              <th>권장 사양</th>
              {rows.map((r) => (
                <th
                  key={r.id}
                  data-member=""
                  className={selected === r.id ? "selected" : ""}
                >
                  <span className="spec-person">
                    <Glyph id={r.id} size={23} />
                    {people[r.id].name}
                  </span>
                  {badge(r)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((k) => (
              <tr key={k}>
                <th scope="row">{dimensions[k]}</th>
                {req[k].map((v, i) => (
                  <td key={i}>{spec(k, v)}</td>
                ))}
                {rows.map((r) => (
                  <td
                    key={r.id}
                    data-member=""
                    className={
                      (selected === r.id ? "selected " : "") +
                      (r.below.includes(k)
                        ? "low"
                        : r.gaps.includes(k)
                          ? "minimum"
                          : "")
                    }
                  >
                    {spec(k, r.pc[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <small className="spec-note">
          Steam의 Intel · NVIDIA 사양을 기준으로 정리했어요. 미기재 항목은 최소
          사양만 비교해요. CPU와 그래픽카드는 예시 판정으로 실제 성능과 다를 수
          있어요.
        </small>
      </div>
    </Modal>
  );
}
