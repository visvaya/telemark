# DSJ2: the sound system (working specification)

Source: analysis of `Dsj.exe` from DSJ2 v2.10 (Borland Pascal 7, DOS) and of the sample resources in `Dsj.dat`,
plus instrumented runs of the original under the emulator in `tools/re`. The analysed copy is the unregistered demo
(its menu shows the demo notice) taken from the player's own files; game files and anything derived from them are
not distributed with this project. Addresses are `seg:off`, segments relative to the load segment; data operands
`[0x....]` are offsets in the data segment (load segment + 0x22F2). Most of segment `003f` between `003f:2961` and
`003f:92bb` is absent from a recursive disassembly, so the code there was read from a linear disassembly of the
ranges. Whole-image byte scans were used to find all callers and port accesses.

Notation:

- "frame": jump frame counter `[0x4ca0]` (32-bit, nominally 70 per second).
- "vsync": one call of `2081:003e` (wait for the end of the next vertical retrace; VGA mode 13h runs at 70 Hz).
  The jump loop calls it once per drawn frame (`0baf:c99e`, `0baf:c96f`, `0baf:cdbe`), the menu loop once per
  iteration (`003f:9b13`). All waits of the game are counted in vsyncs, not in timer ticks.
- "phase": `[0x4cbb]`, named `PHASE` in `src/sim/jump-logic.ts`: 1 gate, 2 inrun, 3 crouch, 4 takeoff,
  5 afterTakeoff, 6 flightHold, 7 flight, 8 landingPrep, 9 landing, 11 outrun, 12 crash.
- "v": float `[0x52ac]` (`speedMPerS` in `src/sim/test-support/dsj-trace.ts`).
- "no-draw": byte `[0x29be]`; 1 while a replay seeks (`0baf:caa2`, `0baf:cbab`) and while a computer jump is computed
  without being watched (`0baf:cd28`). Every jump sound is guarded by no-draw == 0.
- "b2": word `[0xb2]`, replay speed divisor. Live jump: 1 (`0baf:cd6e`). Replay toolbar (`0baf:ce59..cfca`,
  button code from `0baf:00a3`): 1 play, 4 slow motion (code 2), 0 pause (code 3), other codes seek and then
  restore it.

## 1. Hardware model (driver segment 19ef)

One channel only: Sound Blaster DSP, 8-bit mono, single-cycle DMA (DSP command 0x14). No mixing, no queue: starting
a sample stops the current one.

- **Play** `19ef:0798(far ptr sample)`. If the driver is not ready (`[0x3fb7]` == 0) it returns at once
  (`19ef:07a6`). Otherwise: stop (`19ef:07b1` calls `066a`), `[0x3fb8]` = 1 (`19ef:07b4`), time constant
  `TC = 256 - (1000000 div [0xcc])` (`19ef:07b9..07da`, integer division), length `L = word[ptr] - 16`
  (`19ef:07e0..07ec`), data from `ptr + 2`. DSP sequence `0x40, TC, 0x14, (L-1) lo, (L-1) hi` (`19ef:0335..0351`).
  So the **last 16 bytes of every sample are never played**, and the real rate is `1000000 / (1000000 div rate)`:
  the default rate `[0xcc]` = 15160 (`0x3b38`) gives TC = 191 and **15384.6 Hz**.
- **Stop** `19ef:066a`: DSP 0xD0 (halt DMA) if ready, then always `[0x3fb8]` = 0 (`19ef:0680`).
- **End of sample**: IRQ handler `19ef:038c` (installed at `19ef:0461..0469`). If the transfer was split at a 64 KiB
  DMA page (`[0x3fbe]` = 1, decided in `19ef:0836..0861`) it starts the second part (`19ef:03b6..040d`) and clears
  `[0x3fbe]`; otherwise it sets `[0x3fb8]` = 0 (`19ef:0412`). The split adds no audible gap beyond the IRQ latency;
  the second part transfers one byte more than intended (`[0x3fbf]` sent without the -1, `19ef:0402`), which is
  still inside the unplayed 16-byte tail. **"Playing" (`[0x3fb8]`) therefore means: a sample was started and has
  neither ended nor been stopped.** One exception: the menu hover sound clears it right after starting
  (`003f:1139`).
- **Volume scaling** `19ef:06d8(volume, far ptr)`, applied in place once per load, to all `word[ptr]` bytes:
  `s' = clamp(trunc((s - 127) * volume * 25 / 1000) + 127, 0, 255)` (`19ef:0734..077d`; the long division `20e0:18de`
  is signed `idiv`, truncating toward zero). Gain = volume / 40: volume 40 is the original level, 100 (the default)
  is x2.5. At 100 only resource 404 clips (32 of 10079 bytes, peak deviation 68 -> 170); peak deviations of the others
  stay within 47. The pivot is 127 while silence in the data is 128, so scaling shifts the DC level by +1 or +2
  (rounding toward zero); inaudible.
- **Init** `19ef:04bf(irq, port, dma)`: port value is decimal digits read as hex (`"$" + Str(port)`, `19ef:04ce..0507`);
  IRQ 0..15, DMA 0..3; DSP reset must answer 0xAA (`19ef:0479`). Success sets `[0x3fb7]` = 1 and sends 0xD1 (speaker
  on, `19ef:064b`). **Shutdown** `19ef:06af`: stop, reset, restore the IRQ vector, `[0x3fb7]` = 0.
- Sample memory format (loader `1bc6:0039`): `u16 length, length bytes` of unsigned 8-bit PCM, the same layout as the
  resource in `Dsj.dat`; the pointer returned points at the length word.

## 2. Sample inventory

Lengths from `Dsj.dat`; played bytes = length - 16; duration at 15384.6 Hz.

