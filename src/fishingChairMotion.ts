import type { ChairMotion } from './swivelChair';

export const fishingEnterMs = 1_740;
export const fishingHandoff = 0.79;

export function easeInOut(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
}

export function fishingChairMotion(amount: number): ChairMotion {
  // 先退到桌沿外露出全身，停一拍之后才动脚。
  const push = Math.sin(Math.PI * easeInOut((amount - 0.04) / 0.27));
  const roll = easeInOut((amount - 0.08) / 0.23) * (1 - easeInOut((amount - 0.57) / 0.19));
  const swivel = easeInOut((amount - 0.21) / 0.52);
  const bank = Math.sin(Math.PI * swivel);
  const scale = 1 - 0.23 * roll;
  const camera = new DOMMatrix()
    .translate(315 + 18 * roll, 256 - 84 * roll + 4 * push)
    .rotate(-4 * bank)
    .scale(scale * (1 - 0.035 * bank), scale * (1 - 0.025 * push))
    .translate(-315, -256);

  return {
    camera,
    swivel,
    // 臀部先在坐垫上向靠背侧挪，脚离开坐面后重心再向桌边收回。
    weightShift: easeInOut((amount - 0.38) / 0.10) * (1 - easeInOut((amount - 0.56) / 0.18)),
    hipsForward: easeInOut((amount - 0.56) / 0.14) * (1 - easeInOut((amount - 0.72) / 0.07)),
    feet: [easeInOut((amount - 0.46) / 0.27), easeInOut((amount - 0.50) / 0.25)],
    tableReach: easeInOut((amount - 0.61) / 0.15),
    desk: easeInOut((amount - 0.60) / 0.16),
    scoop: easeInOut((amount - 0.65) / (fishingHandoff - 0.65)),
    seatBlend: easeInOut((amount - 0.08) / 0.14),
    headAlign: easeInOut((amount - 0.53) / 0.15),
    bodyScale: 1 + 0.14 * roll,
  };
}
