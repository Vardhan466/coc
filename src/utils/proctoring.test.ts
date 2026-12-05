import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProctoringBadgeMeta,
  isCandidateEligibleForTestStart,
  mapCameraAccessError,
  stopMediaStreamTracks,
} from './proctoring.ts';

test('isCandidateEligibleForTestStart allows starting as soon as camera opens, with no bypass when off', () => {
  const mockStream = { getTracks: () => [] } as unknown as MediaStream;

  assert.equal(isCandidateEligibleForTestStart({ status: 'off', stream: null }), false);
  assert.equal(isCandidateEligibleForTestStart({ status: 'requesting', stream: null }), false);
  assert.equal(isCandidateEligibleForTestStart({ status: 'error', stream: null }), false);
  assert.equal(isCandidateEligibleForTestStart({ status: 'unsupported', stream: null }), false);
  assert.equal(isCandidateEligibleForTestStart({ status: 'active', stream: null }), false);

  // Eligible immediately once camera opens — regardless of focus/lighting quality
  assert.equal(isCandidateEligibleForTestStart({ status: 'active', stream: mockStream }), true);
});

test('mapCameraAccessError classifies permission, hardware, and busy errors without camera-optional bypass text', () => {
  const denied = mapCameraAccessError({ name: 'NotAllowedError' });
  assert.equal(denied.status, 'error');
  assert.match(denied.title, /Permission Required/i);
  assert.doesNotMatch(denied.message, /continue with tab-switch/i);

  const missing = mapCameraAccessError({ name: 'NotFoundError' });
  assert.equal(missing.status, 'error');
  assert.match(missing.title, /No Camera Detected/i);
  assert.doesNotMatch(missing.message, /continue with tab-switch/i);

  const busy = mapCameraAccessError({ name: 'NotReadableError' });
  assert.equal(busy.status, 'error');
  assert.match(busy.title, /Camera Busy/i);

  const generic = mapCameraAccessError(new Error('Hardware timeout'));
  assert.equal(generic.status, 'error');
  assert.equal(generic.message, 'Hardware timeout');
});

test('getProctoringBadgeMeta returns clear labels for active and interrupted monitoring', () => {
  const active = getProctoringBadgeMeta('active');
  assert.equal(active.isLiveCamera, true);
  assert.match(active.label, /Camera Monitoring Active/i);

  const interrupted = getProctoringBadgeMeta('interrupted');
  assert.equal(interrupted.isLiveCamera, false);
  assert.match(interrupted.label, /Interrupted/i);

  const off = getProctoringBadgeMeta('off');
  assert.equal(off.isLiveCamera, false);
  assert.match(off.label, /Camera Pending/i);
});

test('stopMediaStreamTracks stops every track safely without throwing', () => {
  let stoppedCount = 0;
  const mockStream = {
    getTracks: () => [
      { stop: () => { stoppedCount += 1; } },
      { stop: () => { throw new Error('already closed'); } },
    ],
  } as unknown as MediaStream;

  stopMediaStreamTracks(mockStream);
  assert.equal(stoppedCount, 1);
  assert.doesNotThrow(() => stopMediaStreamTracks(null));
});
