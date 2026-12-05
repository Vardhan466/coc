export type CameraProctoringStatus =
  | 'off'
  | 'requesting'
  | 'active'
  | 'interrupted'
  | 'error'
  | 'unsupported';

export interface CameraErrorInfo {
  status: CameraProctoringStatus;
  title: string;
  message: string;
}

export interface CameraEligibilityInput {
  status: CameraProctoringStatus;
  stream: MediaStream | null | undefined;
}

/**
 * Candidate is eligible to launch any proctored test strictly once the camera feed is opened
 * (`status === 'active'` with a valid MediaStream), even if the camera is not focused,
 * centered, or sharp. Starting without a camera is disallowed.
 */
export function isCandidateEligibleForTestStart({ status, stream }: CameraEligibilityInput): boolean {
  return status === 'active' && Boolean(stream);
}

export function mapCameraAccessError(err: unknown): CameraErrorInfo {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const msg =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      status: 'error',
      title: 'Camera Permission Required',
      message:
        'Browser camera access was denied. Please allow camera permission in site settings and click Retry Camera Access to enter the test.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      status: 'error',
      title: 'No Camera Detected',
      message:
        'No active webcam device was found. Connect or enable a camera (no autofocus required) and click Retry Camera Access to start the test.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      status: 'error',
      title: 'Camera Busy',
      message:
        'Your camera appears to be in use by another application. Close the other app and click Retry Camera Access.',
    };
  }

  return {
    status: 'error',
    title: 'Camera Unavailable',
    message:
      msg ||
      'Unable to open live camera feed right now. Opening your camera is required before starting the test.',
  };
}

export function getProctoringBadgeMeta(status: CameraProctoringStatus): {
  label: string;
  sublabel: string;
  isLiveCamera: boolean;
} {
  switch (status) {
    case 'active':
      return {
        label: 'Camera Monitoring Active',
        sublabel: 'Anti-Cheat Video & Tab Guard On',
        isLiveCamera: true,
      };
    case 'interrupted':
      return {
        label: 'Camera Signal Interrupted',
        sublabel: 'Stream ended · Tab Monitor Active',
        isLiveCamera: false,
      };
    case 'requesting':
      return {
        label: 'Initializing Camera...',
        sublabel: 'Awaiting browser permission',
        isLiveCamera: false,
      };
    case 'error':
    case 'unsupported':
      return {
        label: 'Camera Required',
        sublabel: 'Camera unavailable',
        isLiveCamera: false,
      };
    case 'off':
    default:
      return {
        label: 'Camera Pending',
        sublabel: 'Open camera to enter test',
        isLiveCamera: false,
      };
  }
}

export function stopMediaStreamTracks(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore individual track stop failures
      }
    });
  } catch {
    // Non-fatal cleanup
  }
}
