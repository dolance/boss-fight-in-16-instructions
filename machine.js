export const LIMITS = Object.freeze({ slots: 16, scratch: 16, steps: 32, turns: 24 });

export const OPCODES = Object.freeze({
  LDI: 0x01, ADDI: 0x02, LOAD: 0x03, STORE: 0x04,
  SENSE: 0x05, JNZ: 0x06, JMP: 0x07, ACT: 0x08,
});
export const SENSORS = Object.freeze({ ATTACK: 0, JAM: 1, READY: 2, HP: 3, BOSS: 4 });
export const ACTIONS = Object.freeze({ STRIKE: 0, GUARD: 1, CHARGE: 2, POWER: 3, REPAIR: 4 });
export const STATUS_ADDRESS = 0xf0;
const statusLabel = 'Status 0xF0';

export const BOSS = Object.freeze({
  warden: Object.freeze({
    name: 'Iron Warden', maxHp: 10,
    pattern: Object.freeze(['OPEN', 'ATTACK', 'OPEN', 'OPEN']),
  }),
  scramble: Object.freeze({
    name: 'Scramble', maxHp: 14,
    pattern: Object.freeze(['OPEN', 'ATTACK', 'OPEN', 'SCRAMBLE']),
  }),
});

const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
export { hex };
const mnemonics = Object.keys(OPCODES);
const branch = (operation) => operation === 'JNZ' || operation === 'JMP';

export class AssemblyError extends Error {
  constructor(line, message) {
    super('Line ' + line + ': ' + message);
    this.name = 'AssemblyError';
    this.line = line;
  }
}

function literal(token, line) {
  if (!/^(?:[0-9]+|0X[0-9A-F]+)$/.test(token)) {
    throw new AssemblyError(line, 'Expected a decimal or hexadecimal byte, got ' + token + '.');
  }
  const value = Number(token);
  if (value > 0xff) throw new AssemblyError(line, 'Byte must be between 0 and 255.');
  return value;
}

export function assemble(source) {
  const labels = new Map();
  const instructions = [];

  for (const [index, lineText] of source.split(/\r?\n/).entries()) {
    let code = lineText.split('#', 1)[0].trim().toUpperCase();
    if (!code) continue;
    const line = index + 1;
    const label = code.match(/^([A-Z_][A-Z0-9_]*):\s*/);
    if (label) {
      if (labels.has(label[1])) throw new AssemblyError(line, 'Duplicate label ' + label[1] + '.');
      labels.set(label[1], instructions.length * 2);
      code = code.slice(label[0].length);
      if (!code) continue;
    }

    const [operation, operand, extra] = code.split(/\s+/);
    if (!Object.hasOwn(OPCODES, operation)) {
      throw new AssemblyError(line, 'Unknown instruction ' + operation + '.');
    }
    if (!operand || extra) throw new AssemblyError(line, operation + ' requires one operand.');
    if (instructions.length === LIMITS.slots) {
      throw new AssemblyError(line, 'Program exceeds ' + LIMITS.slots + ' instruction slots.');
    }
    instructions.push({ operation, operand, line });
  }

  if (!instructions.length) throw new AssemblyError(1, 'Enter at least one instruction.');
  const bytes = new Uint8Array(instructions.length * 2);

  instructions.forEach(({ operation, operand, line }, index) => {
    let value;
    if (branch(operation)) {
      if (!labels.has(operand)) throw new AssemblyError(line, 'Undefined label ' + operand + '.');
      value = labels.get(operand);
      if (value >= bytes.length) throw new AssemblyError(line, 'Label ' + operand + ' has no instruction.');
    } else if (operation === 'SENSE' || operation === 'ACT') {
      const names = operation === 'SENSE' ? SENSORS : ACTIONS;
      if (!Object.hasOwn(names, operand)) {
        throw new AssemblyError(line, 'Expected one of ' + Object.keys(names).join(', ') + '.');
      }
      value = names[operand];
    } else {
      value = literal(operand, line);
      if ((operation === 'LOAD' || operation === 'STORE') && value >= LIMITS.scratch) {
        throw new AssemblyError(line, 'Scratch address must be between 0x00 and 0x0F.');
      }
    }
    bytes[index * 2] = OPCODES[operation];
    bytes[index * 2 + 1] = value;
  });

  return { bytes, lines: instructions.map(({ line }) => line) };
}

