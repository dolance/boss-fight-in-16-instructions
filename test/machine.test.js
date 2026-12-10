import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, LIMITS, STATUS_ADDRESS, assemble, decode } from '../machine.js';
import { EXAMPLES } from '../examples.js';

function example(id, encounter) {
  return new Battle(assemble(EXAMPLES.find((item) => item.id === id).source), encounter);
}

function finish(battle) {
  while (battle.state.outcome === 'playing') battle.stepTurn();
}

test('assembles known bytes, resolves a forward byte address, and tracks source lines', () => {
  const source = ['# demo', 'loop:', 'LDI 0xFE', 'ADDI 3', 'JNZ Finish', 'JMP loop', 'finish: ACT GUARD'].join('\n');
  const program = assemble(source);
  assert.deepEqual([...program.bytes], [1, 254, 2, 3, 6, 8, 7, 0, 8, 1]);
  assert.deepEqual(program.lines, [3, 4, 5, 6, 7]);
  assert.equal(decode(program.bytes, 4).text, 'JNZ 0x08');
});

test('assembler rejects malformed or out-of-range input with source line numbers', () => {
  const cases = [
    ['JMP missing', /Line 1: Undefined label/],
    ['JMP end\nend:', /Line 1: Label END has no instruction/],
    ['loop: LDI 1\nloop: JMP loop', /Line 2: Duplicate label/],
    ['LDI 256', /Line 1: Byte/],
    ['LDI -1', /Line 1: Expected a decimal/],
    ['STORE 0xF0', /Line 1: Scratch address/],
    ['SENSE PHASE', /Line 1: Expected one of/],
    ['ACT MAGIC', /Line 1: Expected one of/],
    ['JUMP there', /Line 1: Unknown instruction/],
    ['LOAD 0 extra', /Line 1: LOAD requires one operand/],
    ['# blank', /Line 1: Enter at least/],
  ];
  for (const [source, expected] of cases) assert.throws(() => assemble(source), expected);
});

test('assembles exactly 16 instructions into 32 bytes', () => {
  assert.equal(assemble('ACT GUARD\n'.repeat(LIMITS.slots)).bytes.length, 32);
});

test('rejects a 17th instruction on line 17', () => {
  assert.throws(() => assemble('ACT GUARD\n'.repeat(LIMITS.slots + 1)), /Line 17: Program exceeds/);
});

test('VM fetches bytecode, wraps addition, and keeps RAM and PC across turns', () => {
  const program = assemble('LDI 0\nADDI 2\nSTORE 15\nACT GUARD\nLDI 42\nLOAD 15\nACT GUARD');
  program.bytes[1] = 255;
  const fight = new Battle(program);
  program.bytes[1] = 0;
  fight.stepTurn();
  assert.equal(fight.state.a, 1);
  assert.equal(fight.state.memory[15], 1);
  assert.equal(fight.state.pc, 8);
  assert.equal(fight.state.turn, 2);
  assert.deepEqual(fight.trace.find((e) => e.change?.target === 'RAM 0x0F').change,
    { target: 'RAM 0x0F', before: 0, after: 1, writer: 'Fighter' });
  fight.stepTurn();
  assert.equal(fight.state.a, 1);
  assert.equal(fight.state.hp, 8);
});

test('bytecode faults and instruction cap halt the fight cleanly', () => {
  const loop = new Battle(assemble('again: JMP again'));
  loop.stepTurn();
  assert.equal(loop.trace.filter((e) => e.kind === 'instruction').length, 32);
  assert.equal(loop.state.outcome, 'fault');
  assert.match(loop.trace.at(-1).message, /without an ACT/);
  const invalid = new Battle({ bytes: [7, 1], lines: [1] });
  invalid.step();
  assert.equal(invalid.state.outcome, 'fault');
  assert.match(invalid.trace.at(-1).message, /Invalid branch address/);
});

test('tutorial demonstrates the attack loop losing and both branch paths in the winning program', () => {
  const reckless = example('reckless', 'warden');
  finish(reckless);
  assert.equal(reckless.state.outcome, 'defeat');
  assert.equal(reckless.state.turn, 6);
  const quick = example('quick', 'warden');
  finish(quick);
  assert.equal(quick.state.outcome, 'victory');
  assert.equal(quick.state.turn, 7);
  assert.ok(quick.trace.some((e) => e.message === 'JNZ 0x08 · taken'));
  assert.ok(quick.trace.some((e) => e.message === 'JNZ 0x08 · skipped'));
});

test('Scramble jams F0 before the player action and defeats an unprepared charge strategy', () => {
  const fight = example('unprepared', 'scramble');
  finish(fight);
  assert.equal(fight.state.outcome, 'timeout');
  assert.equal(fight.state.turn, 24);
  assert.equal(fight.state.bossHp, 14);
  const event = fight.trace.find((e) => e.kind === 'scramble');
  assert.equal(event.turn, 4);
  assert.deepEqual(event.change, { target: 'Status 0xF0', before: 0, after: 1, writer: 'Boss' });
  assert.equal(fight.trace[event.index + 1].kind, 'instruction');
  assert.ok(fight.trace.some((e) => e.message === 'Powered strike failed. Charged strike is disabled.'));
});

test('guard and strike beats Scramble with the jam still active', () => {
  const quick = example('quick', 'scramble');
  finish(quick);
  assert.equal(quick.state.outcome, 'victory');
  assert.equal(quick.state.turn, 9);
  assert.equal(quick.state.memory[STATUS_ADDRESS], 1);
});

test('repair and power strike clears the jam and beats Scramble', () => {
  const repair = example('repair', 'scramble');
  finish(repair);
  assert.equal(repair.state.outcome, 'victory');
  assert.equal(repair.state.turn, 17);
  const firstRepair = repair.trace.find((e) => e.action === 'REPAIR');
  assert.deepEqual(firstRepair.change, { target: 'Status 0xF0', before: 1, after: 0, writer: 'Fighter' });
  assert.equal(firstRepair.charge, 2);
});

test('rewind restores pre-turn state and produces the same trace on replay', () => {
  const fight = example('repair', 'scramble');
  while (fight.state.turn < 4) fight.stepTurn();
  const start = structuredClone(fight.state);
  fight.stepTurn();
  const completed = structuredClone(fight.trace);
  assert.ok(fight.rewindTurn());
  assert.deepEqual(fight.state, start);
  fight.stepTurn();
  assert.deepEqual(fight.trace, completed);
});