| Id | Length | Played | ms @15384.6 | Loaded by | Role (section) |
| --- | --- | --- | --- | --- | --- |
| 400 | 57585 | 57569 | 3742 | intro `1992:035e` | intro, first sound (5) |
| 401 | 14272 | 14256 | 927 | intro `1992:0371` | intro, second sound (5) |
| 402 | 4872 | 4856 | 316 | menu `003f:1306` -> `[0x1bb6]` | menu click / select (4) |
| 403 | 769 | 753 | 49 | menu `003f:131a` -> `[0x1bba]` | menu hover (4) |
| 404 | 10079 | 10063 | 654 | jump `0baf:5e5c` -> `[0x29c8]` | takeoff (3.4) |
| 405 | 26048 | 26032 | 1692 | jump `0baf:5e34` -> `[0x29c0]`; setup `003f:a305` | gate cue at frame 25 (3.1), setup Test (6) |
| 406 | 2528 | 2512 | 163 | jump `0baf:5e70` -> `[0x29cc]` | landing touchdown, telemark second touch (3.6) |
| 407 | 8167 | 8151 | 530 | jump `0baf:5e48` -> `[0x29c4]` | start from the gate (3.2) |
| 408 | 8659 | 8643 | loop | jump -> `[0x29d8]` | inrun loop (3.3) |
| 409 | 33190 | 33174 | loop | jump -> `[0x29d4]` | flight loop (3.5) |
| 410 | 233 | 217 | 14 | jump -> `[0x29e0]` | one judge's note appears (3.8) |
| 411 | 2664 | 2648 | 172 | jump -> `[0x29e4]` | after the last note; disqualification (3.8, 3.9) |
| 412 | 8638 | 8622 | loop | jump -> `[0x29dc]` | outrun / crash slide loop (3.7) |
| 413 | 2528 | 2512 | ~194..251 | jump -> `[0x29d0]` | body contact in a crash (3.10) |
| 414 | 3880 | 3864 | 251 | menu `003f:132e` -> `[0x1bbe]` | locked option in the demo (4) |

Slot mapping verified at `0baf:5e34..5eeb` (push id, store `[0x29xx]`) and by hooking the loader in an instrumented
run (section 8). The jump set is loaded and scaled when the jump screen opens (`0baf:5e25`, called from `003f:94f3`
and `003f:9b50` after their menus) and freed with a stop first (`0baf:5fa3` -> `0baf:5fad`). The menu set is loaded
and scaled at every menu screen build (`003f:1297`), freed with a stop (`003f:1372` -> `003f:13ae`). Because samples
are reloaded from disk each time, a changed volume applies from the next load.

## 3. Jump sounds (segment 0baf)

Order of work per frame (`0baf:cdfe..ce24`): wind `976a`, physics `1c06:02a1`, input `9a3c`, logic `9c52`; inside
`9c52` the loop routine `9529` runs first (`0baf:9e00`), then the one-shot checks; drawing (`344c`) and the vsync wait
are at the end of `9c52` (`0baf:c998..c9b5`). At the start of every jump (`0baf:c9e6`): `[0xcc]` = 15160,
loop start `[0x4d0c]` = 0x7fffffff (`0baf:c9fb`), telemark frame `[0x29e8]` = 0x7fffffff (`0baf:ca07`); the
jump init `1c06:0010` (called from `c9e6`) sets frame `[0x4ca0]` = 1 (`1c06:0045`), start countdown `[0x4ca5]` = 16
(`1c06:00de`), scored flag `[0x4ca8]` = 0 (`1c06:0137`), `[0x4d40]` = 0 and every judge frame = 0 (`1c06:01cf..01d7`).

The speed v = `[0x52ac]` read by all sound code is the value after this frame's physics step: it is written by
`1c06:0309` inside `1c06:02a1` (and set to 1.0 at the start, `0baf:9f69`, which runs after the loop routine in the
same frame). In `9c52` the loop routine runs after the countdown block (`0baf:9c61..9df9`) and before this frame's
start, takeoff and landing checks, so a phase change made by those checks reaches the loop routine on the next frame.

All one-shots below set `[0xcc]` = 15160 first (except 413), play, and most set **loop start** `[0x4d0c]` to
`frame + K div b2`, the frame from which the loop routine may force a restart (3.11). Which of these writes depend on
no-draw (`[0x29be]` == 0), read from the code:

| Sound | Play guarded by no-draw == 0 | `[0x4d0c]` / `[0x29e8]` write | Address |
| --- | --- | --- | --- |
| 407 | yes (`0baf:9f23`) | `[0x4d0c]` always, also with no-draw = 1 | `0baf:9f6f..9f85` (after `L_9f3d`) |
| 404 | yes (`0baf:a05f`) | `[0x4d0c]` only with no-draw == 0 | `0baf:a079..a08f` |
| 406 | yes (`0baf:a72e`) | `[0x29e8]` and `[0x4d0c]` always | `0baf:a749..a7b0` (after `L_a748`) |
| 410, 411 (notes) | yes (`0baf:9e23` skips the whole block) | `[0x4d0c]` only with no-draw == 0 | `0baf:9e7b..9e91`, `9ecf..9ee5` |
| 413 | yes (`0baf:bf82`) | `[0x4d0c]` only with no-draw == 0 (Random too) | `0baf:bfa4..bfba` |
| 411 (disqualification) | **no** (`0baf:9c9c` has no no-draw test) | none | 3.9 |
| 406 second touch | yes (`0baf:9df9`) | none | `0baf:9e03..9e1e` |

### 3.1 Gate cue, 405

`0baf:55e8..5605` inside the draw routine `344c`, branch phase < 2: `frame == 25` and no-draw == 0. Rate: whatever
`[0xcc]` holds, 15160 at the start of a jump. Observed at frame 25, phase 1. Because it sits in the draw routine, it
is re-evaluated every time frame 25 is drawn: in replay slow motion once per sub-frame (b2 times), and while a replay
is paused on frame 25 every vsync (pause path `0baf:cdb8` draws each iteration), restarting the sample each time.
Instrumented run (replay 5): in slow motion (b2 = 4) 405 starts at vsync 11233 and again at each of the next
sub-frames; paused on frame 25 (pause pressed at vsync 11234, stop `0baf:ce7f`) it restarts on every vsync, 45 starts
from 11234 to 11277, so only the first ~14 ms of 405 is heard, repeated at 70 Hz, until the replay moves on. A second
run showed the same 4 starts at b2 = 4 without the pause.

