/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { GameState, Landmark, Mission, ScoreHistory } from './types';
import { MISSIONS } from './utils/missions';
import { synths } from './utils/audio';
import Footer from './components/Footer';
import Leaderboard from './components/Leaderboard';
import { 
  Camera, 
  Tv, 
  Cpu, 
  Award, 
  Volume2, 
  VolumeX, 
  RefreshCw, 
  Play, 
  Flame, 
  Zap, 
  Heart, 
  Clock, 
  ShieldAlert, 
  Check, 
  HelpCircle,
  Eye,
  Video
} from 'lucide-react';

// Declare global properties for standard MediaPipe compilation in Vite
declare global {
  interface Window {
    Pose: any;
    Camera: any;
  }
}

export default function App() {
  // --- Game Loop States ---
  const [gameState, setGameState] = useState<GameState>('LOBBY');
  const [score, setScore] = useState<number>(0);
  const [roundsCleared, setRoundsCleared] = useState<number>(0);
  const [lives, setLives] = useState<number>(3);
  const [currentMission, setCurrentMission] = useState<Mission | null>(null);
  
  // --- Timer & Progression States ---
  const [timeLeft, setTimeLeft] = useState<number>(10.0); // 10.0s time limit
  const [holdProgress, setHoldProgress] = useState<number>(0); // 0 to 100 percent
  const [getReadyCountdown, setGetReadyCountdown] = useState<number>(3); // 3, 2, 1 countdown
  
  // --- Configuration & Status ---
  const [useWebcam, setUseWebcam] = useState<boolean>(true); // Web cam vs simulation mode
  const [simulatedPose, setSimulatedPose] = useState<string>('idle'); // Simulated poses trigger button
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [pilotName, setPilotName] = useState<string>('NEO_PILOT');
  
  // --- MediaPipe & Canvas refs ---
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraInstanceRef = useRef<any>(null);
  const poseInstanceRef = useRef<any>(null);
  
  // Tracker refs for accurate holding evaluations (avoiding state latency)
  const isMatchRef = useRef<boolean>(false);
  const holdStartTimeRef = useRef<number | null>(null);
  const landmarksRef = useRef<Landmark[]>([]);
  const lastActiveCheckRef = useRef<number>(Date.now());
  const [mpScriptsLoaded, setMpScriptsLoaded] = useState<boolean>(false);
  const [mpInitializing, setMpInitializing] = useState<boolean>(false);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  
  // 10-second ticker interval handle
  const playingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Load MediaPipe scripts detection on mount
  useEffect(() => {
    const checkInterval = setInterval(() => {
      if (window.Pose && window.Camera) {
        setMpScriptsLoaded(true);
        clearInterval(checkInterval);
      }
    }, 200);

    // Fallback script creation if they aren't loaded yet
    const timeout = setTimeout(() => {
      if (!window.Pose || !window.Camera) {
        console.warn('Neural MediaPipe modules took longer to initiate. Falling back to clean loading protocol.');
      }
    }, 5000);

    return () => {
      clearInterval(checkInterval);
      clearTimeout(timeout);
    };
  }, []);

  // --- Core Game Mode Audio wrappers ---
  const triggerAudio = (action: 'click' | 'beep' | 'ready' | 'clear' | 'failed' | 'gameover', freq = 440) => {
    if (!soundEnabled) return;
    if (action === 'click') synths.playClick();
    if (action === 'beep') synths.playBeep(freq);
    if (action === 'ready') synths.playGetReady();
    if (action === 'clear') synths.playMissionClear();
    if (action === 'failed') synths.playRoundFailed();
    if (action === 'gameover') synths.playGameOver();
  };

  // --- Save / Load Leaderboard ---
  const recordHighScore = (finalScore: number, finalRounds: number) => {
    try {
      const saved = localStorage.getItem('ai_pose_highscores');
      let parsed: ScoreHistory[] = [];
      if (saved) {
        parsed = JSON.parse(saved);
      }
      
      const newScore: ScoreHistory = {
        name: pilotName.trim() || 'NEO_PILOT',
        score: finalScore,
        roundsCleared: finalRounds,
        date: new Date().toISOString().split('T')[0]
      };
      
      parsed.push(newScore);
      // Sort and keep top 5
      parsed.sort((a, b) => b.score - a.score);
      const topFive = parsed.slice(0, 5);
      
      localStorage.setItem('ai_pose_highscores', JSON.stringify(topFive));
    } catch (e) {
      console.error('Failed to log neural coordinates to main DB', e);
    }
  };

  // --- Cleanup Active Webcam/Pose sessions ---
  const stopWebcamAndTracking = () => {
    setCameraActive(false);
    if (cameraInstanceRef.current) {
      try {
        cameraInstanceRef.current.stop();
        cameraInstanceRef.current = null;
      } catch (e) {
        console.warn('Error releasing webcam camera module', e);
      }
    }
    if (poseInstanceRef.current) {
      try {
        poseInstanceRef.current.close();
        poseInstanceRef.current = null;
      } catch (e) {
        console.warn('Error releasing neural tracking model', e);
      }
    }
  };

  // --- Start Webcam & MediaPipe Tracking ---
  const startWebcamAndTracking = async () => {
    if (!mpScriptsLoaded) {
      setCameraError('AI Neural Vision scripts are still stabilizing. Please stand by.');
      return;
    }
    
    stopWebcamAndTracking();
    setMpInitializing(true);
    setCameraError(null);

    try {
      // 1. Initialize Pose module
      const pose = new window.Pose({
        locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`,
      });

      pose.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });

      // 2. Define frame evaluation callback
      pose.onResults((results: any) => {
        setMpInitializing(false);
        setCameraActive(true);
        
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Clear and draw mirror camera feed
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        if (results.image) {
          ctx.save();
          // Mirror rendering horizontally
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
          ctx.restore();
        } else if (video) {
          // Draw plain video in case image result is skipped
          ctx.save();
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          ctx.restore();
        }

        // Draw HUD lines & Cyber grid background overlay
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.1)';
        ctx.lineWidth = 1;
        // Drawing vertical grid line divider
        ctx.beginPath();
        ctx.moveTo(canvas.width / 2, 0);
        ctx.lineTo(canvas.width / 2, canvas.height);
        ctx.stroke();

        // Drawing horizontal shoulder guideline alignment
        ctx.beginPath();
        ctx.moveTo(0, canvas.height * 0.45);
        ctx.lineTo(canvas.width, canvas.height * 0.45);
        ctx.stroke();

        // Check if Pose landmarks were detected
        if (results.poseLandmarks) {
          landmarksRef.current = results.poseLandmarks;
          
          // Draw standard Cyber Skeleton connections
          drawCyberSkeleton(ctx, results.poseLandmarks, canvas.width, canvas.height);
        } else {
          landmarksRef.current = [];
        }
      });

      poseInstanceRef.current = pose;

      // 3. Connect to Camera
      if (videoRef.current) {
        const camera = new window.Camera(videoRef.current, {
          onFrame: async () => {
            if (poseInstanceRef.current && videoRef.current) {
              await poseInstanceRef.current.send({ image: videoRef.current });
            }
          },
          width: 640,
          height: 360,
        });

        cameraInstanceRef.current = camera;
        await camera.start();
      } else {
        throw new Error('Video container element unreferenced.');
      }
    } catch (err: any) {
      console.error('Camera Init Error:', err);
      setMpInitializing(false);
      setCameraError(
        'GRID DENIED ACCESS. Please check connection, authorize camera node, or shift to Simulation Mode.'
      );
    }
  };

  // Switch between webcam and simulation mode
  const handleModeSwitch = (toWebcam: boolean) => {
    triggerAudio('click');
    setUseWebcam(toWebcam);
    if (toWebcam) {
      startWebcamAndTracking();
    } else {
      stopWebcamAndTracking();
    }
  };

  // Trigger game start
  const handleStartGame = () => {
    triggerAudio('click');
    setScore(0);
    setRoundsCleared(0);
    setLives(3);
    setHoldProgress(0);
    isMatchRef.current = false;
    holdStartTimeRef.current = null;
    landmarksRef.current = [];
    
    // Pick first random mission
    const firstMission = MISSIONS[Math.floor(Math.random() * MISSIONS.length)];
    setCurrentMission(firstMission);

    if (useWebcam) {
      startWebcamAndTracking();
    }

    setGetReadyCountdown(3);
    setGameState('GET_READY');
  };

  // --- Handle Transitions to States ---
  const handleRoundSuccess = () => {
    if (playingIntervalRef.current) clearInterval(playingIntervalRef.current);
    triggerAudio('clear');
    
    // Calculate Score: 100 base + time remaining multiplier
    const rawTimeBonus = Math.round(timeLeft * 15);
    const addedPoints = 100 + rawTimeBonus;
    setScore((prev) => prev + addedPoints);
    setRoundsCleared((prev) => prev + 1);
    
    setGameState('ROUND_CLEAR');

    // Auto proceed to next round after 2 seconds
    setTimeout(() => {
      // Pick next mission (prevent repeating the same exact mission immediately for variety)
      const nextMissionsFiltered = MISSIONS.filter((m) => m.id !== currentMission?.id);
      const nextMission = nextMissionsFiltered[Math.floor(Math.random() * nextMissionsFiltered.length)];
      
      setCurrentMission(nextMission);
      setTimeLeft(10.0);
      setHoldProgress(0);
      isMatchRef.current = false;
      holdStartTimeRef.current = null;
      
      setGetReadyCountdown(3);
      setGameState('GET_READY');
    }, 2000);
  };

  const handleRoundFailure = () => {
    if (playingIntervalRef.current) clearInterval(playingIntervalRef.current);
    triggerAudio('failed');
    
    const nextLives = lives - 1;
    setLives(nextLives);
    setGameState('ROUND_FAILED');

    // Auto proceed or Game Over after 2 seconds
    setTimeout(() => {
      if (nextLives <= 0) {
        triggerAudio('gameover');
        recordHighScore(score, roundsCleared);
        setGameState('GAME_OVER');
      } else {
        // Pick new mission
        const nextMission = MISSIONS[Math.floor(Math.random() * MISSIONS.length)];
        setCurrentMission(nextMission);
        setTimeLeft(10.0);
        setHoldProgress(0);
        isMatchRef.current = false;
        holdStartTimeRef.current = null;
        
        setGetReadyCountdown(3);
        setGameState('GET_READY');
      }
    }, 2200);
  };

  // --- Real-time Pose Validation Ticker ---
  // Evaluates standard frames according to active mode (webcam or manual buttons)
  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    const evaluationTicker = setInterval(() => {
      let match = false;
      let scoreConfidence = 0;

      if (!useWebcam) {
        // In simulation mode, compare current simulatedPose state against currentMission
        if (currentMission) {
          match = simulatedPose === currentMission.id;
          scoreConfidence = match ? 100 : 0;
        }
      } else {
        // In webcam mode, pull the keypoints analyzed on the canvas callback
        if (currentMission && landmarksRef.current.length > 0) {
          const result = currentMission.validate(landmarksRef.current);
          match = result.isMatch;
          scoreConfidence = result.confidence;
        }
      }

      // Handle the holding window math (must maintain perfectly for 1000ms/1s)
      if (match) {
        if (!isMatchRef.current) {
          // Just entered matching pose! Record start timestamp
          isMatchRef.current = true;
          holdStartTimeRef.current = Date.now();
          setHoldProgress(1); // Small bump to animate immediately
          triggerAudio('beep', 580); // Quick chirp feedback
        } else {
          // Already in match! Measure progress
          const startTime = holdStartTimeRef.current || Date.now();
          const elapsed = Date.now() - startTime;
          const progressPercent = Math.min(100, Math.round((elapsed / 1000) * 100));
          setHoldProgress(progressPercent);

          if (progressPercent >= 100) {
            handleRoundSuccess();
          }
        }
      } else {
        // Broke matching posture
        if (isMatchRef.current) {
          isMatchRef.current = false;
          holdStartTimeRef.current = null;
          setHoldProgress(0);
        }
      }
    }, 50); // Frequent checks for extremely responsive hold tracking

    return () => clearInterval(evaluationTicker);
  }, [gameState, currentMission, useWebcam, simulatedPose]);

  // --- Get Ready State Countdown Ticker ---
  useEffect(() => {
    if (gameState !== 'GET_READY') return;

    triggerAudio('beep', 400 + (3 - getReadyCountdown) * 150);

    const timer = setTimeout(() => {
      if (getReadyCountdown > 1) {
        setGetReadyCountdown((prev) => prev - 1);
      } else {
        // Shift into main combat gameplay
        setTimeLeft(10.0);
        setHoldProgress(0);
        isMatchRef.current = false;
        holdStartTimeRef.current = null;
        setGameState('PLAYING');
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [gameState, getReadyCountdown]);

  // --- Main 10-Second Time Ticker ---
  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    playingIntervalRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, parseFloat((prev - 0.1).toFixed(1)));
        if (next <= 0) {
          // Timer expired! Hold condition not satisfied
          clearInterval(playingIntervalRef.current!);
          handleRoundFailure();
          return 0;
        }
        return next;
      });
    }, 100);

    return () => {
      if (playingIntervalRef.current) clearInterval(playingIntervalRef.current);
    };
  }, [gameState]);

  // --- Simulation Figure Canvas Animation ---
  // Renders a high-tech glowing cybernetic companion figure in case Webcam is disabled,
  // making simulation mode look polished and extremely detailed!
  useEffect(() => {
    if (useWebcam) return;

    const canv = canvasRef.current;
    if (!canv) return;
    const ctx = canv.getContext('2d');
    if (!ctx) return;

    let frameId: number;
    let angle = 0;

    const renderSimulator = () => {
      angle += 0.02;
      ctx.fillStyle = '#0f0f1b';
      ctx.fillRect(0, 0, canv.width, canv.height);

      // Draw subtle cyan scan grid overlay
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.05)';
      ctx.lineWidth = 1;
      for (let i = 0; i < canv.width; i += 30) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, canv.height); ctx.stroke();
      }
      for (let j = 0; j < canv.height; j += 30) {
        ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(canv.width, j); ctx.stroke();
      }

      // Draw beautiful target reticle rings
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.2)';
      ctx.beginPath();
      ctx.arc(canv.width / 2, canv.height / 2, 120 + Math.sin(angle) * 10, 0, Math.PI * 2);
      ctx.stroke();

      // Cyber hologram text coordinates label
      ctx.font = '9px monospace';
      ctx.fillStyle = 'rgba(6,182,212,0.4)';
      ctx.fillText(`ROTATION_MATRIX_Z: ${(angle % (Math.PI * 2)).toFixed(3)}`, 20, 30);
      ctx.fillText(`SIMULATOR_STATE: ONLINE`, 20, 45);
      ctx.fillText(`ACTIVE_MIRROR: OFF`, 20, 60);

      // Anchor point coordinates representing upper body skeleton
      const midX = canv.width / 2;
      const midY = canv.height / 2 + 50;

      // Define bone locations relative to body center based on simulatedPose
      const headY = midY - 140;
      const shoulderY = midY - 90;
      let lWrist = { x: midX - 100, y: midY - 60 };
      let rWrist = { x: midX + 100, y: midY - 60 };
      let lElbow = { x: midX - 60, y: midY - 70 };
      let rElbow = { x: midX + 60, y: midY - 70 };

      // Set customized visual configurations depending on simulated posture
      if (simulatedPose === 'both_hands_up') {
        lWrist = { x: midX - 80, y: midY - 210 };
        lElbow = { x: midX - 70, y: midY - 150 };
        rWrist = { x: midX + 80, y: midY - 210 };
        rElbow = { x: midX + 70, y: midY - 150 };
      } else if (simulatedPose === 'right_hand_up') {
        // Right hand high, left hand down
        rWrist = { x: midX + 80, y: midY - 210 };
        rElbow = { x: midX + 70, y: midY - 150 };
        lWrist = { x: midX - 40, y: midY - 10 };
        lElbow = { x: midX - 50, y: midY - 50 };
      } else if (simulatedPose === 'left_hand_up') {
        // Left hand high, right hand down
        lWrist = { x: midX - 80, y: midY - 210 };
        lElbow = { x: midX - 70, y: midY - 150 };
        rWrist = { x: midX + 40, y: midY - 10 };
        rElbow = { x: midX + 50, y: midY - 50 };
      } else if (simulatedPose === 'spread_arms') {
        lWrist = { x: midX - 150, y: shoulderY };
        lElbow = { x: midX - 85, y: shoulderY };
        rWrist = { x: midX + 150, y: shoulderY };
        rElbow = { x: midX + 85, y: shoulderY };
      } else if (simulatedPose === 'attention') {
        lWrist = { x: midX - 35, y: midY + 10 };
        lElbow = { x: midX - 40, y: midY - 40 };
        rWrist = { x: midX + 35, y: midY + 10 };
        rElbow = { x: midX + 40, y: midY - 40 };
      } else {
        // Idle breathing posture oscillation
        const wave = Math.sin(angle * 2.5) * 5;
        lWrist = { x: midX - 60, y: midY - 50 + wave };
        lElbow = { x: midX - 50, y: midY - 65 + wave / 2 };
        rWrist = { x: midX + 60, y: midY - 50 + wave };
        rElbow = { x: midX + 50, y: midY - 65 + wave / 2 };
      }

      // Render the skeleton onto canvas
      ctx.shadowBlur = 15;
      const isCurrentlyMatching = currentMission && simulatedPose === currentMission.id;
      const skeletonColor = isCurrentlyMatching ? '#84cc16' : '#06b6d4';
      ctx.shadowColor = skeletonColor;
      ctx.strokeStyle = skeletonColor;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. Draw head ring
      ctx.beginPath();
      ctx.arc(midX, headY, 25, 0, Math.PI * 2);
      ctx.stroke();

      // 2. Draw torso bones
      ctx.beginPath();
      // Shoulder-to-shoulder
      ctx.moveTo(midX - 45, shoulderY);
      ctx.lineTo(midX + 45, shoulderY);
      // Spinal cord
      ctx.moveTo(midX, shoulderY);
      ctx.lineTo(midX, midY);
      // Hips guide
      ctx.moveTo(midX - 30, midY);
      ctx.lineTo(midX + 30, midY);
      ctx.stroke();

      // 3. Draw arms
      ctx.beginPath();
      // Left arm segment
      ctx.moveTo(midX - 45, shoulderY);
      ctx.lineTo(lElbow.x, lElbow.y);
      ctx.lineTo(lWrist.x, lWrist.y);
      // Right arm segment
      ctx.moveTo(midX + 45, shoulderY);
      ctx.lineTo(rElbow.x, rElbow.y);
      ctx.lineTo(rWrist.x, rWrist.y);
      ctx.stroke();

      // 4. Draw joints glowing nodes
      ctx.fillStyle = '#ec4899';
      ctx.shadowColor = '#ec4899';
      ctx.shadowBlur = 10;
      const joints = [
        { x: midX - 45, y: shoulderY },
        { x: midX + 45, y: shoulderY },
        lElbow,
        rElbow,
        lWrist,
        rWrist,
        { x: midX - 30, y: midY },
        { x: midX + 30, y: midY }
      ];

      joints.forEach((joint) => {
        ctx.beginPath();
        ctx.arc(joint.x, joint.y, 6, 0, Math.PI * 2);
        ctx.fill();
      });

      // Show match banner inside holographic display
      if (isCurrentlyMatching) {
        ctx.shadowBlur = 15;
        ctx.shadowColor = '#84cc16';
        ctx.fillStyle = 'rgba(132, 204, 22, 0.15)';
        ctx.fillRect(canv.width / 2 - 150, canv.height - 50, 300, 35);
        ctx.strokeStyle = '#84cc16';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(canv.width / 2 - 150, canv.height - 50, 300, 35);

        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = '#84cc16';
        ctx.textAlign = 'center';
        ctx.fillText('POSTURE CONFIRMED // LOCKING ON TARGET', canv.width / 2, canv.height - 28);
      } else {
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ec4899';
        ctx.fillStyle = 'rgba(236, 72, 153, 0.1)';
        ctx.fillRect(canv.width / 2 - 150, canv.height - 50, 300, 35);
        ctx.strokeStyle = '#ec4899';
        ctx.lineWidth = 1;
        ctx.strokeRect(canv.width / 2 - 150, canv.height - 50, 300, 35);

        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = '#ec4899';
        ctx.textAlign = 'center';
        ctx.fillText('MISMATCH // STAND BY FOR SENSORY SIGNALS', canv.width / 2, canv.height - 28);
      }

      ctx.shadowBlur = 0; // Reset
      ctx.textAlign = 'left'; // Reset alignment

      frameId = requestAnimationFrame(renderSimulator);
    };

    renderSimulator();

    return () => cancelAnimationFrame(frameId);
  }, [useWebcam, simulatedPose, currentMission]);

  // --- Draw Cyber Net Skeleton on Live Feed ---
  const drawCyberSkeleton = (
    ctx: CanvasRenderingContext2D,
    landmarks: Landmark[],
    width: number,
    height: number
  ) => {
    // Indices references:
    // Left shoulder (11), Right shoulder (12), Left elbow (13), Right elbow (14)
    // Left wrist (15), Right wrist (16), Left hip (23), Right hip (24)
    const getScreenCoord = (lm: Landmark) => {
      return {
        // Mirrored coordinate translation:
        x: (1 - lm.x) * width,
        y: lm.y * height,
        visibility: lm.visibility || 0,
      };
    };

    try {
      const joints = [11, 12, 13, 14, 15, 16, 23, 24].reduce((acc: any, index) => {
        if (landmarks[index]) {
          acc[index] = getScreenCoord(landmarks[index]);
        }
        return acc;
      }, {});

      // Drawing segments
      const connections = [
        [11, 12], // Shoulder to shoulder
        [11, 13], // Left shoulder to elbow
        [13, 15], // Left elbow to wrist
        [12, 14], // Right shoulder to elbow
        [14, 16], // Right elbow to wrist
        [11, 23], // Left shoulder to hip
        [12, 24], // Right shoulder to hip
        [23, 24], // Hip to hip
      ];

      ctx.shadowBlur = 15;
      const isCurrentlyMatching = currentMission && isMatchRef.current;
      const drawColor = isCurrentlyMatching ? '#84cc16' : '#ec4899';
      ctx.shadowColor = drawColor;
      ctx.strokeStyle = drawColor;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';

      connections.forEach(([ptA, ptB]) => {
        const a = joints[ptA];
        const b = joints[ptB];
        if (a && b && a.visibility > 0.45 && b.visibility > 0.45) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      });

      // Drawing glowing joint trackers
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#06b6d4';
      ctx.shadowColor = '#06b6d4';
      Object.keys(joints).forEach((key) => {
        const pt = joints[key];
        if (pt && pt.visibility > 0.45) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Draw custom HUD target bracket around user heads
      const nose = landmarks[0];
      if (nose && nose.visibility && nose.visibility > 0.5) {
        const nosePt = getScreenCoord(nose);
        ctx.strokeStyle = '#84cc16';
        ctx.shadowColor = '#84cc16';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        // Custom crosshair HUD overlay on nose
        ctx.arc(nosePt.x, nosePt.y, 16, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = '#84cc16';
        ctx.fillText('TARGET_CENTROID', nosePt.x + 22, nosePt.y + 3);
      }
    } catch (e) {
      console.warn('Failed drawing cyber-skeleton overlays', e);
    } finally {
      ctx.shadowBlur = 0; // Reset canvas glow states
    }
  };

  // Safe manual pose trigger shortcut helper for debugging
  const simulatePoseShortcut = (poseId: string) => {
    triggerAudio('click');
    setSimulatedPose(poseId);
  };

  return (
    <div className="min-h-screen bg-[#0e0e16] text-white font-sans selection:bg-cyan-500 selection:text-black flex flex-col justify-between">
      
      {/* Cybernetic Header */}
      <header className="border-b border-cyan-500/10 bg-black/40 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded border border-cyan-500/30 flex items-center justify-center bg-cyan-950/20 text-cyan-400 font-display font-black shadow-cyber-cyan text-lg select-none animate-pulse">
              AI
            </div>
            <div>
              <h1 className="font-display font-extrabold text-lg tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-pink-500">
                AI POSE MISSION GAME
              </h1>
              <p className="text-[10px] font-mono text-gray-400 tracking-widest text-[#84cc16]">
                NEURAL POSTURE SYNCHRONIZATION // WITHSEOK
              </p>
            </div>
          </div>

          {/* Sound & Configuration HUD */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) {
                  // Resume web audio context safely
                  const TempCtx = window.AudioContext || (window as any).webkitAudioContext;
                  if (TempCtx) {
                    new TempCtx();
                  }
                }
              }}
              className={`p-2 rounded border transition-all duration-150 flex items-center gap-1.5 text-xs font-mono ${
                soundEnabled 
                  ? 'border-cyan-500/30 text-cyan-400 bg-cyan-500/10 shadow-[0_0_8px_rgba(6,182,212,0.1)]' 
                  : 'border-white/5 text-gray-500 bg-white/5'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{soundEnabled ? 'AUDIO_ON' : 'AUDIO_MUTED'}</span>
            </button>

            <button
              onClick={() => handleModeSwitch(!useWebcam)}
              className={`p-2 rounded border transition-all duration-150 flex items-center gap-1.5 text-xs font-mono ${
                useWebcam 
                  ? 'border-pink-500/30 text-pink-400 bg-pink-500/10 shadow-[0_0_8px_rgba(244,63,94,0.1)]' 
                  : 'border-cyan-500/30 text-cyan-400 bg-cyan-500/10 shadow-[0_0_8px_rgba(6,182,212,0.1)]'
              }`}
            >
              {useWebcam ? <Video className="w-4 h-4" /> : <Cpu className="w-4 h-4" />}
              <span>{useWebcam ? 'WEBCAM_LIVE' : 'SIMULATOR'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="max-w-7xl mx-auto px-4 py-6 w-full flex-grow flex flex-col justify-center">
        
        {/* LOBBY STATE VIEW */}
        {gameState === 'LOBBY' && (
          <div className="max-w-4xl mx-auto w-full grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch animate-fade-in">
            
            {/* Vibe Terminal and start menu */}
            <div className="md:col-span-7 bg-[#161622]/35 border border-cyan-500/20 rounded-xl p-6 flex flex-col justify-between backdrop-blur-md relative overflow-hidden scanlines">
              <div>
                <div className="bg-cyan-500/10 text-cyan-400 font-mono text-[10px] py-1 px-3.5 rounded-full inline-block mb-4 border border-cyan-500/20 tracking-wider">
                  SYSTEM READY // CORE OPERATIONAL
                </div>
                
                <h2 className="font-display text-2xl font-black text-white leading-tight mb-2 tracking-wide">
                  CONNECT YOUR <span className="text-cyan-400">BODY</span>
                  <br />TO THE NEURAL GRID
                </h2>
                
                <p className="text-xs text-gray-400 leading-relaxed font-sans mb-6">
                  OpenCV와 MediaPipe Pose의 신경망을 활용해 당신의 상반신 움직임을 실시간으로 감지합니다. 
                  주어진 5가지 미션 포즈를 <span className="text-[#84cc16] font-semibold">10초</span> 안에 취하고, 
                  정확히 <span className="text-[#84cc16] font-semibold">1초(1000ms)</span> 동안 유지해 락온 하세요!
                </p>

                {/* Pilot Registration form */}
                <div className="mb-6 border border-white/5 bg-white/5 rounded-lg p-4">
                  <label className="block text-[10px] font-mono text-cyan-400 tracking-wider mb-2">
                    REGISTER PILOT CALLSIGN
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={pilotName}
                    onChange={(e) => setPilotName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                    placeholder="ENTER_PILOT_CALLSIGN"
                    className="w-full bg-black/60 border border-cyan-500/20 rounded px-3 py-2 text-sm font-mono text-cyan-400 placeholder-cyan-950 focus:outline-none focus:border-cyan-400 transition-colors uppercase"
                  />
                  <span className="text-[9px] font-mono text-gray-500 mt-1 block">
                    Alphanumeric characters & underscores only.
                  </span>
                </div>

                {/* Interactive Pose Rules explanation box */}
                <div className="grid grid-cols-5 gap-2 mb-6">
                  {MISSIONS.map((m) => (
                    <div 
                      key={m.id}
                      className="border border-white/5 bg-[#0e0e16]/40 p-2 rounded text-center transition-all hover:border-cyan-500/30"
                      title={m.description}
                    >
                      <div className="text-lg mb-1">{m.poseImagePlaceholder}</div>
                      <div className="text-[9px] font-sans text-gray-400 truncate font-semibold">{m.nameKo}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={handleStartGame}
                  className="flex-1 font-display font-black bg-gradient-to-r from-cyan-400 to-cyan-600 text-black hover:from-cyan-300 hover:to-cyan-500 py-4 px-6 rounded-lg transition-all duration-150 flex items-center justify-center gap-2 shadow-cyber-cyan group cursor-pointer text-sm tracking-wider"
                >
                  <Play className="w-5 h-5 fill-black group-hover:scale-110 transition-transform" />
                  INITIALIZE MISSION INTERFACE
                </button>
              </div>
            </div>

            {/* Side info columns: High score + System requirements */}
            <div className="md:col-span-5 flex flex-col gap-6">
              
              {/* Leaderboard panel */}
              <Leaderboard />

              {/* Training calibration node */}
              <div className="bg-[#161622]/35 border border-pink-500/10 rounded-xl p-5 backdrop-blur-md">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-2 h-2 rounded-full bg-pink-500 animate-ping" />
                  <h4 className="font-display text-xs font-extrabold text-pink-400 tracking-wider">
                    VISION HARDWARE STATUS
                  </h4>
                </div>

                {useWebcam && mpScriptsLoaded ? (
                  <div className="space-y-3">
                    <p className="text-xs text-gray-400">
                      신체 감지용 카메라와 웹캠을 연결 중입니다. 감지율을 높이기 위해 밝은 조명을 확보하고 상반신(어깨, 팔꿈치, 손목)이 잘 보이도록 조정하세요.
                    </p>
                    <div className="text-[10px] font-mono text-[#84cc16]">
                      [+] CAMERA SOURCE DETECTED // SECURED
                    </div>
                    <button
                      onClick={startWebcamAndTracking}
                      className="w-full font-mono text-[10px] border border-cyan-500/20 text-cyan-400 hover:bg-cyan-500/10 py-2 px-3 rounded transition-all duration-150 flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      RE-CALIBRATE OPTIC APERTURE
                    </button>
                  </div>
                ) : !mpScriptsLoaded ? (
                  <div className="space-y-2 py-2">
                    <p className="text-xs text-gray-400 animate-pulse text-amber-400">
                      Warming up neural core. Deploying TensorFlow MediaPipe engine...
                    </p>
                    <div className="h-1 w-full bg-cyan-950/40 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-cyan-500 to-pink-500 animate-loading-bar w-2/3" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-gray-400">
                      시뮬레이터 모드가 켜져 있습니다. 카메라가 없거나 샌드박스 환경에서 제한될 경우, 화면 우측 하단의 <span className="text-cyan-400 font-bold">임의 포즈 설정 버튼</span>을 탭하여 수동으로 미션을 통과하는 재미를 만끽하십시오.
                    </p>
                    <div className="text-[10px] font-mono text-cyan-400">
                      [+] COGNITIVE WAVEFORMS INHERENTIAL SYNCED
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ACTIVE GAME PLAYSTATION VIEW (GET_READY, PLAYING, ROUND_CLEAR, ROUND_FAILED, GAME_OVER) */}
        {gameState !== 'LOBBY' && (
          <div className="max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch animate-fade-in">
            
            {/* Visual Screen Feed Area (1280x720 aspect-video canvas container) */}
            <div className="lg:col-span-8 flex flex-col gap-4">
              
              {/* Gameplay telemetry bar */}
              <div className="flex justify-between items-center bg-[#161622]/60 border border-cyan-500/15 py-3 px-5 rounded-lg text-xs font-mono backdrop-blur-sm shadow-sm">
                <div className="flex items-center gap-2 text-cyan-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#84cc16] animate-ping" />
                  <span>PILOT: {pilotName.toUpperCase()}</span>
                </div>

                <div className="flex items-center gap-6">
                  {/* Score */}
                  <div className="flex items-center gap-1.5 text-cyan-300">
                    <Zap className="w-4 h-4 text-cyan-400 fill-cyan-400" />
                    <span>SCORE: <span className="font-bold text-white text-sm">{score}</span></span>
                  </div>

                  {/* High Score */}
                  <div className="flex items-center gap-1 text-gray-400">
                    <Award className="w-4 h-4 text-pink-400" />
                    <span>TARGETS: <span className="font-bold text-white">{roundsCleared}</span></span>
                  </div>

                  {/* Battery Health / Hearts indicator */}
                  <div className="flex items-center gap-1">
                    <span className="text-gray-500 mr-1 text-[10px]">LIFE:</span>
                    <div className="flex gap-1">
                      {[...Array(3)].map((_, i) => (
                        <Heart 
                          key={i} 
                          className={`w-4 h-4 transition-transform duration-300 ${
                            i < lives 
                              ? 'text-pink-500 fill-pink-500 scale-100 animate-pulse' 
                              : 'text-gray-700 scale-95'
                          }`} 
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Center Monitor (1280x720 video feed & skeleton annotations rendering canvas) */}
              <div className="relative aspect-video w-full rounded-xl border border-cyan-500/20 bg-[#07070b] overflow-hidden shadow-2xl shadow-cyan-950/10">
                
                {/* Webcam Video element (hidden, rendered in 2D layout canvas) */}
                {useWebcam && (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="hidden"
                  />
                )}

                {/* Dedicated Interactive Annotator Canvas (Resolutions defined for high clarity) */}
                <canvas
                  ref={canvasRef}
                  width={800}
                  height={450}
                  className="w-full h-full object-cover block"
                />

                {/* Sub-State Overlays */}
                
                {/* 1. GET_READY State Overlay */}
                {gameState === 'GET_READY' && (
                  <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center text-center p-4 z-20 backdrop-blur-sm scanlines">
                    <div className="absolute top-4 left-4 font-mono text-[9px] text-[#84cc16]">
                      WARPING STABLE NEURAL FIELDS...
                    </div>
                    
                    <div className="animate-pulse mb-2">
                      <span className="text-pink-500 font-mono tracking-widest text-xs font-semibold uppercase">
                        PREPARING PROTOCOL // ROUND {roundsCleared + 1}
                      </span>
                    </div>

                    <div className="font-display font-black text-6xl text-cyan-400 tracking-wider mb-4 animate-bounce">
                      {getReadyCountdown}
                    </div>

                    <div className="bg-cyan-500/5 border border-cyan-500/30 rounded-lg p-5 max-w-sm">
                      <div className="text-xs font-mono text-cyan-400 mb-1">CURRENT MISSION POSTURE</div>
                      <div className="text-3xl mb-2">{currentMission?.poseImagePlaceholder}</div>
                      <div className="font-display font-extrabold text-xl text-white tracking-widest mb-1 text-cyber-glow-cyan">
                        {currentMission?.nameKo}
                      </div>
                      <div className="text-xs text-cyan-300/80 mb-2 font-semibold">
                        ({currentMission?.nameEn})
                      </div>
                      <p className="text-[11px] text-gray-400 leading-relaxed font-sans border-t border-cyan-500/10 pt-2">
                        {currentMission?.description}
                      </p>
                    </div>
                  </div>
                )}

                {/* 2. ROUND_CLEAR (Success) Overlay */}
                {gameState === 'ROUND_CLEAR' && (
                  <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-center p-4 z-20 backdrop-blur-sm border border-[#84cc16]/50 shadow-cyber-lime scanlines">
                    <div className="w-16 h-16 rounded-full border-4 border-[#84cc16] flex items-center justify-center mb-4 bg-[#84cc16]/20 animate-ping">
                      <Check className="w-10 h-10 text-[#84cc16] stroke-[3]" />
                    </div>

                    <h3 className="font-display font-black text-5xl text-[#84cc16] tracking-widest text-cyber-glow-lime mb-2 animate-bounce">
                      MISSION CLEAR
                    </h3>
                    
                    <p className="font-mono text-cyan-400 text-xs tracking-widest">
                      BIOPHOTON_ENERGY_LOCKED_ON
                    </p>
                    
                    <div className="mt-4 font-mono text-white text-sm bg-white/5 px-4 py-2 rounded border border-white/10">
                      Rounds Completed: <span className="text-cyan-400 font-bold">{roundsCleared}</span>
                    </div>
                  </div>
                )}

                {/* 3. ROUND_FAILED State Overlay */}
                {gameState === 'ROUND_FAILED' && (
                  <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-center p-4 z-20 backdrop-blur-sm border border-pink-600/50 shadow-cyber-pink scanlines">
                    <div className="w-16 h-16 rounded-full border-4 border-pink-500 flex items-center justify-center mb-4 bg-pink-500/10 animate-bounce">
                      <ShieldAlert className="w-9 h-9 text-pink-500 stroke-[2]" />
                    </div>

                    <h3 className="font-display font-black text-4xl text-pink-500 tracking-widest text-cyber-glow-pink mb-2">
                      MISSION FAILED
                    </h3>
                    
                    <p className="font-mono text-gray-400 text-xs tracking-wider mb-2">
                      CEREBELLAR RE-ALIGNMENT REQUIRED
                    </p>

                    <div className="font-mono text-xs text-pink-400 mb-2">
                      LIVES REMAINING: {lives} / 3
                    </div>
                  </div>
                )}

                {/* 4. GAME OVER State Overlay */}
                {gameState === 'GAME_OVER' && (
                  <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center text-center p-6 z-20 backdrop-blur-md scanlines">
                    <h3 className="font-display font-black text-5xl text-transparent bg-clip-text bg-gradient-to-r from-red-500 to-pink-500 tracking-wider mb-4">
                      NEURAL_DISCONNECT
                    </h3>

                    <p className="text-xs font-mono text-gray-500 mb-6 max-w-sm leading-relaxed">
                      Your biocerebral synchronization levels have dropped below safe standard thresholds. Optic uplink closed.
                    </p>

                    <div className="bg-white/5 border border-white/10 rounded-lg p-5 max-w-xs w-full mb-6">
                      <span className="text-[10px] font-mono text-cyan-400 block mb-1">PILOT STACK REPORT</span>
                      <div className="text-sm font-semibold mb-2">CALLSIGN: {pilotName}</div>
                      <div className="flex justify-between text-xs font-mono text-gray-300 border-t border-white/5 pt-2 mb-1">
                        <span>Final Score:</span>
                        <span className="text-cyan-400 font-bold">{score}</span>
                      </div>
                      <div className="flex justify-between text-xs font-mono text-gray-300">
                        <span>Missions Locked:</span>
                        <span className="text-[#84cc16] font-bold">{roundsCleared}</span>
                      </div>
                    </div>

                    <button
                      onClick={handleStartGame}
                      className="font-display font-black bg-gradient-to-r from-cyan-400 to-cyan-600 text-black px-8 py-3.5 rounded-lg text-sm tracking-wider hover:from-cyan-300 hover:to-cyan-500 transition-all shadow-cyber-cyan cursor-pointer"
                    >
                      SYNCHRONIZE MIND AGAIN
                    </button>
                  </div>
                )}

                {/* Optical stream loader indicator popup */}
                {useWebcam && mpInitializing && (
                  <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center z-10">
                    <RefreshCw className="w-10 h-10 text-cyan-400 animate-spin mb-4" />
                    <p className="font-display text-xs text-cyan-400 tracking-widest animate-pulse font-bold">
                      CALIBRATING OPTICAL HARDWARE...
                    </p>
                    <span className="font-mono text-[9px] text-gray-500 mt-2">
                      Please check the browser request panel to allow camera node.
                    </span>
                  </div>
                )}

                {/* Webcam initialization errors fallback display popup/indicator */}
                {useWebcam && cameraError && (
                  <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center z-10 p-6 text-center">
                    <ShieldAlert className="w-12 h-12 text-pink-500 mb-4 animate-bounce" />
                    <p className="font-display text-sm text-pink-500 font-bold tracking-widest mb-2">
                      WEBCAM ENCRYPTED / DENIED
                    </p>
                    <p className="text-xs text-gray-400 max-w-sm mb-4 leading-relaxed font-sans">
                      {cameraError}
                    </p>
                    <div className="flex gap-3">
                      <button
                        onClick={startWebcamAndTracking}
                        className="font-mono text-[10px] bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/20 py-2 px-4 rounded transition-all cursor-pointer"
                      >
                        RETRY CONNECTION
                      </button>
                      <button
                        onClick={() => handleModeSwitch(false)}
                        className="font-mono text-[10px] bg-pink-500/15 border border-pink-500/30 text-pink-400 hover:bg-pink-500/30 py-2 px-4 rounded transition-all cursor-pointer font-bold"
                      >
                        BYPASS TO SIMULATOR
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Side Controller HUD Column */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-6">
              
              <div className="flex flex-col gap-5">
                
                {/* Active Mission Description Panel */}
                <div className="bg-[#161622]/35 border border-cyan-500/20 rounded-xl p-5 backdrop-blur-md relative overflow-hidden scanlines">
                  <div className="absolute top-0 right-0 p-1 text-[8px] font-mono text-cyan-500/40">
                    MISSION_DATA_SECURE
                  </div>

                  <h3 className="font-display text-xs font-black text-cyan-400 mb-4 tracking-widest">
                    ACTIVE OBJECTIVE REGISTRY
                  </h3>

                  {currentMission ? (
                    <div className="space-y-4">
                      <div className="flex items-center gap-4 border-b border-cyan-500/10 pb-3">
                        <div className="w-12 h-12 rounded border border-cyan-500/30 flex items-center justify-center bg-cyan-950/20 text-xxl select-none shadow-[0_0_8px_rgba(6,182,212,0.1)]">
                          {currentMission.poseImagePlaceholder}
                        </div>
                        <div>
                          <div className="text-xs font-mono text-pink-400">OBJECTIVE POSTURE</div>
                          <h4 className="font-display font-black text-lg text-white leading-tight tracking-wide text-cyber-glow-cyan">
                            {currentMission.nameKo}
                          </h4>
                          <span className="text-[10px] font-mono text-gray-500 mt-0.5 block">
                            [{currentMission.nameEn}]
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 leading-relaxed">
                        <span className="text-[10px] font-mono text-cyan-500 block tracking-wider">
                          POSTURE DESCRIPTION:
                        </span>
                        <p className="text-xs text-white bg-white/5 rounded p-2 border border-white/5 leading-relaxed font-sans">
                          {currentMission.description}
                        </p>
                      </div>

                      <div className="space-y-1.5 leading-relaxed">
                        <span className="text-[10px] font-mono text-[#84cc16] block tracking-wider">
                          NEURAL LOCK-ON GUIDELINE:
                        </span>
                        <p className="text-[10px] text-cyan-300 font-mono tracking-wide bg-gradient-to-r from-cyan-950/10 to-transparent p-2 border-l border-cyan-400">
                          {currentMission.cyberInstructions}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 text-center py-6 font-mono font-medium animate-pulse">
                      WAITING ON MISSION TELEMETRY SIGNALS...
                    </p>
                  )}
                </div>

                {/* Vital Progress Gauges (Round timer + Pose maintenance timers) */}
                <div className="bg-[#161622]/35 border border-cyan-500/20 rounded-xl p-5 backdrop-blur-md relative overflow-hidden">
                  
                  <div className="space-y-4">
                    
                    {/* Standard Round Countdown Timer (10 Seconds total) */}
                    <div>
                      <div className="flex justify-between text-xs font-mono mb-1 text-cyan-400">
                        <div className="flex items-center gap-1">
                          <Clock className="w-4 h-4 text-cyan-400 animate-spin" />
                          <span>STABILIZER LOCK TIME LIMIT</span>
                        </div>
                        <span className={`font-bold ${timeLeft < 3.5 ? 'text-pink-500 animate-pulse font-black' : 'text-cyan-400'}`}>
                          {timeLeft.toFixed(1)}s
                        </span>
                      </div>
                      
                      <div className="h-2 w-full bg-cyan-950/40 rounded-full overflow-hidden border border-cyan-500/10">
                        <div 
                          className={`h-full transition-all duration-100 ${
                            timeLeft < 3.5 
                              ? 'bg-gradient-to-r from-pink-500 to-rose-600 animate-pulse' 
                              : 'bg-gradient-to-r from-cyan-400 to-cyan-600'
                          }`}
                          style={{ width: `${(timeLeft / 10) * 100}%` }}
                        />
                      </div>
                    </div>

                    {/* Integrated Posture Holding Progression Bar (1.0 Second total) */}
                    <div>
                      <div className="flex justify-between text-xs font-mono mb-1 text-cyan-400">
                        <div className="flex items-center gap-1">
                          <Flame className="w-4 h-4 text-[#84cc16] animate-pulse" />
                          <span>NEURAL LOCK-ON CONFIRM (1s)</span>
                        </div>
                        <span className="text-[#84cc16] font-bold">
                          {holdProgress}%
                        </span>
                      </div>
                      
                      <div className="h-3.5 w-full bg-cyan-950/40 rounded-full overflow-hidden border border-cyan-500/10 p-0.5">
                        <div 
                          className="h-full bg-gradient-to-r from-cyan-400 via-lime-400 to-[#84cc16] rounded-full transition-all duration-75 relative"
                          style={{ width: `${holdProgress}%` }}
                        >
                          {holdProgress > 0 && (
                            <span className="absolute inset-0 bg-white/20 animate-pulse rounded-full" />
                          )}
                        </div>
                      </div>

                      <div className="text-[10px] font-mono text-gray-400 mt-1.5 text-center leading-relaxed">
                        {holdProgress > 0 ? (
                          <span className="text-[#84cc16] font-bold animate-pulse">
                            STABLE POSTURE // MAINTAIN TO LOCK IN!
                          </span>
                        ) : (
                          'Awaiting steady posture identification'
                        )}
                      </div>
                    </div>

                  </div>
                </div>

                {/* Holographic Simulation Controls Panel (only active when useWebcam is false) */}
                {!useWebcam && (
                  <div className="bg-[#161622]/35 border border-pink-500/10 rounded-xl p-5 backdrop-blur-md relative overflow-hidden scanlines">
                    <div className="absolute top-0 right-0 p-1 text-[8px] font-mono text-pink-500/30">
                      BYPASS_ACTIVE
                    </div>

                    <h3 className="font-display text-xs font-black text-pink-400 mb-3 tracking-widest flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 animate-spin" />
                      COGNITIVE SIMULATOR BAY
                    </h3>

                    <p className="text-[10px] leading-relaxed text-gray-400 mb-3 font-sans">
                      웹캠을 연동하는 신체 모션 감지가 불가능한 환경에서는 이 수동 시뮬레이터 패널을 사용해 
                      각 미션 포즈에 해당하는 보정값을 임의로 전송하여 게임을 통과할 수 있습니다.
                    </p>

                    <div className="space-y-1.5 font-mono text-[10px]">
                      <span className="text-gray-500 block mb-1">TRANSMIT COGNITIVE SHAPE:</span>
                      
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => simulatePoseShortcut('both_hands_up')}
                          className={`p-2 rounded text-left border cursor-pointer transition-all ${
                            simulatedPose === 'both_hands_up' 
                              ? 'bg-[#84cc16]/10 border-[#84cc16] text-[#84cc16] font-extrabold shadow-[0_0_8px_rgba(132,204,22,0.15)]' 
                              : 'bg-[#0e0e16] border-white/5 text-gray-300 hover:border-pink-500/20'
                          }`}
                        >
                          🙌 Both Hands
                        </button>
                        
                        <button
                          onClick={() => simulatePoseShortcut('right_hand_up')}
                          className={`p-2 rounded text-left border cursor-pointer transition-all ${
                            simulatedPose === 'right_hand_up' 
                              ? 'bg-[#84cc16]/10 border-[#84cc16] text-[#84cc16] font-extrabold shadow-[0_0_8px_rgba(132,204,22,0.15)]' 
                              : 'bg-[#0e0e16] border-white/5 text-gray-300 hover:border-pink-500/20'
                          }`}
                        >
                          🙋‍♂️ Right Hand
                        </button>
                        
                        <button
                          onClick={() => simulatePoseShortcut('left_hand_up')}
                          className={`p-2 rounded text-left border cursor-pointer transition-all ${
                            simulatedPose === 'left_hand_up' 
                              ? 'bg-[#84cc16]/10 border-[#84cc16] text-[#84cc16] font-extrabold shadow-[0_0_8px_rgba(132,204,22,0.15)]' 
                              : 'bg-[#0e0e16] border-white/5 text-gray-300 hover:border-pink-500/20'
                          }`}
                        >
                          🙋‍♀️ Left Hand
                        </button>
                        
                        <button
                          onClick={() => simulatePoseShortcut('spread_arms')}
                          className={`p-2 rounded text-left border cursor-pointer transition-all ${
                            simulatedPose === 'spread_arms' 
                              ? 'bg-[#84cc16]/10 border-[#84cc16] text-[#84cc16] font-extrabold shadow-[0_0_8px_rgba(132,204,22,0.15)]' 
                              : 'bg-[#0e0e16] border-white/5 text-gray-300 hover:border-pink-500/20'
                          }`}
                        >
                          🧍‍♂️ Spread Arms
                        </button>

                        <button
                          onClick={() => simulatePoseShortcut('attention')}
                          className={`p-2 col-span-2 rounded text-center border cursor-pointer transition-all ${
                            simulatedPose === 'attention' 
                              ? 'bg-[#84cc16]/10 border-[#84cc16] text-[#84cc16] font-extrabold shadow-[0_0_8px_rgba(132,204,22,0.15)]' 
                              : 'bg-[#0e0e16] border-white/5 text-gray-300 hover:border-pink-500/20'
                          }`}
                        >
                          🧍 Attention / 차렷 (Hands Down)
                        </button>
                      </div>

                      <button
                        onClick={() => simulatePoseShortcut('idle')}
                        className={`w-full p-2 mt-2 font-bold text-center border cursor-pointer rounded transition-all ${
                          simulatedPose === 'idle' 
                            ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400 shadow-cyber-cyan' 
                            : 'bg-[#0e0e16] border-white/5 text-gray-400 hover:text-white hover:border-cyan-500/10'
                        }`}
                      >
                        RESET SIMULATION TO IDLE POSTURE
                      </button>
                    </div>
                  </div>
                )}

              </div>

              {/* Game quit controls */}
              <button
                onClick={() => {
                  triggerAudio('click');
                  stopWebcamAndTracking();
                  setGameState('LOBBY');
                }}
                className="w-full font-mono text-[10px] text-center border border-white/5 text-gray-500 hover:bg-white/5 hover:text-white py-2.5 rounded transition-all duration-150 flex items-center justify-center gap-1 cursor-pointer"
              >
                CLOSE OPTICAL STREAM // RETRACT TO PRINCIPAL DECK
              </button>

            </div>

          </div>
        )}

      </main>

      {/* Futuristic footer layout */}
      <Footer />
    </div>
  );
}
