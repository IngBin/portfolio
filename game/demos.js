// 게임 화면이 아니라 동작 규칙만 옮긴 설명용 데모 두 개.
// 각 데모는 상태(모델)와 그리기(뷰)를 나누고, 입력은 아래쪽에서 연결한다.

/* ---------- 몬스터빌리지: 장비 장착과 해제 ---------- */

const BASE_ATTACK = 10;
const SWORD_ATTACK = 5;

class EquipModel {
  constructor(onChange) {
    this.onChange = onChange;
    this.reset(false);
  }

  reset(subtractsFirst) {
    this.subtractsFirst = subtractsFirst;
    this.slot = null;
    this.attack = BASE_ATTACK;
    this.log = [];
    this.onChange(this);
  }

  get isWrong() {
    return this.attack !== BASE_ATTACK + this.slotAttack();
  }

  // 능력치는 슬롯에 있는 장비를 보고 계산한다.
  slotAttack() {
    return this.slot ? this.slot.attack : 0;
  }

  toggle() {
    if (this.slot) this.unequip();
    else this.equip();
    this.onChange(this);
  }

  equip() {
    this.slot = { attack: SWORD_ATTACK };
    this.attack += this.slotAttack();
    this.log = [{ text: '슬롯에 장비 넣기' }, { text: `능력치 더하기 +${SWORD_ATTACK}` }];
  }

  unequip() {
    this.log = [];
    const steps = [() => this.clearSlot(), () => this.subtract()];
    if (this.subtractsFirst) steps.reverse();
    steps.forEach((step) => step());
  }

  clearSlot() {
    this.slot = null;
    this.log.push({ text: '슬롯 비우기' });
  }

  subtract() {
    const amount = this.slotAttack();
    this.attack -= amount;
    this.log.push(amount
      ? { text: `능력치 빼기 -${amount}` }
      : { text: '능력치 빼기 0 (이미 빈 슬롯)', warn: true });
  }
}

function setupEquipDemo(root) {
  const slot = root.querySelector('[data-slot]');
  const attack = root.querySelector('[data-attack]');
  const press = root.querySelector('[data-press]');
  const log = root.querySelector('[data-log]');

  const model = new EquipModel((m) => {
    slot.classList.toggle('empty', !m.slot);
    attack.textContent = m.attack;
    attack.parentElement.classList.toggle('wrong', m.isWrong);
    press.textContent = m.slot ? '빼기' : '끼우기';
    log.replaceChildren(...m.log.map((line, i) => {
      const li = document.createElement('li');
      li.textContent = `${i + 1}. ${line.text}`;
      li.classList.toggle('warn', Boolean(line.warn));
      return li;
    }));
  });

  press.addEventListener('click', () => model.toggle());
  root.querySelectorAll('input[type=radio]').forEach((radio) => {
    radio.addEventListener('change', () => model.reset(radio.value === 'after'));
  });
  model.reset(root.querySelector('input[type=radio]:checked').value === 'after');
}

/* ---------- Parallel: 배회 귀신과 석상 귀신 ---------- */

const ROOM = { w: 20, h: 11 };
const PLAYER_SPEED = 4;
const deg = (d) => (d * Math.PI) / 180;
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function canSee(viewer, target, view) {
  if (distance(viewer, target) > view.range) return false;
  const toTarget = Math.atan2(target.y - viewer.y, target.x - viewer.x);
  return Math.abs(angleDiff(toTarget, viewer.angle)) < view.half;
}

function walk(body, goal, speed, dt) {
  const d = distance(body, goal);
  const step = Math.min(d, speed * dt);
  if (d < 0.001) return;
  body.x += ((goal.x - body.x) / d) * step;
  body.y += ((goal.y - body.y) / d) * step;
}

// 정해진 지점을 돌다가, 귀신의 시야에 플레이어가 들어오면 쫓아간다.
class ProwlGhost {
  constructor() {
    this.x = 15; this.y = 2.5; this.angle = Math.PI;
    this.points = [{ x: 5, y: 2.5 }, { x: 5, y: 8.5 }, { x: 16, y: 8.5 }, { x: 16, y: 2.5 }];
    this.next = 0;
    this.view = { half: deg(32), range: 7 };
    this.catchRange = 1.4;
  }
  update(player, dt) {
    const chasing = canSee(this, player, this.view);
    const goal = chasing ? player : this.points[this.next];
    const want = Math.atan2(goal.y - this.y, goal.x - this.x);
    const turn = angleDiff(want, this.angle);
    this.angle += Math.sign(turn) * Math.min(Math.abs(turn), deg(120) * dt);
    walk(this, goal, 1.5, dt);
    if (!chasing && distance(this, goal) < 0.1) this.next = (this.next + 1) % this.points.length;
    return chasing ? '플레이어를 보고 쫓아오는 중' : '정해진 길을 도는 중';
  }
  canCatch(player) { return canSee(this, player, this.view); }
}

// 플레이어 화면에 보이는 동안 멈추고, 보이지 않으면 플레이어와 같은 속도로 다가온다.
class StatueGhost {
  constructor() {
    this.x = 17; this.y = 5.5; this.angle = Math.PI;
    this.view = null;
    this.catchRange = 0.8;
  }
  update(player, dt, playerView) {
    if (canSee(player, this, playerView)) return '플레이어가 보고 있어 멈춤';
    this.angle = Math.atan2(player.y - this.y, player.x - this.x);
    walk(this, player, PLAYER_SPEED, dt);
    return '보지 않는 사이 다가오는 중';
  }
  canCatch(player, playerView) { return !canSee(player, this, playerView); }
}