### 3.2 Start from the gate, 407

`0baf:9ee9..9f85`: phase 1, frame >= 65, left button down, start countdown `[0x4ca5]` >= 0 -> (if no-draw == 0) play
407 at 15160; phase := 2; v := 1.0; loop start := frame + 20 div b2. Observed at frame 70.

### 3.3 Inrun loop, 408 (phases 2-3)

`0baf:9537..95aa`, rate `round(300 * v) + 5160` (`20e0:0c58` is Round, `fistp`).

### 3.4 Takeoff, 404

`0baf:a018..a08f`: phase 3 and a mouse button down -> phase 4; if no-draw == 0 play 404 at 15160, loop start :=
frame + 15 div b2. Phase 2 -> 3 happens after more than 20 inrun frames with both buttons up (`0baf:9fee..a013`).

### 3.5 Flight loop, 409 (phases 6-9)

`0baf:95af..963f`, rate `round(200 * v) + 8000`. Phase range checked at `0baf:95b2..95bb` (`cmp al, 6`/`jae`,
`cmp al, 9`/`jbe`): phases 6, 7, 8 and 9. No loop runs in phases 4-5 (404 plays alone).

### 3.6 Landing, 406 (twice for a telemark)

`0baf:a715..a7b4`: ground contact flag `[0x52e8]` set and fall type `[0x4d04]` == 0 (clean landing) -> if no-draw == 0
play 406 at 15160. Then, with `p` = landingPrepS `[0x4cde]` (0..0.6 s):

- if `p > 0.1` (constant `cs:0x9b38`: 80-bit extended, bytes `cd cc cc cc cc cc cc cc fb 3f`, i.e. 0.1 rounded to a
  64-bit mantissa; compared `fld` const, `fcomp dword [0x4cde]`, `jae` to the else branch at `0baf:a749..a75d`, so the
  branch is taken when 0.1 < p; no float32 lies between the extended and the double value of 0.1, so `p > 0.1` in
  double precision on the float32 p gives the same result): telemark frame `[0x29e8]` := frame + round(7 * p) (1..4
  frames later); loop start := (`[0x29e8]` + 10) div b2 (`0baf:a77e..a799`; the whole frame number is divided, a defect
  that only matters for b2 > 1);
- else loop start := 10 div b2 (`0baf:a7a2..a7ad`; an absolute frame number, so the periodic rule of 3.11 is active
  at once, while the idle rule waits for 406 to end).

Phase := 11. Second touch: `0baf:9e03..9e1e`, every frame with no-draw == 0: frame == `[0x29e8]` -> play 406 again
(rate: `[0xcc]`, still 15160). Observed: 406 at frames 618 and 620 (replay 5), 627 and 630 (replay 0).
A contact whose fall type is already != 0 jumps to `0baf:aced` without 406; the crash sounds are 3.10. The fall of
the first contact is decided after this block, so its touchdown plays 406 as above, with the second touch of a
telemark (replay 0: 406 at 627 and 630, then 413 from 730).

### 3.7 Outrun and crash slide loop, 412 (phases 11-12)

`0baf:9644..970d`, rate `round(300 * v) + 5160` written to `[0xcc]` (`0baf:96cf`) only when the rule of 3.11 says
go (F >= S and forced or idle), whether or not it then plays; it is **played only if v > 1.0** (`0baf:96d3..96e7`).
So while v <= 1.0 and the channel is idle, `[0xcc]` is rewritten every frame without a play; on a frame with no go
(F < S, or neither forced nor idle) `[0xcc]` keeps the rate of the last start (one-shot or loop), which is R0 for the
next period computation. Afterwards, in the same phases, **if v < 1.0 the current sound is stopped every frame**
(`0baf:96f6..970d`), whatever it is (a note tick, 411, 413).

### 3.8 Notes and the closing sound, 410 and 411

When the jump is scored (`[0x4ca8]` := 1 at `0baf:aeb4`), each of the 5 judges gets a frame
`frame + 60 + Random(120)` (`0baf:b363..b387`, stored at `[0x4c3f + i*0x109]`); `[0x4d40]` := the latest of them.
Every frame with no-draw == 0 and `[0x4ca8]` set (`0baf:9e23..9ee5`):

- for each judge i = 1..5 whose frame == current frame: play 410 at 15160, loop start := frame + 5 div b2. Two judges
  on the same frame give two starts in one frame (observed: 742 twice); the second cuts the first, so one is heard.
- frame == `[0x4d40]` + 50: play 411 at 15160, loop start := frame + 15 div b2.
Observed in replay 5: 410 at frames 681, 694, 742, 742, 761; 411 at 811 (= 761 + 50).

**The jump freezes when the jumper stops.** The main loop (`0baf:cd93..cdb6`) skips the whole frame step (wind,
physics, input, logic, so also the loop routine, the note checks and the stop at `0baf:970d`) once `[0x5296]` == 0,
v <= 0.01 (constant `cs:0xcc5f`, 80-bit extended 0.01) and the jump is scored (`[0x4ca8]` set); it then only draws
and waits (`0baf:cdb8..cdfc`; in a live jump the frame counter still advances at `0baf:cde1`, in a replay it does
not). So 410 notes and the closing 411 that fall after the jumper has come to rest (v <= 0.01) never play, and a sound
playing at that moment is not stopped and plays to its end. In the shipped replays the jumper is still moving when
411 is due (replay 5: 412 still restarting at frame 1084 with rate 5780 Hz, v about 2.07), so this matters for short
outruns and for path 1 of 3.9. The same condition ends seeks (`0baf:cac1..cae4`, `cbb0..cbd3`).

### 3.9 Disqualification, 411

