'use strict';

function icon(name, size = 18, cls = '') {
  return `<svg aria-hidden="true" class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`;
}

function mark(size = 34) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 40 40">
    <rect width="40" height="40" rx="10.5" fill="#0875f5"/>
    <path d="M9.6 12.1 18 20l-8.4 7.9M21.7 28H31" fill="none" stroke="white" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M28.1 6.7q.8 5 5.5 5.6-4.7.9-5.5 5.6-.7-4.7-5.6-5.6 4.9-.6 5.6-5.6" fill="white"/>
  </svg>`;
}

function coin(size = 18) {
  return `<svg class="coin" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10.9" fill="#ee9a13"/>
    <circle cx="12" cy="11.3" r="10.4" fill="#ffca36"/>
    <circle cx="12" cy="11.4" r="8.15" fill="#ffb620" stroke="#ffe88e" stroke-width="1.15"/>
    <path d="M7.9 7.8h8.2m-4.1.3V16" stroke="#d99100" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M7.9 7.35h8.2M12 7.5v8.1" stroke="#fff9dd" stroke-width="2.35" stroke-linecap="round"/>
  </svg>`;
}

// Small pixel portraits share a palette with the challenge banner.
const portraits = [
  ['#cce7ff','#2f4881','#4771b1','#fff','#f8999e','cat'],
  ['#ffe5b7','#a55d33','#fa9d42','#fff6de','#ff9671','fox'],
  ['#d9f3e6','#1a7665','#5ec995','#cbffb6','#faa4a1','frog'],
  ['#e8deff','#6a559c','#fff','#f3eaff','#ff9aaf','bunny'],
  ['#d7e8ff','#243668','#364a81','#fff','#ffa126','bird'],
  ['#ffe0dc','#b04d62','#ff93aa','#ffcfcb','#f5687d','pig'],
  ['#d8eef6','#326393','#8ac9ed','#fff','#ffac92','cat'],
  ['#e2deff','#5546a3','#8d84ee','#f5f2ff','#ffabc6','cat'],
  ['#ffebbf','#925026','#ffd360','#fffbe4','#f79c2e','bird'],
  ['#e0f1cb','#526c3a','#aec962','#eef6cc','#ffa887','frog'],
  ['#ffe2eb','#804363','#fff','#ffeff8','#ff9bb8','bunny'],
  ['#c7eff8','#254664','#445267','#fff2cd','#ffaa83','fox']
];

function face(id = 0, size = 32) {
  const [bg, edge, fur, light, blush, animal] = portraits[id % portraits.length];
  const ears = {
    cat: 'M4 11V5H7V6H8V7H10V8H14V7H16V6H17V5H20V11Z',
    fox: 'M3 12V4H6V5H7V6H8V7H10V8H14V7H16V6H17V5H18V4H21V12Z',
    frog: 'M4 12V7H5V6H6V5H10V6H11V8H13V6H14V5H18V6H19V7H20V12Z',
    pig: 'M3 11V6H4V5H9V7H15V5H20V6H21V11Z',
    bunny:'M5 12V4H6V3H9V4H10V8H14V4H15V3H18V4H19V12Z',
    bird: 'M6 10V7H8V6H10V5H14V6H16V7H18V10Z'
  };
  const earInset = {
    cat:'M5 11V6H6V7H7V8H9V9H15V8H17V7H18V6H19V11Z',
    fox:'M4 11V6H6V7H7V8H9V9H15V8H17V7H18V6H20V11Z',
    frog:'M5 12V7H6V6H10V7H11V9H13V7H14V6H18V7H19V12Z',
    pig:'M4 10V6H8V8H16V6H20V10Z',
    bunny:'M6 11V4H9V9H15V4H18V11Z',
    bird:'M7 11V8H9V7H11V6H13V7H15V8H17V11Z'
  };
  const white = animal === 'bird' ? 'M6 18V11H7V10H11V11H13V10H17V11H18V18Z' :
    animal === 'fox' ? 'M4 13H6V14H8V15H10V16H14V15H16V14H18V13H20V17H18V19H6V17H4Z' :
    animal === 'cat' ? 'M5 18V15H8V14H10V12H11V11H13V12H14V14H16V15H19V18Z' :
    'M6 19V17H8V16H16V17H18V19Z';
  const eyes = animal === 'frog' ? 'M7 8h2v3H7zM15 8h2v3h-2z' : 'M7 12h2v3H7zM15 12h2v3h-2z';
  const nose = animal === 'bird' ? '<path fill="#ffa320" d="M10 14h4v2h-4zM11 16h2v1h-2z"/>' :
    animal === 'pig' ? '<path d="M9 15h6v3H9z" fill="#e75c80"/><path d="M10 16h1v1h-1zM13 16h1v1h-1z"/>' :
    animal === 'frog' ? '<path d="M8 13h1v1h6v-1h1v2H8z"/>' : '<path d="M11 15h2v1h-2zm-1 1h1v1h-1zm3 0h1v1h-1z"/>';
  return `<svg class="face" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" style="background:${bg}" shape-rendering="crispEdges">
    <path fill="${edge}" d="${ears[animal]} M4 10H20V11H21V17H20V19H18V20H16V24H8V20H6V19H4V17H3V11H4Z"/>
    <path fill="${fur}" d="${earInset[animal]} M5 10H7V9H17V10H19V12H20V17H18V19H6V17H4V12H5Z M9 20H15V24H9Z"/>
    <path fill="${light}" d="${white} M10 21H14V24H10Z"/>
    ${animal === 'bunny' ? '<path fill="#ffafbf" d="M7 5h1v4H7zM16 5h1v4h-1z"/>' : ''}
    <path fill="${blush}" d="${animal==='frog'?'M5 12h3v1H5zM16 12h3v1h-3z':'M5 15h2v1H5zM17 15h2v1h-2z'}"/>
    <g fill="#172647"><path d="${eyes}"/>${nose}</g>
  </svg>`;
}

function badge(size = 44, rank = 2) {
  const [dark, base, light, gleam] = [
    ['#9e501a','#cc8542','#f2aa62','#ffebaa'],
    ['#667c95','#93a9be','#b9d0e5','#ecf8ff'],
    ['#c87100','#ffa70c','#ffc53d','#ffe7a2'],
    ['#0753c2','#2183fc','#49b6ff','#b6f5ff'],
    ['#5930c2','#8257e7','#ac88ff','#e3dbff']
  ][rank];
  return `<svg aria-hidden="true" class="badge" width="${size}" height="${size}" viewBox="0 0 48 48">
    <path fill="${dark}" d="M24 3 42 10V25Q41 37 24 45Q7 37 6 25V10Z"/>
    <path fill="${light}" d="M24 2 42 9V23Q41 35 24 43Q7 35 6 23V9Z"/>
    <path fill="${gleam}" d="M24 2 6 9V23L10 22V12L24 6Z"/>
    <path fill="${base}" d="M24 7 38 12V23Q37 32 24 38Q11 32 10 23V12Z"/>
    <path fill="${dark}" opacity=".38" d="M24 7 38 12V23Q37 32 24 38Z"/>
    <path fill="white" d="M24 12.8 27 19l6.8 1-5 4.8 1.3 6.9L24 28.3l-6.1 3.4 1.3-6.9-5-4.8 6.8-1Z"/>
    <path fill="${light}" d="m40 30 2 4 4 1-4 1-2 4-1-4-4-1 4-1zM6 1l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>
  </svg>`;
}

function place(n) {
  if (n > 3) return `<span class="place">${n}</span>`;
  const [rim, fill, front] = [['#eda02a','#ffc64f','#a25b04'],['#9aaac2','#cfdaea','#516784'],['#ca8359','#e7a47a','#8c4422']][n-1];
  return `<span class="place podium"><svg aria-label="${n}위" width="24" height="26" viewBox="0 0 24 26">
    <path fill="${rim}" d="M3 2H9L15 11H9ZM21 2H15L9 11H15Z"/>
    <circle cx="12" cy="15" r="9.5" fill="${rim}"/><circle cx="12" cy="14.5" r="8.5" fill="${fill}" stroke="#fff" stroke-opacity=".35"/>
    <text x="12" y="18.6" font-size="12" font-weight="850" text-anchor="middle" fill="${front}">${n}</text></svg></span>`;
}


// The recommendation illustration is drawn on a 240 × 82 pixel grid.
function scene(index = 0, coding = false) {
  const colors = [
    ['#133a89','#1763da','#408cfb','#7ab9ff','#a7d6ff','#d3ebff','#eef8ff'],
    ['#173b70','#127692','#19a1b0','#58cecd','#9debdf','#c6f4e9','#ecfffa'],
    ['#332979','#6148cd','#8670f8','#b2a1ff','#c7bdff','#e1dfff','#f5f3ff']
  ][index];
  const [ink, shade, blue, sky, ice, pale, snow] = colors;
  if(coding) index=0;
  const cloud = (x,y,k=1) => `<path transform="translate(${x} ${y}) scale(${k})" fill="white" opacity=".8" d="M0 8H3V6H7V3H10V1H17V3H19V5H22V6H25V8H28V10H0Z"/>`;
  const gleam = (x,y,c,k=1) => `<path transform="translate(${x} ${y}) scale(${k})" fill="${c}" d="M3 0H5V3H8V5H5V8H3V5H0V3H3Z"/>`;
  const gold = (x,y,k=1) => `<g transform="translate(${x} ${y}) scale(${k})">
    <path fill="#d87b08" d="M3 0H9V1H11V3H12V10H11V12H9V13H3V12H1V10H0V3H1V1H3Z"/>
    <path fill="#ffc029" d="M3 1H8V2H10V4H11V9H10V11H8V12H3V11H2V9H1V4H2V2H3Z"/>
    <path fill="#fff3a4" d="M3 1H8V2H3V4H2V8H1V3H2V2H3ZM4 4H7V9H4Z"/>
    <path fill="#ed8700" d="M7 4H8V10H4V9H7Z"/></g>`;
  const plant = `<g transform="translate(184 45)">
    <path fill="${shade}" d="M6 13V10H3V8H1V3H6V5H8V8H10V4H12V2H14V0H19V6H17V8H15V10H12V14Z"/>
    <path fill="${sky}" d="M3 4H5V6H7V9H5V7H3ZM11 8V5H13V3H15V1H18V4H16V6H14V8Z"/>
    <path fill="${ink}" d="M3 12H17V16H16V22H14V23H6V22H5V16H3Z"/>
    <path fill="${ice}" d="M5 13H15V15H5ZM6 16H14V21H6Z"/><path fill="white" d="M5 13H12V15H5ZM6 16H11V21H6Z"/></g>`;
  return `<svg aria-hidden="true" class="scene" viewBox="0 0 240 82" shape-rendering="crispEdges" preserveAspectRatio="xMidYMid meet">
    ${cloud(8,45,.75)}${cloud(55,16,.75)}${cloud(173,8,.83)}${cloud(209,25,1.23)}
    <path fill="${pale}" d="M0 75H13V70H22V57H36V65H46V52H58V64H61V55H68V47H81V57H96V45H116V58H145V35H160V51H183V38H192V33H198V42H206V49H219V37H228V28H240V82H0Z"/>
    <path fill="${ice}" opacity=".75" d="M0 80H23V74H44V67H52V63H62V55H68V62H83V67H92V58H108V70H169V56H192V63H205V54H210V49H216V56H225V48H240V82H0Z"/>
    <path fill="${sky}" opacity=".58" d="M0 82V79H42V75H68V68H83V72H193V68H205V64H219V60H231V55H240V82Z"/>
    <path fill="white" opacity=".74" d="M27 61H29V64H27ZM32 61H34V64H32ZM49 55H51V60H49ZM63 58H65V60H63ZM222 40H224V43H222ZM232 34H235V39H232ZM198 47H200V49H198ZM187 41H189V45H187ZM210 58H213V61H210Z"/>
    ${gleam(33,29,'#fff',1.1)}${gleam(85,38,blue,.8)}${gleam(119,10,'#fff',1.25)}${gleam(171,20,'#ffb513',1.1)}${gleam(209,10,sky,.7)}${gleam(67,50,'white',1)}
    ${gold(62,31,.85)}${gold(185,24,1.1)}${gold(211,42,.7)}
    <path fill="${ink}" d="M69 67H207V73H202V82H74V73H69Z"/>
    <path fill="${ice}" d="M71 68H205V71H71Z"/><path fill="#fff" d="M72 68H179V69H72Z"/>
    <path fill="${blue}" d="M76 73H200V82H76Z"/><path fill="${shade}" d="M76 73H200V76H76ZM86 76H89V82H86ZM181 76H184V82H181Z"/>
    <path fill="${sky}" d="M77 76H81V82H77ZM191 76H199V82H191Z"/>
    ${plant}
    <g transform="translate(121 7)">
      <path fill="${ink}" d="M19 8H21V14H19ZM16 2H18V0H23V2H25V7H23V9H18V7H16Z"/>
      <path fill="#ffb725" d="M18 2H23V7H18Z"/><path fill="#fff3ac" d="M18 2H21V4H18Z"/>
      <path fill="${ink}" d="M6 12H11V10H33V12H37V15H40V18H42V24H45V27H47V37H45V40H40V43H35V46H38V50H41V55H40V60H36V62H8V60H4V51H6V46H9V44H5V42H2V39H0V37H-2V28H0V20H2V16H4V14H6Z"/>
      <path fill="${ice}" d="M8 14H12V12H32V14H36V16H38V19H40V37H37V41H33V43H8V41H5V39H3V19H5V16H8Z"/>
      <path fill="#fff" d="M8 14H12V12H28V14H33V16H36V20H37V34H34V38H30V41H7V39H4V19H5V16H8Z"/>
      <path fill="${ink}" d="M4 22H7V19H29V21H32V23H34V35H32V38H29V39H6V37H3V35H1V24H4Z"/>
      <path fill="#142b5c" d="M6 23H9V21H28V23H31V25H32V34H30V36H6V34H4V25H6Z"/>
      <path fill="${shade}" opacity=".7" d="M7 23H9V21H19L17 23H15V25H13V27H11V29H9V31H7V33H5V25H7Z"/>
      ${index === 1 ? '<path fill="#9bfff5" d="M7 27H9V25H13V27H15V30H13V28H9V30H7ZM21 27H23V25H27V27H29V30H27V28H23V30H21Z"/>' :
        '<path fill="#77eeff" d="M8 25H12V31H8ZM22 25H26V31H22Z"/><path fill="white" d="M8 25H10V27H8ZM22 25H24V27H22Z"/>'}
      <path fill="#75efff" d="M14 31H16V33H19V31H21V34H19V35H16V34H14Z"/>
      <path fill="#ff8d9f" d="M5 32H10V34H5ZM24 32H29V34H24Z"/>
      <path fill="${shade}" d="M39 25H44V28H45V36H43V38H38V28H39Z"/>
      <path fill="${blue}" d="M39 25H43V27H44V34H42V36H38V28H39Z"/><path fill="${ice}" d="M39 26H42V29H39Z"/>
      <path fill="${shade}" d="M12 45H32V53H12Z"/><path fill="white" d="M10 47H15V49H28V47H33V60H8V50H10Z"/>
      <path fill="${ice}" d="M26 52H33V60H26Z"/><path fill="${blue}" d="M15 51H24V55H15Z"/>
      <path fill="${ink}" d="M29 49H36V51H38V59H35V61H22V59H20V54H23V52H29Z"/>
      <path fill="${ice}" d="M31 51H35V53H36V57H34V59H23V55H25V54H31Z"/>
      <path fill="white" d="M31 51H35V55H31V57H23V55H25V54H31Z"/>
    </g>
    <path fill="${ink}" d="M84 43H122V46H124V51H126V57H128V62H146V66H143V68H92V65H90V59H88V53H86V47H84Z"/>
    <path fill="${blue}" d="M86 45H121V48H122V53H124V59H126V64H94V62H92V57H90V51H88V47H86Z"/>
    <path fill="${sky}" d="M86 45H121V47H89V50H88V47H86Z"/>
    <path fill="${shade}" d="M92 58H95V60H119V58H122V54H124V59H126V64H94V62H92Z"/>
    <path fill="white" d="M102 50H105V52H107V54H109V56H107V58H105V60H102V57H104V56H105V54H104V53H102ZM110 58H117V60H110Z"/>
    <path fill="${ice}" d="M95 65H144V66H95Z"/>
    <path fill="${ink}" d="M74 56H84V58H87V64H84V67H74Z"/>
    <path fill="#fff" d="M75 57H83V65H75ZM84 60H86V62H84Z"/>
    <path fill="${ice}" d="M81 57H83V65H81ZM75 64H81V65H75Z"/>
    <path fill="#fff" d="M77 54V51H76V48H78V51H79V54Z"/>
    <g transform="translate(87 10)">
      <path fill="${shade}" d="M2 0H23V2H25V14H23V16H20V20H18V18H16V16H2V14H0V2H2Z"/>
      <path fill="${blue}" d="M2 0H23V2H25V12H23V14H19V17H17V15H15V14H2V12H0V2H2Z"/>
      <path fill="white" d="${index===1?'M9 3H16V4H18V8H16V10H13V11H11V8H15V5H10V7H8V4H9ZM11 12H13V13H11Z':index===2?'M6 7H9V9H11V7H13V5H15V3H19V5H17V7H15V9H13V11H11V13H9V11H7V9H6Z':'M6 4H8V6H6V8H8V10H6V9H4V8H3V6H4V5H6ZM13 3H15V5H14V7H13V9H12V11H10V9H11V7H12V5H13ZM17 4H19V5H21V6H22V8H21V9H19V10H17V8H19V6H17Z'}"/>
    </g>
  </svg>`;
}
