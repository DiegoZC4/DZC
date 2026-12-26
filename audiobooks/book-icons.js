'use strict';
// A small high-contrast bookplate rather than a miniature title. No external
// requests: switching books offline must not depend on a favicon service.
const bookIcon=(()=>{
  const plates={
    'prime-intellect':['12242b','f48251','M5 5h22v22H5ZM16 5l11 11-11 11L5 16Zm-5 6h10v10H11Z'],
    'lawful':['271331','ffd38c','M16 2.5 24.3 28 2.6 12.2H29.4L7.7 28Z'],
    'antimemetics':['ec875e','15151a','M7 28V5l15 1v22H7Zm15-22 4 2v20h-4M10 7v19m3-19v19m3-19v19m3-19v19'],
    'ficciones':['193b37','f8e1a6','M16 28H4V4h24v24h-6V10H10v12h6v-6'],
    'cave':['132c3a','f5be69','M4 28V16a12 12 0 0 1 24 0v12M10 28V16a6 6 0 0 1 12 0v12M16 18v3'],
    'galapagos':['073e47','b3efd0','M5 20a11 11 0 0 1 22 0ZM3 20h26M9 20l-2 5m16-5 2 5M10 11l6 8 6-8M16 18V9M27 18q4-6 0-6'],
    'metropolitan-man':['152a42','eac87c','M3 26h26M6 26V15h5V9h5V3m0 6h5v6h5v11M14 26V15m4 11V15'],
    'luminosity':['232137','ffe6ba','M22 5A12 12 0 1 0 27 20 12 12 0 0 1 22 5ZM23 8v6m-3-3h6'],
    'radiance':['a13b26','ffedad','M22 16a6 6 0 1 1-12 0 6 6 0 0 1 12 0M16 3v3m0 20v3M3 16h3m20 0h3M7 7l2 2m14 14 2 2M7 25l2-2M23 9l2-2'],
    'slaughterhouse-five':['efe1bd','56212b','M4 16Q16 1 28 16 16 31 4 16Zm16 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
    'three-worlds-collide':['122543','9ce1ff','M21 10a5 5 0 1 1-10 0 5 5 0 1 1 10 0M14 22a5 5 0 1 1-10 0 5 5 0 1 1 10 0m14 0a5 5 0 1 1-10 0 5 5 0 1 1 10 0'],
    'unsong':['112948','fae19b','M5 18h22M8 18a8 8 0 1 1 16 0M16 10v8M4 23h24M9 27h14M16 3v3'],
    'snap':['192333','fbe0a9','M8 28l-3-8q-1-3 2-4l4 3 5-13q2-3 4 0l-3 11 3-2q3-1 3 2 4-1 3 4l-5 7M5 9l3 2M11 3v4M24 6l3-3m-2 8h4'],
    'whale':['11375a','a7e7f4','M16 26C16 10 6 19 3 7q10-1 13 7 3-8 13-7c-3 12-13 3-13 19M5 26h22'],
    'farm':['a32b27','ffedc3','M5 12L4 5l8 4q4-2 8 0l8-4-1 7q5 15-11 15T5 12ZM9 21a7 4 0 1 0 14 0 7 4 0 1 0-14 0M11 14h.2m9.6 0h.2M14 21h.2m3.6 0h.2'],
    'ring':['204431','efc66d','M27 16a11 11 0 1 1-22 0 11 11 0 1 1 22 0M24 16a8 8 0 1 1-16 0 8 8 0 1 1 16 0M23 3v6m-3-3h6'],
    'focus':['153f43','b9ebd3','M3 11V4h8m10 0h8v7M3 21v7h8m18-7v7h-8M21 16a5 5 0 1 1-10 0 5 5 0 1 1 10 0']
  };
  const subjects=[[/^Harry Potter|^Significant Digits/,'snap'],[/^Animal Farm/,'farm'],
    [/^Moby Dick|^The Old Man and the Sea/,'whale'],[/^The Hobbit/,'ring'],[/^Focusing/,'focus']];
  let counter=0;
  return (slug,book)=>{
    const icon=document.querySelector('#book-icon'),turn=++counter;
    const mark=plates[slug]||plates[subjects.find(([pattern])=>pattern.test(book.title))?.[1]];
    if(!mark&&book.cover?.startsWith('data:image/webp;base64,')){
      const img=new Image();
      img.onload=()=>{
        if(counter!==turn)return;
        const c=document.createElement('canvas'),size=Math.min(img.width,img.height);
        c.width=c.height=64;
        c.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,64,64);
        icon.href=c.toDataURL();
      };
      img.src=book.cover;
    }
    const [paper,ink,d]=mark||['1a342a','e5e2b1','M16 9Q9 4 4 7V24Q10 21 16 26 22 21 28 24V7Q23 4 16 9V26'];
    icon.href='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#'+paper+'"/><path fill="none" stroke="#'+ink+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.45" d="'+d+'"/></svg>');
  };
})();