**Path 1, time out at the gate.** `[0x4ca5]` = 16 at the start of a jump (`1c06:00de`) counts the start time down
in seconds: in phases < 2 it drops by one when `frame mod 70 == 35` and it is > 0 (`0baf:9c61..9c8e`). With frame
starting at 1, it reaches 0 on frame 35 + 70 * 15 = 1085 if the jumper never starts. Then (`0baf:9c92..9ca9`): play
411 (no rate set; `[0xcc]` is 15160 then), **without a no-draw test**, `[0x4ca5]` := -1, text 192 "Dyskwalifikacja"
(text index 0xc1; the table pointer of `1b7e:005a` points at the length word, so game index n is resource text n-1),
`[0x4d40]` := frame - 30, `[0x4ca8]` := 1. The jumper stands at the gate (v = 0), so the jump is frozen from the next
frame (3.8, "The jump freezes") and the 411 of 3.8 at `[0x4d40]` + 50 never comes: **one 411 only**. Instrumented run
(replay 0 = the first hill's replay with the start frame and the takeoff button window set to 0x7fffffff, so the
jumper never starts): 405 at frame 25, then nothing until 411 at frame 1085 (`play caller=0baf:9ca9`, phase 1,
15384.6 Hz, played to its end); frame stays 1085 to the end of the run (vsync 13303, 267 vsyncs later), no second 411,
no 410. A live jump that times out reads the same code; in a live jump the frame counter keeps counting while frozen
(`0baf:cde1`) but the logic does not run, so the result is the same (live jump not run: the replay exercises the same
routine with the same input bytes).

**Path 2, touchdown before the takeoff edge.** `0baf:aced..ad26`: in phases 11-12 with `[0x4ca8]` == 0 (the scoring
step after a landing or a fall), if the jumper's x `[0x5298]` <= takeoff x `[0x45ce]` (`fcomp`, `jbe 0xad9b`):
distances `[0x528e]`, `[0x5292]` := 0, `[0x4ca5]` := -1, text 192 (`0baf:adc4..adda`), `[0x4d40]` := frame - 30,
`[0x4ca8]` := 1 (`0baf:adbe..ae05`). No sound of its own; 411 comes from 3.8, 20 frames later, provided the jumper
is still moving then (v > 0.01, 3.8). Because `[0x4ca8]` is already 1 when control reaches `0baf:aeaa`, the judge
assignment (`aeb4..b387`) is skipped (`jmp 0xb418`). This is the path the port has in `scoreJump`
(`src/sim/jump-logic.ts`, the `else` of `j.xM > h.takeoffXM`: distances 0, `startCountdown = -1`,
`endFrame = frame - 30`, `finished = true`), and `landClean` sets fall type 2 for the same x < takeoff case, so the
path is reached by a touchdown before the edge (not run).

**No 410 in a disqualified jump.** Judge frames are set to 0 at every jump start (`1c06:01cf..01d7`) and written
only by the judge assignment (`0baf:b387`), which neither path reaches; the note check compares them with the
current frame (`0baf:9e5c..9e66`), which is >= 1, so no stale note frame from an earlier jump can fire 410.

### 3.10 Crash contacts, 413

`0baf:bf73..bfba`: on each new ground contact during a crash (`[0x52e8]` set, then cleared): if no-draw == 0,
`[0xcc]` := 10000 + Random(3000), play 413, loop start := frame + 15 div b2. The Random call consumes the game RNG
only when no-draw == 0; the port already models this (`src/sim/jump-logic.ts`, `landCrash`, `rng.below(3000)` under
`ctx.presentation`). Real rate = 1000000 / (1000000 div r): 10000..13158 Hz, so 413 lasts 191..251 ms. Observed in
replay 0 (a fall): 6 contacts at frames 730, 810, 888, 933, 1007, 1069; the run ended at about frame 1186, so later
contacts are not excluded.

### 3.11 The loop rule (routine `0baf:9529`)

Evaluated once per frame (from `9c52`, only when no-draw == 0) and, in replay slow motion, once more for each extra
sub-frame (`0baf:c8df..c8e6`, sub-frames 2..b2 of the same frame). For the loop L that belongs to the current phase
(table below), with `F` = frame, `S` = loop start `[0x4d0c]`, `R0` = `[0xcc]` before this evaluation (the rate of the
most recent start of any sample), integer division:

```text
period = P(b2, R0)                      # table below; a frame count
forced = F >= S and (F - S) mod period == 0
idle   = [0x3fb8] == 0
if L in (408, 409): go = forced or idle                 # 0baf:954f/9555 and 95cd/95d3 jump to the idle check
if L == 412:        go = F >= S and (forced or idle)    # 0baf:9664/966d jump past it while F < S
if go:
    [0xcc] = rate(v)
    play L                              # 412 only if v > 1.0 (rate is written anyway)
```

The 412 asymmetry is visible in the instrumented run: after 410 at frame 712 (S := 717) the channel is idle from frame
712, but 412 returns only at 717; after 413 at 730 (S := 745) and 411 at 839 (S := 854) likewise.

| Loop | Phases | rate(v) | P(b2, R0) | Address |
| --- | --- | --- | --- | --- |
| 408 inrun | 2-3 | round(300v) + 5160 | 20 div b2 | `0baf:9557..955c` |
| 409 flight | 6-9 | round(200v) + 8000 | (2243680 div b2) div R0 | `0baf:95d5..95f2` |
| 412 outrun | 11-12 | round(300v) + 5160 | (530600 div b2) div R0 | `0baf:9670..968d` |

Meaning of the constants: 2243680 / 70 = 32052.6 and 530600 / 70 = 7580 are sample lengths in bytes, so P is the
sample length in frames at the previous rate: about 96.6 % of 409's played length and 87.9 % of 412's (32052.6 /
33174 and 7580 / 8622). For 408, 20 frames = 0.286 s at b2 = 1. Dividing by b2 and repeating the evaluation b2 times
per frame keeps the period constant in vsyncs (real time) during slow motion; in slow motion a forced frame is
therefore forced b2 times in a row (once per sub-frame), restarting the sample every vsync for b2 vsyncs. Pitch does
not change with b2. Observed (replay 5, slow motion b2 = 4 on frames 421..520 and 641..700; a frame lasts 4 vsyncs
there):

