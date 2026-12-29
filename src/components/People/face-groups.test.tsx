import { expect, it } from 'vitest';
import { FaceGroups } from './face-groups';

const face = (x: number, y = 0) => Float32Array.of(x, y);

it('uses a second pose to recognize a weaker match without learning a chain', () => {
  const groups = new FaceGroups();
  expect(groups.assign([face(0)])).toEqual([0]);
  expect(groups.assign([face(0.3)])).toEqual([0]);
  expect(groups.assign([face(0.55)])).toEqual([0]);
  expect(groups.assign([face(0.7)])).toEqual([1]);
});

it('requires a distinct, close supporting example, including after recovery', () => {
  const groups = new FaceGroups();
  groups.reserve(2);
  groups.restore(1, face(0));
  groups.restore(1, face(0.09));
  groups.restore(1, face(0.56));
  expect(groups.assign([face(0.53)])).toEqual([2]);
  groups.restore(1, face(-0.32));
  expect(groups.assign([face(-0.56)])).toEqual([1]);
});

it('replaces a redundant view with a different pose while retaining the original', () => {
  const groups = new FaceGroups();
  for (const x of [0, 0.12, 0.25, -0.31]) expect(groups.assign([face(x)])).toEqual([0]);
  expect(groups.assign([face(-0.55)])).toEqual([0]);
  expect(groups.assign([face(0.55)])).toEqual([0]);
  expect(groups.assign([face(-0.6)])).toEqual([1]);
});

it('leaves an equally supported extension ungrouped for review', () => {
  const groups = new FaceGroups();
  expect(groups.assign([face(0), face(1.1)])).toEqual([0, 1]);
  expect(groups.assign([face(0.3), face(0.8)])).toEqual([0, 1]);
  expect(groups.assign([face(0.55)])).toEqual([2]);
});

it('never uses an example from the same picture to group two detections', () => {
  const groups = new FaceGroups();
  expect(groups.assign([face(0)])).toEqual([0]);
  expect(groups.assign([face(0.3), face(0.55)])).toEqual([0, 1]);
  expect(groups.assign([face(0.55), face(0.3)])).toEqual([1, 0]);
});
