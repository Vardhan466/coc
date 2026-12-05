import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  computeConnectionAlpha,
  createNexusParticles,
  getRecommendedParticleCount,
  NEXUS_DEFAULT_CONNECT_DISTANCE,
  NEXUS_DEFAULT_MOUSE_DISTANCE,
  NEXUS_DEFAULT_SPEED,
  NexusParticle,
  stepNexusParticle,
} from '../utils/nexusParticles';

interface NeuralNexusCanvasProps {
  className?: string;
  densityFactor?: number;
  connectDistance?: number;
  mouseDistance?: number;
  speed?: number;
  maxLineOpacity?: number;
  interactiveMouse?: boolean;
}

export const NeuralNexusCanvas: React.FC<NeuralNexusCanvasProps> = ({
  className = 'absolute inset-0 w-full h-full pointer-events-none',
  densityFactor = 1,
  connectDistance = NEXUS_DEFAULT_CONNECT_DISTANCE,
  mouseDistance = NEXUS_DEFAULT_MOUSE_DISTANCE,
  speed = NEXUS_DEFAULT_SPEED,
  maxLineOpacity = 0.24,
  interactiveMouse = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;
    let particles: NexusParticle[] = [];
    const mouse: { x: number | null; y: number | null } = { x: null, y: null };

    const initSizeAndParticles = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width || canvas.parentElement?.clientWidth || 800));
      height = Math.max(1, Math.floor(rect.height || canvas.parentElement?.clientHeight || 500));

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = getRecommendedParticleCount(width, densityFactor);
      particles = createNexusParticles({
        count: targetCount,
        width,
        height,
        speed,
        seed: reduceMotion ? 2026 : undefined,
      });
    };

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 0.95;

      // Draw particle-to-particle spectral mesh lines without per-edge gradient churn
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < connectDistance) {
            const alpha = computeConnectionAlpha(dist, connectDistance, maxLineOpacity);
            if (alpha > 0.005) {
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = (i + j) % 2 === 0 ? a.color : b.color;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }

        // Interactive pointer/mouse constellation links
        if (interactiveMouse && mouse.x !== null && mouse.y !== null) {
          const mdx = a.x - mouse.x;
          const mdy = a.y - mouse.y;
          const mdist = Math.hypot(mdx, mdy);
          if (mdist < mouseDistance) {
            const alpha = computeConnectionAlpha(mdist, mouseDistance, Math.min(0.45, maxLineOpacity * 1.6));
            if (alpha > 0.005) {
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = a.color;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(mouse.x, mouse.y);
              ctx.stroke();
            }
          }
        }
      }

      // Draw crisp glowing nodes
      ctx.globalAlpha = 0.68;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = () => {
      for (let i = 0; i < particles.length; i++) {
        particles[i] = stepNexusParticle(particles[i], width, height);
      }
      drawFrame();
      animId = window.requestAnimationFrame(tick);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!interactiveMouse) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x >= -40 && x <= rect.width + 40 && y >= -40 && y <= rect.height + 40) {
        mouse.x = x;
        mouse.y = y;
      } else {
        mouse.x = null;
        mouse.y = null;
      }
    };

    const handleMouseLeave = () => {
      mouse.x = null;
      mouse.y = null;
    };

    initSizeAndParticles();
    drawFrame();

    if (!reduceMotion) {
      animId = window.requestAnimationFrame(tick);
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => {
        initSizeAndParticles();
        drawFrame();
      });
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener('resize', initSizeAndParticles);
    }

    if (interactiveMouse) {
      window.addEventListener('mousemove', handleMouseMove, { passive: true });
      window.addEventListener('mouseleave', handleMouseLeave);
    }

    return () => {
      if (animId) window.cancelAnimationFrame(animId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', initSizeAndParticles);
      if (interactiveMouse) {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseleave', handleMouseLeave);
      }
    };
  }, [connectDistance, densityFactor, interactiveMouse, maxLineOpacity, mouseDistance, reduceMotion, speed]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="neural-nexus-canvas"
      aria-hidden="true"
      className={className}
    />
  );
};