- 409: S = 355 (404 at 340 + 15), R0 about 12160 ([0xcc] for 12195.1 Hz), P = (2243680 div 4) div R0 = 46: forced
  at frames 447 and 493 (355 + 2x46 and 355 + 3x46), 4 starts on consecutive vsyncs each; back at b2 = 1,
  P = 184 and the next forced start is 539 (355 + 184), as in the normal-speed run.
- 412: P = (530600 div 4) div R0 = 10: forced at 650, 660, 670, 680 (4 starts each); 410 at 681 sets S = 681 + 5 div 4
  = 682 and 412 is forced at 682 (4 starts), then 692; 410 at 694 -> S = 695, forced at 695. After play (b2 = 1) at
  frame 701: 412 ends by itself at 727 and is restarted at 728 by the idle rule, forced at 736 = 695 + 41.

Resulting behaviour on hardware (b2 = 1):

- **408**: 407 starts at frame T with S = T + 20. 407 (530 ms) is still playing, so nothing happens until T + 20,
  where 408 is forced and cuts 407 after 286 ms. From then on 408 restarts every 20 frames, while it lasts
  8643 / rate = 0.61..1.58 s (rate 5460..14160 for v 1..30). **Only the first 286 ms of 408 is ever heard**, repeated,
  its pitch updated at each restart. No gap, no overlap. It ends when 404 cuts it at takeoff.
- **409**: takeoff at T sets S = T + 15; 404 (654 ms = 46 frames) plays. If phase 6 is reached before T + 15, 409 is
  forced at T + 15 (cuts 404 after 214 ms). If later, R0 = 15160 gives P = 148 frames, so 409 starts when 404 ends
  (idle) or at T + 15 + 148k, whichever is first. Afterwards R0 is 409's own rate (8000 + 200v, about 12000..14000 in
  flight): P = 160..187 frames against a played duration of 2.4..2.8 s = 168..195 frames (real rate). The forced
  restart cuts each pass shortly before its end (about 3.4 % earlier); because P is recomputed from the latest rate and
  the modulo is taken from the fixed S, a forced restart can also land at an arbitrary point of a pass when v changes
  enough (derived from the rule). 409 ends when 406 cuts it at landing, or 413 in a crash.
- **412**: same rule with P about 41..97 frames (rate 12660..5460) against 47..110 frames played: each pass is cut
  at about 88 % of its length. Stops when v < 1.0 (3.7).
- After a one-shot in the outrun/crash phases (406, 410, 411, 413) 412 comes back exactly at loop start, never earlier
  (a gap of silence when the one-shot is shorter: 410 is 14 ms, then about 70 ms of silence to frame + 5), and cuts
  the one-shot if it is still playing (406 second touch cut after 10 frames: frames 630 -> 640 in the run).
  For 408/409 a one-shot that ended early lets the loop return on the next frame (idle rule); none occurs in practice
  in those phases except the pause menu (S := frame + 1).
- R0 for 412 is the rate written by the previous 412 evaluation that reached the play branch, so P follows v closely
  (observed: forced restarts at 640 and 686, P = 530600 div 11313 = 46).

### 3.12 What stops jump sounds

`19ef:066a` callers in segment 0baf and 003f (all found by byte scan):

| Address | When |
| --- | --- |
| `0baf:970d` | phases 11-12, v < 1.0, every frame |
| `0baf:ce7f` | replay: pause (button code 3) |
| `0baf:ceb3`, `0baf:cedc` | replay: step back / step forward one frame (then paused) |
| `0baf:cefa` | replay: rewind to the start (then paused) |
| `0baf:cf0b`, `0baf:cf4d` | replay: back 70 frames (before and after the seek, speed kept) |
| `0baf:cf58`, `0baf:cf81` | replay: forward 70 frames (before and after) |
| `0baf:cf8c` | replay: to the end (then paused) |
| `0baf:cfa5` | replay: options menu (then `003f:9b50`) |
| `0baf:d014` | after a live jump, the replay hotkey (`[0x5783]`) once the jump is finished and 50 frames after the last note |
| `0baf:d1f9` | leaving the jump loop |
| `003f:94fd` | Esc during a live jump: pause menu (`003f:94f3`) |
| `003f:9b5f` | replay options menu (`003f:9b50`) |
| `0baf:5fad`, `003f:13ae` | freeing the jump / menu samples |
| `19ef:06c4` | driver shutdown |

After the pause menu (`003f:956f`) and the replay options menu (`003f:9d83`) loop start := frame + 1, so the loop of the
current phase is forced on the next frame.

Seeking (`0baf:ca5b`, target frame T, used by step back/forward, back/forward 70 and rewind): if T is before the
current frame, the jump is restarted from frame 1 (`0baf:ca7d..ca9f`, `call 0xc9e6`), which resets `[0xcc]`,
`[0x4d0c]` and `[0x29e8]` (section 3, first paragraph); a forward seek keeps them. Frames up to T - 1 run with
no-draw = 1 (`0baf:caa2..cb0f`): no sound, and of the loop-start writes only 407's and 406's happen (table in
section 3), so after a seek into flight or the outrun S is 407's or 406's value, not 404's, 410's, 411's or 413's.
The last frame T runs with no-draw = 0 (`0baf:cb11..cb67`), so a sound due on frame T plays, and the toolbar handler
stops it right after (`0baf:ceb3`, `cedc`, `cefa`, `cf4d`, `cf81`). The seek loop also ends early once the jump is
scored and v is below a threshold (`0baf:cac1..cae4`). "To the end" (`0baf:cb78`) stops first (`0baf:cf8c`), restarts
from frame 1 (`0baf:cba8`) and runs silent frames until the same end condition (`0baf:cbb0..cbfe`), then one frame with
no-draw = 0 (`0baf:cc00..`) with no stop after it, and leaves the replay paused (b2 = 0).

