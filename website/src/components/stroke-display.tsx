"use client";

import { useState, useEffect, useCallback } from "react";

interface StrokeDisplayProps {
  character: string;
  strokes: string[];
  size?: number;
  animated?: boolean;
  showGrid?: boolean;
}

const VIEWBOX_SIZE = 109;

export function StrokeDisplay({
  character,
  strokes,
  size = 200,
  animated = true,
  showGrid = true,
}: StrokeDisplayProps) {
  const [visibleStrokes, setVisibleStrokes] = useState<number>(
    animated ? 0 : strokes.length,
  );
  const [isAnimating, setIsAnimating] = useState(animated);

  const resetAnimation = useCallback(() => {
    setVisibleStrokes(0);
    setIsAnimating(true);
  }, []);

  useEffect(() => {
    if (!isAnimating || strokes.length === 0) return;

    const interval = setInterval(() => {
      setVisibleStrokes((prev) => {
        if (prev >= strokes.length) {
          setIsAnimating(false);
          return prev;
        }
        return prev + 1;
      });
    }, 400);

    return () => clearInterval(interval);
  }, [isAnimating, strokes.length]);

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg
        viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
        width={size}
        height={size}
        className="cursor-pointer"
        onClick={resetAnimation}
      >
        {/* Background */}
        <rect
          x="0"
          y="0"
          width={VIEWBOX_SIZE}
          height={VIEWBOX_SIZE}
          fill="#F9F6F0"
          rx="4"
        />

        {/* Grid */}
        {showGrid && (
          <g stroke="#D4CFC4" strokeWidth="0.5" strokeDasharray="2,2">
            {/* Horizontal center line */}
            <line
              x1="0"
              y1={VIEWBOX_SIZE / 2}
              x2={VIEWBOX_SIZE}
              y2={VIEWBOX_SIZE / 2}
            />
            {/* Vertical center line */}
            <line
              x1={VIEWBOX_SIZE / 2}
              y1="0"
              x2={VIEWBOX_SIZE / 2}
              y2={VIEWBOX_SIZE}
            />
            {/* Diagonal lines */}
            <line x1="0" y1="0" x2={VIEWBOX_SIZE} y2={VIEWBOX_SIZE} />
            <line x1={VIEWBOX_SIZE} y1="0" x2="0" y2={VIEWBOX_SIZE} />
          </g>
        )}

        {/* Strokes */}
        {strokes.slice(0, visibleStrokes).map((path, index) => (
          <path
            key={index}
            d={path}
            fill="none"
            stroke="#3D3D3D"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              animation:
                index === visibleStrokes - 1 && isAnimating
                  ? "strokeFadeIn 0.3s ease-out"
                  : undefined,
            }}
          />
        ))}

        {/* Current stroke number indicator */}
        {isAnimating &&
          visibleStrokes > 0 &&
          visibleStrokes < strokes.length && (
            <text
              x={VIEWBOX_SIZE - 8}
              y="12"
              fontSize="10"
              fill="#6B6B6B"
              textAnchor="end"
            >
              {visibleStrokes}/{strokes.length}
            </text>
          )}
      </svg>

      {/* Click to replay hint */}
      {!isAnimating && animated && (
        <div className="absolute bottom-2 right-2 text-xs text-gray-400">
          Click to replay
        </div>
      )}

      <style jsx>{`
        @keyframes strokeFadeIn {
          from {
            opacity: 0;
            stroke-dasharray: 1000;
            stroke-dashoffset: 1000;
          }
          to {
            opacity: 1;
            stroke-dasharray: 1000;
            stroke-dashoffset: 0;
          }
        }
      `}</style>
    </div>
  );
}
