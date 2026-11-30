import { aKey, drawKeyboard, keyboardCenterX, keyPoint, type Facing, type KeyPlacement } from './keyboard';
import { drawMouse, mouseHome, type MousePosition } from './mouse';

export const scene = { width: 600, height: 500 };

const ink = '#48241c';
const colors = {
  一二: { fur: '#fffefd', blush: '#ffc2bb' },
  布布: { fur: '#e4ad92', blush: '#feca8c' },
};
export type Character = keyof typeof colors;
const outlineWidth = 3.6;
const bearToScene = new DOMMatrix()
  .translate(keyboardCenterX - 7, 318)
  .scale(2)
  .translate(-120, -150);
const sceneToBear = bearToScene.inverse();

interface Point {
  x: number;
  y: number;
}

export interface PawMotion {
  aim: Point;
  swing: number;
  pressDepth: number;
  mouseGrip?: number;
}

interface PawPose {
  palm: Point;
  shoulder: Point;
  outerControl: Point;
  armpit: Point;
  innerShoulder?: Point;
  innerControl: Point;
  chest: Point;
  reach: number;
  angle: number;
  palmRadius: number;
  palmTangent: number;
  pressDepth: number;
  headTurn: number;
  headDip: number;
  forwardReach: number;
  mouseReach: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const mix = (from: number, to: number, weight: number) => from + (to - from) * weight;
const mixPoint = (from: Point, to: Point, weight: number): Point => ({
  x: mix(from.x, to.x, weight), y: mix(from.y, to.y, weight),
});
const offset = (point: Point, direction: Point, length: number): Point => ({
  x: point.x + direction.x * length, y: point.y + direction.y * length,
});

function smoothStep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

// 脸沿用站姿 GIF 的宽下巴和轻微不对称的两侧，五官和轮廓共用一组坐标。
const head = new Path2D(`
  M 49 111 C 46 91 49 72 58 57
  C 70 36 92 26 117 26
  C 148 25 170 35 183 55
  C 194 71 199 92 195 113
  C 192 129 184 140 169 145
  C 155 150 132 151 111 151
  C 90 151 69 149 57 142
  C 47 137 44 125 49 111 Z
`);
const collar = new Path2D(`
  M 74 145 Q 118 157 167 145 Q 154 154 126 156
  C 130 161 127 168 121 168 C 117 168 114 165 113 162
  C 111 168 105 170 102 165 Q 99 161 102 156 Q 83 153 74 145 Z
`);
const smile = new Path2D(`
  M 103 113 C 104 117 109 117 111 113 C 113 117 118 117 119 113
`);
// 布布的两侧脸颊延伸到胸口，脸的下缘留开。
const cheekContour = `
  M 78 149 C 54 147 41 136 48 111
  C 45 88 49 69 59 55 C 71 35 94 25 117 25
  C 146 24 169 35 183 54 C 194 71 199 93 196 111
  C 202 135 191 146 166 149
`;
const chinCurve = 'C 145 152 99 152 78 149';
const bubuHead = new Path2D(cheekContour);
const bubuChin = new Path2D('M 166 149 ' + chinCurve);
const yierFrontHead = new Path2D(cheekContour + chinCurve + ' Z');
const nearEarX = 173;
const nearEarTilt = 0.35;
const earFurRadiusX = 13;
const earFurRadiusY = 13.5;
// 头线延伸到耳廓的内沿，只在耳内留白。
const bubuHeadStrokeClip = new Path2D();
bubuHeadStrokeClip.rect(0, 0, 240, 200);
bubuHeadStrokeClip.ellipse(nearEarX, 40, earFurRadiusX, earFurRadiusY, nearEarTilt, 0, Math.PI * 2);

function oval(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  tilt = 0,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY, tilt, 0, Math.PI * 2);
  ctx.fill();
}

