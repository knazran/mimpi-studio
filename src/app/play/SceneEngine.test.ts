import { test } from 'uvu';
import * as assert from 'uvu/assert';
import { engineReducer, initialState } from './SceneEngine';
import type { Beat, Registry } from '@/lib/types/scene-script';
import { sampleRegistry } from '@/lib/schema/fixtures';

const reg = sampleRegistry;

// Helpers
function beats(...ops: Beat[]): Beat[] { return ops; }
function advance(state = initialState, bs: Beat[], r: Registry = reg) {
  return engineReducer(state, { type: 'AUTO_ADVANCE', beats: bs, registry: r });
}

// ── AUTO_ADVANCE ──────────────────────────────────────────────────────────────

test('AUTO_ADVANCE from beatIndex -1 applies beat 0', () => {
  const beat0: Beat = { id: 'b0', op: 'hold', duration: 'beat' };
  const s = advance(initialState, beats(beat0));
  assert.is(s.beatIndex, 0);
  assert.is(s.waitingForClick, true);
  assert.is(s.done, false);
});

test('AUTO_ADVANCE no-ops when waitingForClick', () => {
  const beat0: Beat = { id: 'b0', op: 'say', speaker: null, text: 'hi' };
  const s1 = advance(initialState, beats(beat0));
  assert.is(s1.waitingForClick, true);
  const s2 = advance(s1, beats(beat0));
  assert.is(s2.beatIndex, 0, 'should not advance past gated beat');
});

test('AUTO_ADVANCE sets done when beats exhausted', () => {
  const beat0: Beat = { id: 'b0', op: 'sfx', sound: 'x' };
  const s1 = advance(initialState, beats(beat0)); // beatIndex = 0
  const s2 = advance(s1, beats(beat0));           // tries nextIndex = 1, length = 1 → done
  assert.is(s2.done, true);
});

test('done state ignores all actions', () => {
  const beat0: Beat = { id: 'b0', op: 'sfx', sound: 'x' };
  const s1 = advance(initialState, beats(beat0));
  const s2 = advance(s1, beats(beat0)); // done
  const s3 = engineReducer(s2, { type: 'CLEAR_GATE' });
  assert.is(s3, s2, 'reducer must return same reference when done');
});

// ── CLEAR_GATE / CLEAR_EFFECT ─────────────────────────────────────────────────

test('CLEAR_GATE sets waitingForClick to false', () => {
  const beat0: Beat = { id: 'b0', op: 'say', speaker: null, text: 'hi' };
  const s1 = advance(initialState, beats(beat0));
  assert.is(s1.waitingForClick, true);
  const s2 = engineReducer(s1, { type: 'CLEAR_GATE' });
  assert.is(s2.waitingForClick, false);
});

test('CLEAR_EFFECT nulls activeEffect', () => {
  const beat0: Beat = { id: 'b0', op: 'effect', kind: 'flash', intensity: 'light' };
  const s1 = advance(initialState, beats(beat0));
  assert.ok(s1.activeEffect);
  const s2 = engineReducer(s1, { type: 'CLEAR_EFFECT' });
  assert.is(s2.activeEffect, null);
});

// ── BEAT HANDLERS ─────────────────────────────────────────────────────────────

test('enter places character in specified slot', () => {
  const beat0: Beat = { id: 'b0', op: 'enter', char: 'arif', portrait: 'arif_base', slot: 'right' };
  const s = advance(initialState, beats(beat0));
  assert.ok(s.slots.right);
  assert.is(s.slots.right!.characterId, 'arif');
  assert.is(s.slots.right!.src, '/assets/cast/arif/arif_base.png');
  assert.is(s.slots.left, null);
});

test('enter with slot=center remaps to left when left is empty', () => {
  const beat0: Beat = { id: 'b0', op: 'enter', char: 'arif', portrait: 'arif_base', slot: 'center' };
  const s = advance(initialState, beats(beat0));
  assert.ok(s.slots.left, 'should go to left when it is empty');
  assert.is(s.slots.center, null);
});

