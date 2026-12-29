// node docs/examples/applicants.mjs > applicants.csv
// 가상 지원자 전용. 난수 시드를 고정해 컷별 인원을 재현한다.
let seed=2027;
function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/2**32;
}
const pick=items=>items[Math.floor(random()*items.length)];
const scores=Array.from({length:4165},(_,i)=>{
  const n=(random()+random()+random())/3;
  return i<986?73+Math.floor(n**2*27):Math.floor(Math.sqrt(n)*73);
});
console.log('\uFEFF이름,이메일,지원 직무,서류 평가 점수');
while(scores.length){
  const name=pick('김이박최정강조윤장임한오서신권')+pick('민서지현준도수연예승유하태시재성')+pick('우아연현영윤빈호진수원민준혁은');
  const position=pick(['백엔드','프론트엔드','iOS','Android','데이터 엔지니어']);
  const email='rookie'+scores.length+'@example.invalid';
  const [score]=scores.splice(Math.floor(random()*scores.length),1);
  console.log([name,email,position,score].join(','));
}
