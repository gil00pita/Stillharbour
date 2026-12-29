import {
  DetectAllFaceLandmarksTask,
  FaceDetection,
  Rect,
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
import { FaceGroups, faceRegion, type Matches } from './face-groups';
import { FaceInference, type FaceBackend } from './face-inference';
import type { PeopleDetection } from '../../bindings';

function bytes(encoded: string) {
  return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
}

// The bundled TensorFlow runtime omits backend selection from its declarations.
const runtime = tf as typeof tf & {
  setBackend(name: FaceBackend): Promise<boolean>;
  getBackend(): string;
  backend(): { getGPGPUContext(): { gl: WebGLRenderingContext } };
};

async function loadModels(backend: FaceBackend) {
  if (!(await runtime.setBackend(backend)) || runtime.getBackend() !== backend)
    throw new Error('Face inference backend unavailable');
  for (const [network, url, manifest] of [
    [nets.tinyFaceDetector, detector, detectorManifest],
    [nets.faceLandmark68TinyNet, landmarks, landmarksManifest],
    [nets.faceRecognitionNet, recognition, recognitionManifest],
  ] as const) {
    // Recreate weights from the bundled bytes on fallback. The original
    // tensors may refer to textures in a lost WebGL context.
    if (network.isLoaded) network.dispose(false);
    const data = bytes(url.slice(url.indexOf(',') + 1));
    network.loadFromWeightMap(
      tf.io.decodeWeights(
        data.buffer,
        manifest[0]!.weights as Parameters<typeof tf.io.decodeWeights>[1],
      ),
    );
  }
}

const inference = new FaceInference(loadModels, () => runtime.backend().getGPGPUContext().gl);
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

function savedDetection(image: ImageData, [left, top, width, height]: PeopleDetection['region']) {
  const side = Math.max(image.width, image.height);
  const rect = new Rect(
    (left * side - (side - image.width) / 2) / image.width,
    (top * side - (side - image.height) / 2) / image.height,
    (width * side) / image.width,
    (height * side) / image.height,
  );
  return new FaceDetection(1, rect, image);
}

async function infer(image: ImageData, restore?: PeopleDetection[]) {
  const input = tf.browser.fromPixels(image);
  try {
    const detections = restore
      ? restore.map(({ region }) => savedDetection(image, region))
      : await detectAllFaces(input, options);
    const faces: Matches['faces'] = [];
    const descriptors: Float32Array[] = [];
    const boxes: FaceDetection['box'][] = [];
    // Bound recognition memory even for crowd photos.
    for (const [index, detection] of detections.slice(0, 16).entries()) {
      const saved = restore?.[index];
      const region = faceRegion(image.width, image.height, detection.box);
      if (saved) {
        // Preserve the original normalized coordinates through checkpoint recovery.
        [region.left, region.top, region.width, region.height] = saved.region;
      }
      if (!Number.isFinite(detection.score) || !Object.values(region).every(Number.isFinite))
        throw new Error('Invalid face detection');
      if (region.width <= 0 || region.height <= 0) continue;
      const task = new DetectAllFaceLandmarksTask(Promise.resolve([{ detection }]), input, true);
      const [face] = await task.withFaceDescriptors();
      if (!face?.descriptor.length || !face.descriptor.every(Number.isFinite))
        throw new Error('Invalid face descriptor');
      descriptors.push(face.descriptor);
      boxes.push(detection.box);
      faces.push({ group: saved?.group ?? 0, portrait: '', region });
    }
    return { faces, descriptors, boxes, omitted: detections.length - faces.length };
  } finally {
    input.dispose();
  }
}

async function match(
  encoded: string,
  restore?: PeopleDetection[],
  referencesOnly = false,
): Promise<Matches> {
  const image = await createImageBitmap(new Blob([bytes(encoded)], { type: 'image/png' }));
  try {
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height);
    const { faces, descriptors, boxes, omitted } = await inference.run(() =>
      infer(pixels, restore),
    );
    if (!referencesOnly) {
      for (const [index, face] of faces.entries())
        face.portrait = await portrait(image, boxes[index]!);
    }
    if (restore) {
      faces.forEach(({ group }, i) => groups.restore(group, descriptors[i]!));
    } else {
      groups.assign(descriptors).forEach((group, i) => {
        faces[i]!.group = group;
      });
    }
    return { faces, omitted, backend: inference.backend };
  } finally {
    image.close();
  }
}

self.onmessage = async ({
  data,
}: MessageEvent<
  string | null | number | { png: string; restore: PeopleDetection[]; referencesOnly?: boolean }
>) => {
  try {
    if (data === null || typeof data === 'number') {
      groups.reserve(data ?? 0);
      // The headless adapter supplies DOM constructors for tensor-only input.
      Object.assign(globalThis, { global: globalThis });
      env.setEnv(env.createNodejsEnv());
      await inference.initialize();
      self.postMessage('ready');
    } else {
      self.postMessage(
        await (typeof data === 'string'
          ? match(data)
          : match(data.png, data.restore, data.referencesOnly)),
      );
    }
  } catch {
    self.postMessage('failed');
  }
};
