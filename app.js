import { Battle, BOSS, LIMITS, STATUS_ADDRESS, assemble, decode, hex } from './machine.js';
import { EXAMPLES } from './examples.js';

const byId = (id) => document.getElementById(id);
function write(id, value) {
  const element = byId(id);
  if (element.textContent !== String(value)) element.textContent = value;
}
const source = byId('source');
const examples = byId('examples');
const encounter = byId('encounter');
const traceList = byId('trace-list');
const initialCallout = 'Guard when the boss attacks. Strike when it’s open.';
const outcomes = {
  playing: 'Fight in progress', victory: 'Victory', defeat: 'Defeat',
  timeout: 'Turn limit reached', fault: 'Program halted',
};

let battle;
let timer = null;
let selectedEvent = null;

function sprite(id, rows) {
  const classes = { '#': 'armor', '+': 'light', '-': 'shade', '*': 'accent', '.': '' };
  const tiles = [...rows.map((row) => row.padEnd(15, '.')).join('')].map((pixel) => {
    const tile = document.createElement('i');
    tile.className = classes[pixel];
    return tile;
  });
  byId(id).replaceChildren(...tiles);
}

sprite('player-sprite', [
  '......----', '.....-####-', '.....-#+#++', '.....-#####', '......-###',
  '..**...**', '.**.**.-###..-', '......-###--###', '.....-#.-##.-#-',
  '....-#..-##', '.......-#.-#', '......-#...-#', '.....-##...-##',
]);
const bossSprites = {
  warden: [
    '......---', '.....-###-', '....-##+#--', '....-##+#--',
    '..---####----', '.-###-##-######', '.-#--####-#####', '.-#.-####-##+##',
    '.+#..-###-#####', '.##..-###.-###', '....-##-##.-#', '....-#..-#', '...-##..-##',
  ],
  scramble: [
    '.......--', '......-##-...*', '.....-####-', '..*.-##++##-', '...-####++##-',
    '....---####--', '..*.-#------#', '...-##------##.*', '..-##-##---###-',
    '..-#.-##-#-##', '.....-#..-###.*', '...*......-#', '...........#',
  ],
};

examples.add(new Option('Custom strategy', 'custom'));
for (const { id, title } of EXAMPLES) examples.add(new Option(title, id));

for (let address = 0; address < LIMITS.scratch; address += 1) {
  const cell = document.createElement('li');
  const name = document.createElement('span');
  const value = document.createElement('code');
  name.textContent = hex(address);
  value.textContent = '00';
  cell.append(name, value);
  byId('scratch').append(cell);
}

function updateLines() {
  const lines = source.value.split('\n');
  write('line-numbers', lines.map((_, index) => String(index + 1).padStart(2, '0')).join('\n'));
  byId('line-numbers').scrollTop = source.scrollTop;
}

function pause() {
  clearTimeout(timer);
  timer = null;
}

function compile() {
  pause();
  selectedEvent = null;
  const status = byId('assembly-status');
  const rows = byId('disassembly');
  rows.replaceChildren();
  status.classList.remove('error');
  try {
    const program = assemble(source.value);
    battle = new Battle(program, encounter.value);
    const slots = program.bytes.length / 2;
    for (let index = 0; index < slots; index += 1) {
      const address = index * 2;
      const instruction = decode(program.bytes, address);
      const row = rows.insertRow();
      row.dataset.address = address;
      for (const value of [hex(address), instruction.bytes.map(hex).join(' '), instruction.text, program.lines[index]]) {
        row.insertCell().textContent = value;
      }
    }
    write('slots', slots + ' / ' + LIMITS.slots + ' slots');
    status.textContent = 'Assembled ' + program.bytes.length + ' bytes.';
  } catch (error) {
    battle = undefined;
    write('slots', '— / ' + LIMITS.slots + ' slots');
    status.textContent = error.message;
    status.classList.add('error');
  }
  draw();
}

function loadExample(id) {
  const entry = EXAMPLES.find((example) => example.id === id);
  if (!entry) return;
  source.value = entry.source;
  examples.value = entry.id;
  updateLines();
  compile();
}

function latest(events, kind) {
  return events.findLast((event) => event.kind === kind);
}

function drawArena(boss, events) {
  const bossSprite = byId('boss-sprite');
  if (bossSprite.dataset.boss !== encounter.value) {
    sprite('boss-sprite', bossSprites[encounter.value]);
    bossSprite.dataset.boss = encounter.value;
  }
  const state = battle?.state;
  const hp = state?.hp ?? 8;
  const bossHp = state?.bossHp ?? boss.maxHp;
  const tell = state?.tell ?? boss.pattern[0];
  const jam = state?.memory[STATUS_ADDRESS] ?? 0;
  const outcome = state?.outcome ?? 'playing';
  const action = latest(events, 'action');
  const scramble = latest(events, 'scramble');
  const terminal = events.at(-1);
  const finishMessage = terminal?.kind === 'fault' || terminal?.kind === 'result'
    ? terminal.message : '';
  const narration = scramble && scramble.turn === state.turn && state.pending === false
    ? 'The boss set status byte F0. Charged strike is disabled.'
    : action?.message || initialCallout;

  byId('arena').dataset.tell = tell;
  write('tell', 'Boss tell · ' + tell[0] + tell.slice(1).toLowerCase());
  write('turn', state?.turn ?? 1);
  write('boss-name', boss.name);
  write('fighter-value', hp + ' / 8');
  write('boss-value', bossHp + ' / ' + boss.maxHp);
  byId('fighter-hp').value = hp;
  byId('boss-hp').max = boss.maxHp;
  byId('boss-hp').value = bossHp;
  write('charge', (state?.charge ?? 0) + ' / 2');
  write('jam', jam ? 'Disabled' : 'Available');
  byId('jam').dataset.active = Boolean(jam);
  write('result', events.length ? outcomes[outcome] : 'Ready to fight');
  write('callout', finishMessage ? [action?.message, finishMessage].filter(Boolean).join(' ') : narration);
  byId('show-event').hidden = !scramble;
}

