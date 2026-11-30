(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const startScreen = document.getElementById('start-screen');
  const startButton = document.getElementById('start-button');
  const objective = document.getElementById('objective');
  const distanceEl = document.getElementById('distance');
  const prompt = document.getElementById('prompt');
  const dialogue = document.getElementById('dialogue');
  const wanted = document.getElementById('wanted');
  const clockEl = document.getElementById('clock');
  const stick = document.getElementById('stick');
  const knob = document.getElementById('knob');
  const runButton = document.getElementById('run-button');
  const interactButton = document.getElementById('interact-button');

  let width = 0, height = 0, dpr = 1;
  const world = { size: 3000, block: 280, road: 74 };
  let running = false;
  let pointerLocked = false;
  let lastTime = performance.now();
  let gameTime = 20 * 60;
  let talkCooldown = 0;

  const player = { x: 0, z: 0, angle: 0, pitch: -0.15, speed: 0, radius: 15 };
  const keys = {};
  const touchMove = { x: 0, y: 0, active: false };
  let touchLook = null;

  const palette = ['#3c4e72', '#725d70', '#596b63', '#75694f', '#4d6675'];
  const buildings = [];
  const npcs = [];
  const waypoints = [];

  function random(seed) {
    let value = seed % 2147483647;
    return () => (value = value * 16807 % 2147483647) / 2147483647;
  }
  const rand = random(2525);

  function makeWorld() {
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        const cx = gx * world.block;
        const cz = gz * world.block;
        if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1 && rand() > 0.35) continue;
        const bw = 100 + rand() * 65;
        const bd = 100 + rand() * 65;
        buildings.push({
          x: cx + (rand() - 0.5) * 90,
          z: cz + (rand() - 0.5) * 90,
          w: bw,
          d: bd,
          h: 55 + rand() * 170,
          color: palette[Math.floor(rand() * palette.length)]
        });
      }
    }

    for (let i = 0; i < 38; i++) {
      const side = i % 4;
      let x, z;
      if (side === 0) { x = (rand() - 0.5) * world.size; z = -world.size / 2 + 80; }
      if (side === 1) { x = (rand() - 0.5) * world.size; z = world.size / 2 - 80; }
      if (side === 2) { x = -world.size / 2 + 80; z = (rand() - 0.5) * world.size; }
      if (side === 3) { x = world.size / 2 - 80; z = (rand() - 0.5) * world.size; }
      npcs.push({ x, z, angle: rand() * Math.PI * 2, speed: 18 + rand() * 18, turn: rand() * 4,
        shirt: ['#df7c78','#7fb3d5','#dac66e','#91c796','#ad94ca'][i % 5], name: ['ユウ','ミナ','レイ','ソラ','ナオ'][i % 5] });
    }

    waypoints.push({ x: 420, z: 420, label: 'オレンジ・ストリート' });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
  }

  function project(wx, wy, wz) {
    const dx = wx - player.x;
    const dz = wz - player.z;
    const cs = Math.cos(-player.angle), sn = Math.sin(-player.angle);
    const rx = dx * cs - dz * sn;
    const rz = dx * sn + dz * cs;
    if (rz < 5) return null;
    const horizon = height * (0.5 + player.pitch);
    const focal = Math.min(width, height) * 0.82;
    const sx = width * 0.5 + rx / rz * focal;
    const sy = horizon - wy / rz * focal;
    const scale = focal / rz;
    return { x: sx, y: sy, scale, depth: rz };
  }

  function drawSky() {
    const hour = (gameTime / 60) % 24;
    const sunset = hour > 17.5 && hour < 20;
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, sunset ? '#5d6688' : '#7aa5bc');
    grad.addColorStop(.55, sunset ? '#d39779' : '#b8ccd1');
    grad.addColorStop(1, '#d5bea2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#f9dba388';
    ctx.beginPath(); ctx.arc(width * .72, height * .18, 38, 0, Math.PI * 2); ctx.fill();
  }

  function drawGround() {
    ctx.fillStyle = '#73786c';
    ctx.fillRect(0, height * .5, width, height * .5);

    // 道路を格子状に描画
    ctx.save();
    ctx.translate(width * .5, height * (0.5 + player.pitch));
    const step = 280;
    const gridOffsetX = ((-player.x % step) / 1);
    const gridOffsetY = ((-player.z % step) / 1);
    ctx.restore();

    const horizon = height * (0.5 + player.pitch);
    const roadWidth = Math.min(width * 0.7, 900);
    ctx.fillStyle = '#30343a';
    ctx.beginPath();
    ctx.moveTo(width * .5 - roadWidth * .08, horizon);
    ctx.lineTo(width * .5 - roadWidth * .5, height);
    ctx.lineTo(width * .5 + roadWidth * .5, height);
    ctx.lineTo(width * .5 + roadWidth * .08, horizon);
    ctx.fill();
  }

  function drawBuilding(b) {
    const points = [
      project(b.x-b.w/2, 0, b.z-b.d/2), project(b.x+b.w/2, 0, b.z-b.d/2),
      project(b.x+b.w/2, b.h, b.z-b.d/2), project(b.x-b.w/2, b.h, b.z-b.d/2),
      project(b.x-b.w/2, 0, b.z+b.d/2), project(b.x+b.w/2, 0, b.z+b.d/2),
      project(b.x+b.w/2, b.h, b.z+b.d/2), project(b.x-b.w/2, b.h, b.z+b.d/2)
    ];
    if (points.some(p => p && p.x > -500 && p.x < width + 500)) {
      const near = points.filter(Boolean).sort((a,b) => b.depth-a.depth)[0];
      if (!near || near.depth > 1600) return;
      ctx.fillStyle = b.color;
      ctx.strokeStyle = '#252932'; ctx.lineWidth = 2;
      ctx.beginPath();
      const visible = points.map(p => p || {x:0,y:0});
      ctx.moveTo(visible[0].x,visible[0].y); ctx.lineTo(visible[1].x,visible[1].y);
      ctx.lineTo(visible[2].x,visible[2].y); ctx.lineTo(visible[3].x,visible[3].y); ctx.closePath(); ctx.fill();ctx.stroke();

      ctx.fillStyle = '#dce7a81f';
      for (let floor = 25; floor < b.h; floor += 28) {
        const l = project(b.x-b.w/2+8,floor,b.z-b.d/2-.5);
        const r = project(b.x+b.w/2-8,floor,b.z-b.d/2-.5);
        if (l && r) { ctx.fillRect(l.x, l.y, r.x-l.x, Math.max(2,l.scale*5)); }
      }
    }
  }

  function drawNPC(npc) {
    const bottom = project(npc.x, 0, npc.z);
    const top = project(npc.x, 62, npc.z);
    if (!bottom || !top || bottom.depth > 1000) return;
    const s = bottom.scale;
    ctx.fillStyle = '#20232a';
    ctx.beginPath(); ctx.ellipse(bottom.x, bottom.y+2*s, 7*s, 2*s, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#7a5a43'; ctx.beginPath(); ctx.arc(bottom.x, top.y-8*s, 7*s, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = npc.shirt;
    ctx.fillRect(bottom.x-7*s, top.y+s*2, 14*s, 34*s);
  }

  function drawWaypoint(w) {
    const p = project(w.x, 0, w.z);
    if (!p || p.depth > 1300) return;
    ctx.strokeStyle = '#82d8f7'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x,p.y,14*p.scale/2,0,Math.PI*2); ctx.stroke();
  }

  function updateNPC(dt) {
    for (const npc of npcs) {
      npc.turn -= dt;
      if (npc.turn <= 0) { npc.angle += (rand()-.5)*2.2; npc.turn = 2+rand()*5; }
      npc.x += Math.cos(npc.angle)*npc.speed*dt;
      npc.z += Math.sin(npc.angle)*npc.speed*dt;
      if (Math.abs(npc.x)>1400) npc.angle=Math.PI-npc.angle;
      if (Math.abs(npc.z)>1400) npc.angle=-npc.angle;
      for (const b of buildings) {
        if (Math.abs(npc.x-b.x)<b.w/2+12 && Math.abs(npc.z-b.z)<b.d/2+12) {
          npc.angle += Math.PI*.65; npc.turn=1;
        }
      }
    }
  }

  function movePlayer(dt) {
    let forward = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - touchMove.y;
    let strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touchMove.x;
    if (touchMove.active) { forward -= touchMove.y; strafe += touchMove.x; }
    const len = Math.hypot(forward, strafe);
    if (len > 0.01) {
      forward /= len; strafe /= len;
      const runningBoost = keys.ShiftLeft || keys.ShiftRight || runButton.dataset.active === 'true' ? 1.8 : 1;
      const speed = 110 * runningBoost;
      const dx = (Math.cos(player.angle)*forward + Math.sin(player.angle)*strafe)*speed*dt;
      const dz = (Math.sin(player.angle)*forward - Math.cos(player.angle)*strafe)*speed*dt;
      const nx = player.x+dx, nz=player.z+dz;
      let blocked=false;
      for (const b of buildings) {
        if (Math.abs(nx-b.x)<b.w/2+player.radius && Math.abs(nz-b.z)<b.d/2+player.radius) blocked=true;
      }
      if (!blocked && Math.abs(nx)<1450) player.x=nx;
      if (!blocked && Math.abs(nz)<1450) player.z=nz;
      player.speed=speed;
    } else player.speed=0;
  }

  function closestNPC() {
    let result=null, nearest=48;
    for (const npc of npcs) {
      const d=Math.hypot(npc.x-player.x,npc.z-player.z);
      if(d<nearest){nearest=d;result=npc}
    }
    return result;
  }

  function interact() {
    if (!running || talkCooldown>0) return;
    const npc=closestNPC();
    if(npc){
      const lines=[`${npc.name}：「今日は静かな夜だね」`,`${npc.name}：「桟橋の方に不思議な看板が出てるよ」`,`${npc.name}：「あんまり夜更かししすぎないで」`,`${npc.name}：「街は広いけど、道だけは覚えておこう」`];
      showDialogue(lines[Math.floor(rand()*lines.length)]);
      talkCooldown=.8;
    }else showDialogue('近くに話せる人はいない');
  }

  function showDialogue(text){dialogue.textContent=text;dialogue.classList.add('show');clearTimeout(showDialogue.timer);showDialogue.timer=setTimeout(()=>dialogue.classList.remove('show'),2600)}

  function updateHUD(){
    const target=waypoints[0];
    const d=Math.hypot(target.x-player.x,target.z-player.z);
    distanceEl.textContent=`${Math.round(d)} m`;
    const npc=closestNPC();
    prompt.style.opacity=npc?'1':'0'; prompt.textContent=npc?'E：話しかける':'';
  }

  function render(){
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,width,height);
    drawSky(); drawGround();

    const renderables=[];
    for(const b of buildings){
      const dx=b.x-player.x,dz=b.z-player.z; const d=Math.hypot(dx,dz);
      if(d<1500)renderables.push({type:'building',depth:d,item:b});
    }
    for(const npc of npcs){
      const d=Math.hypot(npc.x-player.x,npc.z-player.z);
      if(d<1000)renderables.push({type:'npc',depth:d,item:npc});
    }
    renderables.sort((a,b)=>b.depth-a.depth);
    for(const r of renderables){if(r.type==='building')drawBuilding(r.item);else drawNPC(r.item)}
    for(const w of waypoints)drawWaypoint(w);
  }

  function tick(now){
    const dt=Math.min((now-lastTime)/1000,.05); lastTime=now;
    if(running){
      movePlayer(dt); updateNPC(dt); talkCooldown=Math.max(0,talkCooldown-dt);
      gameTime=(gameTime+dt*3)%1440;
      const h=Math.floor(gameTime/60),m=Math.floor(gameTime%60);
      clockEl.textContent=`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
      updateHUD();
    }
    render();
    requestAnimationFrame(tick);
  }

  window.addEventListener('resize',resize);
  window.addEventListener('keydown',e=>{keys[e.code]=true;if(e.code==='KeyE')interact()});
  window.addEventListener('keyup',e=>{keys[e.code]=false});
  canvas.addEventListener('click',()=>{if(running && !pointerLocked && matchMedia('(pointer:fine)').matches)canvas.requestPointerLock()});
  document.addEventListener('pointerlockchange',()=>{pointerLocked=document.pointerLockElement===canvas});
  document.addEventListener('mousemove',e=>{if(pointerLocked){player.angle+=e.movementX*.0025;player.pitch=Math.max(-.35,Math.min(.25,player.pitch-e.movementY*.0015))}});

  stick.addEventListener('pointerdown',e=>{touchMove.active=true;stick.setPointerCapture(e.pointerId);updateStick(e)});
  stick.addEventListener('pointermove',e=>{if(touchMove.active)updateStick(e)});
  stick.addEventListener('pointerup',()=>{touchMove.active=false;touchMove.x=0;touchMove.y=0;knob.style.transform='translate(0,0)'});
  function updateStick(e){const r=stick.getBoundingRect();const cx=r.left+r.width/2,cy=r.top+r.height/2;let x=e.clientX-cx,y=e.clientY-cy;const l=Math.hypot(x,y),m=38;if(l>m){x=x/l*m;y=y/l*m}touchMove.x=x/m;touchMove.y=y/m;knob.style.transform=`translate(${x}px,${y}px)`}

  canvas.addEventListener('touchstart',e=>{if(e.touches.length===1){const t=e.touches[0];touchLook={x:t.clientX,y:t.clientY}}},{passive:true});
  canvas.addEventListener('touchmove',e=>{if(touchLook&&e.touches.length){const t=e.touches[0];const dx=t.clientX-touchLook.x,dy=t.clientY-touchLook.y;player.angle+=dx*.006;player.pitch=Math.max(-.35,Math.min(.25,player.pitch-dy*.003));touchLook.x=t.clientX;touchLook.y=t.clientY}},{passive:true});
  runButton.addEventListener('pointerdown',()=>runButton.dataset.active='true');
  runButton.addEventListener('pointerup',()=>runButton.dataset.active='false');
  runButton.addEventListener('pointercancel',()=>runButton.dataset.active='false');
  interactButton.addEventListener('click',interact);

  startButton.addEventListener('click',()=>{running=true;startScreen.classList.add('hidden');showDialogue('ようこそネオン・ディストリクトへ');});

  makeWorld(); resize(); objective.textContent='街を探索しよう'; wanted.textContent='☆☆☆☆☆';
  requestAnimationFrame(tick);
})();
