import {
  drawBearScene, drawSceneChair, drawWorkstation, scene, type Character, type HeadHitArea, type Workstation,
} from './bearScene';
import { clamp, clipAboveKeyboard, easeOutBack, easeOutCubic, smoothStep } from './drawUtils';

const frames = new Image();
frames.src = new URL('./assets/pinch-frames.webp', import.meta.url).href;

const tileSize = 240;
const frameCount = 8;
const enterMs = 240;
const exitMs = 280;
const rewindStepMs = 36;
const handoffStart = 0.48;
const handoffSpan = 0.08;
const staticReducedFrame = 4;

const frameMs: Record<Character, number> = {
  一二: 80,
  布布: 95,
};

// 按一二本体头身尺寸（302×251）统一标定；683/687 第 1–7 帧头身坐标完全一致，仅布布第 0 帧偏低需微抬齐平。
const spriteFit: Record<Character, {
  scale: number;
  x: number;
  y: number;
  f0LiftY: number;
  tiltRad: number;
  dx: number;
  dy: number;
  gazeX: number;
  gazeY: number;
}> = {
  一二: { scale: 1.80, x: 48, y: -9, f0LiftY: 0, tiltRad: 0.205, dx: -4, dy: 2, gazeX: -11.5, gazeY: 3.5 },
  布布: { scale: 1.80, x: 48, y: -9, f0LiftY: -8.5, tiltRad: 0.145, dx: -4, dy: 2, gazeX: -10.5, gazeY: 4.0 },
};

const pivotX = 309;
const pivotY = 308;
const zeroRub = { x: 0, y: 0, amount: 0 };

const pinchHeadHitPath = new Path2D(
  'M 155 215 C 155 120 220 58 314 58 C 408 58 468 118 468 212 C 468 290 412 332 314 332 C 216 332 155 292 155 215 Z',
);
const pinchCheekHitPath = (() => {
  const path = new Path2D();
  path.ellipse(180, 266, 52, 48, -0.15, 0, Math.PI * 2);
  return path;
})();

export interface CheekPinchPose {
  transition: number;
  frame: number;
  returning: boolean;
}

type PinchPhase =
  | { kind: 'idle' }
  | { kind: 'entering'; startedAt: number; from: number }
  | { kind: 'pinching'; loopStartedAt: number }
  | { kind: 'rewinding'; startedAt: number; startFrame: number; direction: -1 | 1; steps: number }
  | { kind: 'exiting'; startedAt: number; from: number };

export interface CheekPinchController {
  phase: PinchPhase;
}

export function createCheekPinch(): CheekPinchController {
  return { phase: { kind: 'idle' } };
}

export function pinchFramesReady(): boolean {
  return frames.complete && frames.naturalWidth > 0;
}

export function isCheekPinchActive(controller: CheekPinchController): boolean {
  return controller.phase.kind !== 'idle';
}

export function isCheekPinchHeld(controller: CheekPinchController): boolean {
  return controller.phase.kind === 'entering' || controller.phase.kind === 'pinching';
}

export function resetCheekPinch(controller: CheekPinchController): void {
  controller.phase = { kind: 'idle' };
}

function stepPhase(
  controller: CheekPinchController,
  character: Character,
  now: number,
): CheekPinchPose | null {
  const { phase } = controller;
  if (phase.kind === 'idle') return null;

  if (phase.kind === 'entering') {
    const duration = Math.max(1, (1 - phase.from) * enterMs);
    const transition = clamp(phase.from + ((now - phase.startedAt) / duration) * (1 - phase.from));
    if (transition >= 1) {
      controller.phase = { kind: 'pinching', loopStartedAt: now };
      return { transition: 1, frame: 0, returning: false };
    }
    return { transition, frame: 0, returning: false };
  }

  if (phase.kind === 'pinching') {
    const frame = Math.floor(Math.max(0, now - phase.loopStartedAt) / frameMs[character]) % frameCount;
    return { transition: 1, frame, returning: false };
  }

  if (phase.kind === 'rewinding') {
    const elapsed = Math.max(0, now - phase.startedAt);
    const totalMs = phase.steps * rewindStepMs;
    if (elapsed >= totalMs) {
      controller.phase = { kind: 'exiting', startedAt: phase.startedAt + totalMs, from: 1 };
      return stepPhase(controller, character, now);
    }
    const stepped = Math.floor(elapsed / rewindStepMs);
    const frame = (phase.startFrame + phase.direction * stepped + frameCount) % frameCount;
    return { transition: 1, frame, returning: true };
  }

  const duration = Math.max(1, phase.from * exitMs);
  const transition = clamp(phase.from * (1 - (now - phase.startedAt) / duration));
  if (transition <= 0.001) {
    controller.phase = { kind: 'idle' };
    return null;
  }
  return { transition, frame: 0, returning: true };
}

