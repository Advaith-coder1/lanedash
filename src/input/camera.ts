export interface Camera {
  video: HTMLVideoElement;
  stop(): void;
}

export class CameraError extends Error {
  constructor(
    readonly kind: 'denied' | 'notFound' | 'insecure' | 'unsupported' | 'other',
    message: string,
  ) {
    super(message);
  }
}

/**
 * Opens the front camera. Must be called from a user gesture (iOS Safari requires it).
 * The stream is only ever attached to a local <video> element: frames are never uploaded.
 * The caller stops it on quit and whenever the tab is hidden.
 */
export async function startCamera(wide: boolean): Promise<Camera> {
  if (!window.isSecureContext) {
    throw new CameraError('insecure', 'The camera only works on HTTPS or localhost pages.');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('unsupported', 'This browser cannot access a camera.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: wide ? 960 : 640 },
        height: { ideal: wide ? 540 : 480 },
      },
      audio: false,
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new CameraError('denied', 'Camera permission was denied.');
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      throw new CameraError('notFound', 'No camera was found.');
    }
    throw new CameraError('other', 'The camera could not be started.');
  }

  const video = document.createElement('video');
  // iOS Safari: inline playback and muted are required for autoplay of the camera stream.
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.autoplay = true;
  video.srcObject = stream;
  await new Promise<void>((resolve) => {
    video.onloadedmetadata = () => resolve();
  });
  await video.play();

  return {
    video,
    stop() {
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };
}