Observed with a scripted replay toolbar (replay 5; the return address of a stop is 5 bytes after the call): pause at
frame 200 halts 408 (`ce7f`); step forward plays the 408 due on the target frame 201 (idle after the stop) and stops it
again (`cedc`); step back restarts and plays 408 on frame 200 then stops it (`ceb3`); play after the pause restarts 408
on the next frame (idle); back 70 from frame 800 stops (`cf0b`), plays 412 on the target frame 730 and stops it
(`cf4d`), then 412 returns on frame 731 and the notes of frame 742 play again (the re-simulated jump assigns the same
note frames); forward 70 from 760 likewise (`cf58`, 412 on 830, `cf81`, 412 again on 831); "to the end" from 900 stops
(`cf8c`) and ends paused on frame 1113, where the frame's logic stops the channel (`0baf:970d`, v < 1); rewind
(`cefa`) lands on frame 2. Not run: the replay options menu (`cfa5`), `d014`, `d1f9`.
Nothing stops a one-shot at a phase change except the next start; nothing stops 409 at a crash except the first 413.

### 3.13 Live jump vs replay vs computer jumps

The sound code reads only the simulation state and the input bytes `[0x4666]`/`[0x4667]`, which a replay or the
computer pilot fill the same way (`0baf:9a3c`), so a watched replay or computer jump sounds like a live one at b2 = 1.
Unwatched computer jumps run with no-draw = 1: silent. Differences in replay mode: b2 (slow motion, pause) and the
stops of 3.12.

## 4. Menu sounds (segment 003f)

Menu items are 25-byte records at `0x1bb1 + 0x19 * i`, i = 1..100 (`003f:0eac`): active, x1, x2, y1, y2, hover handler
(+9), right-click handler (+0xd), left-click handler (+0x11), item id (+0x15). Slot 0 of the table doubles as globals:
`[0x1bb6]` 402, `[0x1bba]` 403, `[0x1bbe]` 414, `[0x1bc2]` last hovered item id. Mouse: `[0x465e]` x, `[0x4660]` y,
`[0x4666]` left, `[0x4667]` right; `[0x4668]`/`[0x4669]` are the previous loop's buttons (`003f:9ab8..9ac1`), so a
click is a press edge. Dispatcher `003f:0f4c`, called once per menu loop iteration (`003f:9add`):

- **Hover, 403** (`003f:10cd`, registered as the hover handler of nearly every item: about 80 byte matches of
  `bf cd 10` in segment 003f): when the item id under the mouse differs from the last hovered id and `[0x3fb8]` == 0,
  play 403 at the current rate, then **clear `[0x3fb8]` at once** (`003f:1139`). So 403 never blocks anything, a new
  item cuts a running 403, and no hover sound starts while a 402 or 414 is still playing. Leaving all items resets
  the last id (`003f:10bd..10c8`), so re-entering the same item sounds again. The same handler animates the item
  highlight.
- **Click, 402** (`003f:1010..10b2`): left press edge on an item with a left handler -> play 402, then call the
  handler, unless the handler is `003f:114c` (plays 414 itself) or `003f:8ef8` (plays 402 itself). Right press edge on
  an item with a right handler -> play 402, then the handler. Keys produce no sound (`003f:9b2f..9b3d` only drains
  the keyboard).
- **List selection, 402 or 414** (`003f:8ef8`): select entry `[0x2728] + 8 * (page - 1)`; if its file exists and the
  game is registered (`1a7f:029e`) or the entry's byte +0x20 < 5 -> 402 and select (`003f:8f5e`), else `003f:114c`.
- **Locked option, 414** (`003f:114c`): play 414, show texts 9 "Wersja Demo" and 10 "Proszę Zarejestrować!" (text
  indices 0xa, 0xb), wait 8 vsyncs, redraw. Registered as the left handler of demo-locked items, chosen by a
  registration check: e.g. main-menu item 8 (`003f:97b7` -> `750b` registered, `114c` demo) and list entries
  (`003f:7341..7357`, entries outside 1..4). Only an unregistered copy plays 414.
- Rate: menu sounds use `[0xcc]`, which the jump code leaves at 15160 (`0baf:d1fe`, `003f:9502`, `003f:9b64`).
- What ends a 402: only the next start (a new 402 or 414; 403 cannot start while it plays) or the menu module's
  teardown `003f:1372`, which waits 10 vsyncs and then stops (`003f:137c..13ae`) before freeing the set. The set is
  loaded once per module (`003f:1297`) and torn down once when the module returns: the main menu `003f:a507`
  (`a512` load, `a569` teardown after the menu loop `99f7` and a palette fade `2081:04e8`), the startup setup screen
  `003f:aa96`, the pause menu `003f:94f3` and `003f:b158`. Sub-screens inside a module (for example the replay studio
  inside the main menu loop) are redrawn without a teardown, so a click that changes the screen there lets 402 play to
  its end (316 ms). A click that leaves a module is followed by the fade and 10 vsyncs before the stop; whether the
  fade outlasts 402 was not measured (unverified).
- At startup the setup screen runs before the driver is started, so its hover and click calls are silent (observed:
  `ready=0` for the `003f:1139` and `003f:106a` calls before Test). The same screen opened from the main menu
  ("Ustawienia dźwięku", left handler `003f:a5ab` registered at `003f:9924`) has the driver running, so there hover
  and click sound.

## 5. Intro (segment 1992)

`1992:0123`, after the startup sound setup: load and scale 400 and 401, play 400 (`1992:03a3`, rate `[0xcc]` = 15160),
wait 40 vsyncs, animation, 10 x 2 vsyncs, play 401 (`1992:04de`), which cuts 400; then waits and frees both
(`1992:05ba`, `05c4`) without a stop. **The intro cannot be skipped and input does not stop its sounds:** the whole
routine `1992:0123..05c4` calls only the resource loader (`1bc6`), the sound driver (`19ef:06d8`, `19ef:0798`), the
retrace wait, palette and fade routines (`2081:003e`, `004f`, `0000`, `046d`, `04e8`), drawing (`1ada:0000`,
`1b03:012d`) and RTL helpers (`20e0`); no mouse (`2011`), keyboard (`int 16h`, CRT) or port 0x60 access, and its
loops are counted (40 vsyncs, 10 x 2, 50 x 2). Observed: a key (space) queued and a left click held 10 vsyncs after
400 started (vsync 2250); 400 was cut by 401 at vsync 2299, 60 vsyncs after its start, the same as without input
(2924 -> 2984), and 401 played to its end (2365).