function drawBubuEar(ctx: CanvasRenderingContext2D, x: number, tilt: number): void {
  ctx.fillStyle = ink;
  oval(ctx, x, 40, 16, 16.5, tilt);
  ctx.fillStyle = colors.布布.fur;
  oval(ctx, x, 40, earFurRadiusX, earFurRadiusY, tilt);
  ctx.fillStyle = ink;
  oval(ctx, x, 41, 9.5, 10, tilt);
}

function drawHead(
  ctx: CanvasRenderingContext2D, left: PawPose, right: PawPose | null,
  bothExtended: number, neckLift: number, character: Character, facing: Facing,
): void {
  const rightReach = right?.reach ?? 0;
  const rightTurn = rightReach * (right?.headTurn ?? 0);
  const rightDip = rightReach * mix(0.22, 0.78, right?.headDip ?? 0);
  const rightPress = right?.pressDepth ?? 0;
  const leftKeyReach = left.reach - left.mouseReach;
  const leftTurn = leftKeyReach * (1 - 0.48 * rightReach);
  const leftPress = left.pressDepth * (1 - 0.48 * rightReach);
  const dip = Math.max(leftKeyReach, 0.2 * left.mouseReach, rightDip);
  const centered = facing === 'center';
  const lookingDown = facing !== 'left';
  const headDrop = Math.max(3 * leftKeyReach, 1.2 * left.mouseReach, rightReach * mix(0.7, 5.8, right?.headDip ?? 0));
  const rightForward = right?.forwardReach ?? 0;
  const lean = 4 * Math.max(left.forwardReach, rightForward) + 2 * Math.min(left.forwardReach, rightForward);
  const pressDrop = 1.5 * Math.max(left.pressDepth, 0.53 * rightPress);
  // 双爪伸出时由躯干撑高颈部。触键时头仍然会跟着按键深度轻点。
  const pairedNod = 1 + 1.4 * Math.max(left.forwardReach, rightForward) + 0.8 * Math.max(left.pressDepth, rightPress);
  const keyNod = lookingDown ? 2 * Math.max(leftKeyReach, rightReach) : 0;
  const drop = mix(headDrop + lean + pressDrop, pairedNod, bothExtended) - neckLift + keyNod;
  // 右爪敲近键时只轻点头，越往外够才略微侧转，颈部仍贴着身体。
  const angle = -0.035 * leftTurn - 0.018 * leftPress + 0.021 * rightTurn + 0.005 * rightPress * (right?.headTurn ?? 0);
  ctx.save();
  const m = new DOMMatrix().translate(120 - 10 * leftTurn + 3.5 * rightTurn, 145 + drop)
    .rotate(angle * 180 / Math.PI).translate(-120, -145);
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  if (facing === 'right') {
    ctx.translate(244, 0);
    ctx.scale(-1, 1);
  }
  const isBubu = character === '布布';
  const outline = isBubu ? bubuHead : centered ? yierFrontHead : head;
  if (isBubu) {
    drawBubuEar(ctx, centered ? 69 : 66, -0.32);
    drawBubuEar(ctx, centered ? 175 : nearEarX, centered ? 0.32 : nearEarTilt);
  } else {
    ctx.fillStyle = ink;
    oval(ctx, centered ? 69 : 67, 41, centered ? 15.6 : 15.2, 15.8, -0.32);
    if (centered) oval(ctx, 175, 41, 15.6, 15.8, 0.32);
  }

  ctx.fillStyle = colors[character].fur;
  ctx.fill(outline);
  ctx.save();
  ctx.clip(outline);
  ctx.fillStyle = colors[character].blush;
  const blushDrop = lookingDown ? 2.5 : 0;
  if (centered) {
    oval(ctx, 72.5, 129.5 + blushDrop, 14.5, 14.7);
    oval(ctx, 171.5, 129.5 + blushDrop, 14.5, 14.7);
  } else {
    oval(ctx, 56.5, 128 + blushDrop, 14.2, 14.8, -0.19);
    oval(ctx, 155.5, 130.5 + blushDrop, 14.7, 14.6);
  }
  ctx.restore();
  if (isBubu) {
    ctx.save();
    if (!centered) ctx.clip(bubuHeadStrokeClip, 'evenodd');
    ctx.stroke(outline);
    // 下巴描边只露在胸口和手臂没有遮住的地方。
    ctx.globalCompositeOperation = 'destination-over';
    ctx.stroke(bubuChin);
    ctx.fill(bubuChin);
    ctx.restore();
  } else {
    ctx.stroke(outline);
  }

  ctx.fillStyle = ink;
  if (!isBubu && !centered) oval(ctx, 173, 40, 16.6, 16.1, 0.35);
  const faceDrop = 2.5 * dip + (lookingDown ? 6 : 0);
  ctx.translate(centered ? 11 : -2 * leftTurn - 0.7 * left.mouseReach + 1.2 * rightTurn, faceDrop);
  oval(ctx, 84.5, centered ? 109 : 108.5, centered ? 7 : 6.9, 7.2);
  oval(ctx, 137.5, centered ? 109 : 109.5, centered ? 7 : 7.1, 7.2);
  ctx.lineWidth = 2.9;
  ctx.stroke(smile);
  ctx.restore();
}

