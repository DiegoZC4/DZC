'use strict';
window.ddlcMap=function({mapPanel:panel,head,el,update,currentNode,closeMap}){
  function storyFigure(g,width,interactive=false) {
  const W=Math.floor(width),C=W/2,
        shapes=[],rows=new Map(g.rows.map(r=>[r.i,r])),key=g.id;
  let track=null;
  function lane(row,i){
    if(interactive)track=row?{key:row.i+'.'+i,link:row.arms[i][1]}:null;
  }
  function route(link){
    if(interactive)track=link?{key:link,link}:null;
  }
  function add(tag,attrs,content='',link=''){
    if(interactive&&track&&!attrs['data-group']){
      attrs['data-lane']=track.key;
      link=link||track.link;
    }
    shapes.push([tag,attrs,content,link]);
  }
  const fmt=n=>+n.toFixed(2);
  function line(x,y,u,v,style='main'){
    if(Math.abs(y-v)+Math.abs(x-u)<.01)return;
    const m=fmt((y+v)/2);
    const d='M'+fmt(x)+' '+fmt(y)+(Math.abs(x-u)<.01?'V'+fmt(v):'C'+fmt(x)+' '+m+' '+fmt(u)+' '+m+' '+fmt(u)+' '+fmt(v));
    add('path',{d,class:style});
  }
  function dot(x,y,style='point',radius=2.4,link='',id=0){
    const extra=id?{'data-group':id}:{};
    add('circle',{cx:fmt(x),cy:fmt(y),r:radius,class:style,...extra},'',link);
  }
  function forkMark(x,y,r){
    if(r.kind==='choice'){
      add('path',{class:'pick',d:'M'+fmt(x)+' '+fmt(y-4.3)+'l4.3 4.3-4.3 4.3-4.3-4.3Z','data-group':r.i},'',r.arms[0][1]);
    }else dot(x,y,r.arms.length===1?'solo':'cond',r.arms.length===1?3.2:2.9,r.arms[0][1],r.i);
  }
  function text(x,y,s,link='',style='name'){
    add('text',{x:fmt(x),y:fmt(y+4),class:style},s,link);
  }
  function spread(n,x,w) {
    return Array.from({length:n},(_,j)=>x+w*((j+.5)/n-.5));
  }
  function loop(top,bottom,x=C,edge=W-10,reverse=false) {
    const a=reverse?-1:1,b=reverse?1:-1,end=top+5;
    const r=Math.min(13,(bottom-top)/4);
    const path='M'+x+' '+bottom+'H'+(edge-a*r)+'q'+a*r+' 0 '+a*r+' '+-r+'V'+(end+r)+'q0 '+-r+' '+b*r+' '+-r+'H'+(x+a*8);
    add('path',{d:path,class:'cycle'});
    add('path',{class:'direction',d:'M'+(x+a*13)+' '+(end-3.5)+'l'+b*5+' 3.5 '+a*5+' 3.5'});
  }
  const captions={
    1:['Sayori','Natsuki','Yuri'],2:['Sayori','Natsuki','Yuri','Monika'],
    10:['Natsuki','Yuri','Call Sayori'],11:['Sayori','Natsuki','Yuri'],
    31:['Walk with her','Stay with Sayori'],32:['Natsuki','Yuri'],33:['Natsuki','Yuri'],
    34:['Natsuki','Yuri'],60:['Monika','Sayori'],61:['N','Y','S'],62:['N','Y','M'],
    63:['Natsuki','Yuri'],64:['Offered Sayori','Didn’t offer'],
    65:['Natsuki','Yuri'],66:['Baking','Decorating'],67:['Love','Friendship'],68:['Natsuki','Yuri'],
    73:['Natsuki','Yuri'],78:['Natsuki','Yuri'],79:['Natsuki','Yuri'],81:['Natsuki first','Yuri first'],
    82:['2 wins','1 win'],83:['First Yuri scene','Second Yuri scene'],93:['2+ Natsuki wins','Fewer wins'],
    106:['Natsuki','Yuri','Monika'],108:['Monika × 10'],109:['Yes','No'],
    110:['Developer','Normal play'],113:['Yes'],114:['Steam','Mac'],116:['Steam','Mac'],117:['Steam','Mac'],
    118:['Standard','All ten scenes'],119:['Monika’s letter','Developer’s letter']};
  function tree(r){
    const list=r.arms.map((a,i)=>g.rows.filter(z=>z.parent?.[0]===r.i&&z.parent[1]===i).map(tree));
    const weights=list.map(b=>Math.max(1,...b.map(t=>t.units)));
    const named=!!captions[r.i];
    const depth=Math.max(...list.map(branchHeight));
    const top=named?33:12;
    return {r,list,weights,units:sum(weights),h:depth?(top+depth+13):(named?44:r.arms.length>1?28:16),named,top};
  }
  function sum(a){return a.reduce((n,v)=>n+v,0)}
  function branchHeight(branch){return sum(branch.map(t=>t.h))+Math.max(0,branch.length-1)*7}
  function chain(branch,x,y,width) {
    let bottom=y;
    for(const child of branch) {
      if(bottom!==y){line(x,bottom,x,bottom+7);bottom+=7}
      draw(child,x,bottom,width);bottom+=child.h;
    }
    return bottom;
  }
  function draw(t,x,y,w){
    const previous=track;
    const {r,h,units,list,weights,named,top}=t;
    const cap=captions[r.i],color=r.kind==='choice'?'choice':'test',end=y+h;
    w=named?Math.min(w,126*units):Math.min(w,Math.max(36*units,w*.72));
    let left=x-w/2;
    for(let i=0;i<list.length;i++){
      lane(r,i);
      const box=w*weights[i]/units,z=left+box/2,link=r.arms[i][1],kids=list[i];
      left+=box;
      const from=named?y+13:y+top,mid=named?y+22:y+h/2;
      const to=named?y+31:y+top;
      if(named){
        line(x,y,z,from,color);
        text(z,mid,cap[i],link);
      }else if(!kids.length) {
        line(x,y,z,mid,color);line(z,mid,x,end,color);
        if(r.arms.length>1)dot(z,mid,color==='choice'?'pick':'cond',Math.max(1.15,Math.min(2.4,box*.25)),link);
      }else{
        line(x,y,z,from,color);
      }
      if(kids.length){
        line(z,to,z,y+top,color);
        const last=chain(kids,z,y+top,box*.95);
        line(z,last,z,end-12,color);line(z,end-12,x,end,color);
      }else if(named){
        line(z,to,z,end-13,color);line(z,end-13,x,end,color);
      }
    }
    lane(null);
    if(!named&&r.arms.length===1&&!list[0].length)forkMark(x,y+h/2,r);
    else {
      forkMark(x,y,r);
      if(r.arms.length>1)dot(x,end,'join',2.3);
    }
    track=previous;
  }
  const base=g.rows.filter(r=>!r.parent).map(tree);
  let y=0;
  function move(h=10,style='main'){line(C,y,C,y+h,style);y+=h}
  function piece(id,span=W-20){
    const t=tree(rows.get(id));
    draw(t,C,y,span);y+=t.h;
  }
  function stage(label,link,style='name'){
    move(12);text(C,y+10,label,link,style);y+=20;move(12);
  }
  function exchange(){
    if(rows.has(2)){piece(2);move(12)}
    const readers=key.match(/^reading-2[123]$/)?['n','y','m']:['s','n','y','m'];
    const names={n:'Natsuki',s:'Sayori',y:'Yuri',m:'Monika'};
    const lanes=readers.map(c=>base.filter(v=>v.r.reader===c));
    const weight=lanes.map(b=>Math.max(1,...b.map(v=>v.units)));
    const laneMin=Math.min(65,(W-12)/readers.length*.73);
    const extra=(W-12-readers.length*laneMin)/sum(weight);
    const bottom=y+Math.max(...lanes.map(branchHeight))+68;
    let x=6;
    for(let j=0;j<readers.length;j++){
      const c=readers[j],w=laneMin+extra*weight[j],a=x+w/2;
      route('read-'+key.slice(8)+'-'+c);
      line(C,y,a,y+15,'bus');
      text(a,y+25,names[c],'read-'+key.slice(8)+'-'+c,'reader');
      const u=y+38;
      line(a,y+34,a,u,'bus');
      const end=chain(lanes[j],a,u,w*.96);
      line(a,end,a,bottom-16,'bus');
      if(!lanes[j].length)dot(a,(end+bottom-16)/2,'point',3,'ch23_y_good');
      line(a,bottom-16,C,bottom,'bus');x+=w;
    }
    route(null);dot(C,y,'join',3.5);dot(C,bottom,'join',3.5);
    y=bottom;
  }
  function pair(id,labels,exit=false){
    const r=rows.get(id),xs=spread(2,C,Math.min(W-14,380));
    xs.forEach((x,j)=>{
      lane(r,j);
      line(C,y,x,y+14,'test');text(x,y+23,labels[j],r.arms[j][1]);
      if(!exit)line(x,y+32,C,y+47,'test');
      else{line(x,y+32,x,y+43,'test');dot(x,y+44,'terminal',4.4,r.arms[j][1])}
    });
    lane(null);forkMark(C,y,r);y+=47;
    if(!exit)dot(C,y,'join',2.3);
  }
  function repeated(ids,labels){
    const xs=spread(2,C,Math.min(W-32,304));
    xs.forEach((x,j)=>{
      lane(rows.get(ids[0]),j);
      line(C,y,x,y+14,'test');
      text(x,y+23,labels[j],rows.get(ids[0]).arms[j][1]);
      line(x,y+33,x,y+38+13*(ids.length-1),'test');
      ids.forEach((id,i)=>{
        lane(rows.get(id),j);
        dot(x,y+38+i*13,'cond',2.9,rows.get(id).arms[j][1],j?0:id);
      });
      line(x,y+38+13*(ids.length-1),C,y+53+13*(ids.length-1),'test');
    });
    lane(null);y+=53+13*(ids.length-1);
    dot(C,y,'join',2.5);
  }
  function allPieces(){
    base.forEach((v,j)=>{if(j)move(9);piece(v.r.i)});
  }

  if(key==='first-day'){
    dot(C,6,'terminal',4.5,'first-day');y=6;move(13);
    const z=spread(2,C,Math.min(372,W-12));
    route('first-day');line(C,y,z[0],y+16,'main');route('early');line(C,y,z[1],y+16,'dash');route(null);
    text(z[0],y+26,'Meet Sayori','first-day');text(z[1],y+26,'Early ending','early');
    route('early');line(z[1],y+36,z[1],y+43,'dash');dot(z[1],y+44,'terminal',4,'early');
    route('first-day');line(z[0],y+36,C,y+51);route(null);dot(C,y,'point',3.4);y+=51;
  }else if(key==='letters'){
    text(C,10,'Credits','letters');y=20;move(11);
    pair(119,captions[119],true);y+=5;
  }else{
    move(11);
    if(/^reading-\d+$/.test(key))exchange();
    else if(key==='third-poem'){
      const a=y;piece(34,W-90);const b=y;
      route('ch3_start_none');line(C,a,W-21,a+16,'dash');line(W-21,a+16,W-21,b-16,'dash');line(W-21,b-16,C,b,'dash');route(null);
    }else if(key==='preparations'){
      // One original menu. Refusals remove the chosen name and reopen it.
      const xs=spread(4,C,W-10),start=y;
      const options=[rows.get(63).arms[0],...rows.get(60).arms,rows.get(63).arms[1]];
      xs.forEach((x,j)=>{
         lane(rows.get(j===0||j===3?63:60),j>1?1:0);
         line(C,start,x,start+14,'choice');
         text(x,start+23,['Natsuki','Monika','Sayori','Yuri'][j],options[j][1]);
         if(j===0||j===3){
            line(x,start+32,x,start+104,'choice');
            line(x,start+104,C,start+124,'choice');
         }else{
            line(x,start+32,x,start+38,'choice');
            draw(tree(rows.get(j===1?61:62)),x,start+38,(W-10)/4);
            line(x,start+82,C,start+96,'choice');
         }
      });
      lane(null);forkMark(C,start,rows.get(60));
      lane(rows.get(63),0);line(C,start+96,xs[0],start+104,'choice');
      lane(rows.get(63),1);line(C,start+96,xs[3],start+104,'choice');lane(null);
      forkMark(C,start+96,rows.get(63));
      dot(C,start+124,'join',2.7);y+=124;move(9);piece(64);
    }else if(key==='morning'){
      piece(68);move(10);
      repeated([69,70,71,72],['Love','Friendship']);
    }else if(key==='forced'){
      const a=y;piece(78,W-56);loop(a,y);move(11);piece(79);
    }else if(key==='confession'){
      repeated([104,105],['2+ Natsuki wins','Fewer wins']);move(11);
      const a=y,xs=spread(3,C,Math.min(375,W-6)),end=y+96;
      xs.forEach((x,i)=>{
        lane(rows.get(106),i);
        line(C,a,x,a+13,'choice');text(x,a+22,captions[106][i],rows.get(106).arms[i][1]);
        if(i<2)line(x,a+31,(xs[0]+xs[1])/2,a+45,'choice');
        else{line(x,a+31,x,end-15,'choice');line(x,end-15,C,end,'choice')}
      });
      lane(null);forkMark(C,a,rows.get(106));
      const x=(xs[0]+xs[1])/2;
      forkMark(x,a+45,rows.get(107));lane(rows.get(107),0);line(x,a+45,x,a+58,'choice');forkMark(x,a+58,rows.get(108));
      lane(rows.get(108),0);text(x,a+72,'Monika × 10',rows.get(108).arms[0][1]);line(x,a+82,C,end,'choice');lane(null);
      y=end;dot(C,y,'join',2.5);move(12);piece(109);
    }else if(key==='weekend'){
      const a=y;piece(110,W-62);loop(a,y);
      move(5);stage('Monday','yuri_kill_3');
    }else if(key==='restart'){
      stage('New Game','restart');
    }else if(key==='interruption'){
      stage('Back to the notebook','interruption');
    }else if(key==='pool'){
      const start=y;move(8);
      const spreadW=W-42;
      const xs=spread(g.topics.length,C,spreadW);
      xs.forEach((x,i)=>{
        const opt=g.topics[i][0]===27;
        route(g.topics[i][2]);
        line(C,y,x,y+30,opt?'dash':'topicline');
        line(x,y+30,C,y+60,opt?'dash':'topicline');
      });
      xs.forEach((x,i)=>{
        const [num,title,dest]=g.topics[i];
        route(dest);
        dot(x,y+30,num===27?'solo':'cond',Math.min(2.6,(xs[1]-xs[0])*.36),dest);
      });
      route(null);dot(C,y,'point',3);y+=60;dot(C,y,'point',3);
      move(7);loop(start,y);
    }else if(key==='returns'){
      const a=y;repeated([116,117],['Steam','Mac']);loop(a,y);
      line(C,a,12,a+14,'dash');line(12,a+14,12,y-14,'dash');line(12,y-14,C,y,'dash');
    }else if(key==='deletion'){
      stage('Remove monika.chr','deletion');
    }else if(key==='new-club'){
      pair(118,captions[118]);
    }else if(base.length)allPieces();
    else stage(g.title,key);
  }
  if(key!=='letters')move(11);
  return {width:W,height:y,shapes};
}

  const groups=[{"id":"first-day","title":"Joining the club","act":"act-1","rows":[],"sub":"Start normally or end before Act I","note":"A missing Monika file can end the game before the club meets. The main line follows a normal start.","ref":[["Early ending","ch0_kill"],["Poem scores","word-list"]]},{"id":"first-poem","title":"Poem 1","act":"act-1","rows":[{"i":1,"arms":[["Sayori","exclusives-sayori-L6"],["Natsuki","exclusives-natsuki-L4"],["Yuri","exclusives-yuri-L4"]],"kind":"test","title":"Highest score"}],"sub":"The winner gets a private scene","ref":[]},{"id":"reading-1","title":"Sharing poem 1","act":"act-1","rows":[{"i":2,"arms":[["Sayori","poemresponses-L27-option1"],["Natsuki","poemresponses-L27-option2"],["Yuri","poemresponses-L27-option3"],["Monika","poemresponses-L27-option4"]],"kind":"choice","title":"First reader"},{"i":3,"arms":[["Negative","poemresponses-L1326"],["Neutral","poemresponses-L1363"],["Positive","poemresponses-L1377"]],"kind":"test","reader":"s","title":"Initial response"},{"i":4,"arms":[["Yuri has read it","poemresponses-L1393"],["Otherwise","poemresponses-L1395"]],"kind":"test","parent":[3,2],"reader":"s","title":"Reading order"},{"i":5,"arms":[["Natsuki has yet to read it","poemresponses-L1397"]],"kind":"test","parent":[3,2],"reader":"s","title":"Reading order"},{"i":6,"arms":[["Negative","poemresponses-L709"],["Neutral","poemresponses-L772"],["Positive","poemresponses-L788"]],"kind":"test","reader":"n","title":"Initial response"},{"i":7,"arms":[["Negative","poemresponses-L1772"],["Neutral","ch1_y_med"],["Positive","poemresponses-L1836"]],"kind":"test","reader":"y","title":"Initial response"},{"i":8,"arms":[["Positive response","poemresponses-L165"],["Neutral or negative response","poemresponses-L180"]],"kind":"test","reader":"y","title":"Later response"},{"i":9,"arms":[["Sayori","poemresponses-L2471"],["Natsuki","poemresponses-L2441"],["Yuri","poemresponses-L2498"]],"kind":"test","reader":"m","title":"Comment on the winner"}],"sub":"First reader, then the others in any order","note":"The first reader gets an extra introduction. The four tracks below cover responses in the remaining exchange, including readers you visit on the same playthrough.","ref":[]},{"id":"argument","title":"Taking sides","act":"act-1","rows":[{"i":10,"arms":[["Natsuki.","ch1-L331-option1"],["Yuri.","ch1-L331-option2"],["Help me, Sayori!!","ch1-L331-option3"]],"kind":"choice","title":"Whom to support"}],"sub":"Three replies to the same argument","ref":[]},{"id":"second-poem","title":"Poem 2","act":"act-1","rows":[{"i":11,"arms":[["Sayori","exclusives-sayori-L242"],["Natsuki","exclusives-natsuki-L283"],["Yuri","exclusives-yuri-L252"]],"kind":"test","title":"Highest score"}],"sub":"New winner → first scene · Repeat → second","note":"A second win by the same girl gives her second scene. A different winner uses her first scene from day one.","ref":[["First Sayori scene","sayori_exclusive_1"],["First Natsuki scene","natsuki_exclusive_1"],["First Yuri scene","yuri_exclusive_1"]]},{"id":"reading-2","title":"Sharing poem 2","act":"act-1","rows":[{"i":12,"arms":[["Negative","poemresponses-L1414"],["Neutral","poemresponses-L1468"],["Positive","poemresponses-L1524"]],"kind":"test","reader":"s","title":"Initial response"},{"i":13,"arms":[["Sayori · poem 1 was negative","poemresponses-L1468"],["Sayori · poem 1 was neutral","poemresponses-L1487"],["Otherwise","poemresponses-L1501"]],"kind":"test","parent":[12,1],"reader":"s","title":"Earlier scores"},{"i":14,"arms":[["Sayori · poem 1 was neutral or negative","poemresponses-L1524"],["Otherwise","poemresponses-L1561"]],"kind":"test","parent":[12,2],"reader":"s","title":"Earlier scores"},{"i":15,"arms":[["Negative","poemresponses-L826"],["Neutral","poemresponses-L884"],["Positive","poemresponses-L934"]],"kind":"test","reader":"n","title":"Initial response"},{"i":16,"arms":[["Natsuki · poem 1 was negative","poemresponses-L826"],["Otherwise","poemresponses-L862"]],"kind":"test","parent":[15,0],"reader":"n","title":"Earlier scores"},{"i":17,"arms":[["Natsuki · poem 1 was negative","poemresponses-L884"],["Natsuki · poem 1 was neutral","poemresponses-L906"],["Otherwise","poemresponses-L923"]],"kind":"test","parent":[15,1],"reader":"n","title":"Earlier scores"},{"i":18,"arms":[["Natsuki · poem 1 was neutral or negative","poemresponses-L934"],["Otherwise","poemresponses-L966"]],"kind":"test","parent":[15,2],"reader":"n","title":"Earlier scores"},{"i":19,"arms":[["Monika has read it","poemresponses-L1008"],["Otherwise","poemresponses-L1014"]],"kind":"test","parent":[18,1],"reader":"n","title":"Reading order"},{"i":20,"arms":[["Sayori and Yuri have read it","poemresponses-L1073"],["Otherwise","poemresponses-L1080"]],"kind":"test","parent":[18,1],"reader":"n","title":"Reading order"},{"i":21,"arms":[["Yuri has already read it and liked or accepted at least one poem","poemresponses-L403"],["Otherwise","poemresponses-L426"]],"kind":"test","reader":"n","title":"Yuri’s reading"},{"i":22,"arms":[["Natsuki · at least 2 wins","poemresponses-L430"],["Fewer than two Natsuki wins","poemresponses-L443"]],"kind":"test","reader":"n","title":"Private scenes"},{"i":23,"arms":[["Negative","poemresponses-L1877"],["Neutral","poemresponses-L1962"],["Positive","poemresponses-L1991"]],"kind":"test","reader":"y","title":"Initial response"},{"i":24,"arms":[["Yuri · poem 1 was negative","poemresponses-L1877"],["Otherwise","poemresponses-L1916"]],"kind":"test","parent":[23,0],"reader":"y","title":"Earlier scores"},{"i":25,"arms":[["Yuri · poem 1 was neutral or negative","poemresponses-L1962"],["Otherwise","poemresponses-L1978"]],"kind":"test","parent":[23,1],"reader":"y","title":"Earlier scores"},{"i":26,"arms":[["Yuri · poem 1 was neutral or negative","poemresponses-L1991"],["Otherwise","poemresponses-L2040"]],"kind":"test","parent":[23,2],"reader":"y","title":"Earlier scores"},{"i":27,"arms":[["Natsuki has already read it and liked or accepted at least one poem","poemresponses-L205"],["Otherwise","poemresponses-L226"]],"kind":"test","reader":"y","title":"Natsuki’s reading"},{"i":28,"arms":[["Yuri · at least 2 wins","poemresponses-L240"]],"kind":"test","reader":"y","title":"Two wins"},{"i":29,"arms":[["Natsuki’s earlier exchange intervened","poemresponses-L2380"],["Otherwise","poemresponses-L2388"]],"kind":"test","reader":"m","title":"Earlier exchange"},{"i":30,"arms":[["Sayori","poemresponses-L2543"],["Natsuki","poemresponses-L2523"],["Yuri","poemresponses-L2567"]],"kind":"test","parent":[29,1],"reader":"m","title":"Comment on the winner"}],"sub":"Earlier reactions and reading order matter","ref":[]},{"id":"reading-aloud","title":"The walk home","act":"act-1","rows":[{"i":31,"arms":[["Walk with Natsuki or Yuri","ch2-L858-option1"],["Walk with Sayori","ch2-L858-option2"]],"kind":"choice","title":"Who walks home with you?"},{"i":32,"arms":[["Natsuki","ch2-L900"],["Yuri","ch2-L908"]],"kind":"test","parent":[31,0],"title":"The other girl"},{"i":33,"arms":[["Natsuki","ch2-L877"],["Yuri","ch2-L879"]],"kind":"test","parent":[31,1],"title":"Sayori’s reply"}],"sub":"The second poem supplies the other name","note":"The walk has two answers. A second poem for Natsuki supplies her name. The other results supply Yuri’s.","ref":[]},{"id":"third-poem","title":"Poem 3","act":"act-1","rows":[{"i":34,"arms":[["Natsuki","ch3-L211"],["Yuri","ch3-L279"]],"kind":"test","title":"Who approaches?"},{"i":35,"arms":[["Third poem for Natsuki and her second scene is still unseen","natsuki_exclusive_2_ch3"],["Otherwise","ch3_start_none"]],"kind":"test","parent":[34,0],"title":"Natsuki’s second scene"},{"i":36,"arms":[["Third poem for Yuri and her second scene is still unseen","yuri_exclusive_2_ch3"],["Otherwise","ch3_start_none"]],"kind":"test","parent":[34,1],"title":"Yuri’s second scene"}],"sub":"Earlier wins determine who approaches","note":"Two wins for Natsuki or Yuri take priority. Otherwise the most recent of those two wins counts. Three Sayori wins go directly to the shared opening.","ref":[["Shared opening","ch3_start_none"]]},{"id":"reading-3","title":"Sharing poem 3","act":"act-1","rows":[{"i":37,"arms":[["Negative","poemresponses-L1650"],["Neutral","ch3_s_med"],["Positive","poemresponses-L1700"]],"kind":"test","reader":"s","title":"Initial response"},{"i":38,"arms":[["Neither earlier poem favoured Sayori","ch3_s_bad"]],"kind":"test","parent":[37,2],"reader":"s","title":"Earlier winners"},{"i":39,"arms":[["Negative","poemresponses-L1108"],["Neutral","poemresponses-L1174"],["Positive","poemresponses-L1200"]],"kind":"test","reader":"n","title":"Initial response"},{"i":40,"arms":[["Natsuki · poem 1 was negative and Natsuki · poem 2 was negative","poemresponses-L1108"],["Natsuki · poem 1 was negative or Natsuki · poem 2 was negative","poemresponses-L1115"],["Otherwise","poemresponses-L1124"]],"kind":"test","parent":[39,0],"reader":"n","title":"Earlier scores"},{"i":41,"arms":[["Natsuki · poem 1 was negative and Natsuki · poem 2 was negative","ch3_n_bad12_shared"],["Natsuki · poem 2 was positive or negative","poemresponses-L1174"],["Otherwise","poemresponses-L1183"]],"kind":"test","parent":[39,1],"reader":"n","title":"Earlier scores"},{"i":42,"arms":[["Natsuki · poem 1 was negative and Natsuki · poem 2 was negative","ch3_n_bad12_shared"],["Natsuki · poem 1 was positive and Natsuki · poem 2 was positive","poemresponses-L1200"],["Natsuki · poem 1 was positive or Natsuki · poem 2 was positive","ch2_n_good_sharedwithch3"],["Otherwise","poemresponses-L1293"]],"kind":"test","parent":[39,2],"reader":"n","title":"Earlier scores"},{"i":43,"arms":[["Regular exchange","poem_n3"],["Three wins for Natsuki","poem_n3b"]],"kind":"test","reader":"n","title":"Which poem?"},{"i":44,"arms":[["Before Yuri’s third reading or after three wins for her","poemresponses-L460"],["Otherwise","poemresponses-L474"]],"kind":"test","parent":[43,0],"reader":"n","title":"Yuri’s turn"},{"i":45,"arms":[["Yuri has read it","poemresponses-L467"]],"kind":"test","parent":[44,0],"reader":"n","title":"Yuri’s response"},{"i":46,"arms":[["Before Yuri’s third exchange","poemresponses-L467"],["Otherwise","poemresponses-L470"]],"kind":"test","parent":[45,0],"reader":"n","title":"Reading order"},{"i":47,"arms":[["Yuri’s third exchange has started","poemresponses-L495"]],"kind":"test","parent":[43,1],"reader":"n","title":"Later dialogue"},{"i":48,"arms":[["Negative","poemresponses-L2053"],["Neutral","poemresponses-L2160"],["Positive","poemresponses-L2198"]],"kind":"test","reader":"y","title":"Initial response"},{"i":49,"arms":[["Yuri · poem 1 was negative and Yuri · poem 2 was negative","poemresponses-L2053"],["Yuri · poem 2 was negative or Yuri · poem 1 was negative","poemresponses-L2060"],["Otherwise","poemresponses-L2115"]],"kind":"test","parent":[48,0],"reader":"y","title":"Earlier scores"},{"i":50,"arms":[["Yuri · poem 1 was negative and Yuri · poem 2 was negative","ch3_y_bad12_shared"],["Yuri · poem 1 was neutral or negative or Yuri · poem 2 was neutral or negative","poemresponses-L2160"],["Otherwise","poemresponses-L2184"]],"kind":"test","parent":[48,1],"reader":"y","title":"Earlier scores"},{"i":51,"arms":[["Yuri · poem 1 was negative and Yuri · poem 2 was negative","ch3_y_bad12_shared"]],"kind":"test","parent":[48,2],"reader":"y","title":"Earlier scores"},{"i":52,"arms":[["Yuri · poem 2 was neutral or negative","poemresponses-L2198"],["Otherwise","poemresponses-L2303"]],"kind":"test","parent":[48,2],"reader":"y","title":"Earlier scores"},{"i":53,"arms":[["Regular exchange","poem_y3"],["Three wins for Yuri","poem_y3b"]],"kind":"test","reader":"y","title":"Which poem?"},{"i":54,"arms":[["Before Natsuki’s third reading or after three wins for her","poemresponses-L262"],["Otherwise","poemresponses-L276"]],"kind":"test","parent":[53,0],"reader":"y","title":"Natsuki’s turn"},{"i":55,"arms":[["Natsuki has read it","poemresponses-L269"]],"kind":"test","parent":[54,0],"reader":"y","title":"Natsuki’s response"},{"i":56,"arms":[["Before Natsuki’s third exchange","poemresponses-L269"],["Otherwise","poemresponses-L272"]],"kind":"test","parent":[55,0],"reader":"y","title":"Reading order"},{"i":57,"arms":[["Natsuki’s third exchange has started","poemresponses-L303"]],"kind":"test","parent":[53,1],"reader":"y","title":"Later dialogue"},{"i":58,"arms":[["Natsuki’s earlier exchange intervened","poemresponses-L2422"],["Otherwise","poemresponses-L2425"]],"kind":"test","reader":"m","title":"Earlier exchange"},{"i":59,"arms":[["Sayori","poemresponses-L2639"],["Natsuki","poemresponses-L2604"],["Yuri","poemresponses-L2670"]],"kind":"test","parent":[58,1],"reader":"m","title":"Comment on the winner"}],"sub":"Three wins can unlock a different poem","ref":[]},{"id":"preparations","title":"Festival partner","act":"act-1","rows":[{"i":60,"arms":[["Monika.","ch3-L630-option3"],["Sayori...","ch3-L630-option4"]],"kind":"choice","title":"Offers that return to the menu"},{"i":61,"arms":[["Natsuki.","ch3-L780-option0"],["Yuri.","ch3-L780-option1"],["Sayori...","ch3-L780-option2"]],"kind":"choice","parent":[60,0],"title":"After offering to help Monika"},{"i":62,"arms":[["Natsuki.","ch3-L686-option0"],["Yuri.","ch3-L686-option1"],["Monika.","ch3-L686-option2"]],"kind":"choice","parent":[60,1],"title":"After offering to help Sayori"},{"i":63,"arms":[["Natsuki.","ch3-L630-option1"],["Yuri.","ch3-L630-option2"]],"kind":"choice","title":"Offers that settle the assignment"},{"i":64,"arms":[["Offered to help Sayori","ch3-L646"],["Did not offer to help Sayori","ch3-L658"]],"kind":"test","title":"Earlier offer to Sayori"}],"sub":"Four offers lead to two visits","note":"Monika and Sayori decline. Each refusal removes that offer. Natsuki and Yuri commit you to the corresponding Sunday visit.","ref":[["Baking","ch4_exclusive_natsuki"],["Decorations","ch4_exclusive_yuri"]]},{"id":"sunday","title":"Sunday","act":"act-1","rows":[{"i":65,"arms":[["Helping Natsuki","ch4-L10"],["Helping Yuri","ch4-L19"]],"kind":"test","title":"Preparing for the visit"},{"i":66,"arms":[["Natsuki · Baking","ch4-L286"],["Yuri · Decorations","ch4-L699"]],"kind":"test","title":"Sunday visit"},{"i":67,"arms":[["I love you.","ch4-L1287-option0"],["You'll always be my dearest friend.","ch4-L1287-option1"]],"kind":"choice","title":"Answering Sayori"}],"sub":"The visit, then Sayori’s question","ref":[["Outside the house","outside"]]},{"id":"morning","title":"Festival morning","act":"act-1","rows":[{"i":68,"arms":[["Helping Natsuki","ch5-L94"],["Helping Yuri","ch5-L97"]],"kind":"test","title":"Festival preparations"},{"i":69,"arms":[["Love confession","ch5-L135"],["Friendship","ch5-L138"]],"kind":"test","title":"Earlier answer"},{"i":70,"arms":[["Love confession","ch5-L204"],["Friendship","ch5-L206"]],"kind":"test","title":"Earlier answer"},{"i":71,"arms":[["Love confession","ch5-L319"],["Friendship","ch5-L325"]],"kind":"test","title":"Earlier answer"},{"i":72,"arms":[["Love confession","ch5-L335"],["Friendship","ch5-L337"]],"kind":"test","title":"Earlier answer"}],"sub":"Different memories, one outcome","note":"The answer to Sayori changes four passages. Both versions reach the same restart.","ref":[]},{"id":"restart","title":"Restart","act":"act-2","rows":[],"sub":"The opening repeats without Sayori","ref":[["First restart","ch10_main"],["Rewritten opening","ch20_main2"]]},{"id":"second-start","title":"Poem 1","act":"act-2","rows":[{"i":73,"arms":[["Natsuki","exclusives2-natsuki-L71"],["Yuri","exclusives2-yuri-L4"]],"kind":"test","title":"Highest score"}],"sub":"Two possible private scenes","ref":[]},{"id":"reading-21","title":"Sharing poem 1","act":"act-2","rows":[{"i":74,"arms":[["Negative","poemresponses-L709-2"],["Neutral","poemresponses-L772-2"],["Positive","poemresponses-L788-2"]],"kind":"test","reader":"n","title":"Initial response"},{"i":75,"arms":[["Negative","poemresponses-L1772-2"],["Neutral","ch21_y_med"],["Positive","poemresponses-L1836-2"]],"kind":"test","reader":"y","title":"Initial response"},{"i":76,"arms":[["Positive response","poemresponses-L165-2"],["Neutral or negative response","poemresponses-L180-2"]],"kind":"test","reader":"y","title":"Later response"},{"i":77,"arms":[["Natsuki","poemresponses2-L653"],["Yuri","poemresponses2-L678"]],"kind":"test","reader":"m","title":"Comment on the winner"}],"sub":"Three readers remain","ref":[]},{"id":"forced","title":"Taking sides again","act":"act-2","rows":[{"i":78,"arms":[["Natsuki.","ch21-L284-option0"],["Yuri.","ch21-L284-option1"]],"kind":"choice","title":"Repeating menu"},{"i":79,"arms":[["Natsuki.","ch21-L328-option0"],["Yuri.","ch21-L328-option1"]],"kind":"choice","title":"Unresponsive menu"}],"sub":"Nine clicks, then the menu stops responding","note":"Both answers repeat the menu. After the ninth selection, the game keeps showing it while the scene continues.","ref":[]},{"id":"redirect","title":"Poem 2","act":"act-2","rows":[{"i":80,"arms":[["Random variation · one chance in four","ch22-L122"]],"kind":"test","title":"Random interruption"},{"i":81,"arms":[["The first poem favoured Natsuki","ch22-L239"],["The first poem favoured Yuri","ch22-L268"]],"kind":"test","title":"First poem’s winner"},{"i":82,"arms":[["Natsuki · at least 2 wins","ch22-L244"],["Fewer than two Natsuki wins","ch22-L261"]],"kind":"test","parent":[81,0],"title":"Natsuki’s wins"},{"i":83,"arms":[["First time with Yuri","yuri_exclusive2_1_ch22"],["Second time with Yuri","exclusives2-yuri-L280"]],"kind":"test","title":"Yuri’s private scene"},{"i":84,"arms":[["Last club day after starting with Yuri","yuri_exclusive2_2_ch23"]],"kind":"test","parent":[83,1],"title":"Return on the last day"}],"sub":"Both routes lead to Yuri","note":"The first poem determines which Yuri scene plays. A second Natsuki win still changes dialogue.","ref":[]},{"id":"reading-22","title":"Sharing poem 2","act":"act-2","rows":[{"i":85,"arms":[["Negative","poemresponses2-L267"],["Neutral","poemresponses2-L299"]],"kind":"test","reader":"n","title":"Initial response"},{"i":86,"arms":[["Natsuki · poem 1 was negative","poemresponses2-L267"],["Otherwise","poemresponses2-L287"]],"kind":"test","parent":[85,0],"reader":"n","title":"Earlier scores"},{"i":87,"arms":[["Natsuki · poem 1 was negative","poemresponses2-L299"],["Natsuki · poem 1 was neutral","poemresponses2-L317"],["Otherwise","poemresponses2-L334"]],"kind":"test","parent":[85,1],"reader":"n","title":"Earlier scores"},{"i":88,"arms":[["Under two Natsuki wins","poem_n2-2"],["Two Natsuki wins","poem_n2b"]],"kind":"test","reader":"n","title":"Which poem?"},{"i":89,"arms":[["Negative","ch22_y_bad"],["Neutral","poemresponses2-L458"],["Positive","poemresponses2-L481"]],"kind":"test","reader":"y","title":"Initial response"},{"i":90,"arms":[["Yuri · poem 1 was neutral or negative","poemresponses2-L481"],["Otherwise","poemresponses2-L513"]],"kind":"test","parent":[89,2],"reader":"y","title":"Earlier scores"},{"i":91,"arms":[["Yuri · under 2 wins","poemresponses2-L611"]],"kind":"test","reader":"m","title":"Earlier wins"},{"i":92,"arms":[["Yuri","poemresponses2-L728"]],"kind":"test","reader":"m","title":"Comment on the winner"}],"sub":"Natsuki can leave the exchange","ref":[]},{"id":"interruption","title":"Interruption","act":"act-2","rows":[],"sub":"Monika interrupts · Write poem 3","ref":[]},{"id":"last-day","title":"Last meeting","act":"act-2","rows":[{"i":93,"arms":[["Natsuki · at least 2 wins","ch23-L70"],["Fewer than two Natsuki wins","ch23-L115"]],"kind":"test","title":"Natsuki’s wins"}],"sub":"An earlier Yuri scene repeats","ref":[["Repeated scene","yuri_exclusive2_2_ch22"],["Altered scene","yuri_exclusive2_2_ch23"]]},{"id":"reading-23","title":"Sharing poem 3","act":"act-2","rows":[{"i":94,"arms":[["Negative","poemresponses2-L357"],["Neutral","poemresponses2-L401"],["Positive","ch23_n_good"]],"kind":"test","reader":"n","title":"Initial response"},{"i":95,"arms":[["Yuri already took the poem","ch23_n_ygave"]],"kind":"test","parent":[94,0],"reader":"n","title":"Poem ownership"},{"i":96,"arms":[["Natsuki · poem 1 was negative and Natsuki · poem 2 was negative","poemresponses2-L357"],["Natsuki · poem 1 was negative or Natsuki · poem 2 was negative","poemresponses2-L367"],["Otherwise","poemresponses2-L387"]],"kind":"test","parent":[94,0],"reader":"n","title":"Earlier scores"},{"i":97,"arms":[["Yuri already took the poem","ch23_n_ygave"]],"kind":"test","parent":[94,1],"reader":"n","title":"Poem ownership"},{"i":98,"arms":[["Natsuki · poem 1 was negative and Natsuki · poem 2 was negative","ch23_n_bad"],["Natsuki · poem 2 was negative","poemresponses2-L401"],["Otherwise","poemresponses2-L419"]],"kind":"test","parent":[94,1],"reader":"n","title":"Earlier scores"},{"i":99,"arms":[["If Yuri has taken the poem","poemresponses2-L427"]],"kind":"test","reader":"n","title":"Missing poem"},{"i":100,"arms":[["Just Monika.","poemresponses2-L179-option1"]],"kind":"choice","reader":"n","title":"Only reply"},{"i":101,"arms":[["Yuri","poemresponses2-L749"]],"kind":"test","reader":"m","title":"Comment on the winner"},{"i":102,"arms":[["Yuri · under 3 wins","poemresponses2-L637"]],"kind":"test","reader":"m","title":"Earlier wins"},{"i":103,"arms":[["Yuri already took the poem","poemresponses2-L639"]],"kind":"test","parent":[102,0],"reader":"m","title":"Poem ownership"}],"sub":"Yuri can keep the poem","note":"All three ratings give Yuri the same reply. Giving her the poem can change Natsuki’s response.","ref":[["Yuri · All scores","ch23_y_good"]]},{"id":"confession","title":"Festival plans","act":"act-2","rows":[{"i":104,"arms":[["Natsuki · at least 2 wins","ch23-L271"],["Fewer than two Natsuki wins","ch23-L274"]],"kind":"test","title":"Prior wins"},{"i":105,"arms":[["Natsuki · at least 2 wins","ch23-L286"],["Fewer than two Natsuki wins","ch23-L294"]],"kind":"test","title":"Prior wins"},{"i":106,"arms":[["Natsuki.","ch23-L391-option0"],["Yuri.","ch23-L391-option1"],["Monika.","ch23-L391-option2"]],"kind":"choice","title":"Festival assignment"},{"i":107,"arms":[["Trying to pick someone else","ch23-L410-option0"]],"kind":"choice","title":"Override"},{"i":108,"arms":[["Monika × 10","ch23-L410-option1"]],"kind":"choice","parent":[107,0],"title":"Ten identical options"},{"i":109,"arms":[["Yes.","ch23-L548-option0"],["No.","ch23-L548-option1"]],"kind":"choice","title":"Answering Yuri"}],"sub":"A forced selection, then Yuri’s question","note":"Choosing Natsuki or Yuri brings up ten copies of Monika’s name. Both answers to Yuri’s confession jump to the same scene.","ref":[]},{"id":"weekend","title":"The weekend","act":"act-2","rows":[{"i":110,"arms":[["Developer build","ch23-L648"],["Normal play","ch23-L650"]],"kind":"test","title":"Text generation"}],"sub":"One outcome · 1,440 passes","note":"The two versions are text templates for developer mode and ordinary play. The story continues on Monday.","ref":[["Monday","yuri_kill_3"]]},{"id":"space","title":"Across the desk","act":"act-3","rows":[{"i":111,"arms":[["When the game detects no recording software","ch30-L203"]],"kind":"test","title":"Stream detection"},{"i":112,"arms":[["Computer name differs from the player name","ch30-L203"]],"kind":"test","parent":[111,0],"title":"Computer name"},{"i":113,"arms":[["Yes.","ch30-L300-option0"]],"kind":"choice","title":"Answering Monika"},{"i":114,"arms":[["Steam release","ch30-L319"],["Mac release","ch30-L322"]],"kind":"test","title":"Platform"},{"i":115,"arms":[["If recording software was detected","ch30-L400"]],"kind":"test","title":"Stream scene"}],"sub":"One reply and one writing prompt","ref":[]},{"id":"pool","title":"Monika’s topics","act":"act-3","rows":[],"topics":[[1,"Belief and the world","ch30-L894"],[2,"What happens when the game closes","ch30-L916"],[3,"A spoiled surprise","ch30-L939"],[4,"Sleep and school","ch30-L956"],[5,"Sayori","ch30-L970"],[6,"Where is the club?","ch30-L1002"],[7,"Depression and attention","ch30-L1024"],[8,"A changing world","ch30-L1057"],[9,"Piano practice","ch30-L1081"],[10,"A username outside the game","ch30-L1091"],[11,"Portrait of Markov","ch30-L1104"],[12,"Vegetarianism","ch30-L1114"],[13,"Introversion","ch30-L1135"],[15,"Emerald green","ch30-L1200"],[16,"Changing the music","ch30-L1213"],[17,"Listening","ch30-L1232"],[18,"Spicy food","ch30-L1243"],[19,"Romance and loneliness","ch30-L1260"],[20,"Teasing","ch30-L1274"],[21,"Deleted files","ch30-L1288"],[22,"Fictional personalities","ch30-L1301"],[23,"Coffee","ch30-L1326"],[24,"Favourite literature","ch30-L1346"],[27,"The poem she showed you","ch30-L1364"],[28,"Anxiety","ch30-L1378"],[29,"Friends","ch30-L1390"],[30,"College and expectations","ch30-L1416"],[31,"Looking back at middle school","ch30-L1440"],[32,"Scenes outside the club","ch30-L1452"],[33,"Horror in books and films","ch30-L1467"],[34,"Popular music and literature","ch30-L1490"],[35,"The clubroom","ch30-L1504"],[36,"A shopping date","ch30-L1523"],[37,"Embarrassment","ch30-L1539"],[38,"The yandere archetype","ch30-L1552"],[39,"Writing and sharing","ch30-L1585"],[40,"Forming habits","ch30-L1630"],[41,"Creative frustration","ch30-L1644"],[42,"The quiet outside","ch30-L1655"],[43,"Warmth and closeness","ch30-L1666"],[44,"Being alone","ch30-L1676"],[45,"Waiting for the next line","ch30-L1691"],[46,"Debate and disagreement","ch30-L1702"],[47,"Time online","ch30-L1726"],[48,"A place on the couch","ch30-L1747"],[49,"Mental health and medication","ch30-L1757"],[50,"Reading before bed","ch30-L1772"],[51,"Recruiting club members","ch30-L1785"],[52,"The tsundere archetype","ch30-L1798"],[53,"Meeting friends","ch30-L1813"],[54,"The weather","ch30-L1821"],[55,"Attraction","ch30-L1833"],[56,"A route of her own","ch30-L1845"]],"sub":"52 topics plus one conditional topic","note":"Each topic returns to the room. The pool refills after the last draw. Topic 27 requires the earlier colors poem. Topics 14 and 25 are excluded. There is no 26.","ref":[["Exit through deletion","deletion"]]},{"id":"returns","title":"Skip or reopen","act":"act-3","rows":[{"i":116,"arms":[["Steam release","ch30-L816"],["Mac release","ch30-L818"]],"kind":"test","title":"Platform"},{"i":117,"arms":[["Steam release","ch30-L839"],["Mac release","ch30-L841"]],"kind":"test","title":"Platform"}],"sub":"Optional detours back to the room","note":"Skipping and reopening can interrupt a topic. These passages return to Monika’s room.","ref":[["Skip","ch30_noskip"],["Reload 1","ch30_reload_0"],["Reload 2","ch30_reload_1"],["Reload 3","ch30_reload_2"],["Reload 4","ch30_reload_3"],["Reload 5+","ch30_reload_4"]]},{"id":"deletion","title":"Delete Monika","act":"act-3","rows":[],"sub":"Leave the loop at any time","note":"Removing Monika’s character file ends the conversation loop and leads to the final restart.","ref":[["First response","ch30_end"],["After deletion","ch30_endb"],["Restoration","ch30_end_2"]]},{"id":"new-club","title":"A new president","act":"act-4","rows":[{"i":118,"arms":[["Standard ending","ch40-L446"],["All ten illustrations seen","ch40-L551"]],"kind":"test","title":"Gallery check"}],"sub":"The saved gallery determines the ending","note":"The ending uses the record of ten illustrations seen across saves. That decision also determines which letter follows the credits.","ref":[]},{"id":"letters","title":"Credits & letters","act":"act-4","rows":[{"i":119,"arms":[["Monika’s letter","plate-7"],["Developer’s letter","plate-8"]],"kind":"test","title":"Final letter"}],"sub":"The same gallery flag selects the letter","ref":[["Credits","voice-0"]]},{"id":"early","title":"Early ending","act":"extras","rows":[],"sub":"Monika missing before Act I","ref":[]},{"id":"specials","title":"Special poems","act":"extras","rows":[{"i":120,"arms":[["First image","plate-13"],["Second image","plate-14"]],"kind":"test","title":"Image pair"},{"i":121,"arms":[["First image","plate-16"],["Second image","plate-17"]],"kind":"test","title":"Image pair"}],"sub":"Alternate images","ref":[["1","special-1"],["2","special-2"],["3","special-3"],["4","special-4"],["5","special-5"],["6","special-6"],["7","special-7"],["8","special-8"],["9","special-9"],["10","special-10"],["11","special-11"]]},{"id":"unused","title":"Excluded topics","act":"extras","rows":[],"topics":[[14,"A message in the files","ch30-L1175"],[25,"A familiar title","ch30-L1353"]],"sub":"Outside the normal draw","ref":[]},{"id":"yuri-extra","title":"Alternate opening","act":"extras","rows":[],"sub":"Yuri’s unused lead-in","ref":[]},{"id":"other","title":"Startup & saves","act":"extras","rows":[{"i":122,"arms":[["Returning installation","splash-L231-option0"]],"kind":"choice","title":"Returning installation"},{"i":123,"arms":[["Existing save data detected","splash-L231-option0"]],"kind":"choice","parent":[122,0],"title":"Existing saves"},{"i":124,"arms":[["Yes, delete my existing data.","splash-L231-option1"],["No, continue where I left off.","splash-L231-option2"]],"kind":"choice","parent":[123,0],"title":"Keep or remove the save"},{"i":125,"arms":[["First launch","splash-L265"]],"kind":"choice","title":"First launch"},{"i":126,"arms":[["I agree.","splash-L267-option1"]],"kind":"choice","parent":[125,0],"title":"Agreement"},{"i":127,"arms":[["Save data has changed","splash-L434"],["Otherwise","splash-L446"]],"kind":"test","title":"Save check"},{"i":128,"arms":[["No player name","splash-L439"],["Otherwise","splash-L441"]],"kind":"test","parent":[127,0],"title":"Name check"},{"i":129,"arms":[["First load in a standard playthrough","splash-L446"]],"kind":"test","parent":[127,1],"title":"First load"}],"sub":"First launch, reloads and the demo","ref":[]},{"id":"word-list","title":"Poem word scores","act":"extras","rows":[],"sub":"228 words and their point values","ref":[]}];
  const style=document.createElement('style');
  style.textContent="#story-map{\n --sm-here:#08715e;--sm-halo:#d5efe5;--sm-test:#486e9e;--sm-rule:color-mix(in srgb,var(--muted) 63%,var(--line));\n --sm-pick:var(--plum);--sm-surface:var(--paper);\n}\n@media(prefers-color-scheme:dark){\n #story-map{--sm-here:#80dfc4;--sm-halo:#22443c;--sm-test:#9ebfed}\n}\n#story-map a{color:inherit;text-decoration:none}\n#story-map a:hover{color:var(--plum)}\n.sm-top{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;align-items:center;padding:4px 9px 0 13px}\n.sm-title{font:600 20px/1.3 var(--serif);letter-spacing:-.02em;padding-left:3px}\n.sm-title small{margin-left:10px;font:600 10px var(--sans);color:var(--muted);text-transform:uppercase;letter-spacing:.11em}\n.sm-close{grid-column:2;grid-row:1;color:var(--muted)}\n.sm-locate{min-width:0;grid-column:1/-1;border-radius:7px;justify-content:flex-start;color:var(--sm-here);background:color-mix(in srgb,var(--sm-halo) 65%,var(--paper));margin-right:4px;text-align:left;min-height:54px;padding:7px 10px;gap:10px}\n.sm-locate:hover{background:var(--sm-halo)}\n.sm-readout{display:block;min-width:0}\n.sm-readout>*{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.sm-readout strong{font-size:14px;line-height:1.45}\n.sm-readout span{font-weight:450;font-size:12px;color:var(--ink)}\n.sm-tabs{display:flex;flex:none;margin:0;padding:4px 10px 0;border-bottom:1px solid var(--line)}\n#story-map .sm-tab{flex:1;display:grid;place-items:center;min-height:38px;font:550 12px var(--sans);color:var(--muted);border-bottom:2px solid transparent}\n#story-map .sm-tab[aria-current],#story-map .sm-tab:hover{color:var(--plum);border-color:var(--plum)}\n.sm-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--sm-rule) transparent;overflow-anchor:none;scroll-padding-block:20px}\n.sm-scroll:focus-visible{outline-offset:-3px}\n#story-map .sm-act{display:flex;align-items:center;gap:11px;max-width:450px;margin:0 auto;font:650 11px var(--sans);text-transform:uppercase;color:var(--plum);letter-spacing:.13em;text-align:center;padding:15px 14px 6px}\n.sm-act::before,.sm-act::after{content:\"\";height:1px;flex:1;background:var(--line)}\n.sm-section{position:relative;margin:2px auto;max-width:440px;padding:0 8px;border-left:3px solid transparent}\n.sm-current{background:var(--sm-surface);border-left-color:var(--sm-here)}\n.sm-chapter{display:flex;align-items:center;min-height:42px;gap:8px;font:600 16px/1.22 var(--serif);letter-spacing:-.01em;padding:4px 3px}\n.sm-section:has(.sm-details) .sm-chapter{margin-right:83px}\n.sm-num{width:24px;text-align:center;font:550 12px/24px var(--sans);font-variant-numeric:tabular-nums;color:var(--muted);background:var(--tag);border-radius:50%;flex:none}\n.sm-current .sm-num{color:var(--paper);background:var(--sm-here)}\n#story-map .sm-current .sm-chapter{color:var(--sm-here)}\n.sm-details>.sm-summary{margin:0;position:absolute;right:9px;top:1px;display:flex;align-items:center;justify-content:flex-end;color:var(--muted);font:550 12px/1.2 var(--sans);padding:0 6px;min-height:40px;list-style:none}\n.sm-summary::-webkit-details-marker{display:none}\n.sm-summary::after{content:\"\";width:6px;height:6px;margin:-3px 2px 0 8px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}\n.sm-details[open]>.sm-summary::after{transform:rotate(225deg);margin-top:3px}\n.sm-details[open]>.sm-summary,.sm-details>.sm-summary:hover{color:var(--plum)}\n.sm-options{margin:0 6px 3px 8px;font-size:13px;border-bottom:1px solid var(--line);padding-bottom:6px}\n.sm-options .sm-note,.sm-extra{font:13px/1.5 var(--sans);color:var(--muted);margin:0 5px;padding:0 0 10px}\n.sm-extra{padding-left:30px}\n.sm-row{padding:6px 0 5px;border-top:1px solid var(--line)}\n.sm-question{font:600 12px/1.5 var(--sans);padding:5px 7px 3px}\n.sm-question i{margin-right:7px;font:12px var(--sans)}\n.sm-diamond{color:var(--sm-pick)}\n.sm-ball{color:var(--sm-test)}\n.sm-question small{display:block;font:400 12px var(--sans);margin-left:17px;color:var(--muted)}\n#story-map .sm-option{display:flex;gap:5px;min-height:35px;align-items:center;justify-content:space-between;padding:6px 10px 6px 23px;border-radius:6px}\n.sm-option::after{content:\"\u2197\";font-size:12px;color:var(--muted)}\n#story-map .sm-option.sm-now{background:var(--sm-halo);color:var(--sm-here);font-weight:600}\n#story-map .sm-option:hover,#story-map .sm-ref:hover{background:var(--wash);color:var(--plum)}\n.sm-refs{display:flex;flex-wrap:wrap;gap:3px}\n#story-map .sm-ref{color:var(--plum);padding:8px 7px;border-radius:5px}\n.sm-graph{display:block;width:100%;max-width:376px;margin:0 auto;overflow:visible}\n.sm-graph text{text-anchor:middle;fill:var(--ink);font:500 12.5px Arial,sans-serif}\n.sm-graph .sm-reader{font-weight:700}\n.sm-graph path{fill:none;stroke:var(--sm-rule);stroke-width:1.55;stroke-linejoin:round;stroke-linecap:round}\n.sm-graph .sm-dash{stroke-dasharray:3 4}\n.sm-graph .sm-choice{stroke:var(--sm-pick);stroke-width:1.95}\n.sm-graph .sm-pick{fill:var(--sm-pick);stroke:none}\n.sm-graph .sm-cond{fill:var(--sm-test)}\n.sm-graph .sm-test,.sm-graph .sm-topicline{stroke:var(--sm-test)}\n.sm-graph .sm-topicline{stroke-width:.82;opacity:.68}\n.sm-graph .sm-solo,.sm-graph .sm-join{fill:var(--paper);stroke:var(--sm-test);stroke-width:1.55}\n.sm-graph .sm-terminal,.sm-graph .sm-point{fill:var(--ink)}\n.sm-graph .sm-hit{fill:transparent;pointer-events:all}\n.sm-graph .sm-touch{stroke:transparent;stroke-width:10;pointer-events:stroke}\n.sm-graph .sm-hover,.sm-graph a:focus-visible{--sm-spot:var(--plum);--sm-field:var(--wash)}\n.sm-graph a.sm-now{--sm-spot:var(--sm-here);--sm-field:var(--sm-halo)}\n.sm-graph :is(.sm-hover,.sm-now,:focus-visible) text{fill:var(--sm-spot);font-weight:700;text-decoration:underline}\n.sm-graph :is(.sm-hover,.sm-now,:focus-visible) rect{fill:var(--sm-field)}\n.sm-graph :is(.sm-hover,.sm-now,:focus-visible) :is(circle:not(.sm-hit),.sm-pick){stroke:var(--sm-spot);stroke-width:2.5;fill:var(--paper)}\n.sm-graph :is(.sm-hover,.sm-now,:focus-visible) path:not(.sm-touch,.sm-pick){stroke:var(--sm-spot);stroke-width:2.8;opacity:1}\n.sm-key{flex:none;border-top:1px solid var(--line);min-height:44px;display:grid;align-items:center;padding:5px 13px;color:var(--muted);font:12px/1.35 var(--sans)}\n.sm-legend{display:flex;justify-content:space-evenly;gap:9px}\n.sm-legend i{font:14px/1 var(--sans);color:var(--sm-pick)}\n.sm-legend span:nth-child(2) i{color:var(--sm-test)}\n.sm-legend span:last-child i{color:var(--sm-here)}\n.sm-hint{font-weight:550;color:var(--plum);text-align:center}\n.sm-hint:empty{display:none}\n@media(max-width:949px){\n .sm-title,.sm-key{display:none}\n .sm-top{padding:3px 4px 0 7px;grid-template-rows:auto}\n .sm-locate{grid-column:1;grid-row:1;min-height:42px;padding:4px 8px}\n .sm-readout strong{font-size:13px}\n .sm-tabs{padding:0 5px}\n #story-map .sm-tab{min-height:32px}\n #story-map .sm-option{min-height:43px}\n .sm-graph{max-width:321px}\n .sm-act{padding-top:8px}\n}\n@media(max-width:949px) and (max-height:620px){\n .sm-tabs,.sm-readout span{display:none}\n .sm-locate,.sm-close{min-height:33px}\n .sm-top{padding-bottom:2px}\n}\n\n#story-map .sm-shared{font:500 11px/1.35 var(--sans);margin-left:auto;color:var(--muted)}\n#story-map [data-shared=true]::after{content:\"\u21aa\"}\n";
  document.head.append(style);
  const acts=new Map([['act-1','Act I'],['act-2','Act II'],['act-3','Act III'],['act-4','Act IV'],['extras','Appendix']]);
  const names={n:'Natsuki',y:'Yuri',s:'Sayori',m:'Monika'};
  const svgns='http://www.w3.org/2000/svg';
  function dom(tag,cls,text){
    const n=document.createElement(tag);
    if(cls)n.className='sm-'+cls;
    if(text)n.textContent=text;
    return n;
  }
  function svg(tag,props={}){
    const n=document.createElementNS(svgns,tag);
    for(const [k,v] of Object.entries(props))n.setAttribute(k,v);
    return n;
  }
  function link(id,cls,text){
    const a=dom('a',cls,text);
    a.setAttribute('href','#'+id);
    return a;
  }
  function button(cls,title,text){
    const b=dom('button',cls,text);b.type='button';
    b.title=title;b.setAttribute('aria-label',title);
    return b;
  }
  const top=dom('div','top'),heading=dom('div','title','Story map');
  heading.append(dom('small','','Editorial'));
  const close=button('close','Close story map');
  close.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M6 18 18 6"/></svg>';
  close.onclick=closeMap;
  const center=button('locate','Show my current passage on the map');
  center.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></svg>';
  const locator=dom('span','readout'),place=dom('strong'),detail=dom('span');
  locator.append(place,detail);center.append(locator);
  top.append(heading,center,close);
  const tabs=dom('div','tabs'),scroll=dom('div','scroll'),foot=dom('div','key');
  scroll.tabIndex=0;scroll.setAttribute('aria-label','Chapters and branches');
  const legend=dom('div','legend');
  legend.innerHTML='<span><i>◆</i> Choice</span><span><i>●</i> Condition</span><span><i>◉</i> Reading</span>';
  const hint=dom('div','hint');
  foot.append(legend,hint);
  const rows=new Map(),lanes=new Map(),byWay=new WeakMap(),sections=new Map(),keys=new Map(),markers=[],onMap=new Map(),actTabs=new Map();
  function tag(n,key,label){
    const set=onMap.get(key)||[];
    set.push(n);onMap.set(key,set);
    n.dataset.lane=key;
    if(label)n.dataset.hint=label;
  }
  const trim=s=>s.replace(/[.]+$/,'').trim()||s;
  // Connect the actual nested columns, including arms that share their
  // first line with another branch. IDs alone aren't unique to an arm.
  const ways=el('story').querySelectorAll('.ways');
  // Some alternatives contain only a cross-reference. Follow those aliases
  // to the first numbered passage. Preserve a real fork at its own start.
  function sharedStart(id){
    const seen=new Set();
    while(el(id)?.matches('.point')&&!seen.has(id)){
      seen.add(id);
      let n=el(id).nextElementSibling;
      while(n?.matches('.point'))n=n.nextElementSibling;
      if(n?.matches('.line,.poem,.choice,figure,.verse')&&n.id)return n.id;
      const a=n?.matches('.note')&&n.querySelector('a.go[href^="#"]');
      if(!a)break;
      id=a.hash.slice(1);
    }
    return id;
  }
  for(const g of groups){
    keys.set(g.id,g);
    markers.push({node:el(g.id),g});
    if(/^reading-\d+$/.test(g.id)){
      for(const [letter,name] of Object.entries(names)){
        const id='read-'+g.id.slice(8)+'-'+letter,node=el(id);
        if(!node)continue;
        lanes.set(id,{label:name,full:name+' · Poem response'});
        markers.push({node,key:id,g});
      }
    }
    for(const [num,title,id] of g.topics||[]){
      const label=num+' · '+title;
      lanes.set(id,{label,full:label});
      markers.push({node:el(id),key:id,g});
    }
    for(const r of g.rows){
      rows.set(r.i,r);
      const cols=ways[r.i-1].querySelectorAll(':scope > .way');
      r.arms.forEach(([arm,id],j)=>{
        const shared=el(id).matches('.point');
        if(shared)r.arms[j][1]=id=sharedStart(id);
        const key=r.i+'.'+j;
        const prefix=r.reader?names[r.reader]+' · ':'';
        const label=prefix+trim(arm),full=prefix+r.title+' → '+trim(arm);
        lanes.set(key,{label,full:full+(shared?' · Shared passage':''),id,r,j,g,shared});
        byWay.set(cols[j],key);
      });
    }
  }
  const precedes=(a,b)=>a!==b&&!!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);
  markers.sort((a,b)=>a.node===b.node?0:precedes(a.node,b.node)?-1:1);
  function passage(n){
    let lo=0,hi=markers.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(precedes(n,markers[mid].node))hi=mid;else lo=mid+1;
    }
    return markers[Math.max(0,lo-1)];
  }
  function diagram(g){
    const {height,shapes}=storyFigure(g,324,true);
    const chart=svg('svg',{class:'sm-graph',viewBox:'0 0 324 '+height,'aria-label':g.title+' paths',role:'group'});
    const panels=new Set();
    for(const [type,attrs,text,id] of shapes){
      const cls=attrs.class;
      const p=svg(type,{...attrs,class:'sm-'+cls});
      if(text)p.textContent=text;
      if(!id){chart.append(p);continue}
      const row=rows.get(Number(attrs['data-group']));
      const key=attrs['data-lane']||(row?row.i+'.0':id);
      const label=lanes.get(key)?.full||text||keys.get(id)?.title||g.title;
      const a=svg('a',{href:'#'+id,'aria-label':label});
      // The expanded list supplies large, keyboard-accessible equivalents
      // for the tiny unlabeled nodes. Keep repeated curve segments out of Tab.
      if(type!=='text'||panels.has(id))a.setAttribute('tabindex','-1');
      else panels.add(id);
      const title=svg('title');title.textContent=label;a.append(title);
      if(type==='circle')a.append(svg('circle',{cx:attrs.cx,cy:attrs.cy,r:cls==='terminal'?11:g.id==='pool'?3:6.2,class:'sm-hit'}));
      else if(type==='path')a.append(svg('path',{d:attrs.d,class:'sm-touch'}));
      else{
        const w=Math.min(306,Math.max(21,text.length*6.3+12));
        a.append(svg('rect',{x:attrs.x-w/2,y:attrs.y-17,width:w,height:27,rx:5,class:'sm-hit'}));
      }
      tag(a,key,label);a.append(p);chart.append(a);
    }
    return chart;
  }
  function options(g){
    const count=g.rows.reduce((n,r)=>n+r.arms.length,0);
    if(!count&&!g.topics&&!g.ref.length&&!g.note)return null;
    const list=dom('details','details');
    let title=count?count+' paths':g.topics?g.topics.length+' topics':g.ref.length?'Links':'Details';
    if(count===1)title='1 path';
    const toggle=dom('summary','summary',title);
    toggle.setAttribute('aria-label',g.title+' · '+title);
    list.append(toggle);
    const menu=dom('div','options');
    if(g.note)menu.append(dom('p','note',g.note));
    for(const r of g.rows){
      const item=dom('div','row');
      const parent=r.parent&&rows.get(r.parent[0]).arms[r.parent[1]][0];
      const heading=dom('div','question');
      heading.append(dom('i',r.kind==='choice'?'diamond':'ball',r.kind==='choice'?'◆':'●'));
      heading.append(document.createTextNode((r.reader?names[r.reader]+' · ':'')+r.title));
      if(parent)heading.append(dom('small','','After '+trim(parent)));
      item.append(heading);
      r.arms.forEach(([label,id],i)=>{
        const k=r.i+'.'+i;
        const a=link(id,'option',label);
        if(lanes.get(k).shared){
          a.dataset.shared='true';
          a.append(dom('small','shared','Shared'));
        }
        tag(a,k,lanes.get(k).full);
        item.append(a);
      });
      menu.append(item);
    }
    for(const [num,name,id] of g.topics||[]){
      const a=link(id,'option',num+' · '+name);
      tag(a,id,lanes.get(id).full);menu.append(a);
    }
    if(g.ref.length){
      const refs=dom('div','refs');
      for(const [label,id] of g.ref)refs.append(link(id,'ref',label+' ↗'));
      menu.append(refs);
    }
    list.append(menu);
    return list;
  }
  let num=0;
  for(const [act,name] of acts){
    const tab=link(act,'tab',act==='extras'?'Extras':name);
    tab.title=name;
    actTabs.set(act,tab);tabs.append(tab);
    const heading=link(act,'act',name);
    scroll.append(heading);
    if(act==='extras')num=0;
    for(const g of groups.filter(g=>g.act===act)){
      const section=dom('div','section');
      section.dataset.chapter=g.id;
      const number=String(++num).padStart(2,'0');
      const h=link(g.id,'chapter');
      h.append(dom('span','num',number),dom('span','name',g.title));
      section.append(h);
      const list=options(g);
      if(list)section.append(list);
      if(g.act!=='extras'||g.rows.length)section.append(diagram(g));
      else section.append(dom('div','extra',g.sub));
      sections.set(g.id,{section,h,list});
      scroll.append(section);
    }
  }
  panel.replaceChildren(top,tabs,scroll,foot);

  let oldSection='',oldPath='',hot=[],focused=[],target=null,jumping=false,lastSeen=null,mouseX,via;
  function point(){
    if(!target||panel.hidden)return;
    const frame=scroll.getBoundingClientRect();
    const {h,section,list}=sections.get(oldSection);
    const choice=target.find(a=>a.matches('.sm-option'));
    const route=target.find(a=>a.querySelector('text,circle:not(.sm-hit)'))||target.find(a=>a.closest('svg'));
    const dest=list?.open&&choice?choice:route||h;
    const rect=dest.getBoundingClientRect();
    const bounds=section.getBoundingClientRect();
    const fits=bounds.height<=frame.height-20;
    const want=fits?bounds.top+bounds.height/2:rect.top+rect.height/2;
    scroll.scrollTop+=want-frame.top-frame.height*(fits?.44:dest===h?.18:.48);
  }
  function show(nodes,yes){
    for(const a of nodes)a.classList.toggle('sm-now',yes);
  }
  function sync(active,node,picked){
    if(!node||panel.hidden)return;
    // Use the same scroll anchor as Back. For a multi-column spread a selected
    // line wins, then the column being read, then the ordinary reading anchor.
    const id=location.hash.slice(1).split('..')[0];
    const fragment=id&&el(id);
    if(fragment&&fragment.matches('#story .point,#story .act,#story .chapter,#story h4')){
      const offset=currentNode(fragment).getBoundingClientRect().top-head();
      if(offset>=-2&&offset<95)node=fragment;
    }
    if(node!==picked&&mouseX!=null&&node.closest('.way')){
      const hit=document.elementFromPoint(mouseX,head()+78)?.closest('.way');
      if(hit&&hit.closest('#story > .fork')===node.closest('#story > .fork')&&hit.querySelector(':scope > .line,:scope > .fork,:scope > .poem'))node=hit;
    }
    const stop=passage(node);
    const g=acts.has(node.id)?groups.find(g=>g.act===node.id):stop.g;
    const path=[];
    let w=node.closest('.way');
    while(w){
      const lane=byWay.get(w);
      if(lane)path.push(lane);
      w=w.parentElement.closest('.way');
    }
    if(stop.key&&g===stop.g)path.push(stop.key);
    // Keep the chosen arm identified at a shared destination, even when
    // the reader stores that scene in another chapter. Follow normal reading
    // again as soon as the shared anchor leaves the reading position.
    if(via&&lanes.get(via).id!==node.id)via=null;
    const shared=lanes.get(via);
    if(shared&&shared.g===g){
      path.length=0;
      let route=via;
      while(route){
        path.push(route);
        route=lanes.get(route)?.r.parent?.join('.');
      }
      if(stop.key)path.push(stop.key);
    }else if(shared)path.push(via);
    const key=path.join('|');
    lastSeen=node;
    if(oldSection===g.id&&oldPath===key){
      if(jumping)point();
      jumping=false;
      return;
    }
    if(oldSection!==g.id){
      const old=sections.get(oldSection);
      if(old){
        old.h.removeAttribute('aria-current');
        old.section.classList.remove('sm-current');
        actTabs.get(keys.get(oldSection).act).removeAttribute('aria-current');
      }
      const {section,h}=sections.get(g.id);
      section.classList.add('sm-current');
      h.setAttribute('aria-current','location');
      actTabs.get(g.act).setAttribute('aria-current','location');
      panel.dataset.current=g.id;
      place.textContent=acts.get(g.act)+' · '+g.title;
    }
    panel.dataset.path=path[0]||'';
    show(hot,false);
    hot=path.flatMap(k=>onMap.get(k)||[]);
    show(hot,true);
    target=(onMap.get(path[0])||[]).filter(a=>a.closest('.sm-current'));
    const caption=lanes.get(path[0]);
    detail.textContent=shared?(shared.g===g?'Shared · '+shared.label:'Shared from '+acts.get(shared.g.act)+' · '+shared.g.title):caption?.label||g.sub;
    center.title=[place.textContent,caption?.full||g.sub,'Show on map'].join(' · ');
    center.setAttribute('aria-label','Show on map · '+place.textContent+' · '+detail.textContent);
    oldSection=g.id;oldPath=key;
    point();jumping=false;
  }
  // Scrolling the map alone never changes the reader or forces a recenter.
  // The locator brings it back immediately, even within a long chapter.
  center.onclick=point;
  panel.addEventListener('click',event=>{
    const a=event.target.closest('a[href^="#"]');
    if(!a||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    via=lanes.get(a.dataset.lane)?.shared?a.dataset.lane:null;
    jumping=true;mouseX=null;
    // Let the reader handle this as an ordinary citation (including Back,
    // selections, the resumed audiobook's return arrow and address bar).
  });
  el('story').addEventListener('pointermove',ev=>{
    if(panel.hidden||ev.pointerType!=='mouse')return;
    mouseX=ev.clientX;
    if(ev.target.closest('.way')!==lastSeen?.closest('.way'))update();
  },{passive:true});
  function preview(n){
    const key=n?.closest('[data-hint]')?.dataset.lane;
    for(const a of focused)a.classList.remove('sm-hover');
    focused=onMap.get(key)||[];
    for(const a of focused)a.classList.add('sm-hover');
    const msg=focused[0]?.dataset.hint||'';
    hint.textContent=msg;legend.hidden=!!msg;
  }
  scroll.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')preview(e.target)});
  scroll.addEventListener('pointerleave',()=>preview(null));
  scroll.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))preview(e.target)});
  scroll.addEventListener('focusout',()=>preview(null));
  scroll.addEventListener('toggle',e=>{
    if(e.target.matches('.sm-details[open]')){
      const top=e.target.closest('.sm-section').getBoundingClientRect().top-scroll.getBoundingClientRect().top;
      if(top>scroll.clientHeight*.3||top<0)scroll.scrollTop+=top;
    }
  },true);
  new ResizeObserver(()=>{if(!panel.hidden)point()}).observe(scroll);
  function reset(){jumping=true;mouseX=null;preview(null)}
  return {sync,reset};
};
