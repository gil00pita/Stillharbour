import {
  DetectAllFaceLandmarksTask,
  detectAllFaces,
  env,
  nets,
  tf,
  TinyFaceDetectorOptions,
} from '@vladmandic/face-api';
import detector from '@vladmandic/face-api/model/tiny_face_detector_model.bin?url&inline';
import detectorManifest from '@vladmandic/face-api/model/tiny_face_detector_model-weights_manifest.json';
import landmarks from '@vladmandic/face-api/model/face_landmark_68_tiny_model.bin?url&inline';
import landmarksManifest from '@vladmandic/face-api/model/face_landmark_68_tiny_model-weights_manifest.json';
import recognition from '@vladmandic/face-api/model/face_recognition_model.bin?url&inline';
import recognitionManifest from '@vladmandic/face-api/model/face_recognition_model-weights_manifest.json';
import { FaceGroups, type Matches } from './face-groups';

function bytes(encoded: string) {
  return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
}

// Tensor inputs only. The library's headless adapter supplies the missing
// DOM constructors for its instanceof checks. No model URLs or file access.
async function initialize() {
  Object.assign(globalThis, { global: globalThis });
  env.setEnv(env.createNodejsEnv());
  // The bundled runtime exposes backend selection but omits it from its declarations.
  const runtime = tf as typeof tf & { setBackend(name: 'cpu'): Promise<boolean> };
  if (!(await runtime.setBackend('cpu'))) throw new Error('CPU backend unavailable');
  for (const [network, url, manifest] of [
    [nets.tinyFaceDetector, detector, detectorManifest],
    [nets.faceLandmark68TinyNet, landmarks, landmarksManifest],
    [nets.faceRecognitionNet, recognition, recognitionManifest],
  ] as const) {
    const data = bytes(url.slice(url.indexOf(',') + 1));
    network.loadFromWeightMap(
      tf.io.decodeWeights(
        data.buffer,
        manifest[0]!.weights as Parameters<typeof tf.io.decodeWeights>[1],
      ),
    );
  }
}

const groups = new FaceGroups();
const options = new TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.55 });

async function portrait(
  image: ImageBitmap,
  box: { x: number; y: number; width: number; height: number },
) {
  const crop = new OffscreenCanvas(128, 128);
  const side = Math.min(image.width, image.height, Math.max(box.width, box.height) * 1.45);
  const x = Math.max(0, Math.min(image.width - side, box.x + (box.width - side) / 2));
  const y = Math.max(0, Math.min(image.height - side, box.y + (box.height - side) / 2));
  crop.getContext('2d')!.drawImage(image, x, y, side, side, 0, 0, 128, 128);
  const blob = await crop.convertToBlob({ type: 'image/jpeg', quality: 0.84 });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function match(encoded: string): Promise<Matches> {
  const image = await createImageBitmap(new Blob([bytes(encoded)], { type: 'image/png' }));
  try {
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const input = tf.browser.fromPixels(context.getImageData(0, 0, image.width, image.height));
    try {
      const detections = await detectAllFaces(input, options);
      const faces: Matches['faces'] = [];
      const descriptors: Float32Array[] = [];
      // Bound recognition memory even for crowd photos.
      for (const detection of detections.slice(0, 16)) {
        const task = new DetectAllFaceLandmarksTask(Promise.resolve([{ detection }]), input, true);
        const [face] = await task.withFaceDescriptors();
        if (!face || !face.descriptor.every(Number.isFinite)) continue;
        descriptors.push(face.descriptor);
        faces.push({ group: 0, portrait: await portrait(image, detection.box) });
      }
      groups.assign(descriptors).forEach((group, i) => {
        faces[i]!.group = group;
      });
      return { faces, omitted: detections.length - faces.length };
    } finally {
      input.dispose();
    }
  } finally {
    image.close();
  }
}

self.onmessage = async ({ data }: MessageEvent<string | null>) => {
  try {
    if (data === null) {
      await initialize();
      self.postMessage('ready');
    } else {
      self.postMessage(await match(data));
    }
  } catch {
    self.postMessage('failed');
  }
};