function drawTorso(ctx: CanvasRenderingContext2D, left: PawPose, right: PawPose | null, neckLift: number): void {
  const { armpit } = left;
  const edge = new Path2D();
  edge.moveTo(armpit.x, armpit.y);
  edge.bezierCurveTo(armpit.x - 1, armpit.y + 7, 75, 196, 80, 201);
  edge.lineTo(148, 201);
  if (right) {
    const x = 240 - right.armpit.x;
    const y = right.armpit.y;
    edge.bezierCurveTo(165, 196, x + 1, y + 7, x, y);
  } else {
    // 右爪没抬起时沿用坐姿原有的身侧轮廓。
    const rest = 1 - (left.reach - left.mouseReach);
    edge.bezierCurveTo(155, 191, 158 - 8 * rest, 177 + 9 * rest, 158 - 11 * rest, 164 + 16 * rest);
    edge.bezierCurveTo(164 - 12 * rest, 172 + 15 * rest, 177 - 6 * rest, 171 + 16 * rest, 179 - 8 * rest, 163 + 14 * rest);
    edge.bezierCurveTo(182 - 10 * rest, 155 + 10 * rest, 173 - 6 * rest, 148 + 2 * rest, 157, 145);
  }

  // 胸腹顶部与前爪相接的边缘藏在角色内部，只填色。
  const torso = new Path2D(edge);
  if (right) torso.bezierCurveTo(238 - right.armpit.x, right.armpit.y - 5, 162, 153 - neckLift, 157, 145 - neckLift);
  torso.bezierCurveTo(134, 139 - neckLift, 104, 139 - neckLift, 82, 145 - neckLift);
  torso.bezierCurveTo(78, 153 - neckLift, armpit.x + 2, armpit.y - 5, armpit.x, armpit.y);
  ctx.fill(torso);
  ctx.stroke(edge);
}

const palmRadius = 11.5;
const crossover = 0.5;
const aRestPoint = sceneToBear.transformPoint(keyPoint(aKey, 0));

function poseLongReach(pose: PawPose, keyY: number, bothExtended: number): PawPose {
  // 够到前排时，胸侧和肩线一起向键面靠近，手臂只用一条连续的轮廓。
  const amount = smoothStep((keyY - 193) / 5) * smoothStep((pose.palm.y - 160) / 25) * (1 - pose.mouseReach);
  if (!amount) return pose;

  const { palm } = pose;
  const root = { x: 77 + clamp((palm.x - 63) * 0.18, -6, 11), y: 160 };
  const span = Math.hypot(palm.x - root.x, Math.max(8, palm.y - root.y));
  const angle = Math.atan2(root.x - palm.x, Math.max(8, palm.y - root.y));
  const across = { x: Math.cos(angle), y: Math.sin(angle) };
  const along = { x: -across.y, y: across.x };
  const shoulder = { x: root.x - 10, y: 150 - 4 * bothExtended };
  const armpit = { x: root.x + 12 * across.x, y: 168 + 2 * Math.max(0, across.y) };
  const shoulderGuide = offset(offset(root, across, -14), along, Math.min(12, span * 0.29));
  shoulderGuide.y = Math.max(shoulder.y + 9, shoulderGuide.y + 4);

  return {
    ...pose,
    shoulder: mixPoint(pose.shoulder, shoulder, amount),
    outerControl: mixPoint(pose.outerControl, shoulderGuide, amount),
    armpit: mixPoint(pose.armpit, armpit, amount),
    innerControl: mixPoint(pose.innerControl, offset(armpit, along, Math.min(12, span * 0.28)), amount),
    angle: mix(pose.angle, angle, amount),
    palmRadius: pose.palmRadius + 1.2 * amount,
    palmTangent: mix(pose.palmTangent, clamp(span * 0.3, 6, 13), amount),
    forwardReach: amount,
  };
}

