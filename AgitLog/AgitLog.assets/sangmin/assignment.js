// 통계학 팀 과제 시연. 발화 순서와 인용 시각은 회의 요약에서도 공유한다.
window.assignment = (() => {
  const rows = [
    ['Chris','내일 통계학 발표는 5분이야. 통학 시간 설문 결과를 한 장으로 보여주자.','00:02:10'],
    ['Lily','Alex는 응답 파일 정리 중이니까 우리끼리 발표 순서부터 잡자.','00:03:12'],
    ['Ben','질문은 하나로 가자. 우리 과 학생들은 학교까지 보통 몇 분 걸릴까?','00:05:23'],
    ['Ryan','일단 평균 통학 시간을 제목에 넣으면 어때?','00:07:30'],
    ['Chris','잠깐, 응답에 왕복이랑 편도가 섞여 있지 않아?','00:08:40'],
    ['Lily','설문에 집에서 학교까지 편도 기준이라고 적었어.','00:10:03'],
    ['Ben','응답 32개 중에 두 시간 넘는 것도 있네.','00:12:12'],
    ['Ryan','잘못 입력한 건가?','00:13:41'],
    ['Lily','직접 물어봤어. 버스랑 전철을 두 번 갈아탄대. 실제 통학 시간이 맞아.','00:14:20'],
    ['Ben','그럼 긴 통학 시간도 빼지 말고 그래프에 다 보여주자.','00:17:32'],
    ['Chris','응답을 짧은 순으로 정렬하면 중간이 어디야?','00:19:30'],
    ['Ryan','16번째랑 17번째가 둘 다 35분이야. 평균은 48분이고.','00:21:08'],
    ['Lily','두 시간 넘게 걸리는 몇 명 때문에 평균이 올라가네. 보통 얼마나 걸리냐는 질문엔 중앙값이 더 잘 맞겠어.','00:24:00'],
    ['Chris','좋아. 제목은 ‘통학 시간 중앙값 35분’으로 바꾸자. 평균 48분은 설명할 때 비교하고.','00:26:14'],
    ['Ben','구간별 인원수는 막대그래프로 그리면 되겠다.','00:28:10'],
    ['Ryan','원본 응답이랑 숫자가 맞는지는 내가 검토할게.','00:29:10'],
    ['Chris','Alex한테 오늘 저녁 8시까지 3쪽 그래프에 중앙값 35분을 표시해 달라고 해 줘.','00:31:09'],
    ['Lily','내가 채팅에 남겼어. 그래프가 올라오면 발표 자료에 합칠게.','00:32:20'],
    ['Ben','그럼 9시에 다 같이 리허설하자.','00:33:58']
  ];
  const timeline = [
    {range:'00–08분',text:'편도 통학 시간을 주제로 5분 발표를 준비해요.'},
    {range:'08–19분',text:'두 시간 넘는 응답도 실제 기록이라 32건 모두 포함했어요.'},
    {range:'19–28분',text:'대표값을 평균 48분에서 중앙값 35분으로 바꿨어요.'},
    {range:'28–34분',text:'Alex가 그래프를 공유하면 Ryan이 검토하고 Lily가 취합해요.'}
  ];
  const task='오늘 저녁 8시까지 3쪽 그래프에 중앙값 35분을 표시해 팀 채팅에 올려 주세요.';
  const reason='두 시간 넘게 통학하는 몇 명 때문에 평균이 48분까지 올라갔어요. 학생 32명의 통학 시간을 순서대로 놓으면 가운데 두 명은 모두 35분이라, 보통의 통학 시간을 설명할 때 중앙값을 쓰기로 했어요.';
  const chat=[
    [34,8,'내일 통계학 발표 준비 시작할게. 오늘 밤 9시에 리허설 가능해?'],
    [33,0,'응! 나 설문 파일 정리하는 동안 먼저 회의해 줘. 끝나면 확인할게.'],
    [30,5,'발표는 5분이야. 설문 결과는 3쪽에 한 장으로 넣자.'],
    [23,10,'편도 기준으로 받은 32명 응답 전부 쓰는 거지?'],
    [19,5,'응. 두 시간 넘게 걸리는 친구한테도 확인했어.'],
    [13,2,'평균 48분, 중앙값 35분이야. 차이가 꽤 나네.'],
    [8,8,'대표값은 중앙값으로 결정했어. 이유는 회의록에 남겨 둘게.'],
    [5,2,'그래프 올라오면 원본하고 대조해 볼게.'],
    [3,5,'@Alex 3쪽 그래프에 중앙값 35분 표시해서 오늘 저녁 8시까지 여기 올려 줄래?'],
    [1,8,'@Alex 가능하면 알려 줘. 9시에 다 같이 발표 연습하자!']
  ];
  // Local fixture for the presentation. The preview and answers use the same observations.
  const minutes=[8,10,12,15,15,18,20,20,22,25,25,28,30,30,32,35,35,38,40,42,45,50,55,60,65,70,75,80,105,131,140,160];
  const mean=minutes.reduce((sum,n)=>sum+n,0)/minutes.length;
  const median=(minutes[15]+minutes[16])/2;
  const longTrips=minutes.filter(n=>n>120);
  const fileName='설문_응답_03.csv';
  function preview(){
    const modal=document.createElement('dialog');
    modal.className='survey-preview';
    modal.innerHTML=`<form method="dialog"><strong>${fileName}</strong><button>닫기</button></form>
      <p>편도 통학 시간 · 분 단위 · 시연용 표본 ${minutes.length}명</p>
      <ol>${minutes.map((n,i)=>`<li class="${i===15||i===16?'middle':n>120?'long':''}"><small>${i+1}</small>${n}</li>`).join('')}</ol>
      <p><b>16·17번째 응답</b>　중앙값 ${median}분　·　평균 ${mean}분</p>
      <p><em>2시간 초과</em>　${longTrips.join('분, ')}분</p>`;
    const link=document.createElement('a');
    link.download=fileName;
    link.href='data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeff순번,편도 통학 시간(분)\r\n'+minutes.map((n,i)=>[i+1,n].join(',')).join('\r\n'));
    link.textContent='CSV 저장';
    modal.append(link);
    modal.onclose=()=>modal.remove();
    document.body.append(modal);
    modal.showModal();
  }
  function answer(q,live=[]){
    const sources=(...times)=>times.map(t=>rows.find(r=>r[2]==='00:'+t)).map(([n,t,s])=>[s,n,t]);
    const update=live.find(row=>row[2].includes('그래프 아래에 응답자 32명'));
    if(/추가요청|방금|새로바뀐/.test(q)&&update)
      return {personal:true,answer:'Ryan이 그래프 아래에 응답자 수 32명을 적어 달라고 했어요. 마감은 그대로 저녁 8시예요.',sources:[update,...sources('31:09')]};
    if(/두시간|2시간|120분|장거리|원본|설문파일|응답파일/.test(q)){
      const evidence=[['file',fileName,'설문 응답 32건 보기'],...sources('14:20','17:32')];
      if(/빼면|제외하면/.test(q)){
        const rest=minutes.filter(n=>n<=120);
        return {personal:true,answer:`2시간 초과 응답을 빼면 ${rest.length}명의 평균은 ${(rest.reduce((s,n)=>s+n,0)/rest.length).toFixed(1)}분입니다. 회의에서는 실제 통학 시간이라 모두 포함하기로 했어요.`,sources:evidence};
      }
      return {personal:true,answer:`설문 응답 ${minutes.length}건 중 2시간을 넘긴 사람은 ${longTrips.length}명이에요. 각각 ${longTrips.join('분, ')}분입니다. 원본 기준 평균은 ${mean}분, 중앙값은 ${median}분이에요.`,sources:evidence};
    }
    if(/왜|이유|근거|차이/.test(q)&&/평균|중앙값|대표값|바꿔|바뀌|바꾼|변경/.test(q))
      return {personal:true,answer:reason,sources:sources('24:00','21:08','26:14')};
    if(/내가|내얘기|나한테|내할일|내몫|언급|요청|몇시까지|알렉스|alex/i.test(q)){
      if(update)return {personal:true,answer:task+' 그래프 아래에 응답자 수 32명도 적어 주세요.',sources:[update,...sources('31:09')]};
      return {personal:true,answer:'Chris가 그래프 수정을 부탁했어요. '+task+' Ryan이 수치를 검토하고 Lily가 발표 자료에 합칠 거예요.',sources:sources('31:09','32:20','29:10')};
    }
    if(/요약|정리|놓친|결정|무슨얘기/.test(q))
      return {personal:true,timeline:true,answer:['통학 시간의 대표값은 중앙값 35분으로 정했어요.',...timeline.map(r=>r.range+'  '+r.text),'오늘 저녁 8시까지 그래프 공유, 밤 9시 리허설이에요.'].join('\n'),sources:sources('26:14','31:09','33:58')};
    if(/리허설|발표연습/.test(q))return {personal:true,answer:'오늘 밤 9시에 다 같이 발표 연습을 해요.',sources:sources('33:58')};
  }
  return {rows,timeline,task,reason,chat,answer,preview};
})();