export function startCheekPinch(controller: CheekPinchController, character: Character, now: number): void {
  if (isCheekPinchHeld(controller)) return;
  const pose = stepPhase(controller, character, now);
  if (controller.phase.kind === 'rewinding' && pose) {
    controller.phase = { kind: 'pinching', loopStartedAt: now - pose.frame * frameMs[character] };
    return;
  }
  controller.phase = { kind: 'entering', startedAt: now, from: pose?.transition ?? 0 };
}

export function releaseCheekPinch(controller: CheekPinchController, character: Character, now: number): boolean {
  if (!isCheekPinchHeld(controller)) return false;
  const pose = stepPhase(controller, character, now);
  if (!pose) return true;
  if (controller.phase.kind === 'entering' || pose.frame === 0) {
    controller.phase = pose.transition <= 0.001
      ? { kind: 'idle' }
      : { kind: 'exiting', startedAt: now, from: pose.transition };
    return true;
  }
  // 松手时沿最短路径快收回到第 0 帧，再平滑弹回待机姿态。
  const direction: -1 | 1 = pose.frame <= 4 ? -1 : 1;
  const steps = direction === -1 ? pose.frame : frameCount - pose.frame;
  controller.phase = { kind: 'rewinding', startedAt: now, startFrame: pose.frame, direction, steps };
  return true;
}

export function cheekPinchPoseAt(
  controller: CheekPinchController,
  character: Character,
  now: number,
  reducedMotion: boolean,
): CheekPinchPose | null {
  if (controller.phase.kind === 'idle') return null;
  if (reducedMotion) {
    if (isCheekPinchHeld(controller)) {
      return { transition: 1, frame: staticReducedFrame, returning: false };
    }
    controller.phase = { kind: 'idle' };
    return null;
  }
  return stepPhase(controller, character, now);
}

let tileLayer: CanvasRenderingContext2D | undefined;
let blendLayer: CanvasRenderingContext2D | undefined;
let layerA: CanvasRenderingContext2D | undefined;
let layerB: CanvasRenderingContext2D | undefined;

function ensureOffscreen(
  existing: CanvasRenderingContext2D | undefined,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  if (!existing) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d')!;
  }
  if (existing.canvas.width !== width) existing.canvas.width = width;
  if (existing.canvas.height !== height) existing.canvas.height = height;
  return existing;
}

function prepareTile(character: Character, frameIndex: number, pawOnly = false): HTMLCanvasElement {
  tileLayer = ensureOffscreen(tileLayer, tileSize, tileSize);
  const ctx = tileLayer;
  const row = character === '一二' ? 0 : 1;
  const col = clamp(Math.round(frameIndex), 0, frameCount - 1);

  ctx.clearRect(0, 0, tileSize, tileSize);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(frames, col * tileSize, row * tileSize, tileSize, tileSize, 0, 0, tileSize, tileSize);

  // 淡出左缘截断的腕部，使其与揉头爪一样自然融入背景。
  ctx.globalCompositeOperation = 'destination-in';
  const wristFade = ctx.createLinearGradient(0, 0, 15, 0);
  wristFade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  wristFade.addColorStop(0.45, 'rgba(0, 0, 0, 0.65)');
  wristFade.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = wristFade;
  ctx.fillRect(0, 0, tileSize, tileSize);

  if (pawOnly) {
    const pawMask = ctx.createLinearGradient(50, 0, 57, 0);
    pawMask.addColorStop(0, 'rgba(0, 0, 0, 1)');
    pawMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = pawMask;
    ctx.fillRect(0, 0, tileSize, tileSize);
  }

  ctx.globalCompositeOperation = 'source-over';
  return ctx.canvas;
}

function drawSpritePose(
  ctx: CanvasRenderingContext2D,
  character: Character,
  frameIndex: number,
  extraRotRad = 0,
  extraDx = 0,
  extraDy = 0,
  extraScaleX = 1,
  extraScaleY = 1,
): void {
  const fit = spriteFit[character];
  const frame = clamp(Math.round(frameIndex), 0, frameCount - 1);
  const baseY = fit.y + (frame === 0 ? fit.f0LiftY : 0);

  ctx.save();
  clipAboveKeyboard(ctx, 2);
  ctx.translate(pivotX + extraDx, pivotY + extraDy);
  ctx.rotate(extraRotRad);
  ctx.scale(extraScaleX, extraScaleY);
  ctx.translate(-pivotX, -pivotY);
  ctx.drawImage(prepareTile(character, frame), fit.x, baseY, tileSize * fit.scale, tileSize * fit.scale);
  ctx.restore();
}

function drawTiltedBear(
  ctx: CanvasRenderingContext2D,
  workstation: Workstation,
  character: Character,
  motion: number,
  gazeProgress: number,
  scaleX: number,
  scaleY: number,
): void {
  const fit = spriteFit[character];
  ctx.save();
  clipAboveKeyboard(ctx, 2);
  ctx.translate(pivotX + fit.dx * motion, pivotY + fit.dy * motion);
  ctx.rotate(fit.tiltRad * motion);
  ctx.scale(scaleX, scaleY);
  ctx.translate(-pivotX, -pivotY);
  drawBearScene(
    ctx, null, null, workstation, character, 'left', zeroRub, null,
    undefined, 0, null, true, { x: fit.gazeX * gazeProgress, y: fit.gazeY * gazeProgress },
  );
  ctx.restore();
}

