'use strict';

// The practice app loads this extension before its first render.
window.skillRadar = (() => {
  const axes = [
    '구현 완성도',
    '결과 검증',
    '문제 정의',
    'AI 활용 및 주도성',
    '동작 원리 이해',
    '한계 및 위험 인식',
  ];
  const short = [
    '구현 완성도',
    '결과 검증',
    '문제 정의',
    'AI 주도성',
    '원리 이해',
    '위험 인식',
  ];
  const average = [73, 72, 75, 71, 78, 70];
  // Illustrative task profiles, in axis order. A value of 60+ marks a core skill.
  const profiles = {
    concept: [10, 15, 20, 15, 100, 40],
    practice: [70, 75, 50, 95, 45, 60],
    probe: [45, 80, 95, 75, 40, 85],
    top: [90, 85, 45, 45, 55, 40],
    1101: [95, 90, 70, 60, 75, 95],
    1102: [85, 95, 80, 75, 85, 90],
    1002: [85, 75, 40, 90, 65, 45],
    1003: [40, 90, 95, 75, 55, 85],
    1006: [55, 65, 70, 100, 85, 90],
    1007: [30, 75, 95, 65, 35, 70],
    1009: [50, 75, 40, 95, 55, 45],
    1010: [10, 10, 20, 25, 95, 85],
    1012: [35, 85, 100, 80, 45, 70],
    1013: [85, 90, 45, 85, 50, 70],
    1016: [40, 85, 100, 65, 50, 80],
    1017: [65, 90, 55, 85, 55, 100],
    1019: [95, 90, 45, 30, 60, 40],
    1020: [75, 90, 60, 95, 55, 65],
  };
  const profile = (p) => profiles[p.id] ?? profiles[p.type] ?? profiles.probe;
  function estimate() {
    const sums = axes.map(() => 0),
      weights = axes.map(() => 0);
    const seen = new Set();
    for (const result of me.history) {
      const problem = getProblem(result.id);
      if (
        !problem ||
        problem.type === 'coding' ||
        seen.has(problem.id) ||
        !Number.isFinite(result.score)
      )
        continue;
      seen.add(problem.id);
      profile(problem).forEach((weight, i) => {
        if (weight < 60) return;
        sums[i] += weight * result.score;
        weights[i] += weight;
      });
    }
    return sums.map((sum, i) =>
      weights[i] ? Math.round(sum / weights[i]) : null,
    );
  }
  let mine = [],
    gaps = [],
    selected = null;
  function recommend() {
    mine = estimate();
    gaps = mine.map((value, i) =>
      value === null ? 0 : Math.max(0, average[i] - value),
    );
    if (!gaps.some(Boolean)) return RECOMMENDED;
    const ranked = problems
      .filter((p) => getState(p.id) === 'todo')
      .map((p) => {
        const score = profile(p).reduce(
          (n, w, i) => n + (w >= 60 ? w * gaps[i] : 0),
          0,
        );
        return { id: p.id, score };
      })
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score);
    return ranked.length ? ranked.slice(0, 3).map((p) => p.id) : RECOMMENDED;
  }
  function reason(p) {
    const priorities = profile(p).map((weight, i) =>
      weight >= 60 ? weight * gaps[i] : 0,
    );
    const peak = Math.max(...priorities);
    return peak
      ? short[priorities.indexOf(peak)] + ' 훈련 추천'
      : '오늘의 추천 문제';
  }
  const point = (i, value) => {
    const angle = (i * Math.PI) / 3,
      r = value * 0.84;
    return [155 + r * Math.sin(angle), 123 - r * Math.cos(angle)];
  };
  const polygon = (values) =>
    values.map((v, i) => point(i, v).join(',')).join(' ');
  function series(values, kind) {
    const dots = values
      .map((v, i) => {
        if (v === null) return '';
        const [x, y] = point(i, v);
        return `<circle cx="${x}" cy="${y}" r="3.6"><title>${axes[i]} ${v}</title></circle>`;
      })
      .join('');
    return `<g class="skill-${kind}">${values.includes(null) ? '' : `<polygon points="${polygon(values)}"/>`}${dots}</g>`;
  }
  function focusSkills(target) {
    return short
      .map((name, i) => ({ name, weight: target[i] }))
      .sort((a, b) => b.weight - a.weight)
      .filter(({ weight }, i) => i === 0 || weight >= 85)
      .slice(0, 2)
      .map(({ name }) => name)
      .join(' · ');
  }
  function chart(p) {
    const target = p ? profile(p) : null;
    const summary = axes
      .map(
        (name, i) =>
          `${name} 내 점수 ${mine[i] ?? '미평가'}, 평균 ${average[i]}${target ? ', 문제 ' + target[i] : ''}`,
      )
      .join('. ');
    const labels = [
      [155, 16],
      [263, 74],
      [263, 171],
      [155, 232],
      [47, 171],
      [47, 74],
    ];
    return `<div class="skill-key"><span>내 역량</span><span>전체 평균</span>${p ? '<span>문제 요구</span>' : ''}</div>
      <svg class="skill-plot" viewBox="0 0 310 255" role="img" aria-label="${summary}">
      <g fill="none" stroke="#dce5ef">${[100, 75, 50, 25].map((n) => `<polygon points="${polygon(axes.map(() => n))}"/>`).join('')}
      ${axes.map((_, i) => `<path d="M155 123L${point(i, 100).join(' ')}"/>`).join('')}</g>
      ${series(average, 'mean')}${series(mine, 'mine')}${target ? series(target, 'task') : ''}
      ${labels.map(([x, y], i) => `<text x="${x}" y="${y}">${short[i]}<tspan x="${x}" dy="17">${mine[i] ?? '—'}</tspan></text>`).join('')}
      </svg>
      <div class="skill-detail">${p ? `<strong>${p.id} · ${esc(p.title)}</strong><span>${focusSkills(target)}</span>` : intro()}</div>
      <details class="skill-values"><summary>역량별 수치 보기</summary>
      <table><thead><tr><th>역량</th><th>나</th><th>평균</th>${p ? '<th>요구</th>' : ''}</tr></thead><tbody>
      ${axes.map((name, i) => `<tr><td>${name}</td><td>${mine[i] ?? '—'}</td><td>${average[i]}</td>${p ? `<td>${target[i]}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p>문제별 최근 점수를 주요 역량의 비중에 따라 가중평균합니다. 풀이 기록이 없는 역량은 —로 표시합니다. 전체 평균과 문제별 요구 수준은 예시입니다.</p></details>`;
  }
  function intro() {
    const gap = Math.max(...gaps);
    if (gap) {
      const i = gaps.indexOf(gap);
      return `<strong>${axes[i]} 훈련 추천</strong><span>내 점수 ${mine[i]}점 · 전체 평균 ${average[i]}점</span>`;
    }
    return mine.includes(null)
      ? '<strong>미평가 역량이 있어요</strong><span>문제를 풀면 내 역량이 표시돼요.</span>'
      : '<strong>여섯 역량 모두 평균 이상이에요</strong><span>다음 난이도에 도전해 보세요.</span>';
  }
  function card() {
    selected = null;
    return `<section class="panel skill-card"><div class="skill-heading"><h2>내 역량</h2><small>내 점수 추정 · 평균 예시</small></div><div id="skill-chart" aria-live="polite">${chart()}</div></section>`;
  }
  function preview(p) {
    mine = estimate();
    return `<details class="skill-preview"><summary>내 역량과 비교하기 ${icon('ChevronDown', 16)}</summary><div class="skill-card">${chart(p)}</div></details>`;
  }
  function display(id) {
    const node = document.getElementById('skill-chart');
    if (!node || selected === id) return;
    selected = id;
    const expanded = node.querySelector('details').open;
    node.innerHTML = chart(id ? getProblem(id) : null);
    node.querySelector('details').open = expanded;
  }
  function rowId(target) {
    const row = target?.closest?.('[data-row],.feature-open');
    return row ? Number(row.dataset.row ?? row.dataset.id) : null;
  }
  for (const type of ['pointerover', 'focusin']) {
    content.addEventListener(type, (event) => {
      if (activePage === 'problems' && event.pointerType !== 'touch')
        display(rowId(event.target));
    });
  }
  for (const type of ['pointerout', 'focusout']) {
    content.addEventListener(type, (event) => {
      if (
        activePage === 'problems' &&
        rowId(event.target) &&
        !rowId(event.relatedTarget)
      )
        display(null);
    });
  }
  return { card, preview, reason, recommend, reset: () => display(null) };
})();
