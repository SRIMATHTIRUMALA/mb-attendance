import React, { useState } from 'react';
import { Sun } from 'lucide-react';

export const Logo = ({ size = 'default', showSubtitle = true }) => {
  const [imageError, setImageError] = useState(false);

  // Height configurations
  const heightClass = {
    small: 'h-8 max-w-[180px]',
    default: 'h-10 max-w-[220px]',
    large: 'h-14 sm:h-16 max-w-[320px]',
  }[size] || 'h-10 max-w-[220px]';

  if (!imageError) {
    return (
      <div className="flex items-center">
        <img
          src="/logo.png"
          alt="MB Solar Hub - India's #1 Solar Aggregator Platform"
          className={`${heightClass} object-contain transition-all`}
          onError={() => setImageError(true)}
        />
      </div>
    );
  }

  // Fallback if image path has issue
  const isLarge = size === 'large';
  return (
    <div className="flex items-center gap-3">
      <div className={`rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 p-2 text-white shadow-md shadow-amber-500/20 flex items-center justify-center ${isLarge ? 'h-12 w-12' : 'h-10 w-10'}`}>
        <Sun className={isLarge ? 'h-7 w-7' : 'h-6 w-6'} strokeWidth={2.5} />
      </div>
      <div>
        <div className={`font-black tracking-wider text-slate-900 ${isLarge ? 'text-2xl' : 'text-lg'}`}>
          MB SOLAR <span className="text-blue-600">HUB</span>
        </div>
        {showSubtitle && (
          <div className="text-[10px] font-medium tracking-tight text-slate-500 uppercase">
            India's #1 Solar Aggregator Platform
          </div>
        )}
      </div>
    </div>
  );
};

export default Logo;
