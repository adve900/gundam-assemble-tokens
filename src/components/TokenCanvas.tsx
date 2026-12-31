import React, { useEffect, useRef, useState } from 'react';
import type { FactionTeam, TokenItem } from '../types';
import { renderTokenToCanvas } from '../lib/tokenRenderer';

interface TokenCanvasProps {
  item: TokenItem;
  displaySize: number;
  renderSize?: number;
  includeShadow: boolean;
  teamOverride?: FactionTeam;
  interactive?: boolean;
  onPanZoom?: (patch: Partial<Pick<TokenItem, 'offsetX' | 'offsetY' | 'scale'>>) => void;
  ariaLabel?: string;
}

export const TokenCanvas: React.FC<TokenCanvasProps> = ({
  item,
  displaySize,
  renderSize = 768,
  includeShadow,
  teamOverride,
  interactive = false,
  onPanZoom,
  ariaLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  // Re-render whenever token state or fonts finish loading
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;

    const paint = () => {
      if (!active || !canvasRef.current) return;
      renderTokenToCanvas(canvasRef.current, item, {
        size: renderSize,
        includeShadow,
        teamOverride,
      });
    };

    paint();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(paint);
    }
    return () => {
      active = false;
    };
  }, [
    item,
    item.tokenKind,
    item.image,
    item.processedCanvas,
    item.name,
    item.showName,
    item.fontScale,
    item.team,
    item.triangleMode,
    item.rwsNotchMode,
    item.offsetX,
    item.offsetY,
    item.scale,
    item.flipX,
    item.removeBg,
    item.vignette,
    item.backdropStyle,
    renderSize,
    includeShadow,
    teamOverride,
  ]);

  // Native non-passive wheel listener for smooth zoom without scrolling the page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !interactive || !onPanZoom) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1.07 : 1 / 1.07;
      const nextScale = Number(
        Math.max(0.35, Math.min(4.0, item.scale * delta)).toFixed(2),
      );
      onPanZoom({ scale: nextScale });
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [interactive, onPanZoom, item.scale]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !onPanZoom) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: item.offsetX,
      origOffsetY: item.offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = dragStateRef.current;
    if (!state || !interactive || !onPanZoom || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const innerRatio = item.tokenKind === 'rws' ? 0.782 : 0.875;
    const effectiveRadiusPx = rect.width * (includeShadow ? 0.448 : 0.494) * innerRatio;
    if (effectiveRadiusPx <= 0) return;

    const dx = (e.clientX - state.startX) / effectiveRadiusPx;
    const dy = (e.clientY - state.startY) / effectiveRadiusPx;

    onPanZoom({
      offsetX: Number(Math.max(-2.2, Math.min(2.2, state.origOffsetX + dx)).toFixed(3)),
      offsetY: Number(Math.max(-2.2, Math.min(2.2, state.origOffsetY + dy)).toFixed(3)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      setDragging(false);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      width={renderSize}
      height={renderSize}
      aria-label={ariaLabel}
      className={`token-canvas${interactive ? ' is-interactive' : ''}${dragging ? ' is-dragging' : ''}`}
      style={{
        width: `${displaySize}px`,
        height: `${displaySize}px`,
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  );
};
