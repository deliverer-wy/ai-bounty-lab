/* Grid Points: navigation and scoring for the battle.training tile game.
   Uses only game-space movement orders. No targeting, weapon control or device interfaces. */
(() => {
  const FP = 65536, FULL = 4096;
  let w,h, pass, fields, goals, assigned;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function tile(x,y){return clamp(y>>16,0,h-1)*w+clamp(x>>16,0,w-1);}
  function neighbors(i) {
    const x=i%w;
    return [x>0?i-1:-1,x<w-1?i+1:-1,i>=w?i-w:-1,i+w<w*h?i+w:-1];
  }
  function field(goal) {
    const depth=new Int16Array(w*h).fill(-1), queue=new Int32Array(w*h);
    let r=0,s=0;
    const g=tile(goal.x,goal.y);
    const reach=Math.ceil(goal.radius/FP);
    for(let y=Math.max(0,Math.floor(g/w)-reach);y<=Math.min(h-1,Math.floor(g/w)+reach);y++) {
      for(let x=Math.max(0,g%w-reach);x<=Math.min(w-1,g%w+reach);x++) {
        const i=y*w+x,dx=(x+.5)*FP-goal.x,dy=(y+.5)*FP-goal.y;
        if(pass[i] && dx*dx+dy*dy<=goal.radius*goal.radius*.55){depth[i]=0;queue[s++]=i;}
      }
    }
    if (!s && pass[g]) {depth[g]=0;queue[s++]=g;}
    while(r<s) {
      const i=queue[r++];
      for(const n of neighbors(i)) if(n>=0&&pass[n]&&depth[n]<0) {
        depth[n]=depth[i]+1;queue[s++]=n;
      }
    }
    return depth;
  }
  globalThis.controller={
    draft({draft}) {
      const pick = ["apc","apc","scout","scout","scout"];
      const cost = pick.reduce((a,k)=>a+(draft.costs[k]??Infinity),0);
      if (cost<=draft.budget && pick.length>=draft.min && pick.length<=draft.max) return pick;
    },
    hello(world) {
      ({width:w,height:h}=world.map);
      const speeds=world.rules.terrainSpeed;
      pass=world.map.terrain.map(c=>speeds[c]>0);
      goals=world.objectives;
      fields=goals.map(field);
      assigned=new Map();
    },
    tick(obs) {
      if(!obs.canMove || !goals.length) return {units:[]};
      const live=obs.units.filter(u=>u.alive), counts=Array(goals.length).fill(0);
      if(!assigned.size||obs.tick%80===0) {
        const prev=assigned; assigned=new Map();
        for(const u of live) {
          const cell=tile(u.x,u.y); let best=-1,score=-Infinity;
          for(let j=0;j<goals.length;j++) {
            const d=fields[j][cell]; if(d<0) continue;
            const merit=60*goals[j].weight-3*d-170*counts[j]+(prev.get(u.id)===j?65:0);
            if(merit>score){best=j;score=merit;}
          }
          if(best!==-1){assigned.set(u.id,best);counts[best]++;}
        }
      }
      return {units:live.map(u=>{
        const j=assigned.get(u.id), idle={id:u.id,throttle:0,steer:0};
        if(j===undefined) return idle;
        const i=tile(u.x,u.y), d=fields[j][i]; if(d<=0) return idle;
        let dest=-1, cost=Infinity;
        for(const n of neighbors(i)) {
          if(n<0||fields[j][n]<0||fields[j][n]>=d) continue;
          const dx=(n%w+.5)*FP-u.x,dy=(Math.floor(n/w)+.5)*FP-u.y;
          const angle=Math.round(Math.atan2(dy,dx)*FULL/(2*Math.PI));
          const error=((angle-u.heading+FULL*2.5)%FULL)-FULL/2;
          const c=Math.abs(error)+live.filter(p=>p.id!==u.id&&tile(p.x,p.y)===n).length*800;
          if(c<cost){cost=c;dest=n;}
        }
        if(dest<0) return idle;
        const angle=Math.round(Math.atan2((Math.floor(dest/w)+.5)*FP-u.y,(dest%w+.5)*FP-u.x)*FULL/(2*Math.PI));
        const error=((angle-u.heading+FULL*2.5)%FULL)-FULL/2;
        return {id:u.id,steer:clamp(error*2400,-FP,FP),throttle:Math.abs(error)>420?0:Math.abs(error)>230?FP/3|0:FP};
      })};
    }
  };
})();
