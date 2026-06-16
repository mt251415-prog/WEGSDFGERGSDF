/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ScoreHistory } from '../types';
import { Award, Trash2, Zap } from 'lucide-react';

interface LeaderboardProps {
  currentScore?: number;
  onClose?: () => void;
}

export default function Leaderboard({ currentScore }: LeaderboardProps) {
  const [scores, setScores] = useState<ScoreHistory[]>([]);

  useEffect(() => {
    // Load scores from localStorage
    const saved = localStorage.getItem('ai_pose_highscores');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setScores(parsed.sort((a: any, b: any) => b.score - a.score).slice(0, 5));
      } catch (e) {
        console.error(e);
      }
    } else {
      // Seed initial high scores to make it look full and gorgeous!
      const initial: ScoreHistory[] = [
        { name: 'NEO_CHRONOS', score: 2500, roundsCleared: 10, date: '2026-06-15' },
        { name: 'TRINITY', score: 1800, roundsCleared: 7, date: '2026-06-14' },
        { name: 'CYPHER_POSE', score: 1200, roundsCleared: 5, date: '2026-06-13' }
      ];
      localStorage.setItem('ai_pose_highscores', JSON.stringify(initial));
      setScores(initial);
    }
  }, [currentScore]);

  const handleReset = () => {
    if (confirm('Clear neural high scores?')) {
      localStorage.removeItem('ai_pose_highscores');
      setScores([]);
    }
  };

  return (
    <div className="bg-black/60 border border-cyan-500/20 rounded-xl p-5 backdrop-blur-md relative overflow-hidden scanlines">
      {/* Background cyber overlay */}
      <div className="absolute top-0 right-0 p-1 text-[8px] font-mono text-cyan-500/30">
        SECURE_DB_STABLE
      </div>

      <div className="flex justify-between items-center mb-4 pb-2 border-b border-cyan-500/10">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-cyan-400 animate-pulse" />
          <h3 className="font-display text-sm font-semibold text-cyan-400 tracking-wider">
            NEURAL HIGH SCORES
          </h3>
        </div>
        
        {scores.length > 0 && (
          <button
            onClick={handleReset}
            className="text-gray-500 hover:text-rose-400 transition-colors duration-150 p-1 rounded hover:bg-rose-500/10"
            title="Reset Scores"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="space-y-2 font-mono text-xs max-h-[220px] overflow-y-auto">
        {scores.length === 0 ? (
          <p className="text-gray-500 text-center py-4">NO COGNITIVE LOGS DETECTED</p>
        ) : (
          scores.map((s, index) => {
            const isTop = index === 0;
            return (
              <div
                key={index}
                className={`flex justify-between items-center p-2.5 rounded transition-all duration-200 ${
                  isTop 
                    ? 'bg-cyan-505/10 border border-cyan-500/30 shadow-[0_0_10px_rgba(6,182,212,0.1)]' 
                    : 'bg-white/5 border border-white/5 hover:border-cyan-500/20'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-5 h-5 flex items-center justify-center rounded-full text-[10px] font-bold ${
                    isTop ? 'bg-cyan-400 text-black shadow-cyber-cyan' : 'bg-white/10 text-gray-300'
                  }`}>
                    {index + 1}
                  </span>
                  <div>
                    <span className={`font-semibold tracking-wider ${isTop ? 'text-cyan-400' : 'text-white'}`}>
                      {s.name}
                    </span>
                    <span className="text-[10px] text-gray-500 block">Rounds: {s.roundsCleared}</span>
                  </div>
                </div>

                <div className="text-right flex items-center gap-2">
                  <span className={`text-sm font-bold ${isTop ? 'text-cyan-400 text-cyber-glow-cyan' : 'text-cyan-300/80'}`}>
                    {s.score}
                  </span>
                  <Zap className={`w-3 h-3 ${isTop ? 'text-cyan-400 animate-bounce' : 'text-gray-600'}`} />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