## 6. Sound setup, volume and configuration

- Startup `0b8f:0088`: command line `/SETUP` (`0b8f:0081`) forces the setup screen. Otherwise `SETSOUND.CFG`
  (`0b8f:0000`) is read: 9 bytes `u8 enabled, u16 port, u16 irq, u16 dma, u16 volume` into `[0x3fae..0x3fb6]`
  (`0b8f:002b..0032`, written back by `0b8f:0054`). Missing file -> volume 100, setup screen, `BLASTER` (`A`, `I`, `D`
  fields, `19ef:00f4..01c8`) fills port, IRQ and DMA; failing that, "Bez dźwięku". If the file says enabled, the
  driver is started as a test (`0b8f:0166`, `19ef:04bf`) and shut down (`0b8f:0189`), then started for real
  (`0b8f:01e5`); if the test start fails, the setup screen is shown with the `BLASTER` values (`0b8f:016f..0184`).
- File format of `SETSOUND.CFG` (name: Pascal string at `0b8f:0000`, `0c "SETSOUND.CFG"`): the 9 bytes are written and
  read through the cipher unit `1b8f` (`1b8f:0000`/`007b`/`015c` write, `1b8f:01a4`/`021f`/`0308` read), the same byte
  stream cipher as replays (`tools/re/rpl_codec.py`, `CipherStream`) with key 0x57ACD763 (`0b8f:0020..0023`,
  `push 0x57ac; push 0xd763` -> RandSeed), followed by the 4-byte checksum; 13 bytes in all. A wrong checksum makes
  the read report failure (`1b8f:0308..0355` -> `[0x42b3]` = 0), which is handled like a missing file. Field offsets:
  enabled +0 (u8), port +1 (u16), IRQ +3 (u16, passed as a byte), DMA +5 (u16, passed as a byte), volume +7 (u16).
  **The port is stored as the decimal number whose digits are the hex port**: `19ef:04ce..0507` converts the word to
  text, prefixes "$" and reads it back with `Val`, so 220 means port 0x220 (`Str`/`Val` RTL calls `20e0:1fad`,
  `19ca`, `1a49`, `1ff8`). IRQ must be <= 15 and DMA <= 3 (`19ef:050a..051b`), else the start fails.
  Observed: a plain (not enciphered) file fails the checksum test; an enciphered file with port 0x220 stored as 544
  passes the checksum (the volume 77 from the file is used in every scale call) but "$544" is port 0x544, the test
  start fails and the setup screen comes up; with the port stored as 220 the file is accepted, the driver is running
  at boot and the intro plays at volume 77. A valid file is `CipherStream(0x57ACD763)` applied to
  `struct.pack("<BHHHH", 1, 220, 5, 1, volume)` plus the checksum.
- Setup screen `003f:a5ab`: device (`003f:9f8f`; texts 18 "Zgodne z Sound Blaster", 19 "Bez dźwięku"), IOPort, IRQ, DMA,
  volume (`003f:a1ae`), Test (`003f:a278`), Done (`003f:a377`). **Volume is a typed number** (`003f:a224` input,
  `Val` at `003f:a244`), clamped to 100 if larger (`003f:a24c`, unsigned compare, so negative input also becomes 100);
  range 0..100, step 1, default 100 (`0b8f:0134`, `0b8f:0190`); shown with "%".
- Test: init the card, load 405, scale by volume, rate 15160, play, wait up to 100 vsyncs or a click
  (`003f:a346..a35a`), stop, free, shut the driver down (`003f:a2f4..a370`). Observed: 405 halted after 100 vsyncs
  (1.43 s of 1.69 s).
- Done: save `SETSOUND.CFG`, restart the driver if enabled (`003f:a39a..a3cf`), rebuild the menu with the new volume
  (`003f:a388..a390`).
- No card or "Bez dźwięku": `[0x3fb7]` = 0, every play and stop returns at once; nothing else changes (the game logic
  does not depend on sound; the only shared effect, the RNG call of 3.10, does not depend on the card). There is no
  per-sound or per-category setting.

## 7. Other sound hardware

None used. Byte scans of the whole image: no `mov dx, 0x388` / `0x389` (OPL), no word 0x388 anywhere, no
`0x330`/`0x331` (MPU-401). The only port-0x61/0x42 code is the CRT unit's `Sound`/`NoSound` (`201d:02f0`,
`201d:031d`), which has no caller (no far call to either address). `out 0x42` at `0baf:82ce` is a false match inside
an instruction (`0baf:82cd push 0x42e6`). No music.

## 8. Instrumented runs

Method: the original runs in the `tools/re` emulator with a simulated Sound Blaster (reset answers 0xAA, write status
always ready, `BLASTER=A220 I5 D1 T4` in the environment). Hooks on the loader `1bc6:0039` (entry: id from the stack)
and its return `1bc6:015e` (pointer `dx:ax` -> id) name every play by resource id even after the in-place volume
scaling; hooks on `19ef:0798` (play), `19ef:06d8` (scale), `19ef:066a` (stop) and `2081:003e` (vertical retrace, the
70 Hz clock) record the calls. The DSP writes (0x40 time constant, 0x14 length, 0xD0, 0xD1) are decoded into an
audible timeline; when a transfer has run for (len + 1) / rate seconds the instrumentation does what the IRQ handler
`19ef:038c` does: `[0x3fb8] = 0`, or the second half of a transfer split at a 64 KiB DMA page. Without the simulated
card (`[0x3fb7] = 0`) the loops restart every frame, so the card is needed for any timing result.

Runs:

| Run | Content |
| --- | --- |
| Setup | setup screen, Test, Done, intro, main menu, replay studio, replay 0 (a fall) |
| Replay 5 | Done at once, intro, main menu, replay 5 (first hill), 1800 ticks |
| Toolbar | enciphered `SETSOUND.CFG`, a key and a click during the intro, scripted replay toolbar (pause, slow motion, steps, seeks, to the end) on replay 5; presses held until b2 or the frame changes; all 20 steps done |
| Disqualification | replay 0 with the start frame and the takeoff button window removed (jumper never starts), 2100 ticks |

Mapping (loader hook and the caller of each play): every call site resolved to the resource predicted by the static
slot table of section 2; no mismatch.

| Call site | Resource | Plays in setup run | Plays in replay 5 run |
| --- | --- | --- | --- |
| `1992:03a8` / `1992:04e3` | 400 / 401 (intro) | 1 / 1 | 1 / 1 |
| `003f:a338` | 405 (setup Test) | 1 | 0 |
| `003f:1139` | 403 (hover) | 18 | 6 |
| `003f:106a`, `003f:8f63` | 402 (click) | 4, 1 | 3, 1 |
| `0baf:560a` | 405 (frame 25) | 1 | 1 |
| `0baf:9f3d` | 407 (start) | 1 | 1 |
| `0baf:95af` | 408 (inrun loop) | 16 | 13 |
| `0baf:a079` | 404 (takeoff) | 1 | 1 |
| `0baf:9644` | 409 (flight loop) | 2 | 2 |
| `0baf:a748`, `0baf:9e23` | 406 (landing, telemark second) | 1, 1 | 1, 1 |
| `0baf:96f6` | 412 (outrun loop) | 16 | 20 |
| `0baf:9e7b` | 410 (judge note) | 5 | 5 |
| `0baf:9ecf` | 411 (end) | 1 | 1 |
| `0baf:bfa4` | 413 (crash contact) | 6 | 0 |

Key timeline lines (frame = jump frame, vsync = 70 Hz clock):

- Setup screen at startup: plays at `003f:1139`/`003f:106a` reach the driver with `ready=0` and produce no DSP
  start; Test 405 starts at vsync 2326 and is halted at 2426 (100 vsyncs), by the Done handler.
- Intro: 400 at vsync 2924 (split at a DMA page, second half at 2936), cut by 401 at 2984 (60 vsyncs).
- Replay 0, a fall: 405 f25; 407 f70 cut at f90 by 408; 408 every 20 frames with rates 6024 -> 12345.7 Hz;
  404 f394 cut at f409 by 409 (forced start); 409 restarted at f586; 406 f627 and f630; 412 forced at f640 and f686
  (period 46); 410 at 712, 728, 761, 763, 789; 413 at 730, 810, 888, 933, 1007, 1069 (10204 to 12820 Hz); 411 f839.
  After 410 at 712 (S := 717) the next 412 starts at 717; after 413 at 730, at 745; after 411 at 839, at 854.
- Replay 5, first hill: 405 f25 (split, second half f30), cut at f70 by 407; 407 cut at f90 by 408;
  404 f340 cut at f355 by 409 (12195.1 Hz, split); 409 restarted at f539, halted at f618 by 406; 406 again at f620
  (telemark second), cut at f630 by 412 (12820.5 Hz); 412 then restarted with falling rate as the jumper slows
  (12820.5 at f630 down to 5780.3 Hz at f1084, last halt f1099 at the end of the run); 410 at 681, 694, 742
  (twice in one frame, the second cuts the first), 761; each is 217 bytes and ends after one vsync; 411 at f811 (ends f823).
  No 413 (no fall). One stop from the jump code, `0baf:9712` (412 below 1.0 m/s).

## 9. Android version (1.0.9)

From a static analysis of the official Android package of the same game, version 1.0.9 (nothing was run on a device):

- The 14 WAV assets are the DOS resources 400-413 resampled from the nominal 15160 Hz to 44.1 kHz, 16-bit; their
  lengths match the resampled DOS lengths to the sample. The sounds `copyright` (401) and `points` (411) were edited.
  Resource 414 (locked option in the demo) has no counterpart.
- Playback uses the Android `SoundPool` with 4 streams, so sounds overlap instead of cutting each other as on the
  single DOS channel.
- Loops are native loops of the sound pool, without the frame-count restarts of the DOS loop rule (3.11); only the
  playback rate follows the speed, updated every 6 frames while the sound plays: `(300 v + 5160) / 15160` for the
  inrun and outrun loops and `(200 v + 8000) / 15160` for the flight loop. The outrun loop volume is
  `min(1, 0.2 + v / 20)`.
- Volume is linear 0-100 without the x2.5 gain of the DOS scaling (section 1).
- The frame-25 gate cue sits in the draw routine there too, so pausing a replay on frame 25 and slow motion repeat it
  in both versions (3.1).
- Not checked on a device: how `SoundPool` clamps rates outside its supported range, and which stream it stops when
  all 4 are in use.

## 10. Open points (unverified)

- Live jump (not a replay) timing out at the gate: not run in the emulator; the replay run exercises the same
  routine (`0baf:9c52`) with the same input bytes, and the only live-only difference found is that the frame counter
  keeps counting while frozen (3.8).
- Disqualification path 2 (touchdown before the takeoff edge): read from the code and matched with the port; no
  jump reaching it was run.
- Replay options menu stop (`0baf:cfa5`), the hotkey `[0x5783]` at `0baf:d014` (named "replay hotkey" from context
  only) and the exit stop `0baf:d1f9`: read from the code only.
- Whether the palette fade before a menu teardown outlasts a 402 (4): not measured.
- Real hardware: IRQ latency and the exact moment `[0x3fb8]` clears relative to the frame; the emulation ends a sample
  at the first retrace after (len + 1) / rate, so restarts may differ by one frame on a real card. Likewise the
  emulation shows a stop after a step a few vsyncs after the start, because its clock is the retrace count; on
  hardware the stop follows within the same loop iteration.
- What the samples sound like: content names in section 2 come from their use, not from listening.