function poseCenterReach(pose: PawPose, keyX: number, keyY: number, bothExtended: number): PawPose {
  const amount = smoothStep((keyX - 85) / 12) * smoothStep((keyY - 190) / 4) * smoothStep((pose.reach - 0.2) / 0.45) * (1 - pose.mouseReach);
  if (!amount) return pose;

  // 往键盘中间伸时，肩线和爪尖用同一个方向，内侧轮廓独立于躯干侧边。
  const { palm, palmRadius: radius } = pose;
  const root = {
    // 双爪同时够中间的键时，肩位略向两侧打开，胸口仍露在两条手臂之间。
    x: 82 + clamp((palm.x - 82) * 0.65, 0, 25) - 12 * bothExtended,
    y: Math.min(148 - 3.5 * bothExtended, palm.y - 10),
  };
  const span = Math.hypot(palm.x - root.x, palm.y - root.y);
  const angle = Math.atan2(root.x - palm.x, palm.y - root.y);
  const across = { x: Math.cos(angle), y: Math.sin(angle) };
  const guide = mixPoint(root, palm, 0.4);
  // 内侧描边从胸前起笔，让上臂融进胸口，双爪并用时中间仍有留白。
  const innerRoot = mixPoint(root, palm, Math.min(0.38, 15 / span));
  const innerGuide = mixPoint(root, palm, 0.53);
  return {
    ...pose,
    shoulder: mixPoint(pose.shoulder, offset(root, across, -radius - 0.6), amount),
    innerShoulder: mixPoint(pose.armpit, offset(innerRoot, across, radius + 0.6), amount),
    outerControl: mixPoint(pose.outerControl, offset(guide, across, -radius), amount),
    innerControl: mixPoint(pose.innerControl, offset(innerGuide, across, radius), amount),
    chest: mixPoint(pose.chest, { x: root.x, y: root.y - 7 }, amount),
    angle: mix(pose.angle, angle, amount),
    palmTangent: mix(pose.palmTangent, span * 0.32, amount),
  };
}

function drawFrontPaw(ctx: CanvasRenderingContext2D, pose: PawPose): void {
  const { palm, shoulder, outerControl, innerShoulder = pose.armpit, innerControl, chest, angle, palmRadius, palmTangent } = pose;
  const acrossX = Math.cos(angle);
  const acrossY = Math.sin(angle);
  const pawOffsetX = acrossX * palmRadius;
  const pawOffsetY = acrossY * palmRadius;
  const outerX = palm.x - pawOffsetX;
  const outerY = palm.y - pawOffsetY;
  const innerX = palm.x + pawOffsetX;
  const innerY = palm.y + pawOffsetY;
  const tangentX = acrossY * palmTangent;
  const tangentY = acrossX * palmTangent;

  const arm = new Path2D();
  arm.moveTo(shoulder.x, shoulder.y);
  arm.bezierCurveTo(outerControl.x, outerControl.y, outerX + tangentX, outerY - tangentY, outerX, outerY);
  // 圆掌和两侧轮廓相切。够键时肩线前移，掌的宽度和圆度保持一致。
  arm.arc(palm.x, palm.y, palmRadius, angle - Math.PI, angle, true);
  arm.bezierCurveTo(innerX + tangentX, innerY - tangentY, innerControl.x, innerControl.y, innerShoulder.x, innerShoulder.y);

  // 填色延伸到胸口内部，抬爪过程中肩部和胸口也会相接。
  const filledArm = new Path2D(arm);
  filledArm.lineTo(chest.x, chest.y);
  filledArm.closePath();
  ctx.fill(filledArm);
  ctx.stroke(arm);
}

