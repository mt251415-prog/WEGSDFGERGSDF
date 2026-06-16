/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameState = 'LOBBY' | 'GET_READY' | 'PLAYING' | 'ROUND_CLEAR' | 'ROUND_FAILED' | 'GAME_OVER';

export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export type PoseLandmarks = Landmark[];

export interface Mission {
  id: string;
  nameKo: string;
  nameEn: string;
  description: string;
  cyberInstructions: string;
  poseImagePlaceholder: string; // Describes visual icon or illustration
  validate: (landmarks: PoseLandmarks) => { isMatch: boolean; confidence: number };
}

export interface ScoreHistory {
  date: string;
  score: number;
  roundsCleared: number;
  name: string;
}
