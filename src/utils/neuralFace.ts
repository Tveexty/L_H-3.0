import * as face from '@vladmandic/face-api';

let loading: Promise<unknown> | undefined;
export async function scanFace(video: HTMLVideoElement, signal: AbortSignal, report: (n: number, s: string) => void) {
  report(10, 'Загрузка моделей с диска…');
  loading ??= Promise.all(
    [face.nets.tinyFaceDetector, face.nets.faceLandmark68TinyNet, face.nets.faceRecognitionNet].map((net) =>
      net.loadFromUri('/face'),
    ),
  ).catch((err) => {
    loading = undefined;
    throw err;
  });
  await loading;
  const direction = crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 1 : -1;
  const samples: number[][] = [];
  const deadline = performance.now() + 20000;
  let origin = 0;
  let moved = false;
  const detector = new face.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 });
  while (performance.now() < deadline) {
    signal.throwIfAborted();
    await new Promise((r) => setTimeout(r, 100));
    const results = await face.detectAllFaces(video, detector).withFaceLandmarks(true).withFaceDescriptors();
    signal.throwIfAborted();
    if (results.length !== 1 || results[0].detection.box.width < video.videoWidth * 0.18) {
      report(12, results.length > 1 ? 'В кадре должно быть одно лицо' : 'Посмотрите в камеру и подойдите ближе');
      continue;
    }
    const { landmarks, descriptor } = results[0];
    const eyeX = (points: { x: number }[]) => points.reduce((s, p) => s + p.x, 0) / points.length;
    const left = eyeX(landmarks.getLeftEye()),
      right = eyeX(landmarks.getRightEye());
    const yaw = (landmarks.getNose()[3].x - (left + right) / 2) / Math.max(1, right - left);
    const distance = direction * (yaw - origin);
    if (!samples.length) {
      if (Math.abs(yaw) > 0.19) {
        report(15, 'Смотрите прямо');
        continue;
      }
      origin = yaw;
    } else if (!moved) {
      if (distance < 0.13) {
        report(35, 'Слегка поверните голову ' + (direction === 1 ? 'влево' : 'вправо'));
        continue;
      }
      moved = true;
    } else if (Math.abs(distance) > 0.09) {
      report(65, 'Вернитесь в центр');
      continue;
    }
    samples.push(Array.from(descriptor));
    if (samples.length === 4) {
      report(92, 'Сверка четырёх кадров…');
      return samples;
    }
  }
  throw new Error('Не удалось завершить поворот за 20 секунд. Проверьте освещение и повторите.');
}