function posePaw(motion: PawMotion | null, reach: number, mirrored: boolean, bothExtended: number, toBear: DOMMatrix): PawPose {
  const pressDepth = motion?.pressDepth ?? 0;
  const mouseGrip = motion?.mouseGrip ?? 0;
  const mouseReach = mouseGrip * reach;
  const lift = Math.sin(Math.PI * reach);
  const lowered = Math.max(0, 1 - reach / crossover) ** 2;
  const reference = pressDepth === 0 ? aRestPoint : sceneToBear.transformPoint(keyPoint(aKey, pressDepth));
  const key = motion ? toBear.transformPoint(motion.aim) : aRestPoint;
  const x = mirrored ? 240 - key.x : key.x;
  const dx = x - reference.x;
  // 保留 A 键的原姿势，并在相邻键之间平滑过渡到随肩至掌方向变化的轮廓。
  const weight = (mirrored ? 1 : clamp(Math.hypot(dx, key.y - reference.y) / 11, 0, 1)) * clamp(reach / 0.42, 0, 1);
  const oldAcross = clamp(dx, -42, 55) * reach;
  const oldAngle = clamp(0.3 - dx * 0.028, -0.95, 1.02);
  const oldContactX = x + 4 + 10 * (Math.sin(oldAngle) - Math.sin(0.3));
  const oldContactY = key.y - 10 + 10 * (Math.cos(0.3) - Math.cos(oldAngle));
  // 握鼠标时肩位朝键盘左侧打开，掌心搭在鼠标背上。
  const keyRootX = 76 + clamp((x - 76) * 0.45, mirrored ? -7 : -15, 19) * reach;
  const rootX = mix(keyRootX, 62, mouseReach);
  const shoulderForward = 7 * clamp((key.y - 184) / 28, 0, 1) * reach;
  const rootY = 143 - Math.max(0, 74 - rootX) * 0.3 + clamp((key.y - 185) * 0.1, -2.2, 2.6) * reach + shoulderForward;
  const targetX = x - rootX;
  const targetY = key.y - rootY;
  const targetLength = Math.hypot(targetX, targetY);
  const contactX = mix(oldContactX, x - 10.5 * (1 - mouseGrip) * targetX / targetLength, weight);
  const contactY = mix(oldContactY, key.y - 10.5 * (1 - mouseGrip) * targetY / targetLength, weight);
  // 取鼠标时肩膀先靠过去，前爪随后向下搭到鼠标背上。
  const horizontalTravel = mix(reach, reach ** 1.5, mouseGrip);
  const forwardTravel = mix(reach ** 4, reach ** 3, mouseGrip);
  const palm = {
    x: 79 + (contactX - 79) * horizontalTravel,
    // 抬起阶段先离开后沿，再往各排不同深度落下。
    y: 155 + (reference.y - 10 - 155) * reach + (contactY - reference.y + 10) * forwardTravel
      - 18 * lift + 28 * lowered,
  };
  const angle = mix(oldAngle + (-1.05 - oldAngle) * (1 - reach), Math.atan2(rootX - palm.x, Math.max(8, palm.y - rootY)), weight);
  const normalX = Math.cos(angle);
  const normalY = Math.sin(angle);
  const alongX = -normalY;
  const alongY = normalX;
  const length = Math.max(2, (palm.x - rootX) * alongX + (palm.y - rootY) * alongY);
  // 短行程的控制点跟着臂长缩短，前缘和内侧都顺着前臂走。
  const outerRootY = mix(rootY - 12.5 * normalY, 143, mouseReach);
  const shoulder = {
    x: rootX - 12.5 * normalX,
    y: outerRootY - shoulderForward * (1 - mouseReach),
  };
  const shoulderRun = length * 0.46;
  const sideCurve = clamp((length - 22) * 0.16, 0, 7);
  const armpitRun = Math.min(13, length * 0.26);
  const armpit = { x: rootX + 11.2 * normalX + armpitRun * alongX, y: rootY + 11.2 * normalY + armpitRun * alongY };
  const insideRun = (length - armpitRun) * 0.37;
  const oldShoulder = { x: 73 - 2 * reach + 0.32 * oldAcross, y: 141 + 8 * reach };
  const oldArmpit = {
    x: 86 - 6 * reach + 0.27 * oldAcross,
    y: 148 + 14 * reach - 4 * lift + 23 * lowered + clamp(contactY - reference.y + 10, -12, 12) * 0.3 * reach,
  };
  const pose = poseLongReach({
    palm, reach, angle, pressDepth, mouseReach,
    palmRadius: mix(palmRadius, 9.4, mouseReach),
    shoulder: mixPoint(oldShoulder, shoulder, weight),
    outerControl: mixPoint(
      { x: oldShoulder.x - 12 - 5 * reach, y: oldShoulder.y + 7 },
      { x: shoulder.x + shoulderRun * alongX - sideCurve * normalX, y: outerRootY + shoulderRun * alongY - sideCurve * normalY },
      weight,
    ),
    armpit: mixPoint(oldArmpit, armpit, weight),
    innerControl: mixPoint(
      { x: oldArmpit.x - 3, y: oldArmpit.y - 3 + 10 * reach },
      { x: armpit.x + insideRun * alongX - sideCurve * normalX * 0.35, y: armpit.y + insideRun * alongY - sideCurve * normalY * 0.35 },
      weight,
    ),
    chest: { x: mix(100, 110, weight), y: mix(146, 140, weight) },
    palmTangent: mix(8 + 6 * reach, Math.min(13, length * 0.32), weight),
    headTurn: clamp((115 - x) / 84, 0, 1),
    headDip: clamp((key.y - 165) / 43, 0, 1),
    forwardReach: 0,
  }, key.y, bothExtended);
  return poseCenterReach(pose, x, key.y, bothExtended);
}

