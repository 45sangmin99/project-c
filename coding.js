'use strict';

const languages = {
  py: { name:'Python 3', file:'solution.py', stub:'def solution(input):\n    # 여기에 코드를 작성하세요.\n    return None' },
  js: { name:'JavaScript', file:'solution.js', stub:'function solution(input) {\n  // 여기에 코드를 작성하세요.\n  return null;\n}' }
};
function codingTask(id,title,algorithm,lv,rate,time,question,examples,python,javascript) {
  const solutions={
    py:'def solution(input):\n'+python.split('\n').map(line=>'    '+line).join('\n'),
    js:'function solution(input) {\n'+javascript.split('\n').map(line=>'  '+line).join('\n')+'\n}'
  };
  return problem(id,title,'coding',lv,rate,lv*10,time,{
    algorithm,question,examples,solutions,rubric:[['모든 테스트 케이스 통과',100]]
  });
}
const codingProblems=[
  codingTask(2001,'두 수 더하기','구현',1,92.5,5,
    '공백으로 구분된 두 정수가 주어집니다. 두 정수의 합을 반환하세요. 각 정수는 -10,000 이상 10,000 이하입니다.',
    [['3 5','8'],['-12 4','-8']],
    `a, b = map(int, input.split())
return a + b`,
    `const [a, b] = input.split(' ').map(Number);
return a + b;`),
  codingTask(2002,'괄호의 짝을 맞춰라','스택',2,62.3,20,
    '여는 괄호와 닫는 괄호로 이루어진 문자열이 주어집니다. 모든 괄호가 올바른 순서로 짝을 이루면 YES, 그렇지 않으면 NO를 반환하세요.\n\n문자열의 길이는 1 이상 100,000 이하입니다. 닫는 괄호 앞에는 아직 짝을 찾지 못한 여는 괄호가 있어야 합니다.',
    [['(())()','YES'],['())(','NO'],['(()','NO']],
    `depth = 0
for ch in input:
    depth += 1 if ch == '(' else -1
    if depth < 0:
        return 'NO'
return 'YES' if depth == 0 else 'NO'`,
    `let depth = 0;
for (const ch of input) {
  depth += ch === '(' ? 1 : -1;
  if (depth < 0) return 'NO';
}
return depth === 0 ? 'YES' : 'NO';`),
  codingTask(2003,'중복 없이 단어 정렬하기','정렬',2,67.4,15,
    '영문 소문자 단어가 공백으로 구분되어 주어집니다. 중복을 제거하고 길이가 짧은 순으로 정렬하세요. 길이가 같다면 사전순으로 정렬합니다. 결과는 공백 하나로 이어 반환하세요.',
    [['cat apple dog cat a','a cat dog apple'],['zz ab a ab','a ab zz']],
    `words = set(input.split())
return ' '.join(sorted(words, key=lambda w: (len(w), w)))`,
    `const words = [...new Set(input.split(' '))];
words.sort((a, b) => a.length - b.length || a.localeCompare(b));
return words.join(' ');`),
  codingTask(2004,'가장 많이 등장한 숫자','해시',2,59.8,20,
    '1개 이상 10만 개 이하의 정수가 공백으로 구분되어 주어집니다. 가장 자주 등장한 정수를 반환하세요. 빈도가 같다면 더 작은 정수를 고릅니다.',
    [['7 2 7 3 2 2','2'],['-3 5 -3 5','-3']],
    `from collections import Counter
counts = Counter(map(int, input.split()))
return min(counts, key=lambda x: (-counts[x], x))`,
    `const counts = new Map();
for (const n of input.split(' ').map(Number)) {
  counts.set(n, (counts.get(n) || 0) + 1);
}
return [...counts.keys()].sort((a, b) =>
  counts.get(b) - counts.get(a) || a - b
)[0];`),
  codingTask(2005,'최대로 배정할 수 있는 회의','그리디',3,43.1,30,
    '각 줄에는 회의 시작 시각과 종료 시각이 정수로 주어집니다. 회의실 하나에서 진행할 수 있는 최대 회의 수를 반환하세요. 한 회의가 끝나자마자 다음 회의를 시작할 수 있습니다. 모든 회의는 0시 이후에 시작하며 시작 시각은 종료 시각보다 작습니다.',
    [['1 4\n3 5\n4 6\n6 7','3'],['1 8\n2 3\n4 5','2']],
    `meetings = [list(map(int, line.split())) for line in input.splitlines()]
end = count = 0
for a, b in sorted(meetings, key=lambda t: t[1]):
    if a >= end:
        end = b
        count += 1
return count`,
    `const times = input.split('\\n').map(s => s.split(' ').map(Number));
let end = 0, count = 0;
for (const [a,b] of times.sort((x,y) => x[1] - y[1])) {
  if (a >= end) {
    end = b;
    count++;
  }
}
return count;`),
  codingTask(2006,'미로의 가장 짧은 탈출 경로','그래프 탐색',3,45.7,35,
    '0은 통로, 1은 벽인 직사각형 지도가 줄 단위로 주어집니다. 왼쪽 위에서 오른쪽 아래까지 상하좌우로 한 칸씩 이동할 때 필요한 최소 이동 횟수를 반환하세요. 도달할 수 없다면 -1을 반환합니다.\n\n가로와 세로는 각각 1 이상 100 이하이며 출발점과 도착점은 통로입니다.',
    [['000\n110\n000','4'],['01\n10','-1'],['0','0']],
    `from collections import deque
grid = input.splitlines()
h, w = len(grid), len(grid[0])
queue = deque([(0, 0, 0)])
seen = {(0, 0)}
while queue:
    r, c, d = queue.popleft()
    if (r, c) == (h-1, w-1):
        return d
    for x, y in ((r-1,c),(r+1,c),(r,c-1),(r,c+1)):
        if 0 <= x < h and 0 <= y < w and grid[x][y] == '0':
            if (x, y) not in seen:
                seen.add((x, y))
                queue.append((x, y, d+1))
return -1`,
    `const grid = input.split('\\n').map(s => s.split(''));
const h = grid.length, w = grid[0].length;
const q = [[0,0,0]];
grid[0][0] = '1';
for (let i = 0; i < q.length; i++) {
  const [r, c, d] = q[i];
  if (r === h-1 && c === w-1) return d;
  for (const [x,y] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]]) {
    if (grid[x]?.[y] === '0') {
      grid[x][y] = '1';
      q.push([x,y,d+1]);
    }
  }
}
return -1;`),
  codingTask(2007,'문자열 거꾸로 읽기','문자열',1,85.7,10,
    '공백과 영문자로 이루어진 한 줄을 거꾸로 읽은 문자열로 반환하세요. 대소문자와 공백을 그대로 보존합니다.',
    [['hello world','dlrow olleh'],['Code','edoC']],
    'return input[::-1]',"return [...input].reverse().join('');"),
  codingTask(2008,'첫 번째 등장 위치','이분 탐색',2,52.1,20,
    '첫 줄에 찾을 정수가, 다음 줄에 오름차순으로 정렬된 최대 100,000개의 정수가 주어집니다. 찾는 수가 처음 등장한 위치를 0부터 세어 반환하세요. 값이 없으면 -1을 반환합니다.',
    [['3\n1 2 3 3 5','2'],['7\n2 3 8','-1']],
    `from bisect import bisect_left
target, *items = map(int, input.split())
i = bisect_left(items, target)
return i if i < len(items) and items[i] == target else -1`,
    `const [target,...a] = input.split(/\\s+/).map(Number);
let lo = 0, hi = a.length;
while (lo < hi) {
  const m = Math.floor((lo + hi) / 2);
  if (a[m] < target) lo = m + 1;
  else hi = m;
}
return a[lo] === target ? lo : -1;`),
  codingTask(2009,'연속 구간의 최대 합','동적 계획법',3,40.2,30,
    '공백으로 구분한 정수 배열에서 연속한 수를 하나 이상 골라 만들 수 있는 가장 큰 합을 반환하세요. 정수는 1개 이상 10만 개 이하이고 각 값은 -1,000 이상 1,000 이하입니다.',
    [['-2 3 -1 4 -5','6'],['-7 -2 -4','-2']],
    `a = list(map(int, input.split()))
best = cur = a[0]
for x in a[1:]:
    cur = max(x, cur + x)
    best = max(best, cur)
return best`,
    `const a = input.split(' ').map(Number);
let best = a[0], cur = a[0];
for (const x of a.slice(1)) {
  cur = Math.max(x, cur + x);
  best = Math.max(best, cur);
}
return best;`),
  codingTask(2010,'가장 긴 고유 문자 구간','투 포인터',4,31.6,45,
    '영문 소문자 문자열에서 같은 문자가 두 번 등장하지 않는 연속 구간의 최대 길이를 구하세요. 문자열의 길이는 1 이상 100,000 이하입니다.',
    [['abcabcbb','3'],['abba','2'],['zz','1']],
    `last = {}
left = best = 0
for right, ch in enumerate(input):
    left = max(left, last.get(ch, -1) + 1)
    last[ch] = right
    best = max(best, right - left + 1)
return best`,
    `const last = new Map();
let left = 0, best = 0;
for (let i = 0; i < input.length; i++) {
  left = Math.max(left, (last.get(input[i]) ?? -1) + 1);
  last.set(input[i], i);
  best = Math.max(best, i - left + 1);
}
return best;`),
  codingTask(2011,'다음에 더 큰 수가 나타날 때','스택',3,42.7,35,
    '공백으로 구분된 양의 정수 열을 받습니다. 각 위치에서 오른쪽을 보았을 때 처음 만나는 더 큰 수를 구하세요. 없다면 -1로 표시하고, 결과를 공백으로 이어 반환합니다.',
    [['3 5 2 7','5 7 7 -1'],['4 4 2','-1 -1 -1']],
    `a = list(map(int, input.split()))
stack, out = [], [-1] * len(a)
for i, x in enumerate(a):
    while stack and a[stack[-1]] < x:
        out[stack.pop()] = x
    stack.append(i)
return ' '.join(map(str, out))`,
    `const a = input.split(' ').map(Number);
const stack = [], out = a.map(() => -1);
a.forEach((x,i) => {
  while (stack.length && a[stack.at(-1)] < x)
    out[stack.pop()] = x;
  stack.push(i);
});
return out.join(' ');`),
  codingTask(2012,'계단을 오르는 방법의 수','동적 계획법',2,57.2,20,
    '한 번에 한 칸 또는 두 칸씩 올라갈 수 있습니다. 계단의 수가 문자열로 주어질 때 꼭대기까지 가는 서로 다른 방법의 수를 구하세요. 계단은 1개 이상 40개 이하입니다.',
    [['4','5'],['6','13']],
    `a, b = 1, 1
for _ in range(int(input)):
    a, b = b, a+b
return a`,
    `let a = 1, b = 1;
for (let i = 0; i < Number(input); i++)
  [a, b] = [b, a+b];
return a;`)
];
const algorithms = [...new Set(codingProblems.map(p=>p.algorithm))];


