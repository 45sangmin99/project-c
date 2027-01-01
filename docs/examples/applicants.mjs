// node docs/examples/applicants.mjs > applicants.csv
const positions = ['백엔드', '프론트엔드', 'Android', '데이터 엔지니어', 'iOS'];
const surnames = '김이박최정강조윤장임한오서신권황안송전고문손유홍';
const names = '서현 지우 민준 도윤 지민 지호 유진 서진 현우 지윤 준영 정민 지원 예림 수현 다은 승현'.split(' ');
console.log('이름,이메일,지원 직무,서류 평가 점수');
for(let i=0;i<4165;i++){
 const index=i*7919%4165;
 const name=surnames[index%surnames.length]+names[index%names.length];
 const score=index<986?73+index%26:35+index%38;
 console.log([name,'rookie'+(i+1)+'@example.invalid',positions[i%positions.length],score].join(','));
}