function positionShoulder(pose: PawPose, neckLift: number, frontOverlap = 0): void {
  // 每帧的爪姿独立生成。先让肩根随颈部抬起，再确定胸前的轮廓。
  pose.shoulder.x += 0.48 * neckLift;
  pose.shoulder.y -= 1.4 * neckLift;
  pose.outerControl.x += 0.15 * neckLift;
  pose.outerControl.y -= 0.45 * neckLift;
  pose.chest.y -= neckLift;
  if (!frontOverlap) return;
  // 镜像爪的 x 朝胸口增大。身侧藏在爪后，手臂的内线在胸前单独收笔。
  const shoulder = { x: 76, y: 145 - neckLift };
  const innerShoulder = { x: 94, y: 157 - neckLift };
  const angle = Math.atan2(86 - pose.palm.x, Math.max(10, pose.palm.y - shoulder.y));
  const across = { x: Math.cos(angle), y: Math.sin(angle) };
  const innerPalm = offset(pose.palm, across, pose.palmRadius);
  const outerPalm = offset(pose.palm, across, -pose.palmRadius);
  const innerGuide = mixPoint(innerShoulder, innerPalm, 0.45);
  innerGuide.y += 2;
  pose.innerShoulder = mixPoint(pose.innerShoulder ?? pose.armpit, innerShoulder, frontOverlap);
  pose.armpit = mixPoint(pose.armpit, { x: 72, y: 143 - neckLift }, frontOverlap);
  pose.innerControl = mixPoint(pose.innerControl, innerGuide, frontOverlap);
  pose.shoulder = mixPoint(pose.shoulder, shoulder, frontOverlap);
  pose.outerControl = mixPoint(pose.outerControl, mixPoint(shoulder, outerPalm, 0.45), frontOverlap);
  pose.angle = mix(pose.angle, angle, frontOverlap);
}

