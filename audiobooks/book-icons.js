'use strict';
// Draw at tab resolution: one unit = one pixel in a 16px tab. Keep everything
// inline in the offline shell; the reader can open before cover images arrive.
const bookIcon=(()=>{
  const tile=(paper,...art)=>'<rect width="16" height="16" rx="3.5" fill="#'+paper+'"/>'+art.join('');
  const fill=(color,d)=>'<path fill="#'+color+'" fill-rule="evenodd" d="'+d+'"/>';
  const stroke=(color,w,d)=>'<path fill="none" stroke="#'+color+'" stroke-width="'+w+
    '" stroke-linecap="round" stroke-linejoin="round" d="'+d+'"/>';
  const dot=(color,x,y,r)=>'<circle fill="#'+color+'" cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
  const ivory='fff4d6',gold='ffca52',ink='161526',red='fa394b';
  const star=(color,x,y,r)=>'<path transform="translate('+x+' '+y+') scale('+r+')" fill="#'+color+
    '" d="M0 -1Q.1 -.1 1 0Q.1 .1 0 1Q-.1 .1 -1 0Q-.1 -.1 0 -1"/>';
  // Alicorn's two red quills: the diagonal shaft and two large
  // notches survive downsampling. Invert the ground, not the feather.
  const quill=(paper,lit,shade,shaft)=>tile(paper,
    fill(lit,'M3 12C2 10 4 7 5 6L5 8 7 4Q10 1 14 1Q15 5 12 8L8 10H10Q7 13 4 13Z'),
    fill(shade,'M3 12Q11 6 14 1Q15 5 12 8L8 10H10Q7 13 4 13Z'),
    stroke(shaft,1.2,'M2 14Q8 10 12 4'));
  const maze=(paper,wall,door)=>tile(paper,fill(wall,'M8 14H2V2H14V14H12V4H4V12H8ZM6 10V6H10V14H8V8H6Z'),
    fill(door,'M6 8H8V12H6Z'));
  const shelf={
    luminosity:quill('370626','ff8270','fd173d','fff2d7')+star('ffe583',4,3.5,2.4),
    radiance:quill('ffcec3','fb1838','a9032f','66132e')+star('fff',4,3.5,2.4),
    lawful:tile('27172a',dot('8c5036',8,8,6),dot('27172a',8,8,4.8),
      stroke('ffc66e',1.55,'M8 1.5L12 13.5 1.6 6H14.4L4 13.5Z'),dot('ffeac2',8,8,1.1)),
    antimemetics:tile('ff935d',fill('df3b63','M0 4V3.5A3.5 3.5 0 0 1 3.5 0H12.5A3.5 3.5 0 0 1 16 3.5V4Z'),
      fill('ffcf7d','M0 8L16 5V11H0Z'),fill('171426','M0 12L4 10V3L11 4 13 5V11L16 10V12.5Q16 16 12 16H4Q0 16 0 12'),
      fill('56273a','M11 4L13 5V13L11 14Z')),
    ficciones:maze('086078','70dcf4','ffb245'),
    unsong:tile('ffd4a6',fill('25252a','M3 1.5L6 2 9 6 10 5Q9 2 11 1.5L14 4Q14 6 10 7L14 14H11L7 9 6 10Q5 12 7 14H3Q1 10 6 8L2 3Z')),
    'metropolitan-man':tile('081b38',fill('fc3e38','M1 6L4 2H12L15 6 8 14Z'),
      fill('ffd161','M3 6L5 4H11L13 6H10L8 9 6 6H5L8 12 11 7H13L8 13Z')),
    'slaughterhouse-five':tile('e50841',stroke('ffe03a',1.8,'M3 10L13 14M13 10L3 14'),
      fill('ffe03a','M6 11V9C0 6 4 1 8 1S16 6 10 9V11Z'),
      dot(ink,6,6,1.35),dot(ink,10,6,1.35),fill(ink,'M8 7L7 9H9Z')),
    'three-worlds-collide':tile('231629',dot('ffcc67',8,4.7,3.7),dot('f55c37',5,10.7,3.7),dot('a7e8ff',11,10.7,3.7),star('fff',8,8.5,3.5)),
    cave:tile('0e2b3b',fill('47838d','M1 12V8A7 7 0 0 1 15 8V12Z'),
      fill('ffad58','M3 12V8A5 5 0 0 1 13 8V12Z'),dot('fff5bf',8,9,3),
      fill('ffdc90','M6 13H10L12 15H4Z')),
    galapagos:tile('b1ebd6',stroke('b9372c',2.6,'M11 4Q7 1 6 5C6 7 11 7 10 10M5 10H12M3 13H13'),
      fill('b9372c','M7 2Q12 1 13 5H7Z'),dot(ink,10,3.5,.85)),
    'prime-intellect':tile('132d37',stroke('fc7e46',1.65,'M2 2H14V14H2ZM8 2L14 8 8 14 2 8Z'),dot(ivory,8,8,2.1)),
    pokemon:tile('162032',dot('fff',8,8,7),fill('fa333d','M1 8A7 7 0 0 1 15 8Z'),
      fill('162032','M1 7H15V9H1Z'),dot('162032',8,8,3.4),dot('fff',8,8,1.7)),
    'death-note':tile('17141f',fill('ed3446','M8 6C2 2 0 10 5 14L8 13 11 14C16 9 13 2 8 6Z'),
      fill('c4d579','M8 5Q9 1 13 1Q12 5 8 5'),stroke('fff1e2',1,'M8 6L6 2M4 8V9')),
    'sherlock-holmes':tile('244647',dot('e6b65c',6.6,6.6,5.5),dot('294e56',6.6,6.6,3.6),
      stroke('f8dc95',2.7,'M10 10L14 14'),stroke('fff',1.3,'M4.5 6L6 4.5')),
    watchmen:tile('191722',dot('ffdc14',8,8,7),
      stroke('171521',1.4,'M5.5 5V7M10.5 5V7M4 9Q8 14 12 9'),
      fill('d81d2c','M10 6L12 1 15 3 10 9Z')),
    geb:tile('282139',fill('ffd565','M.8 13L7 1H10L5 11H14L12.7 13Z'),
      fill('fe7562','M7 1H10L15 11H12L8.5 4Z'),fill('fff0c5','M2 15L1 13H13L14 11H5L6 9H14L15.5 11 13.5 15Z'))
  };

  // Editions that share a cover motif use different silhouettes or colourways.
  const snap=paper=>tile(paper,fill('ffcf93','M4 14L2 10Q2 8 4 9L6 10 8 4Q9 2 10 4L9 8Q11 6 12 9Q15 8 14 11L12 14Z'),
    stroke(gold,1.3,'M2 4L4 5M5 1.5L6 3M12 5L14 3'));
  const moon=(paper,lit)=>tile(paper,fill(lit,'M11 2A6.5 6.5 0 1 0 14 11A6 6 0 0 1 11 2'),star('fff',12,5.4,2.6));
  const eye=(paper,white,iris)=>tile(paper,fill(white,'M1 8Q8-2 15 8Q8 18 1 8'),dot(iris,8,8,3.8),dot(ink,8,8,1.8),dot('fff',9.4,6.6,.8));
  const stars=(paper,sun)=>tile(paper,star(sun,6.5,8.5,6.5),star(ivory,12,4,3),dot('fff',12.5,12,1.2));
  const ring=paper=>tile(paper,stroke('ffbd36',2.5,'M11 3A5.6 5.6 0 1 0 13 6'),star('fff6c6',12,4,3.8));
  const bell=(paper,metal)=>tile(paper,fill(metal,'M2 12Q4 10 4 7Q4 3 7 3V1H9V3Q12 3 12 7Q12 10 14 12Z'),dot(metal,8,13,1.5));
  const flame=paper=>tile(paper,fill('ff6432','M8 15C1 15 1 9 4 5L5 9Q9 6 7 1Q11 2 12 8L14 6Q16 14 8 15Z'),
    fill('ffe469','M8 15Q4 14 9 8Q13 14 8 15'));
  const lightning=(paper,flash='ffdc59')=>tile(paper,fill(flash,'M8 1H14L9 6H14L3 15 6 9H2Z'));
  const skull=paper=>tile(paper,fill(ivory,'M5 14V11C-1 10 1 1 8 1S17 10 11 11V14Z'),
    dot(ink,5.5,7,1.8),dot(ink,10.5,7,1.8),fill(ink,'M8 8L7 11H9ZM7 12H9V14H7Z'));
  const crown=(paper,gem)=>tile(paper,fill('ffcf58','M3 11L1 4 5.5 7 8 1 10.5 7 15 4 13 11ZM3 12H13V14H3Z'),dot(gem,8,8,1.5));
  const apple=paper=>tile(paper,fill('ec1842','M8 6C1 2 0 10 5 14L8 13 11 14C16 9 14 2 8 6Z'),
    fill('92c76e','M8 5Q9 1 13 1Q12 5 8 5'),stroke('fff1e2',1.2,'M8 6L6 2M4 8V9'));
  const target=(paper,sight='bfe7ce')=>tile(paper,stroke(sight,1.7,'M2 5V2H5M11 2H14V5M14 11V14H11M5 14H2V11'),dot('ffcf50',8,8,3));
  const tower=paper=>tile(paper,fill(ivory,'M2 14V11H3V6L2 5V2H4V4H6V2H8V5L7 6V11H9V6L8 5V2H10V4H12V2H14V5L13 6V11H14V14Z'));
  const starfish=paper=>tile(paper,fill('ff946f','M8 1L10 6 15 5 11 9 13 15 8 11 3 15 5 9 1 5 6 6Z'),dot('ffdd95',8,8,1.7));
  const whale=paper=>tile(paper,fill('bdeeff','M1 3Q6 2 8 7Q10 2 15 3C14 10 9 6 9 12H7C7 6 2 10 1 3'),
    stroke('45bbdd',1.5,'M2 13.5Q5 12 8 13.5T14 13.5'));
  const mouse=paper=>tile(paper,dot('f9b2aa',4,5,3),dot('f9b2aa',12,5,3),
    fill(ivory,'M8 14Q1 9 4 6Q8 2 12 6Q15 9 8 14'),dot(ink,6,8,1),dot(ink,10,8,1),dot(red,8,13,1.5));
  const empire=(paper,metal,d)=>tile(paper,stroke(metal,1.8,d),dot(metal,5.5,5.5,2.5));
  const sword=(paper,metal='fff4dc')=>tile(paper,fill(metal,'M4 10L11 2 15 1 14 5 6 12ZM1 14L4 11 5 12 3 15Z'),
    stroke('e8af59',2.2,'M2 8L8 14'));
  const subjects=[
    [/^Henry IV, Part 1$/,crown('123c65','f9574c')],
    [/^Henry IV, Part 2$/,crown('912448','fff')],
    [/^Henry VI, Part 1$/,crown('441570','eb343a')],
    [/^Henry VI, Part 2$/,crown('006057','e3ffec')],
    [/^Henry VI, Part 3$/,crown('87210f','a5d2ff')],
    [/^Crime and Punishment \(Recorded Books/,tile('6d1631',stroke('e59055',2,'M2.5 13.5L12 3'),
      fill('f8e8d5','M6 3Q9 4 12 1L15 5Q12 8 13 11Z'))],
    [/^Methods of Rationality/,snap('192333')],
    [/^Significant Digits/,snap('712842')],
    [/^1984$/,eye('ce1423','fff0c6','e52c2c')],
    [/^Blindsight/,eye('16202b','c5f5fa','27bade')],
    [/^Mote in God/,eye('34324d','fcb451','e64227')],
    [/^Twilight$/,apple('141420')],
    [/^New Moon/,moon('30223c','ffaf62')],
    [/^Eclipse/,tile('1d1629',fill('fb3350','M1 6Q7 7 10 1L12 6 7 9Q4 11 6 15L2 14 4 10 1 9ZM8 11L15 7 14 11 9 13Z'))],
    [/^Breaking Dawn/,tile('431027',fill(ivory,'M5 12Q8 9 6 7L3 3 7 5 8 1 9 5 13 3 10 7Q8 9 11 12ZM4 13H12V15H4Z'),dot(red,3,11,1.7))],
    [/^Animal Farm/,tile('aa1723',fill(ivory,'M2 6L1 2 6 4H10L15 2 14 6Q17 14 8 14Q-1 14 2 6'),dot(ink,5,7,1),dot(ink,11,7,1),
      stroke('ef8480',4,'M6 11H10'),dot(ink,6.5,11,.8),dot(ink,9.5,11,.8))],
    [/^Moby Dick/,whale('0f3a67')],
    [/^Old Man and the Sea/,tile('146076',fill('ffdf86','M1 13L5 8Q4 5 9 3L8 6Q9 5 11 6L15 4 12 8Q10 11 6 10L6 14 4 12Z'),dot(ink,9.5,7.5,1))],
    [/^Hobbit/,tile('214231',fill('e99b31','M1 11L6 3 8 6 10 2 15 11Z'),stroke('ffeba6',1.6,'M4 12Q7 11 11 12T14 12'))],
    [/^Fellowship of the Ring/,ring('163b32')],
    [/^Two Towers/,tower('372746')],
    [/^Return of the King/,crown('102f56','3567c9')],
    [/^Focusing/,target('174242')],
    [/^Fahrenheit 451/,flame('3d101b')],
    [/^For Whom the Bell/,bell('651f25','ffd06f')],
    [/^Of Mice and Men/,mouse('5d4333')],
    [/^Flowers for Algernon/,mouse('583757')],
    [/^Myth of Sisyphus/,tile('ffce69',fill('422840','M1 14L15 5V14Z'),dot('9e3521',6.5,5.7,4.4))],
    [/^Mistborn: The Final/,empire('28374c','cfedfa','M8 2V14M12 5L4 13')],
    [/^Mistborn: The Well/,empire('083d4b','82e6e8','M8 2V14M4 12L13 7M12 2V13')],
    [/^Mistborn: The Hero/,empire('5a3032','ffcd82','M8 2V14M3 11H14M10 4Q15 7 12 14')],
    [/^Starfish$/,starfish('042f42')],
    [/^Maelstrom/,tile('10304d',stroke('88e6f4',2,'M14 8A6 6 0 1 0 8 14Q14 14 11 8Q8 3 6 7Q4 10 8 10'))],
    [/^Three-Body/,tile('251830',dot('ff6a43',4.5,6,3.5),dot('ffbb37',11.5,4.6,3.3),dot('eb3542',10,11.5,3.4))],
    [/^Permutation City/,tile('1a2f48',fill('6cebc8','M2 2H6V6H2ZM7 2H14V6H7ZM2 7H6V14H2ZM7 7H10V10H7ZM11 11H14V14H11Z'))],
    [/^Rationality:/,tile('0d2332',stroke('adf1fa',1.6,'M8 1L14 13H2Z'),dot('ffcc60',8,9,2))],
    [/^2001:/,tile('151523',dot('62606a',8,8,6.5),dot('270b13',8,8,5),dot('ed1916',8,8,3.8),dot('ffba38',8,8,1.6))],
    [/^Infinite Jest/,tile('498ad1',stroke('dafe4b',3.2,'M3 11H13'),dot('fff',7,7,3.6),dot('fff',11,8,2.6),dot('fff',4,9,2.4))],
    [/^Call of Cthulhu/,tile('162437',fill('58cdac','M3 9Q0 1 8 1T13 9Q16 10 14 14L12 10V15L9 9 8 15 6 10 4 15 4 10 1 14Z'),
      stroke(ink,1.5,'M4 6L6 7M12 6L10 7'))],
    [/^Why We Sleep/,moon('0e3063','99deff')],
    [/^Collected Fictions/,maze('42264a','ffdf94','db604b')],
    [/^Cuentos completos/,maze('551c23','ffbe86','f15636')],
    [/^O Alquimista/i,stars('82342c','ffdc68')],
    [/^Perhaps the Stars/,stars('28204b','ffcc89')],
    [/^Seven Surrenders/,tile('124958',fill('ffe4b0','M2 2H14L7 14H3L9 5H2Z'))],
    [/^Too Like the Lightning/,lightning('242750')],
    [/^Will to Battle/,sword('831c2b')],
    [/^Hamlet/,skull('233a42')],
    [/^Eragon/,eye('103775','5fd1ff','1476bc')],
    [/^It$/,tile('211728',stroke(ivory,1,'M8 8Q9 12 7 14'),dot(red,8,6,5),stroke('ffbba2',1.3,'M5 5L6 4'))],
    [/^Le Petit Prince/,tile('79c0ec',dot('dc9175',6,15,6),star('fff7c0',10,5,4.7),dot(ivory,3,4,.9))],
    [/^Little Prince/,tile('0c2a53',dot('7dbaa1',6,15,6),star(gold,10,5,4.7),dot(ivory,3,4,.9))],
    [/^Lolita/,tile('ffd7cc',fill('c51137','M8 5Q6 2 4 4Q0 2 1 8L4 12 7 8H9L12 12 15 8Q16 2 12 4Q10 2 8 5'),
      fill('621023','M4 6Q1 4 2 7L4 10 6 7Q7 4 4 6M12 6Q9 4 10 7L12 10 14 7Q15 4 12 6'))],
    [/^Great Gatsby/,eye('152457','ffdc79','00a087')],
    [/^Lord of Light/,tile('5c1c28',star(gold,8,8,8),dot(ivory,8,8,4.2))],
    [/^East of Eden/,apple('143e33')],
    [/^Trial$/,tile('992e29',fill(ivory,'M2 2H5V7L10 2H14L8 8 14 14H10L5 9V14H2Z'))],
    [/^Catcher in the Rye/,tile('ffdda9',fill('ba2024','M2 10V9A6 6 0 0 1 14 9V14H11V11H1V10Z'),dot('db3423',8,3,1.7))],
    [/^Morning Glory/,tile('12596a',fill(ivory,'M2 2L7 5H9L14 2 13 7 11 12H5L3 7Z'),dot(ink,5.5,7,1),dot(ink,10.5,7,1),stroke('fca69e',4,'M6 12H10'))],
    [/^Ulysses/,tile('0a5095',fill('fbf2d5','M3 2H6V9A2 2 0 0 0 10 9V2H13V9A5 5 0 0 1 3 9Z'))]
  ];
  // Reusable silhouettes for sets. A second volume keeps the family shape
  // without needing to fit a volume number or a subtitle on a 16px tile.
  const palette=['273362','72243d','175959','583670','852819','253c29','0b547f','623a22','312643','1d313e','073444','993359','4f2379','344b97','00675a','8c4523'];
  const shapes={
    book:'M1 3Q4 2 7 4V14Q5 12 1 12ZM9 4Q12 2 15 3V12Q11 12 9 14Z',
    key:'M9 9V12H12V14H15V11L11 7A5 5 0 1 0 8 11ZM4 6A2 2 0 1 1 8 6A2 2 0 1 1 4 6',
    castle:'M2 14V2H5V5H7V2H9V5H11V2H14V14H10V11A2 2 0 0 0 6 11V14Z',
    rook:'M2 2H5V4H7V2H9V4H11V2H14V6L11 8V11L14 12V14H2V12L5 11V8L2 6Z',
    heart:'M8 14L2 8C-2 3 5 0 8 5C11 0 18 3 14 8Z',
    church:'M7 1H9V5H13V7H9V15H7V7H3V5H7Z',
    cup:'M2 2H14Q14 8 9 9V12L12 13V14H4V13L7 12V9Q2 8 2 2',
    hallows:'M1 14L8 1 15 14ZM4 12H12L8 5ZM7 5H9V13H7Z',
    quill:'M1 14L4 11Q2 5 15 1Q13 9 8 9L11 10Q8 12 6 12L3 15Z',
    sun:'M8 0L10 4 14 2 12 6 16 8 12 10 14 14 10 12 8 16 6 12 2 14 4 10 0 8 4 6 2 2 6 4Z',
    wolf:'M1 2L6 5H10L15 2 13 10 8 15 3 10ZM4 7L7 8 7 10ZM12 7L9 8 9 10Z',
    bat:'M0 4Q5 2 7 7L7 4 8 5 9 4 9 7Q11 2 16 4Q13 5 14 10Q10 9 8 14Q6 9 2 10Q3 5 0 4',
    snake:'M8 1Q15 0 14 5H11L9 4H6Q4 4 6 6L11 7C17 9 13 18 2 13L3 10Q10 13 10 10L5 9Q-2 6 4 2Z',
    leaf:'M2 14Q1 2 15 2Q14 14 5 13L12 6Z',
    bird:'M1 3L7 7 11 3 15 4 12 6Q12 11 7 11L2 14 4 10Q1 7 1 3',
    kite:'M8 1L15 8 8 15 1 8ZM8 5L5 8 8 11Z',
    lens:'M1 14L5 10A6 6 0 1 1 7 12L3 16ZM7 7A3 3 0 1 0 13 7A3 3 0 1 0 7 7',
    city:'M2 14V7H5V2H9V10H11V5H14V14ZM6 5H8V7H6Z',
    vault:'M1 6V5L8 1 15 5V6ZM2 7H5V12H2ZM7 7H9V12H7ZM11 7H14V12H11ZM1 13H15V15H1Z',
    graph:'M1 10L6 5 9 8 12 5 10 3H15V9L13.5 7 9 12 6 9 1 14Z',
    time:'M3 1H13V4L10 8 13 12V15H3V12L6 8 3 4ZM5 4L8 7 11 4ZM5 13H11L8 10Z',
    chain:'M1 6H3V10H1ZM4 3H7V13H4ZM7 7H9V9H7ZM9 3H12V13H9ZM13 6H15V10H13Z',
    flask:'M5 1H11V3H10V7L15 14H1L6 7V3H5ZM8 7L6 10H10Z',
    hill:'M0 14L6 3 9 8 12 4 16 14ZM4 9L6 8 8 9 6 5Z',
    wave:'M1 10Q5 1 14 4Q8 5 10 9Q11 11 15 8Q13 15 1 13Z',
    boat:'M2 10L8 1V10ZM9 4L14 10H9ZM1 11H15L12 14H4Z',
    mail:'M1 4L8 10 15 4V13H1ZM3 3H13L8 7Z',
    mask:'M1 2Q6 4 14 2V8Q8 19 2 9ZM3 6L7 7Q4 10 3 6M12 6L9 7Q11 10 12 6M5 10L11 9Q8 14 5 10',
    note:'M6 3L14 1V11A3 3 0 1 1 12 8V5L8 6V12A3 3 0 1 1 6 9Z',

  };
  const themes=[
    [/^(?:Permanent Husband|Another Man.s Wife|Faint Heart|Gentle Spirit|Netochka)/,'heart'],
    [/^(?:Gambler|Polzunkov)/,'kite'],
    [/^(?:Novel in Nine Letters|Poor Folk|Letters & Recollections|Winter Notes)/,'mail'],
    [/^(?:Pushkin Speech|Woolf on Dostoyevsky)/,'quill'],
    [/^(?:Uncle.s Dream|White Nights|Dream of a Ridiculous Man)/,moon],
    [/^(?:Unpleasant Predicament|Double$|Insulted and Humiliated)/,'mask'],
    [/^(?:Landlady|Honest Thief|Notes From the Underground|Mr Prohartchin)/,'key'],
    [/^(?:House of the Dead|Bobok)/,skull],
    [/^(?:Adolescent|Little Orphan|Peasant Marey|Christmas Tree|Heavenly Christmas Tree)/,'leaf'],
    [/^(?:Little Hero|Brothers Karamazov)/,'church'],
    [/^Idiot$/,()=>tile('623059',dot('d8a746',8,6,5),fill(ivory,shapes.church))],
    [/^Demons$/,'bat'],
    [/^Village of Stepanchikovo/,'city'],
    [/^Crocodile$/,'snake'],
    [/^(?:Henry |King |Richard |Macbeth|Antony |Julius Caesar|Cymbeline|Half-Blood Prince)/,crown],
    [/^(?:Othello|Titus |Coriolanus|Troilus |Master Assassins|Cyrano|Crime and Punishment|Agent 355|Highwayman)/,sword],
    [/^(?:Romeo|Love.s Labour|Midsummer|Lover.s Complaint|Fault in Our Stars|Anna Karenina|Jane Eyre|Emma|Persuasion|Mansfield Park|La amiga estupenda)/,'heart'],
    [/^(?:Sonnets|Bartleby|My Own Words|Portrait of the Artist|Fyodor Dostoyevsky|You Ought to Know)/,'quill'],
    [/^(?:Tempest|River of Shadows|Ruling Sea|Island|Dubliners|Things$)/,'wave'],
    [/^(?:Magic Mountain|M.s all.|What Doesn.t Kill|Ones Who Walk)/,'hill'],
    [/^(?:Order of the Sinking Star|Stories of Your Life|Fire Upon|Last Question|Seveneves|Ender|Sandman)/,stars],
    [/^(?:Dracula|Carmilla|Fanged)/,'bat'],
    [/^(?:Bowling|Roller Ball|Most Dangerous|Seventh Victim|Witness|Superforecasting|Deep Work|Minuteman)/,target],
    [/^(?:Red Wolf|Wolf of|El Llamado|Moral Animal|Prisoner of Azkaban)/i,'wolf'],
    [/^(?:Manias|Deficit|Dollars|Debt|Freakonomics|Capital|Physics of Wall|\$100M|Abundance of Katherines)/,'graph'],
    [/^(?:Machiavellians|Common Good|Adults in|Trial by|Brethren|Gulag|Romance of American|Devil.s Arithmetic|Handmaid|Bronze Age)/,'vault'],
    [/^(?:Holy Bible|Divine Comedy|Under the Feet)/,'church'],
    [/^(?:Aging|Slow Productivity|Outlive|Braid|12 Rules|Thinking|Burnout|Sapiens|Swann.s Way|Within a Budding Grove|Guermantes Way|Sodom and Gomorrah|Captive and|Time Regained)/,'time'],
    [/^(?:Starting Strength|Gym Launch)/,'chain'],
    [/^(?:Real Anthony|Dissolving|How Not|Sugar |Surely You|Selfish|Extended Mind|Human Smoke|Sexual|Spirit Catches|Brave New World|Why Zebras)/,'flask'],
    [/^(?:Hunter-Gatherer|What Kind|Welcome to|Palm Sunday|Peter Pan|Looking for Alaska|Monkey|My Life|Veldt)/,'leaf'],
    [/^(?:Dear Reader|Pride and Prejudice|Sense and Sensibility|Paper Towns)/,'mail'],
    [/^(?:Erogamer|Neuromancer|Snow Crash|Echopraxia|(?:METR Report: The )?Hugging|Machine Stops|Atlas Shrugged)/,lightning],
    [/^(?:Sidewinders|Dragon Rider|Worm|Glow-worm|Chamber of Secrets)/i,'snake'],
    [/^(?:Cat.s Cradle|Chaos|City of the|Maps of|Surface Detail|Designing Your Life|Council of Mirrors|Philosopher.s Stone)/,'kite'],
    [/^(?:Kafka|Black Swan|Mockingjay|Hunger Games|Catching Fire|Night of the Swarm|Order of the Phoenix)/,'bird'],
    [/^(?:Conversaci|Fountainhead|Invisible Cities)/,'city'],
    [/^(?:Murder|Unusual|Fairy-Tale|Once Upon a Crime|El Esp.a|Elephant in the Brain)/,'lens'],
    [/^Tale of Despereaux/,mouse],
    [/^(?:If Anyone Builds|Arguing with Zombies|On Having No Head)/,skull],
    [/^(?:Rime of the Ancient|Merchant of Venice)/,'boat'],
    [/^(?:Doll.s House|Tales from the Hood)/,'castle'],
    [/^(?:Problem Child|Inside Story|Magic and Other)/,'key'],
    [/^(?:Science of Enlightenment|Waking Up|Thus Spoke|End of the World)/,'sun'],
    [/^American Prometheus/,flame],
    [/^(?:Wise Man.s Fear|Name of the Wind)/,'note'],
    [/^Theory of Games/,'rook'],
    [/^(?:Palm-Wine|Goblet of Fire)/,'cup'],
    [/^Deathly Hallows/,'hallows'],
    [/^(?:Bhagavad Gita|Qur.an|Torah)/,'book'],
    [/^(?:Wuthering|Everafter War)/,'castle'],
    [/^Don Quijote/,paper=>tile(paper,stroke(ivory,1.8,'M3 3L13 13M13 3L3 13'),dot(gold,8,8,2.2),fill(gold,'M8 9L11 15H5Z'))],
    [/^Don.t Be A Feminist/,'quill'],
    [/^Comedy of Errors/,paper=>tile(paper,fill('fff',shapes.mask),dot(red,8,9,1.2))],
    [/^Trying Leviathan/,whale]
  ];

  function artwork(slug,{title,author}){
    if(Object.hasOwn(shelf,slug))return shelf[slug];
    const name=title.replace(/^(?:The |A |An |Harry Potter and the )/,'');
    const mark=subjects.find(([test])=>test.test(name))?.[1];
    if(mark){
      // Give the full-cast production a small, contrasting sound-wave tag.
      return title.includes('(GraphicAudio)')?mark+fill('f14268','M7 16L16 7V16Z')+
        stroke('fff',1,'M11 14V13M13 14V11M15 14V12'):mark;
    }
    let seed=0;
    for(const ch of slug)seed=Math.imul(seed^ch.charCodeAt(0),16777619)>>>0;
    const bg=palette[(seed>>>16)%palette.length],fg=[ivory,gold,'8af2e7','ffb0aa','bde79b','a6d8ff'][seed%6];
    const theme=themes.find(([test])=>test.test(name))?.[1]||(author==='William Shakespeare'?'mask':'');
    if(typeof theme==='function')return theme(bg,fg);
    if(theme)return tile(bg,fill(fg,shapes[theme]));
    // New titles need no cover fetch. Never interpolate raw catalogue text into SVG.
    const initial=name.normalize('NFD').toUpperCase().match(/[A-Z0-9]/)?.[0];
    if(!initial)return tile(bg,fill(fg,shapes.book));
    return tile(bg,fill(fg,'M2 2H3V14H2Z'),
      '<text x="9.5" y="12.5" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="bold" fill="#'+fg+'">'+initial+'</text>');
  }
  return (slug,book)=>{
    const icon=document.querySelector('#book-icon');
    icon.type='image/svg+xml';
    icon.setAttribute('sizes','any');
    icon.href='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 16 16">'+artwork(slug,book)+'</svg>');
  };
})();
