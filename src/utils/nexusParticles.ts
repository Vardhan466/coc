export interface NexusParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
}

export const NEXUS_PARTICLE_COLORS = [
  '#7c3aed', // violet
  '#06b6d4', // cyan
  '#db2777', // magenta
  '#a855f7', // purple
  '#0ea5e9', // sky blue
] as const;

export const NEXUS_DEFAULT_CONNECT_DISTANCE = 140;
export const NEXUS_DEFAULT_MOUSE_DISTANCE = 200;
export const NEXUS_DEFAULT_SPEED = 0.45;

export function getRecommendedParticleCount(width: number, densityFactor = 1): number {
  const base = width < 640 ? 38 : width < 1024 ? 52 : 70;
  return Math.max(12, Math.round(base * densityFactor));
}

export function createDeterministicSeededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createNexusParticles(params: {
  count: number;
  width: number;
  height: number;
  speed?: number;
  seed?: number;
}): NexusParticle[] {
  const {
    count,
    width,
    height,
    speed = NEXUS_DEFAULT_SPEED,
    seed,
  } = params;
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const rand = typeof seed === 'number' ? createDeterministicSeededRandom(seed) : Math.random;

  const particles: NexusParticle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const velocityMag = (0.35 + rand() * 0.65) * speed;
    particles.push({
      x: rand() * safeW,
      y: rand() * safeH,
      vx: Math.cos(angle) * velocityMag,
      vy: Math.sin(angle) * velocityMag,
      radius: 1.6 + rand() * 1.8,
      color: NEXUS_PARTICLE_COLORS[i % NEXUS_PARTICLE_COLORS.length],
    });
  }
  return particles;
}

export function stepNexusParticle(
  particle: NexusParticle,
  width: number,
  height: number,
  dtScale = 1
): NexusParticle {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  let nx = particle.x + particle.vx * dtScale;
  let ny = particle.y + particle.vy * dtScale;
  let nvx = particle.vx;
  let nvy = particle.vy;

  if (nx < 0) {
    nx = 0;
    nvx = Math.abs(nvx);
  } else if (nx > safeW) {
    nx = safeW;
    nvx = -Math.abs(nvx);
  }

  if (ny < 0) {
    ny = 0;
    nvy = Math.abs(nvy);
  } else if (ny > safeH) {
    ny = safeH;
    nvy = -Math.abs(nvy);
  }

  return {
    ...particle,
    x: nx,
    y: ny,
    vx: nvx,
    vy: nvy,
  };
}

export function computeConnectionAlpha(
  distance: number,
  maxDistance: number,
  maxOpacity = 0.28
): number {
  if (maxDistance <= 0 || distance < 0 || distance >= maxDistance) {
    return 0;
  }
  const ratio = 1 - distance / maxDistance;
  return Number((ratio * maxOpacity).toFixed(4));
}
