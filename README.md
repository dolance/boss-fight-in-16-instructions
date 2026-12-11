# Boss Fight in 16 Instructions

A turn-based programming game for CS 240. **Arena Assembly** is the custom
language I built for the game. Write a strategy in Arena Assembly,
assemble it into bytes, and run it to control your fighter. Scramble
changes status byte `0xF0` mid-fight. Plan for
the jam or find a way to win while your powered strike is disabled.

## Run locally

Requires Node.js 22 or newer. No packages or account are needed to play.

```text
npm start
npm test
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) after starting the
server. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

## Scramble demos

Start the game and choose **Scramble · Status jam** from **Encounter**.
Choose one of the two Arena Assembly programs below from **Example program**.
The game loads and assembles the preset automatically. The full source for
both programs is in [examples.js](examples.js).

### Guard and strike

- **Input** — Select **Guard and strike**. The program uses `SENSE ATTACK`
  and `JNZ guard` to choose between `ACT GUARD` and `ACT STRIKE`.
- **Expected** — Guard against attacks and win with quick strikes even
  while the powered strike is disabled.
- **Run it** — Click **Step turn** four times to see the jam and the
  arena change. Click **Run fight** to continue.
- **Actual** — Victory on turn **9**. Status byte `0xF0` is still `01`,
  and the arena is still corrupted.

### Repair and power strike

- **Input** — Select **Repair and power strike**. The program uses
  `SENSE JAM` and `JNZ repair` to reach `ACT REPAIR`.
- **Expected** — Clear the jam without spending the saved charge,
  then win using powered strikes.
- **Run it** — Click **Step turn** three times. On turn 4, click
  **Step instruction** four times to see `A = 01` in the Debugger.
  Click **Step instruction** twice more to branch and repair.
  Click **Run fight** to continue.
- **Actual** — The repair changed `0xF0` from `01` to `00`, kept
  charge at **2 / 2**, and restored the arena. The program won on turn **17**.

## More ways to play

1. Run **Attack every turn** against **Iron Warden**. Then try
   **Guard and strike**. Step the conditional branch on an Attack turn.
2. Switch to **Scramble** and load **Charge without repair**. Use
   **Step turn** four times. **Show me** selects the boss's write to F0.
   The program keeps its charge, but the move cannot fire.
3. Use **Rewind turn** to repeat a turn and compare its trace.
4. Write your own strategy, click **Assemble & reset**, and inspect the
   two bytes for each instruction before you run it.

## Arena Assembly reference

There are 16 instruction slots, 16 bytes of scratch RAM at 00–0F, and
one 8-bit accumulator, A. Each instruction occupies two bytes. The
program counter is a byte address. After an action, the next turn resumes
at the next instruction. An instruction budget of 32 per turn and a
24-turn fight limit keep a strategy from running forever.

Mnemonics and labels are case-insensitive. Use one instruction per line,
a colon after a label, and `#` to start a comment. Literals are unsigned
decimal or hexadecimal with a `0x` prefix.

| Hex opcode | Form | Effect |
|---|---|---|
| 01 | `LDI byte` | Set A to the operand |
| 02 | `ADDI byte` | Add to A modulo 256 |
| 03 | `LOAD address` | Read scratch RAM into A |
| 04 | `STORE address` | Write A to scratch RAM |
| 05 | `SENSE signal` | Copy a combat signal into A |
| 06 | `JNZ label` | Jump to the decoded byte address when A is nonzero |
| 07 | `JMP label` | Jump to the decoded byte address |
| 08 | `ACT move` | Resolve one battle action and end the turn |

Sensors in hex operand order are `ATTACK` (00, is the boss attacking),
`JAM` (01, current F0 value), `READY` (02, two charge points),
`HP` (03), and `BOSS` (04, boss HP).

Actions in hex operand order are `STRIKE` (00), `GUARD` (01),
`CHARGE` (02), `POWER` (03), and `REPAIR` (04).
An Attack tell interrupts actions other than Guard and deals 4 HP.
On other turns Strike deals 2 damage, Charge adds one point up to two,
Power spends two points to deal 6 damage if F0 is clear, and Repair clears
F0. A failed action still uses the turn. On a Scramble turn, the boss sets
F0 before the VM executes the first instruction.

## How it works

The assembler resolves branch labels to byte addresses and retains source
line numbers for the debugger. The VM fetches and decodes the generated
bytes. The battle engine handles moves and records events alongside the
VM's instruction events. The arena, debugger, and narrator use that same
trace. Turn checkpoints capture VM and combat state so a rewind restores
both and truncates the trace before the replay.

## Test results

`npm test` reported **11 passed, 0 failed**. The inputs and assertions
are in [test/machine.test.js](test/machine.test.js).

| Test | Input | Expected | Actual |
|---|---|---|---|
| Instruction encoding | Five instructions with a forward jump | 10 bytes, jump target `0x08`, source lines preserved | Pass — emitted `01 FE 02 03 06 08 07 00 08 01` and mapped lines 3–7 |
| Invalid assembly | Undefined and duplicate labels, invalid operands, and other malformed source | Errors identify the source line | Pass — all 11 inputs produced the expected line-specific errors |
| Slot limit | 16 copies of `ACT GUARD` | Assemble successfully | Pass — emitted 32 bytes |
| Over the slot limit | 17 copies of `ACT GUARD` | Reject instruction 17 | Pass — reported the limit on line 17 |
| VM state across turns | Add 2 to 255, store the result, guard, and load it on the next turn | Wrap to 1 and preserve RAM and the program counter | Pass — RAM held 1, execution resumed at byte 8, and the load restored 1 into A |
| VM execution faults | A loop with no `ACT` and bytecode with an odd jump address | Halt both safely | Pass — loop halted after 32 instructions and the invalid jump faulted |
| Iron Warden strategies | Attack every turn and Guard and strike | Attacking alone loses and guarding wins | Pass — defeat on turn 6, victory on turn 7, and both branch paths executed |
| Scramble without repair | Charge without repair | Boss jams before the player acts and the powered strike fails | Pass — `0xF0` became `01` on turn 4 and the fight timed out on turn 24 |
| Scramble with quick strikes | Guard and strike | Win while the powered strike is still jammed | Pass — victory on turn 9 with `0xF0 = 01` |
| Scramble with repair | Repair and power strike | Clear the jam, retain charge, and win | Pass — `0xF0` changed from `01` to `00` with charge at 2, and the fighter won on turn 17 |
| Rewind and replay | Play Scramble turn 4, rewind it, then replay it | Restore the prior state and reproduce the same trace | Pass — restored state and replayed trace both matched |

## Development and acknowledgments

For this CS 240 final project, I developed the game concept and refined
how players program their fighters, respond to boss sabotage, and inspect
what happened in the debugger. **OpenAI Codex provided substantial AI
assistance with writing and debugging the JavaScript assembler, bytecode
virtual machine, and browser game.** Codex also helped write the automated
tests, verify the game in a browser, and prepare the documentation and
submission materials. MARS LE's custom-language examples and WIMPS's
browser debugger helped inspire the project.