function drawPaws(ctx: CanvasRenderingContext2D, left: PawPose, right: PawPose | null, above: boolean): void {
  if ((left.reach >= crossover) === above) drawFrontPaw(ctx, left);
  if (right && (right.reach >= crossover) === above) {
    ctx.save();
    ctx.translate(240, 0);
    ctx.scale(-1, 1);
    drawFrontPaw(ctx, right);
    ctx.restore();
  }
}

function applyBearStyle(ctx: CanvasRenderingContext2D, transform: DOMMatrix, character: Character): void {
  ctx.transform(transform.a, transform.b, transform.c, transform.d, transform.e, transform.f);
  ctx.fillStyle = colors[character].fur;
  ctx.strokeStyle = ink;
  ctx.lineWidth = outlineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

export function drawBearScene(
  ctx: CanvasRenderingContext2D, leftMotion: PawMotion | null, rightMotion: PawMotion | null,
  pressDepths: ReadonlyMap<KeyPlacement, number>, mouse: MousePosition, character: Character, facing: Facing,
): void {
  const leftReach = smoothStep(leftMotion?.swing ?? 0);
  const rightReach = smoothStep(rightMotion?.swing ?? 0);
  const mouseReach = leftReach * (leftMotion?.mouseGrip ?? 0);
  const leftKeyReach = leftReach - mouseReach;
  const bothExtended = smoothStep(Math.min(leftKeyReach, rightReach) / 0.86);
  const neckLift = 5 * bothExtended;

  // 上身绕坐姿下方倾向鼠标，双爪用新坐标换算落点，仍能对准鼠标和键帽。
  const lean = mouseReach * (1 - 0.18 * rightReach);
  const towardMouse = 15 + (mouseHome.x - mouse.x) * 0.25;
  let bodyTransform = lean > 0 ? bearToScene
    .translate(-towardMouse * lean, (1.6 + (mouse.y - mouseHome.y) * 0.1) * lean)
    .translate(120, 172).rotate(-6 * lean).translate(-120, -172) : bearToScene;
  let frontOverlap = 0;
  if (rightMotion) {
    // 够右上角时重心先跟向键帽，避免前爪从脸颊下方横拉出去。
    const target = sceneToBear.transformPoint(rightMotion.aim);
    const outward = smoothStep((target.x - 161) / 47);
    const backRow = 1 - smoothStep((target.y - 190) / 24);
    frontOverlap = smoothStep((target.x - 145) / 30) * backRow * smoothStep((rightReach - 0.12) / 0.5);
    const shift = rightReach * outward * backRow * (1 - 0.45 * leftReach);
    if (shift > 0) {
      bodyTransform = bodyTransform.translate(16 * shift, 0)
        .translateSelf(120, 195).rotateSelf(4 * shift).translateSelf(-120, -195);
    }
  }
  const toBear = bodyTransform === bearToScene ? sceneToBear : bodyTransform.inverse();
  const left = posePaw(leftMotion, leftReach, false, bothExtended, toBear);
  const right = rightMotion ? posePaw(rightMotion, rightReach, true, bothExtended, toBear) : null;
  positionShoulder(left, neckLift);
  if (right) positionShoulder(right, neckLift, frontOverlap);

  ctx.save();
  applyBearStyle(ctx, bodyTransform, character);
  drawTorso(ctx, left, right, neckLift);
  drawPaws(ctx, left, right, false);
  if (character === '一二') {
    ctx.fillStyle = ink;
    ctx.translate(0, -neckLift);
    ctx.fill(collar);
  }
  ctx.restore();

  // 前爪抬离后沿后再切到键盘前方，收手时沿同一路径回到键盘后。
  drawKeyboard(ctx, pressDepths, character);
  drawMouse(ctx, mouse);

  ctx.save();
  applyBearStyle(ctx, bodyTransform, character);
  drawPaws(ctx, left, right, true);
  drawHead(ctx, left, right, bothExtended, neckLift, character, facing);
  ctx.restore();
}