function drawTrace(events) {
  byId('trace-empty').hidden = events.length > 0;
  if (traceList.children.length > events.length) {
    while (traceList.children.length > events.length) traceList.lastChild.remove();
  }
  for (const event of events.slice(traceList.children.length)) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.index = event.index;
    button.dataset.kind = event.kind;
    button.setAttribute('aria-pressed', 'false');
    const address = event.address === undefined ? '' : ' · ' + hex(event.address);
    button.textContent = 'T' + event.turn + address + ' · ' + event.message;
    item.append(button);
    traceList.append(item);
  }
  const oldSelection = traceList.querySelector('[aria-pressed="true"]');
  oldSelection?.setAttribute('aria-pressed', 'false');
  if (selectedEvent !== null) {
    traceList.children[selectedEvent]?.firstChild.setAttribute('aria-pressed', 'true');
  } else {
    traceList.scrollTop = traceList.scrollHeight;
  }
}

function drawDebugger(events) {
  const event = selectedEvent === null ? undefined : events[selectedEvent];
  const state = event ?? battle?.state;
  const address = event?.address ?? state?.pc;
  write('inspection', event ? 'Inspecting turn ' + event.turn + ', event ' + (event.index + 1) : 'Live machine');
  write('pc', hex(state?.pc ?? 0));
  write('accumulator', hex(state?.a ?? 0));
  write('status-byte', hex(event?.jam ?? battle?.state.memory[STATUS_ADDRESS] ?? 0));
  byId('live').disabled = selectedEvent === null;
  const memory = event?.scratch ?? battle?.state.memory;
  byId('scratch').querySelectorAll('code').forEach((cell, index) => {
    cell.textContent = hex(memory?.[index] ?? 0);
  });
  for (const row of byId('disassembly').rows) {
    row.classList.toggle('current', Number(row.dataset.address) === address);
  }
  drawTrace(events);
  byId('event-detail').hidden = !event;
  if (!event) return;
  write('event-title', event.message);
  const details = [];
  if (event.line) details.push('Source line ' + event.line + ' · Bytes ' + event.bytes.map(hex).join(' '));
  if (event.change) {
    const { target, before, after, writer } = event.change;
    details.push(writer + ' wrote ' + target + ' · ' + hex(before) + ' → ' + hex(after));
  }
  write('event-description', details.join(' · ') || 'PC ' + hex(event.pc) + ' · A ' + hex(event.a));
}

function draw() {
  const events = battle?.trace ?? [];
  if (selectedEvent !== null && selectedEvent >= events.length) selectedEvent = null;
  drawArena(BOSS[encounter.value], events);
  drawDebugger(events);

  const active = timer !== null;
  const stopped = !battle || battle.state.outcome !== 'playing';
  byId('run').disabled = stopped;
  write('run', active ? 'Pause' : 'Run fight');
  byId('step').disabled = active || stopped;
  byId('step-turn').disabled = active || stopped;
  byId('rewind').disabled = active || !battle?.checkpoints.length;
}

function inspect(index, focus) {
  selectedEvent = index;
  draw();
  const entry = traceList.children[index]?.firstChild;
  if (focus && entry) {
    entry.focus({ preventScroll: true });
    entry.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
}

function advance() {
  battle.stepTurn();
  timer = battle.state.outcome === 'playing' ? setTimeout(advance, 350) : null;
  draw();
}

source.addEventListener('input', () => {
  pause();
  battle = undefined;
  selectedEvent = null;
  examples.value = 'custom';
  byId('disassembly').replaceChildren();
  byId('assembly-status').classList.remove('error');
  write('assembly-status', 'Source changed. Assemble to run.');
  write('slots', '— / ' + LIMITS.slots + ' slots');
  updateLines();
  draw();
});
source.addEventListener('scroll', () => { byId('line-numbers').scrollTop = source.scrollTop; });
encounter.addEventListener('change', compile);
examples.addEventListener('change', () => loadExample(examples.value));
byId('assemble').addEventListener('click', compile);
byId('run').addEventListener('click', () => {
  selectedEvent = null;
  if (timer !== null) {
    pause();
    draw();
  } else {
    advance();
  }
});
byId('step').addEventListener('click', () => {
  selectedEvent = null;
  battle.step();
  draw();
});
byId('step-turn').addEventListener('click', () => {
  selectedEvent = null;
  battle.stepTurn();
  draw();
});
byId('rewind').addEventListener('click', () => {
  selectedEvent = null;
  battle.rewindTurn();
  draw();
});
byId('live').addEventListener('click', () => {
  selectedEvent = null;
  draw();
});
traceList.addEventListener('click', (event) => {
  const entry = event.target.closest('[data-index]');
  if (entry) inspect(Number(entry.dataset.index), false);
});
byId('show-event').addEventListener('click', () => {
  const event = latest(battle.trace, 'scramble');
  if (event) inspect(event.index, true);
});

loadExample('reckless');
