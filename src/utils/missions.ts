/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Mission, PoseLandmarks } from '../types';

/**
 * Calculates 2D Euclidean distance between two points.
 */
function getDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));
}

export const MISSIONS: Mission[] = [
  {
    id: 'both_hands_up',
    nameKo: '양손 들기',
    nameEn: 'Double Raise',
    description: '양팔을 하늘 위로 번쩍 들어 올리세요.',
    cyberInstructions: 'RAISE BOTH WRISTS CLEARLY ABOVE YOUR SHOULDER LINE OR HEAD HEIGHT.',
    poseImagePlaceholder: '🙌',
    validate: (landmarks: PoseLandmarks) => {
      // Landmarks index map:
      // 11: Left Shoulder, 12: Right Shoulder
      // 13: Left Elbow, 14: Right Elbow
      // 15: Left Wrist, 16: Right Wrist
      const lShoulder = landmarks[11];
      const rShoulder = landmarks[12];
      const lWrist = landmarks[15];
      const rWrist = landmarks[16];

      if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
        return { isMatch: false, confidence: 0 };
      }

      // Check visibility of key points
      const minVis = 0.45;
      if (
        (lShoulder.visibility && lShoulder.visibility < minVis) ||
        (rShoulder.visibility && rShoulder.visibility < minVis) ||
        (lWrist.visibility && lWrist.visibility < minVis) ||
        (rWrist.visibility && rWrist.visibility < minVis)
      ) {
        return { isMatch: false, confidence: 0 };
      }

      // In MediaPipe coordinate system, top-left is (0,0), so raising a hand means
      // y is LESS than shoulder y.
      // We check if both wrists are higher than the shoulders (with a safety threshold).
      const rRaised = rWrist.y < rShoulder.y - 0.12;
      const lRaised = lWrist.y < lShoulder.y - 0.12;

      if (rRaised && lRaised) {
        // Calculate nice confidence percentage
        const averageElevation = ((rShoulder.y - rWrist.y) + (lShoulder.y - lWrist.y)) / 2;
        const confidence = Math.min(100, Math.max(0, Math.round((averageElevation / 0.3) * 100)));
        return { isMatch: true, confidence };
      }

      return { isMatch: false, confidence: 0 };
    }
  },
  {
    id: 'right_hand_up',
    nameKo: '오른손 들기',
    nameEn: 'Right Hand Raise',
    description: '오른손만 하늘 높이 들어 올리고, 왼손은 내려 두세요.',
    cyberInstructions: 'RAISE YOUR PHYSICAL RIGHT HAND (LEFT SIDE OF SCREEN) WHILE KEEPING LEFT HAND DOWN.',
    poseImagePlaceholder: '🙋‍♂️',
    validate: (landmarks: PoseLandmarks) => {
      const lShoulder = landmarks[11];
      const rShoulder = landmarks[12];
      const lWrist = landmarks[15];
      const rWrist = landmarks[16];

      if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
        return { isMatch: false, confidence: 0 };
      }

      const minVis = 0.45;
      if (
        (lShoulder.visibility && lShoulder.visibility < minVis) ||
        (rShoulder.visibility && rShoulder.visibility < minVis) ||
        (lWrist.visibility && lWrist.visibility < minVis) ||
        (rWrist.visibility && rWrist.visibility < minVis)
      ) {
        return { isMatch: false, confidence: 0 };
      }

      // Right wrist raised high, left wrist remains low
      const rRaised = rWrist.y < rShoulder.y - 0.12;
      const lNotRaised = lWrist.y > lShoulder.y - 0.05;

      if (rRaised && lNotRaised) {
        const elevation = rShoulder.y - rWrist.y;
        const confidence = Math.min(100, Math.max(0, Math.round((elevation / 0.3) * 100)));
        return { isMatch: true, confidence };
      }

      return { isMatch: false, confidence: 0 };
    }
  },
  {
    id: 'left_hand_up',
    nameKo: '왼손 들기',
    nameEn: 'Left Hand Raise',
    description: '왼손만 하늘 높이 들어 올리고, 오른손은 내려 두세요.',
    cyberInstructions: 'RAISE YOUR PHYSICAL LEFT HAND (RIGHT SIDE OF SCREEN) WHILE KEEPING RIGHT HAND DOWN.',
    poseImagePlaceholder: '🙋‍♀️',
    validate: (landmarks: PoseLandmarks) => {
      const lShoulder = landmarks[11];
      const rShoulder = landmarks[12];
      const lWrist = landmarks[15];
      const rWrist = landmarks[16];

      if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
        return { isMatch: false, confidence: 0 };
      }

      const minVis = 0.45;
      if (
        (lShoulder.visibility && lShoulder.visibility < minVis) ||
        (rShoulder.visibility && rShoulder.visibility < minVis) ||
        (lWrist.visibility && lWrist.visibility < minVis) ||
        (rWrist.visibility && rWrist.visibility < minVis)
      ) {
        return { isMatch: false, confidence: 0 };
      }

      // Left wrist raised high, right wrist remains low
      const lRaised = lWrist.y < lShoulder.y - 0.12;
      const rNotRaised = rWrist.y > rShoulder.y - 0.05;

      if (lRaised && rNotRaised) {
        const elevation = lShoulder.y - lWrist.y;
        const confidence = Math.min(100, Math.max(0, Math.round((elevation / 0.3) * 100)));
        return { isMatch: true, confidence };
      }

      return { isMatch: false, confidence: 0 };
    }
  },
  {
    id: 'spread_arms',
    nameKo: '양팔 벌리기',
    nameEn: 'Wings Spread',
    description: '양팔을 좌우로 넓게 벌려 T자 포즈를 만드세요.',
    cyberInstructions: 'EXTEND BOTH ARMS HORIZONTALLY TO REPLICATE THE CALIBRATED T-POSE GRID.',
    poseImagePlaceholder: '🧍‍♂️',
    validate: (landmarks: PoseLandmarks) => {
      const lShoulder = landmarks[11];
      const rShoulder = landmarks[12];
      const lWrist = landmarks[15];
      const rWrist = landmarks[16];

      if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
        return { isMatch: false, confidence: 0 };
      }

      const minVis = 0.45;
      if (
        (lShoulder.visibility && lShoulder.visibility < minVis) ||
        (rShoulder.visibility && rShoulder.visibility < minVis) ||
        (lWrist.visibility && lWrist.visibility < minVis) ||
        (rWrist.visibility && rWrist.visibility < minVis)
      ) {
        return { isMatch: false, confidence: 0 };
      }

      // Check horizontal extension: the X distance between shoulder and wrist
      // should be substantial.
      const rExtended = Math.abs(rWrist.x - rShoulder.x) > 0.16;
      const lExtended = Math.abs(lWrist.x - lShoulder.x) > 0.16;

      // Wrists should be close to shoulder height (Y variation is small)
      const rAligned = Math.abs(rWrist.y - rShoulder.y) < 0.12;
      const lAligned = Math.abs(lWrist.y - lShoulder.y) < 0.12;

      if (rExtended && lExtended && rAligned && lAligned) {
        const xDiffTotal = Math.abs(rWrist.x - rShoulder.x) + Math.abs(lWrist.x - lShoulder.x);
        const yErrorTotal = Math.abs(rWrist.y - rShoulder.y) + Math.abs(lWrist.y - lShoulder.y);
        const alignmentFactor = Math.max(0, 1 - yErrorTotal / 0.24);
        const confidence = Math.min(100, Math.max(10, Math.round(alignmentFactor * 100)));
        return { isMatch: true, confidence };
      }

      return { isMatch: false, confidence: 0 };
    }
  },
  {
    id: 'attention',
    nameKo: '차렷',
    nameEn: 'At Attention',
    description: '양팔을 몸통 양옆으로 내리고 차렷 기립 상태를 유지하세요.',
    cyberInstructions: 'ALIGN BOTH WRISTS STABLE AND DOWN BY YOUR SIDES IN COMPLIANCE SHAPE.',
    poseImagePlaceholder: '🧍',
    validate: (landmarks: PoseLandmarks) => {
      const lShoulder = landmarks[11];
      const rShoulder = landmarks[12];
      const lWrist = landmarks[15];
      const rWrist = landmarks[16];

      if (!lShoulder || !rShoulder || !lWrist || !rWrist) {
        return { isMatch: false, confidence: 0 };
      }

      const minVis = 0.45;
      if (
        (lShoulder.visibility && lShoulder.visibility < minVis) ||
        (rShoulder.visibility && rShoulder.visibility < minVis) ||
        (lWrist.visibility && lWrist.visibility < minVis) ||
        (rWrist.visibility && rWrist.visibility < minVis)
      ) {
        return { isMatch: false, confidence: 0 };
      }

      // Both wrists are clearly below shoulders
      const rDown = rWrist.y > rShoulder.y + 0.15;
      const lDown = lWrist.y > lShoulder.y + 0.15;

      // Both wrists are close to the sides horizontally
      const rClose = Math.abs(rWrist.x - rShoulder.x) < 0.15;
      const lClose = Math.abs(lWrist.x - lShoulder.x) < 0.15;

      if (rDown && lDown && rClose && lClose) {
        const proximity = Math.abs(rWrist.x - rShoulder.x) + Math.abs(lWrist.x - lShoulder.x);
        const closenessFactor = Math.max(0, 1 - proximity / 0.3);
        const confidence = Math.min(100, Math.max(50, Math.round(closenessFactor * 100)));
        return { isMatch: true, confidence };
      }

      return { isMatch: false, confidence: 0 };
    }
  }
];
