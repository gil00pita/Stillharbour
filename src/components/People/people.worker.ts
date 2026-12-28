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
import type { PeopleDetection } from '../../bindings';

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

async function match(encoded: string, restore?: PeopleDetection[]): Promise<Matches> {
  const image = await createImageBitmap(new Blob([bytes(encoded)], { type: 'image/png' }));
  try {
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const input = tf.browser.fromPixels(context.getImageData(0, 0, image.width, image.height));
    try {
      async function describe(detection: FaceDetection) {
        const task = new DetectAllFaceLandmarksTask(Promise.resolve([{ detection }]), input, true);
        const [face] = await task.withFaceDescriptors();
        return face?.descriptor.every(Number.isFinite) ? face.descriptor : null;
      }
      if (restore) {
        const side = Math.max(image.width, image.height);
        const faces: Matches['faces'] = [];
        for (const {
          group,
          region: [left, top, width, height],
        } of restore) {
          const box = {
            x: left * side - (side - image.width) / 2,
            y: top * side - (side - image.height) / 2,
            width: width * side,
            height: height * side,
          };
          if (!groups.hasAnchor(group)) {
            const rect = new Rect(
              box.x / image.width,
              box.y / image.height,
              box.width / image.width,
              box.height / image.height,
            );
            const descriptor = await describe(new FaceDetection(1, rect, image));
            if (descriptor) groups.restore(group, descriptor);
          }
          faces.push({
            group,
            region: { left, top, width, height },
            portrait: await portrait(image, box),
          });
        }
        return { faces, omitted: 0 };
      }
      const detections = await detectAllFaces(input, options);
      const faces: Matches['faces'] = [];
      const descriptors: Float32Array[] = [];
      // Bound recognition memory even for crowd photos.
      for (const detection of detections.slice(0, 16)) {
        const region = faceRegion(image.width, image.height, detection.box);
        if (region.width <= 0 || region.height <= 0) continue;
        const descriptor = await describe(detection);
        if (!descriptor) continue;
        descriptors.push(descriptor);
        faces.push({
          group: 0,
          portrait: await portrait(image, detection.box),
          region,
        });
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

self.onmessage = async ({
  data,
}: MessageEvent<string | null | number | { png: string; restore: PeopleDetection[] }>) => {
  try {
    if (data === null || typeof data === 'number') {
      groups.reserve(data ?? 0);
      await initialize();
      self.postMessage('ready');
    } else {
      self.postMessage(
        await (typeof data === 'string' ? match(data) : match(data.png, data.restore)),
      );
    }
  } catch {
    self.postMessage('failed');
  }
};