class GhostRoom {
  constructor(kind) {
    this.kind = kind;
    this.playerView = { half: deg(35), range: 40 };
    this.reset();
  }
  reset() {
    this.player = { x: 3.5, y: 5.5, angle: 0 };
    this.goal = null;
    this.keys = { x: 0, y: 0 };
    this.ghost = this.kind === 'statue' ? new StatueGhost() : new ProwlGhost();
    this.caught = false;
    this.status = '바닥을 누르면 그쪽으로 걸어갑니다';
  }
  update(dt) {
    if (this.caught) return;
    const p = this.player;
    const goal = this.keys.x || this.keys.y ? { x: p.x + this.keys.x, y: p.y + this.keys.y } : this.goal;
    if (goal && distance(p, goal) > 0.05) {
      p.angle = Math.atan2(goal.y - p.y, goal.x - p.x);
      walk(p, goal, PLAYER_SPEED, dt);
      p.x = Math.min(ROOM.w - 0.5, Math.max(0.5, p.x));
      p.y = Math.min(ROOM.h - 0.5, Math.max(0.5, p.y));
    }
    this.status = this.ghost.update(p, dt, this.playerView);
    if (distance(p, this.ghost) < this.ghost.catchRange && this.ghost.canCatch(p, this.playerView)) {
      this.caught = true;
      this.status = '잡혔습니다. 바닥을 누르면 다시 시작합니다';
    }
  }
}

function drawRoom(canvas, room) {
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round((canvas.clientWidth * ROOM.h / ROOM.w) * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext('2d');
  g.setTransform(width / ROOM.w, 0, 0, width / ROOM.w, 0, 0);
  g.fillStyle = '#171c1a';
  g.fillRect(0, 0, ROOM.w, ROOM.h);

  g.strokeStyle = '#222a27';
  g.lineWidth = 0.04;
  g.beginPath();
  for (let x = 1; x < ROOM.w; x++) { g.moveTo(x, 0); g.lineTo(x, ROOM.h); }
  for (let y = 1; y < ROOM.h; y++) { g.moveTo(0, y); g.lineTo(ROOM.w, y); }
  g.stroke();

  const cone = (b, view, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(b.x, b.y);
    g.arc(b.x, b.y, view.range, b.angle - view.half, b.angle + view.half);
    g.fill();
  };
  const { player, ghost } = room;
  cone(player, room.playerView, 'rgba(214,226,216,.13)');
  if (ghost.view) cone(ghost, ghost.view, 'rgba(226,58,46,.24)');

  if (room.goal && !room.caught) {
    g.strokeStyle = 'rgba(255,122,61,.7)';
    g.lineWidth = 0.07;
    g.beginPath(); g.arc(room.goal.x, room.goal.y, 0.28, 0, 7); g.stroke();
  }

  g.fillStyle = '#ff7a3d';
  g.beginPath(); g.arc(player.x, player.y, 0.42, 0, 7); g.fill();

  if (room.kind === 'statue') {
    g.fillStyle = '#b9bfba';
    g.fillRect(ghost.x - 0.42, ghost.y - 0.42, 0.84, 0.84);
  } else {
    g.fillStyle = '#e23a2e';
    g.beginPath(); g.arc(ghost.x, ghost.y, 0.46, 0, 7); g.fill();
  }
}

function setupGhostDemo(root) {
  const canvas = root.querySelector('canvas');
  const status = root.querySelector('[data-status]');
  let room = new GhostRoom(root.querySelector('input:checked').value);
  let started = false;
  let visible = false;
  let frame = 0;
  let last = 0;

  const render = () => {
    drawRoom(canvas, room);
    if (status.textContent !== room.status) status.textContent = room.status;
  };
  const tick = (now) => {
    room.update(Math.min(0.05, (now - last) / 1000));
    last = now;
    render();
    frame = started && visible && !room.caught ? requestAnimationFrame(tick) : 0;
  };
  // 눌러서 시작한 뒤에만, 화면에 보이는 동안만 움직인다.
  const resume = () => {
    if (frame || !started || !visible || room.caught) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const begin = () => {
    if (room.caught) room.reset();
    started = true;
  };

  const pointTo = (e) => {
    const box = canvas.getBoundingClientRect();
    room.goal = {
      x: ((e.clientX - box.left) / box.width) * ROOM.w,
      y: ((e.clientY - box.top) / box.height) * ROOM.h,
    };
  };
  canvas.addEventListener('click', (e) => { begin(); pointTo(e); resume(); });

  const arrows = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] };
  canvas.addEventListener('keydown', (e) => {
    const arrow = arrows[e.key];
    if (!arrow) return;
    e.preventDefault();
    if (room.caught && e.repeat) return;
    begin();
    room.goal = null;
    room.keys[arrow[0]] = arrow[1];
    resume();
  });
  canvas.addEventListener('keyup', (e) => {
    const arrow = arrows[e.key];
    if (arrow && room.keys[arrow[0]] === arrow[1]) room.keys[arrow[0]] = 0;
  });
  canvas.addEventListener('blur', () => { room.keys = { x: 0, y: 0 }; });

  root.querySelectorAll('input[type=radio]').forEach((radio) => {
    radio.addEventListener('change', () => {
      room = new GhostRoom(radio.value);
      started = false;
      render();
    });
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  }).observe(canvas);
  new ResizeObserver(render).observe(canvas);
}

document.querySelectorAll('[data-demo=equip]').forEach(setupEquipDemo);
document.querySelectorAll('[data-demo=ghost]').forEach(setupGhostDemo);
