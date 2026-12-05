import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeConnectionAlpha,
  createNexusParticles,
  getRecommendedParticleCount,
  NEXUS_PARTICLE_COLORS,
  stepNexusParticle,
} from './nexusParticles';

test('getRecommendedParticleCount scales cleanly for mobile, tablet, and desktop', () => {
  assert.equal(getRecommendedParticleCount(390), 38);
  assert.equal(getRecommendedParticleCount(768), 52);
  assert.equal(getRecommendedParticleCount(1440), 70);
  assert.equal(getRecommendedParticleCount(1440, 0.4), 28);
});

test('createNexusParticles builds deterministic particles within bounds and palette', () => {
  const particles = createNexusParticles({
    count: 20,
    width: 1200,
    height: 700,
    seed: 42,
  });
  assert.equal(particles.length, 20);
  for (const p of particles) {
    assert.ok(p.x >= 0 && p.x <= 1200);
    assert.ok(p.y >= 0 && p.y <= 700);
    assert.ok(NEXUS_PARTICLE_COLORS.includes(p.color as any));
    assert.ok(p.radius >= 1.6 && p.radius <= 3.4);
  }
});

test('stepNexusParticle advances position and reflects cleanly at canvas edges', () => {
  const rightEdge = stepNexusParticle(
    { x: 99.8, y: 50, vx: 1.0, vy: 0.2, radius: 2, color: '#7c3aed' },
    100,
    100
  );
  assert.equal(rightEdge.x, 100);
  assert.equal(rightEdge.vx, -1.0);

  const topEdge = stepNexusParticle(
    { x: 50, y: 0.1, vx: 0.2, vy: -0.8, radius: 2, color: '#06b6d4' },
    100,
    100
  );
  assert.equal(topEdge.y, 0);
  assert.equal(topEdge.vy, 0.8);
});

test('computeConnectionAlpha fades smoothly from maxOpacity at 0 to 0 at maxDistance', () => {
  assert.equal(computeConnectionAlpha(0, 140, 0.28), 0.28);
  assert.equal(computeConnectionAlpha(70, 140, 0.28), 0.14);
  assert.equal(computeConnectionAlpha(140, 140, 0.28), 0);
  assert.equal(computeConnectionAlpha(200, 140, 0.28), 0);
});
