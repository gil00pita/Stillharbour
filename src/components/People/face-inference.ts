export type FaceBackend = 'webgl' | 'cpu';

type GraphicsContext = {
  canvas: EventTarget;
  isContextLost(): boolean;
};

// A readback can stay pending indefinitely if the GPU disappears mid-draw.
// Listen before starting inference and detach even on a shader error.
async function withContext<T>(gl: GraphicsContext, infer: () => Promise<T>) {
  let onLoss: () => void;
  const lost = new Promise<never>((_, reject) => {
    onLoss = () => reject(new Error('WebGL context lost'));
    gl.canvas.addEventListener('webglcontextlost', onLoss);
  });
  try {
    return await Promise.race([lost, infer()]);
  } finally {
    gl.canvas.removeEventListener('webglcontextlost', onLoss!);
  }
}

// The scan issues one request at a time. Once WebGL fails, keep this worker
// on CPU so the next photo doesn't repeat a failed setup or shader compile.
export class FaceInference {
  private active?: FaceBackend;

  constructor(
    private readonly load: (backend: FaceBackend) => Promise<void>,
    private readonly context: () => GraphicsContext,
  ) {}

  get backend() {
    if (!this.active) throw new Error('Face matcher not initialized');
    return this.active;
  }

  async initialize() {
    try {
      await this.load('webgl');
      if (!this.context().isContextLost()) {
        this.active = 'webgl';
        return;
      }
    } catch {
      // WebGL may be unavailable or the WebView may reject the model.
    }
    await this.useCpu();
  }

  private async useCpu() {
    await this.load('cpu');
    this.active = 'cpu';
  }

  // Only run pure inference here. Crops, group updates and persistence happen
  // once, after a complete result from a healthy backend.
  async run<T>(infer: () => Promise<T>): Promise<T> {
    if (this.backend === 'webgl') {
      try {
        const gl = this.context();
        if (!gl.isContextLost()) {
          const result = await withContext(gl, infer);
          if (!gl.isContextLost()) return result;
        }
      } catch {
        // Retry the same pixels on CPU, including on a first-use shader error.
      }
      await this.useCpu();
    }
    return infer();
  }
}