function codeQuestion(p) {
  return `<div class="part code-question">
    <h2>문제 설명</h2>
    <p class="multiline">${esc(p.question)}</p>
    <h3>입출력 형식</h3>
    <p>함수 <code>solution</code>은 입력 전체를 문자열 <code>input</code>으로 받습니다. 결과를 숫자 또는 문자열로 반환하세요.</p>
    <h3>입출력 예</h3>
    <table class="examples"><thead><tr><th>입력</th><th>기대 결과</th></tr></thead><tbody>
      ${p.examples.map(([input,expected])=>`<tr><td>${esc(input)}</td><td>${esc(expected)}</td></tr>`).join('')}
    </tbody></table>
    <div class="byline">${icon('UserRound',15)}출제자 ${esc(p.author)}<i></i>예상 ${p.time}분</div>
  </div>`;
}
function codeEditor(p,s) {
  const lang=languages[s.language];
  return `<section class="answer-block code-block">
    <div class="inline-heading"><h2>코드 작성</h2>
      <select id="language" aria-label="프로그래밍 언어">${Object.entries(languages).map(([key,v])=>`<option value="${key}" ${s.language===key?'selected':''}>${v.name}</option>`).join('')}</select>
    </div>
    <div class="code-ide">
      <div class="code-tab">${icon('CodeXml',17)}${lang.file}</div>
      <div class="code-body">
        <pre id="line-numbers" aria-hidden="true"></pre>
        <pre id="code-mirror" aria-hidden="true"></pre>
        <textarea id="answer" aria-label="코드 편집기" wrap="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="20000">${esc(s.answer)}</textarea>
      </div>
    </div>
    <div class="inline-heading editor-tools">
      ${p.solutions?`<button data-action="code-sample" class="blue-link">${icon('Lightbulb',16)}예시 코드 불러오기</button>`:'<small>함수의 반환값을 확인하세요.</small>'}
      <button class="btn small" data-action="code-run">${icon('CirclePlay',16)}코드 실행</button>
    </div>
    <div id="code-output" class="run-area" aria-live="polite">${codeOutput(s)}</div>
  </section>`;
}
function syntax(text) {
  const tokens=/(#[^\n]*|\/\/[^\n]*)|('[^'\n]*'|"[^"\n]*")|\b(def|from|import|return|if|else|elif|in|and|or|for|while|function|const|let|var|of|new|break|continue)\b|\b(\d+|None|True|False|null|true|false)\b|\b(\w+)(?=\()/g;
  let output='',pos=0;
  for(const m of text.matchAll(tokens)) {
    const kind=['comment','string','keyword','number','function'][m.slice(1).findIndex(Boolean)];
    output+=esc(text.slice(pos,m.index))+`<span class="tok-${kind}">${esc(m[0])}</span>`;
    pos=m.index+m[0].length;
  }
  return output+esc(text.slice(pos))+'\n';
}
function updateCodeView(s) {
  const area=$('#answer'),mirror=$('#code-mirror'),numbers=$('#line-numbers');
  if(!mirror) return;
  numbers.textContent=s.answer.split('\n').map((_,i)=>i+1).join('\n')+'\n';
  mirror.innerHTML=syntax(s.answer);
  area.onscroll=()=>{
    numbers.scrollTop=mirror.scrollTop=area.scrollTop;
    mirror.scrollLeft=area.scrollLeft;
  };
  area.onscroll();
  $('#code-output').innerHTML=codeOutput(s);
}
function switchLanguage(p,s,key) {
  s.drafts[s.language]=s.answer;
  s.language=key;
  s.answer=s.drafts[key]??languages[key].stub;
  $('.entry-pane').innerHTML=codeEditor(p,s);
  updateCodeView(s);
  persistWork(s);
}
function loadSolution(p,s) {
  s.answer=p.solutions[s.language];
  $('#answer').value=s.answer;
  updateCodeView(s);
  persistWork(s);
  $('#answer').focus({preventScroll:true});
}
function codeChanged(s) {
  const last=s.runs.at(-1);
  return !last || last.language!==s.language || last.text!==s.answer;
}
function codeOutput(s) {
  const head='<div class="inline-heading"><h3>실행 결과</h3><small>모의 실행</small></div>';
  if(codeChanged(s)) return head+'<p class="blank-output">코드를 실행하면 예시별 테스트 결과가 표시됩니다.</p>';
  const result=s.runs.at(-1);
  return head+`<ul class="test-list">${result.matches.map((ok,i)=>`<li>테스트 ${i+1}<b class="${ok?'positive':'negative'}">${icon(ok?'CircleCheck':'CircleX',16)}${ok?'통과':'실패'}</b></li>`).join('')}</ul>`;
}
// The HTML prototype never executes submitted code. Show the demo outcomes for
// an edited solution, treating a literal return as the same value for every case.
function runCodePreview(p,s,quiet=false) {
  const raw=s.answer.trim();
  const ret=raw.match(/\breturn[ \t]+([^;\n}]+)/);
  const expr=ret?.[1].trim();
  const literal=raw.match(/\breturn\b/g)?.length===1 && expr?.match(/^(?:["'](.*)["']|(-?\d+))$/);
  const ready=!!expr && !['None','null','undefined'].includes(expr);
  const matches=p.examples.map(([,out])=>ready&&(!literal||(literal[1]??literal[2])===out));
  const result={text:s.answer,language:s.language,matches};
  s.runs.push(result);
  if(!quiet) {
    persistWork(s);
    $('#code-output').innerHTML=codeOutput(s);
    $('#code-output').scrollIntoView({block:'nearest'});
  }
  return result;
}
function gradeCode(p,s) {
  const result=codeChanged(s)?runCodePreview(p,s,true):s.runs.at(-1);
  const count=result.matches.filter(Boolean).length;
  const passed=count===result.matches.length;
  const score=Math.round(100*count/result.matches.length);
  const feedback=passed?'모의 테스트를 모두 통과했습니다.':'함수의 반환값과 문제에 주어진 입출력 예를 다시 확인하세요.';
  const parts=[{item:`테스트 ${count} / ${result.matches.length}개 통과`,max:100,points:score}];
  return {passed,score,feedback,parts,language:languages[s.language].name};
}
