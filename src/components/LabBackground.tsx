import React, { useState } from 'react';

interface LabBackgroundProps {
  /** Disables subtle Ken Burns motion for low-performance devices */
  staticFallback?: boolean;
  /** Subtle dark scrim opacity (0..0.85) for legibility */
  scrimOpacity?: number;
}

export const LabBackground: React.FC<LabBackgroundProps> = ({
  staticFallback = false,
  scrimOpacity = 0.28,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 w-full h-full overflow-hidden pointer-events-none select-none"
      style={{
        background:
          'radial-gradient(ellipse 90% 70% at 20% 15%, rgba(0, 217, 255, 0.16), transparent 55%), radial-gradient(ellipse 80% 70% at 85% 80%, rgba(139, 92, 246, 0.18), transparent 58%), #080F20',
      }}
    >
      {!imgFailed && (
        <img
          src="/branding/lab-background.jpg"
          alt=""
          decoding="async"
          fetchPriority="high"
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover object-center ${
            staticFallback ? '' : 'lab-kenburns'
          }`}
        />
      )}
      {/* Subtle midnight-navy atmospheric vignette keeping laboratory fully visible */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 85% 80% at 50% 45%, rgba(8, 15, 32, ${scrimOpacity * 0.55}) 0%, rgba(8, 15, 32, ${Math.min(0.88, scrimOpacity + 0.36)}) 100%)`,
        }}
      />
      {/* Soft top cyan & faint right violet bounce matching laboratory lighting */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(125deg, rgba(0, 217, 255, 0.08) 0%, transparent 42%, rgba(139, 92, 246, 0.07) 100%)',
        }}
      />
    </div>
  );
};