function drawIncomingPaw(
  ctx: CanvasRenderingContext2D,
  character: Character,
  motion: number,
  pawSlide: number,
  alpha: number,
): void {
  const opacity = alpha * smoothStep(pawSlide / 0.40);
  if (opacity <= 0.01) return;
  const fit = spriteFit[character];
  const pawEase = easeOutCubic(pawSlide);
  const pawBaseY = fit.y + fit.f0LiftY;
  const remain = 1 - motion;

  ctx.save();
  clipAboveKeyboard(ctx, 2);
  ctx.translate(pivotX - fit.dx * remain, pivotY - fit.dy * remain);
  ctx.rotate(-fit.tiltRad * remain);
  ctx.translate(-pivotX, -pivotY);
  ctx.globalAlpha *= opacity;
  ctx.drawImage(
    prepareTile(character, 0, true),
    fit.x - 24 * (1 - pawEase),
    pawBaseY + 2 * (1 - pawEase),
    tileSize * fit.scale,
    tileSize * fit.scale,
  );
  ctx.restore();
}

export function drawCheekPinchFrame(
  ctx: CanvasRenderingContext2D,
  workstation: Workstation,
  character: Character,
  pose: CheekPinchPose,
): HeadHitArea {
  const { transition, frame, returning } = pose;
  const fit = spriteFit[character];
  const hitArea: HeadHitArea = {
    path: pinchHeadHitPath,
    cheek: pinchCheekHitPath,
    transform: ctx.getTransform(),
  };

  if (transition <= 0.001) {
    return drawBearScene(ctx, null, null, workstation, character, 'left', zeroRub, null);
  }

  const chairShift = transition * 1.6;
  drawSceneChair(ctx, character, { camera: new DOMMatrix().translate(-chairShift, chairShift * 0.5) });

  if (transition >= 0.999) {
    drawSpritePose(ctx, character, frame);
    drawWorkstation(ctx, workstation, character);
    return hitArea;
  }

  const p = clamp(transition);
  const motion = returning ? 1 - easeOutBack(1 - p, 1.35) : easeOutCubic(p);
  const handoff = smoothStep((p - handoffStart) / handoffSpan);
  const gazeProgress = smoothStep(p / handoffStart);
  const pawSlide = clamp(p / handoffStart);
  const squeeze = Math.sin(Math.PI * p);
  const scaleX = 1 + 0.018 * squeeze;
  const scaleY = 1 - 0.018 * squeeze;

  if (handoff === 0) {
    drawTiltedBear(ctx, workstation, character, motion, gazeProgress, scaleX, scaleY);
    drawIncomingPaw(ctx, character, motion, pawSlide, 1);
  } else if (handoff === 1) {
    const remain = 1 - motion;
    drawSpritePose(ctx, character, frame, -fit.tiltRad * remain, -fit.dx * remain, -fit.dy * remain, scaleX, scaleY);
  } else {
    const pixelWidth = ctx.canvas.width;
    const pixelHeight = ctx.canvas.height;
    const dprX = pixelWidth / scene.width;
    const dprY = pixelHeight / scene.height;

    layerA = ensureOffscreen(layerA, pixelWidth, pixelHeight);
    layerB = ensureOffscreen(layerB, pixelWidth, pixelHeight);
    blendLayer = ensureOffscreen(blendLayer, pixelWidth, pixelHeight);

    layerA.setTransform(dprX, 0, 0, dprY, 0, 0);
    layerA.clearRect(0, 0, scene.width, scene.height);
    drawTiltedBear(layerA, workstation, character, motion, gazeProgress, scaleX, scaleY);

    layerB.setTransform(dprX, 0, 0, dprY, 0, 0);
    layerB.clearRect(0, 0, scene.width, scene.height);
    const remain = 1 - motion;
    drawSpritePose(layerB, character, frame, -fit.tiltRad * remain, -fit.dx * remain, -fit.dy * remain, scaleX, scaleY);

    blendLayer.setTransform(1, 0, 0, 1, 0, 0);
    blendLayer.clearRect(0, 0, pixelWidth, pixelHeight);
    blendLayer.save();
    blendLayer.globalCompositeOperation = 'source-over';
    blendLayer.globalAlpha = 1 - handoff;
    blendLayer.drawImage(layerA.canvas, 0, 0);
    blendLayer.globalCompositeOperation = 'lighter';
    blendLayer.globalAlpha = handoff;
    blendLayer.drawImage(layerB.canvas, 0, 0);
    blendLayer.restore();

    blendLayer.save();
    blendLayer.setTransform(dprX, 0, 0, dprY, 0, 0);
    drawIncomingPaw(blendLayer, character, motion, pawSlide, 1 - handoff);
    blendLayer.restore();

    ctx.drawImage(blendLayer.canvas, 0, 0, scene.width, scene.height);
  }

  drawWorkstation(ctx, workstation, character);
  return hitArea;
}
