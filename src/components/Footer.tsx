/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

export default function Footer() {
  return (
    <footer className="w-full border-t border-cyan-500/10 py-6 mt-12 bg-black/40 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-4 text-xs font-mono text-gray-500">
        <div className="flex items-center gap-3">
          <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
          <span>CYBERNETIC SENSORY NETWORK // BUILD v2.4.0</span>
        </div>
        
        <div className="text-center md:text-right">
          <p className="text-gray-400 font-medium tracking-wider">
            © 2026 <span className="text-cyan-400">AI교육연구회 (withseok)</span>. All rights reserved.
          </p>
          <p className="text-[10px] text-gray-600 mt-1">
            APPROVED UNDER AI EDUCATION PROTOCOL 103-B
          </p>
        </div>
      </div>
    </footer>
  );
}
