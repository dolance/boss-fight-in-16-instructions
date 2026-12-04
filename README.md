# Boss Fight in 16 Instructions

A turn-based programming game for CS 240. Write a strategy in a custom
assembly language, assemble it into bytes, and watch the bytes govern
your fighter. Scramble changes status byte `0xF0` mid-fight. Plan for
the jam or find a way to win while your powered strike is disabled.

## Run locally

Requires Node.js 22 or newer. No packages or account are needed to play.

```text
npm start
npm test
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) after starting the
server. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

## Play and present

1. Run **Attack every turn** against **Iron Warden**. Then try
   **Guard and strike**. Step the conditional branch on an Attack turn.
2. Switch to **Scramble** and load **Charge without repair**. Use
   **Step turn** four times. **Show me** selects the boss's write to F0.
   The program keeps its charge, but the move cannot fire.
3. Add a jam branch or select **Repair and power strike**. Repair clears
   F0 while preserving charge. Use **Rewind turn** to repeat any turn
   with the same events. **Guard and strike** is a second solution.
4. Write your own strategy, click **Assemble & reset**, and inspect the
   two bytes for each instruction before you run it.

## Machine reference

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

Tests verify known encodings, diagnostics, state persistence, execution
limits, boss writes, both winning approaches, and identical replay after
rewind. The expected outcomes are tutorial defeat on turn 6, tutorial
victory on turn 7, and Scramble victories on turns 9 and 17.

## Development and acknowledgments

For this CS 240 final project, I developed the game concept and refined
how players program their fighters, respond to boss sabotage, and inspect
what happened in the debugger. **OpenAI Codex provided substantial AI
assistance with writing and debugging the JavaScript assembler, bytecode
virtual machine, and browser game.** Codex also helped write the automated
tests, verify the game in a browser, and prepare the documentation and
submission materials. MARS LE's custom-language examples and WIMPS's
browser debugger helped inspire the project.
