import { easeInOut, motion, useTransform } from 'motion/react';
import { IconChartRadar } from '@tabler/icons-react';
import { CAT_HEAD, CatFace } from '@/app/(focus)/prototype/yeoul/spinx-cat';
import { SKILLS } from '@/components/report/skills';
import { Icon } from '@/components/ui/icon';
import { BUS_EXAMPLE } from '../bus-example';
import { HANDOFF } from './journey';
import type { SceneProps } from './use-arrival';

function point(index: number, radius: number) {
  const angle = (index * Math.PI * 2) / SKILLS.length;
  return `${(44 + Math.sin(angle) * radius).toFixed(2)} ${(35 - Math.cos(angle) * radius).toFixed(2)}`;
}

const vertices = SKILLS.map((skill, index) =>
  point(index, BUS_EXAMPLE.scores[skill]),
);
const [a, b, c, d, e, f] = vertices;
const result = `M${f}Q${f} ${f}L${a}Q${a} ${a}L${b}Q${b} ${b}L${c}Q${c} ${d}Q${d} ${e}Q${e} ${f}Z`;

export function Assessment(props: SceneProps) {
  const phase = useTransform(
    props.time,
    [HANDOFF[1], HANDOFF[1] + 0.62],
    [0, 1],
  );
  const details = useTransform(
    props.content,
    [HANDOFF[1], HANDOFF[1] + 0.62],
    [0, 1],
  );
  const score = useTransform(details, [0.16, 0.88], [0, 1]);
  const opacity = useTransform(phase, [0.16, 0.88], [0, 1]);
  const grid = useTransform(phase, [0, 0.62], [0.5, 1]);
  const spread = useTransform(phase, [0, 0.85], [0, 1], { ease: easeInOut });
  const path = useTransform(spread, [0, 1], [CAT_HEAD, result]);
  const scale = useTransform(spread, [0, 1], [0.38, 1]);
  const fill = useTransform(
    phase,
    [0, 0.6, 1],
    ['#151517', '#0874ee66', '#0874ee29'],
  );
  const outline = useTransform(phase, [0, 0.6], ['#151517', '#0874ee']);
  const silhouette = useTransform(props.time, HANDOFF, [0, 1]);
  return (
    <div className="overflow-hidden rounded-window border border-line bg-surface shadow-window">
      <div className="flex items-center gap-2 border-b border-line-row px-5 py-4 md:px-7">
        <Icon icon={IconChartRadar} size={20} className="text-blue" />
        <h3 className="title-sub">AI 활용 역량 리포트</h3>
        <span className="text-caption ml-auto text-muted">
          정류장 선정 예시
        </span>
      </div>
      <div className="grid grid-cols-[1.2fr_1fr] items-center gap-3 p-4 md:gap-5 md:p-6 lg:gap-9 lg:p-9">
        <svg
          data-landing="chart"
          className="block w-full overflow-visible"
          aria-hidden="true"
          viewBox="-68 -77 224 224"
        >
          <motion.g
            style={{ opacity: grid }}
            stroke="var(--divider)"
            fill="none"
          >
            {[20, 40, 60, 80, 100].map((radius) => (
              <polygon
                key={radius}
                points={SKILLS.map((_, index) => point(index, radius)).join(
                  ' ',
                )}
              />
            ))}
            {SKILLS.map((skill, index) => (
              <path
                key={skill}
                d={`M44 35L${point(index, 100)}`}
                strokeDasharray="3 3"
              />
            ))}
          </motion.g>
          <motion.path
            d={path}
            fill={fill}
            stroke={outline}
            strokeWidth="2.5"
            strokeLinejoin="round"
            style={{
              scale,
              opacity: silhouette,
              originX: '44px',
              originY: '35px',
              transformBox: 'view-box',
            }}
          />
          <motion.g
            style={{ opacity }}
            stroke="var(--surface)"
            strokeWidth="2"
            fill="var(--blue)"
          >
            {SKILLS.map((skill, index) => (
              <circle
                key={skill}
                transform={`translate(${vertices[index]})`}
                r="4.5"
              />
            ))}
          </motion.g>
          <motion.g style={{ opacity: silhouette }} fill="#151517">
            <g transform="translate(44 35) scale(.38) translate(-44 -35)">
              <CatFace />
            </g>
          </motion.g>
        </svg>
        <dl className="grid text-cell">
          {SKILLS.map((skill) => (
            <div
              className="flex items-center justify-between gap-1 border-b border-line-row py-1.5 last:border-none lg:py-2.5"
              key={skill}
            >
              <dt>{skill}</dt>
              <motion.dd
                style={{ opacity: score }}
                className="font-semibold tabular-nums"
              >
                {BUS_EXAMPLE.scores[skill]}점
              </motion.dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
