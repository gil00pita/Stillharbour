import { expect, it, vi } from 'vitest';
import { FaceInference, type FaceBackend } from './face-inference';

const context = (isContextLost = () => false) => ({ canvas: new EventTarget(), isContextLost });

it('initializes WebGL once and keeps it across healthy photos', async () => {
  const load = vi.fn(async () => {});
  const engine = new FaceInference(load, context);
  await engine.initialize();
  expect(await engine.run(async () => 1)).toBe(1);
  expect(await engine.run(async () => 2)).toBe(2);
  expect(engine.backend).toBe('webgl');
  expect(load.mock.calls).toEqual([['webgl']]);
});

it('loads CPU weights if WebGL is unavailable and never checks a CPU context', async () => {
  const lost = vi.fn(context);
  const load = vi.fn(async (backend: FaceBackend) => {
    if (backend === 'webgl') throw new Error('unavailable');
  });
  const engine = new FaceInference(load, lost);
  await engine.initialize();
  expect(await engine.run(async () => engine.backend)).toBe('cpu');
  expect(load.mock.calls).toEqual([['webgl'], ['cpu']]);
  expect(lost).not.toHaveBeenCalled();
});

it.each(['before', 'during', 'shader'])(
  'recovers a WebGL failure (%s) once and stays on CPU',
  async (failure) => {
    let lost = false;
    const load = vi.fn(async () => {});
    const engine = new FaceInference(load, () => context(() => lost));
    await engine.initialize();
    lost = failure === 'before';
    const process = vi.fn(async () => {
      if (failure === 'shader' && engine.backend === 'webgl') throw new Error('shader failed');
      lost = true;
      return engine.backend;
    });
    const commit = vi.fn();
    commit(await engine.run(process));
    expect(commit.mock.calls).toEqual([['cpu']]);
    expect(process).toHaveBeenCalledTimes(failure === 'before' ? 1 : 2);
    expect(await engine.run(process)).toBe('cpu');
    expect(load.mock.calls).toEqual([['webgl'], ['cpu']]);
  },
);

it('propagates CPU setup and inference failures without a retry loop', async () => {
  const broken = new FaceInference(async () => {
    throw new Error('no backend');
  }, context);
  await expect(broken.initialize()).rejects.toThrow('no backend');
  const engine = new FaceInference(async () => {}, context);
  await engine.initialize();
  const fail = vi.fn(async () => {
    throw new Error(engine.backend);
  });
  await expect(engine.run(fail)).rejects.toThrow('cpu');
  expect(fail).toHaveBeenCalledTimes(2);
});

it('retries a pending GPU read if the context disappears in the middle of a draw', async () => {
  const gl = context();
  const detach = vi.spyOn(gl.canvas, 'removeEventListener');
  const engine = new FaceInference(
    async () => {},
    () => gl,
  );
  await engine.initialize();
  const result = engine.run(async () => {
    if (engine.backend === 'cpu') return 'retried';
    gl.canvas.dispatchEvent(new Event('webglcontextlost'));
    return new Promise<never>(() => {});
  });
  await expect(result).resolves.toBe('retried');
  expect(detach).toHaveBeenCalledWith('webglcontextlost', expect.any(Function));
});