export function decode(bytes, pc) {
  if (!Number.isInteger(pc) || pc < 0 || pc % 2 || pc + 1 >= bytes.length) {
    throw new Error('No instruction at address 0x' + hex(pc) + '.');
  }
  const opcode = bytes[pc];
  const operand = bytes[pc + 1];
  const operation = mnemonics[opcode - 1];
  if (!operation) throw new Error('Unknown opcode 0x' + hex(opcode) + '.');

  let display = '0x' + hex(operand);
  if (operation === 'SENSE' || operation === 'ACT') {
    display = Object.keys(operation === 'SENSE' ? SENSORS : ACTIONS)[operand];
    if (!display) throw new Error('Invalid ' + operation + ' operand 0x' + hex(operand) + '.');
  } else if (branch(operation) && (operand % 2 || operand >= bytes.length)) {
    throw new Error('Invalid branch address 0x' + hex(operand) + '.');
  } else if ((operation === 'LOAD' || operation === 'STORE') && operand >= LIMITS.scratch) {
    throw new Error('Invalid scratch address 0x' + hex(operand) + '.');
  }
  return { operation, operand, bytes: [opcode, operand], text: operation + ' ' + display };
}

export class Battle {
  constructor(program, bossId = 'warden') {
    if (!Object.hasOwn(BOSS, bossId)) throw new Error('Unknown encounter.');
    this.boss = BOSS[bossId];
    this.bytes = Uint8Array.from(program.bytes);
    this.lines = [...program.lines];
    this.trace = [];
    this.checkpoints = [];
    this.state = {
      turn: 1, pc: 0, a: 0, memory: new Uint8Array(256),
      hp: 8, bossHp: this.boss.maxHp, charge: 0,
      tell: this.boss.pattern[0], steps: 0, pending: true, outcome: 'playing',
    };
  }

  record(kind, message, details = {}) {
    const s = this.state;
    this.trace.push({
      index: this.trace.length, turn: s.turn, kind, message,
      pc: s.pc, a: s.a, hp: s.hp, bossHp: s.bossHp, charge: s.charge,
      jam: s.memory[STATUS_ADDRESS],
      scratch: Array.from(s.memory.subarray(0, LIMITS.scratch)), tell: s.tell, ...details,
    });
  }

  beginTurn() {
    const s = this.state;
    this.checkpoints.push({
      state: { ...s, memory: s.memory.slice() },
      traceLength: this.trace.length,
    });
    s.pending = false;
    this.record('tell', 'Boss intent: ' + s.tell + '.');
    if (s.tell === 'SCRAMBLE') {
      const before = s.memory[STATUS_ADDRESS];
      s.memory[STATUS_ADDRESS] = 1;
      this.record('scramble', 'Charged strike disabled.', {
        change: { target: statusLabel, before, after: 1, writer: 'Boss' },
      });
    }
  }

  fault(message) {
    this.state.outcome = 'fault';
    this.record('fault', message);
  }