test('enter with slot=center remaps to right when left is occupied', () => {
  const b0: Beat = { id: 'b0', op: 'enter', char: 'arif',   portrait: 'arif_base',  slot: 'left' };
  const b1: Beat = { id: 'b1', op: 'enter', char: 'vivian', portrait: 'vivian_base', slot: 'center' };
  const s1 = advance(initialState, beats(b0, b1)); // applies b0 → arif at left
  const s2 = advance(s1,           beats(b0, b1)); // applies b1 → vivian center→right
  assert.ok(s2.slots.right, 'should go to right when left is occupied');
  assert.is(s2.slots.center, null);
});

test('exit removes character from all occupied slots', () => {
  const b0: Beat = { id: 'b0', op: 'enter', char: 'arif', portrait: 'arif_base', slot: 'left' };
  const b1: Beat = { id: 'b1', op: 'exit',  char: 'arif' };
  const s1 = advance(initialState, beats(b0, b1)); // applies b0
  const s2 = advance(s1,           beats(b0, b1)); // applies b1
  assert.is(s2.slots.left, null);
});

test('portrait swaps src without changing characterId', () => {
  const b0: Beat = { id: 'b0', op: 'enter',   char: 'arif', portrait: 'arif_base',      slot: 'left' };
  const b1: Beat = { id: 'b1', op: 'portrait', char: 'arif', portrait: 'arif_concerned' };
  const s1 = advance(initialState, beats(b0, b1)); // applies b0
  const s2 = advance(s1,           beats(b0, b1)); // applies b1
  assert.is(s2.slots.left!.characterId, 'arif');
  assert.is(s2.slots.left!.src, '/assets/cast/arif/variants/arif_concerned.png');
});

test('say with character speaker sets named textBox and gates', () => {
  const beat0: Beat = { id: 'b0', op: 'say', speaker: 'arif', text: 'Hello.' };
  const s = advance(initialState, beats(beat0));
  assert.is(s.textBox?.speaker, 'Arif');
  assert.is(s.textBox?.text, 'Hello.');
  assert.is(s.textBox?.italic, false);
  assert.is(s.waitingForClick, true);
});

test('say with null speaker sets narrator textBox (italic, no speaker name)', () => {
  const beat0: Beat = { id: 'b0', op: 'say', speaker: null, text: 'Narration.' };
  const s = advance(initialState, beats(beat0));
  assert.is(s.textBox?.speaker, null);
  assert.is(s.textBox?.italic, true);
  assert.is(s.waitingForClick, true);
});

test('hold clears textBox and gates', () => {
  const b0: Beat = { id: 'b0', op: 'say',  speaker: null, text: 'text' };
  const b1: Beat = { id: 'b1', op: 'hold', duration: 'beat' };
  const s1 = advance(initialState, beats(b0, b1)); // applies b0 → textBox set, gated
  const s2 = engineReducer(s1, { type: 'CLEAR_GATE' });
  const s3 = advance(s2, beats(b0, b1));           // applies b1 → hold
  assert.is(s3.textBox, null);
  assert.is(s3.waitingForClick, true);
});

test('effect sets activeEffect, does not gate', () => {
  const beat0: Beat = { id: 'b0', op: 'effect', kind: 'shake', intensity: 'heavy', color: 'black' };
  const s = advance(initialState, beats(beat0));
  assert.ok(s.activeEffect);
  assert.is(s.activeEffect!.kind, 'shake');
  assert.is(s.activeEffect!.intensity, 'heavy');
  assert.is(s.waitingForClick, false);
});

test('sfx and music are no-ops (only increment beatIndex)', () => {
  const b0: Beat = { id: 'b0', op: 'sfx',   sound: 'x' };
  const b1: Beat = { id: 'b1', op: 'music', track: null };
  const s1 = advance(initialState, beats(b0, b1)); // applies b0
  const s2 = advance(s1,           beats(b0, b1)); // applies b1
  assert.is(s2.beatIndex, 1);
  assert.is(s2.waitingForClick, false);
  assert.is(s2.textBox, null);
});

test('missing character logs error and does not throw', () => {
  const beat0: Beat = { id: 'b0', op: 'enter', char: 'ghost', portrait: 'ghost_base', slot: 'left' };
  const errors: string[] = [];
  const orig = console.error;
  console.error = (msg: string) => errors.push(msg);
  let threw = false;
  try { advance(initialState, beats(beat0)); } catch { threw = true; }
  console.error = orig;
  assert.is(threw, false, 'must not throw');
  assert.ok(errors.length > 0, 'must log console.error');
});

test.run();
