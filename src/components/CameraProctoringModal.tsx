import React, { useEffect, useRef, useState } from 'react';
import { TestPaper } from '../types';
import {
  Camera,
  CheckCircle2,
  Eye,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CameraProctoringStatus,
  isCandidateEligibleForTestStart,
  mapCameraAccessError,
  stopMediaStreamTracks,
} from '../utils/proctoring';

interface CameraProctoringModalProps {
  test: TestPaper | null;
  onCancel: () => void;
  onConfirmStart: (stream: MediaStream | null, cameraEnabled: boolean) => void;
}

export const CameraProctoringModal: React.FC<CameraProctoringModalProps> = ({
  test,
  onCancel,
  onConfirmStart,
}) => {
  const [status, setStatus] = useState<CameraProctoringStatus>('off');
  const [errorInfo, setErrorInfo] = useState<{ title: string; message: string } | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    startedRef.current = false;
    setStatus('off');
    setErrorInfo(null);
    return () => {
      if (!startedRef.current) {
        stopMediaStreamTracks(streamRef.current);
      }
      streamRef.current = null;
    };
  }, [test?.id]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (stream) {
      videoEl.srcObject = stream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [stream]);

  if (!test) return null;

  const qCount = test.questions?.length || test.totalQuestions || 30;
  const durationSec = test.totalDurationSeconds || qCount * (test.questionDurationSeconds || 10);
  const isEligible = isCandidateEligibleForTestStart({ status, stream });

  const handleEnableCamera = async (): Promise<MediaStream | null> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setStatus('unsupported');
      setErrorInfo({
        title: 'Camera API Unsupported',
        message:
          'This browser does not expose camera access. Please open the app in a supported mobile or desktop browser with a camera to enter the test.',
      });
      return null;
    }

    stopMediaStreamTracks(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setStatus('requesting');
    setErrorInfo(null);

    try {
      let mediaStream: MediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } },
          audio: false,
        });
      } catch {
        // Fallback so any camera opens immediately even without specific resolution or autofocus support
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = mediaStream;
      setStream(mediaStream);
      setStatus('active');
      return mediaStream;
    } catch (err) {
      const mapped = mapCameraAccessError(err);
      setStatus(mapped.status);
      setErrorInfo({ title: mapped.title, message: mapped.message });
      return null;
    }
  };

  const handleCancelModal = () => {
    startedRef.current = false;
    stopMediaStreamTracks(streamRef.current);
    streamRef.current = null;
    setStream(null);
    onCancel();
  };

  const handleStartExamWithStream = (chosenStream: MediaStream) => {
    startedRef.current = true;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    onConfirmStart(chosenStream, true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proctoring-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto text-slate-800 animate-modal-pop">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-start justify-between gap-2.5 sm:gap-3">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="proctoring-modal-title"
                className="font-display text-sm sm:text-base font-extrabold text-slate-900 tracking-tight"
              >
                Open Camera to Start Proctored Test
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 break-words">
                {test.title} · {qCount} Questions · {durationSec}s
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCancelModal}
            aria-label="Cancel test launch"
            className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="nexus-spectrum-bar" aria-hidden="true" />

        {/* Body */}
        <div className="p-3.5 sm:p-5 space-y-3 sm:space-y-4">
          {/* Camera Preview Viewport */}
          <div className={`relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 ${isEligible ? 'aspect-video' : 'min-h-[176px] sm:aspect-video'} flex items-center justify-center`}>
            {isEligible && stream ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  onLoadedMetadata={(e) => {
                    void e.currentTarget.play().catch(() => {});
                  }}
                  data-testid="proctoring-preview-video"
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                <div className="absolute top-3 left-3 flex items-center gap-2 bg-slate-950/85 border border-emerald-500/40 text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>CAMERA OPEN · ELIGIBLE TO START</span>
                </div>
              </>
            ) : (
              <div className="p-3.5 sm:p-5 text-center space-y-2.5 sm:space-y-3 max-w-sm">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 flex items-center justify-center mx-auto">
                  {status === 'requesting' ? (
                    <RefreshCw className="w-5 h-5 animate-spin text-amber-400" />
                  ) : (
                    <Camera className="w-5 h-5 text-cyan-400" />
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-sm font-bold text-white">
                    {status === 'requesting'
                      ? 'Opening Camera...'
                      : errorInfo
                      ? errorInfo.title
                      : 'Open Your Camera to Enter'}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {errorInfo
                      ? errorInfo.message
                      : 'Camera must be open to start the test. You are eligible immediately once the camera opens — autofocus or perfect framing is not required.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={status === 'requesting'}
                  onClick={() => void handleEnableCamera()}
                  data-testid="enable-camera-btn"
                  className="btn-nexus inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer max-w-full text-center"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{errorInfo ? 'Retry Camera Access' : 'Open Camera'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Integrity Guardrails Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Test Entry &amp; Anti-Cheat Rules</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
              <div className="flex items-start gap-2">
                <Eye className="w-3.5 h-3.5 text-[#0891b2] shrink-0 mt-0.5" />
                <span>Eligible immediately once your camera opens — unfocused feed is completely fine.</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>2 tab switches or window blurs force-submit &amp; disqualify.</span>
              </div>
            </div>
          </div>

          {isEligible && (
            <div
              data-testid="camera-eligible-banner"
              className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Camera open — you are eligible! Tap Start Proctored Exam to begin immediately.</span>
            </div>
          )}
        </div>

        {/* Footer Actions — Camera required; Start Without Camera removed */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={handleCancelModal}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer text-center"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={status === 'requesting' || !isEligible || !stream}
            onClick={() => {
              if (isEligible && stream) {
                handleStartExamWithStream(stream);
              }
            }}
            data-testid="start-proctored-exam-btn"
            className="btn-nexus w-full sm:w-auto px-4 sm:px-5 py-2.5 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-2 cursor-pointer text-center"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>
              {isEligible ? 'Start Proctored Exam' : 'Open Camera Above to Start'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