  step() {
    const s = this.state;
    if (s.outcome !== 'playing') return;
    if (s.pending) this.beginTurn();
    if (s.steps >= LIMITS.steps) {
      this.fault('Turn limit: ' + LIMITS.steps + ' instructions executed without an ACT.');
      return;
    }

    const address = s.pc;
    let instruction;
    try {
      instruction = decode(this.bytes, address);
    } catch (error) {
      this.fault(error.message);
      return;
    }

    const { operation, operand } = instruction;
    const before = s.a;
    let change;
    let combatAction;
    let branchMessage = '';
    s.steps += 1;
    s.pc += 2;

    switch (operation) {
      case 'LDI': s.a = operand; break;
      case 'ADDI': s.a = (s.a + operand) & 0xff; break;
      case 'LOAD': s.a = s.memory[operand]; break;
      case 'STORE':
        change = { target: 'RAM 0x' + hex(operand), before: s.memory[operand], after: s.a, writer: 'Fighter' };
        s.memory[operand] = s.a;
        break;
      case 'SENSE':
        s.a = [Number(s.tell === 'ATTACK'), s.memory[STATUS_ADDRESS], Number(s.charge === 2), s.hp, s.bossHp][operand];
        break;
      case 'JNZ':
        if (s.a) s.pc = operand;
        branchMessage = s.a ? ' · taken' : ' · skipped';
        break;
      case 'JMP': s.pc = operand; break;
      case 'ACT': combatAction = Object.keys(ACTIONS)[operand]; break;
    }
    if (s.a !== before) change = { target: 'A', before, after: s.a, writer: 'Fighter' };
    this.record('instruction', instruction.text + branchMessage, {
      address, line: this.lines[address / 2], bytes: instruction.bytes, change,
    });
    if (combatAction) this.resolveTurn(combatAction);
  }

  resolveTurn(action) {
    const s = this.state;
    let message;
    let change;
    if (s.tell === 'ATTACK') {
      if (action === 'GUARD') {
        message = 'Guard blocked the boss attack.';
      } else {
        s.hp = Math.max(0, s.hp - 4);
        message = action + ' was interrupted. Fighter lost 4 HP.';
      }
    } else {
      switch (action) {
        case 'STRIKE':
          s.bossHp = Math.max(0, s.bossHp - 2);
          message = 'Quick strike dealt 2 damage.';
          break;
        case 'GUARD':
          message = 'The fighter guarded.';
          break;
        case 'CHARGE':
          s.charge = Math.min(2, s.charge + 1);
          message = 'Charge is now ' + s.charge + '/2.';
          break;
        case 'POWER':
          if (s.memory[STATUS_ADDRESS]) {
            message = 'Powered strike failed. Charged strike is disabled.';
          } else if (s.charge < 2) {
            message = 'Powered strike failed. Two charge points are required.';
          } else {
            s.charge = 0;
            s.bossHp = Math.max(0, s.bossHp - 6);
            message = 'Powered strike dealt 6 damage.';
          }
          break;
        case 'REPAIR': {
          const before = s.memory[STATUS_ADDRESS];
          s.memory[STATUS_ADDRESS] = 0;
          message = before ? 'Repair cleared the jam and preserved charge.' : 'Repair found no jam.';
          change = { target: statusLabel, before, after: 0, writer: 'Fighter' };
          break;
        }
      }
    }

    this.record('action', message, { action, change });
    if (!s.bossHp) s.outcome = 'victory';
    else if (!s.hp) s.outcome = 'defeat';
    else if (s.turn === LIMITS.turns) s.outcome = 'timeout';

    if (s.outcome !== 'playing') {
      const results = { victory: 'Victory.', defeat: 'Defeat.', timeout: 'Fight ended at the 24-turn limit.' };
      this.record('result', results[s.outcome]);
      return;
    }
    s.turn += 1;
    s.steps = 0;
    s.tell = this.boss.pattern[(s.turn - 1) % this.boss.pattern.length];
    s.pending = true;
  }

  stepTurn() {
    const turn = this.state.turn;
    while (this.state.outcome === 'playing' && this.state.turn === turn) this.step();
  }

  rewindTurn() {
    const checkpoint = this.checkpoints.pop();
    if (!checkpoint) return false;
    this.state = checkpoint.state;
    this.trace.length = checkpoint.traceLength;
    return true;
  }
}
