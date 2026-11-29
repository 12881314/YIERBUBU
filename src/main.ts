import './style.css';
import { keyAtPoint, keyForCode, keyPoint, type KeyPlacement } from './keyboard';
import { drawBearScene, scene, type PawMotion } from './whiteBear';

const contactProgress = 0.75;
const minTapProgress = 0.94;
const changeKeySeconds = 0.06;

interface KeyMotion {
  key: KeyPlacement;
  holds: number;
  progress: number;
  completingTap: boolean;
}

interface HandMotion {
  key: KeyPlacement | null;
  pose: PawMotion | null;
  from: PawMotion | null;
  travel: number;
}

const canvas = document.querySelector<HTMLCanvasElement>('#bear-scene');
const status = document.querySelector<HTMLParagraphElement>('#press-status');
const context = canvas?.getContext('2d');

if (!canvas || !status || !context) {
  throw new Error('白熊画面需要 Canvas 2D 和按键状态提示。');
}

startBearScene(canvas, context, status);

function pressDepthAt(progress: number): number {
  return Math.max(0, (progress - contactProgress) / (1 - contactProgress));
}

function updateHand(hand: HandMotion, target: KeyMotion | null, seconds: number): boolean {
  if (!target) {
    hand.key = null;
    hand.pose = null;
    hand.from = null;
    return false;
  }

  const depth = pressDepthAt(target.progress);
  const next: PawMotion = {
    aim: keyPoint(target.key, depth),
    swing: Math.min(1, target.progress / contactProgress),
    pressDepth: depth,
  };
  if (hand.key !== target.key) {
    hand.key = target.key;
    hand.from = hand.pose;
    hand.travel = 0;
  }

  // 同一只爪连续够不同键时，从当前画面接过去，换键途中稍微抬爪。
  hand.travel = Math.min(1, hand.travel + seconds / changeKeySeconds);
  if (hand.from && hand.travel < 1) {
    const mix = hand.travel * hand.travel * (3 - 2 * hand.travel);
    const from = hand.from;
    hand.pose = {
      aim: { x: from.aim.x + (next.aim.x - from.aim.x) * mix, y: from.aim.y + (next.aim.y - from.aim.y) * mix },
      swing: Math.max(0, from.swing + (next.swing - from.swing) * mix - 0.26 * Math.sin(Math.PI * mix)),
      pressDepth: from.pressDepth + (next.pressDepth - from.pressDepth) * mix,
    };
    return true;
  }

  hand.pose = next;
  hand.from = null;
  return false;
}

function startBearScene(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  status: HTMLParagraphElement,
): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const inputs = new Map<string, KeyMotion>();
  const motions = new Map<KeyPlacement, KeyMotion>();
  const depths = new Map<KeyPlacement, number>();
  const left: HandMotion = { key: null, pose: null, from: null, travel: 1 };
  const right: HandMotion = { ...left };
  let frameId: number | null = null;
  let previousTime = 0;

  function render(): void {
    ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
    ctx.clearRect(0, 0, scene.width, scene.height);
    drawBearScene(ctx, left.pose, right.pose, depths);
  }

  function resizeCanvas(): void {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    render();
  }

  function updateScene(seconds: number): boolean {
    let leftTarget: KeyMotion | null = null;
    let rightTarget: KeyMotion | null = null;
    depths.clear();
    for (const [key, motion] of motions) {
      // 顺序按最近一次按下更新。每只爪优先照顾自己这侧最后按的键。
      if (key.hand === 'left') leftTarget = motion;
      else rightTarget = motion;
      const depth = pressDepthAt(motion.progress);
      if (depth > 0) depths.set(key, depth);
    }

    const leftMoving = updateHand(left, leftTarget, seconds);
    const rightMoving = updateHand(right, rightTarget, seconds);
    render();
    return leftMoving || rightMoving;
  }

  function animate(time: number): void {
    frameId = null;
    const seconds = previousTime === 0 ? 1 / 60 : Math.min((time - previousTime) / 1_000, 0.05);
    previousTime = time;
    let keysMoving = false;

    for (const [key, motion] of motions) {
      const held = motion.holds > 0 ? 1 : 0;
      // 即使在首帧前松手，短敲也会先碰一次键帽，再开始回弹。
      const target = motion.completingTap ? 1 : held;
      const speed = target > motion.progress ? 19 : 17;
      motion.progress += (target - motion.progress) * (1 - Math.exp(-speed * seconds));
      if (motion.completingTap && motion.progress >= minTapProgress) motion.completingTap = false;
      if (!motion.completingTap && Math.abs(held - motion.progress) < 0.005) motion.progress = held;
      if (motion.progress === 0 && !motion.completingTap && !held) motions.delete(key);
      keysMoving ||= motion.completingTap || motion.progress !== held;
    }

    const handsMoving = updateScene(seconds);
    if (keysMoving || handsMoving) frameId = requestAnimationFrame(animate);
    else previousTime = 0;
  }

  function finishMotion(): void {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    previousTime = 0;
    for (const [key, motion] of motions) {
      motion.completingTap = false;
      motion.progress = motion.holds > 0 ? 1 : 0;
      if (motion.progress === 0) motions.delete(key);
    }
    updateScene(changeKeySeconds);
  }

  function updateInput(motion: KeyMotion): void {
    status.textContent = `白熊${motion.holds > 0 ? '按下' : '松开'} ${motion.key.label} 键`;
    if (reducedMotion.matches) finishMotion();
    else if (frameId === null) frameId = requestAnimationFrame(animate);
  }

  function hold(source: string, key: KeyPlacement): void {
    if (inputs.has(source)) return;
    const motion = motions.get(key) ?? { key, holds: 0, progress: 0, completingTap: false };
    inputs.set(source, motion);
    if (motion.holds++ > 0) return;
    motion.completingTap = true;
    motions.delete(key);
    motions.set(key, motion);
    updateInput(motion);
  }

  function release(source: string): void {
    const motion = inputs.get(source);
    if (!motion) return;
    inputs.delete(source);
    if (--motion.holds === 0) updateInput(motion);
  }

  function preserveBrowserShortcut(event: KeyboardEvent): boolean {
    return event.code === 'Tab' || event.code === 'Escape' || event.metaKey || event.ctrlKey || event.altKey;
  }

  window.addEventListener('keydown', (event) => {
    const key = keyForCode(event.code);
    if (!key) return;
    if (!preserveBrowserShortcut(event)) event.preventDefault();
    if (!event.repeat) hold(`key:${event.code}`, key);
  });

  window.addEventListener('keyup', (event) => {
    const source = `key:${event.code}`;
    if (!inputs.has(source)) return;
    if (!preserveBrowserShortcut(event)) event.preventDefault();
    release(source);
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    const key = keyAtPoint(
      (event.clientX - box.left) * scene.width / box.width,
      (event.clientY - box.top) * scene.height / box.height,
    );
    if (!key) return;
    canvas.setPointerCapture(event.pointerId);
    hold(`pointer:${event.pointerId}`, key);
  });
  const endPointer = (event: PointerEvent) => release(`pointer:${event.pointerId}`);
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);

  function resetInput(): void {
    // 失焦清空所有输入来源，防止系统把 keyup 送给其他窗口时留下压住的键。
    inputs.clear();
    motions.clear();
    status.textContent = '';
    finishMotion();
  }

  window.addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetInput();
  });
  reducedMotion.addEventListener('change', finishMotion);
  new ResizeObserver(resizeCanvas).observe(canvas);
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
}
