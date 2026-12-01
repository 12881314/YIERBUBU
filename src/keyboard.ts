type KeyColor = 'base' | 'primary' | 'secondary' | 'accent';
export type Facing = 'left' | 'center' | 'right';

interface Key {
  label: string;
  code: string;
  units?: number;
  fill?: KeyColor;
}

export interface KeyPlacement extends Omit<Key, 'units'> {
  x: number;
  y: number;
  width: number;
  hand: 'left' | 'right';
  facing: Facing;
}

const secondaryHighlight = { released: '#b7dfdf', pressed: '#87cacb' };

const palettes = {
  一二: {
    ink: '#58342c', frame: '#edc584', deck: '#f7e7da', side: '#e7d7ca',
    base: { released: '#fffdf6', pressed: '#e0d1c4' },
    primary: { released: '#efb1c0', pressed: '#de93a6' },
    secondary: secondaryHighlight,
    accent: { released: '#f2cc9a', pressed: '#e5b57f' },
  },
  布布: {
    ink: '#343434', frame: '#929292', deck: '#cccccc', side: '#ababab',
    base: { released: '#eeeeee', pressed: '#cccccc' },
    primary: { released: '#feca8c', pressed: '#e3ad70' },
    secondary: secondaryHighlight,
    accent: { released: '#fff0ae', pressed: '#eacb79' },
  },
};

const punctuationCodes: Record<string, string> = {
  '-': 'Minus', '=': 'Equal', '[': 'BracketLeft', ']': 'BracketRight',
  ';': 'Semicolon', "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash',
};

function keys(labels: string): Key[] {
  return [...labels].map(label => ({
    label,
    code: punctuationCodes[label] ?? (/\d/.test(label) ? `Digit${label}` : `Key${label}`),
  }));
}

// 全部五排共用 15 个键宽单位。Tab、Shift、空格等加宽键由 units 表示，
// 更换颜色或键名无需改坐标，行尾的键也能与底座对齐。
const rows: readonly (readonly Key[])[] = [
  [
    { label: 'Esc', code: 'Escape', fill: 'primary' }, ...keys('1234567890-='),
    { label: 'Backspace', code: 'Backspace', units: 2 },
  ],
  [
    { label: 'Tab', code: 'Tab', units: 1.5 }, { label: 'Q', code: 'KeyQ' }, { label: 'W', code: 'KeyW', fill: 'secondary' },
    ...keys('ERTYUIOP[]'), { label: '\\', code: 'Backslash', units: 1.5 },
  ],
  [
    { label: 'Caps', code: 'CapsLock', units: 1.75 }, { label: 'A', code: 'KeyA', fill: 'secondary' },
    { label: 'S', code: 'KeyS', fill: 'primary' }, ...keys('DF'), { label: 'G', code: 'KeyG', fill: 'accent' },
    ...keys("HJKL;'"), { label: 'Enter', code: 'Enter', units: 2.25, fill: 'primary' },
  ],
  [
    { label: 'Shift', code: 'ShiftLeft', units: 2.25, fill: 'primary' }, ...keys('ZXCVBNM,./'),
    { label: 'Shift', code: 'ShiftRight', units: 1.75 }, { label: '↑', code: 'ArrowUp', fill: 'secondary' },
  ],
  [
    { label: 'Ctrl', code: 'ControlLeft', units: 1.25 }, { label: 'Win', code: 'MetaLeft', units: 1.25 },
    { label: 'Alt', code: 'AltLeft', units: 1.25 }, { label: '空格', code: 'Space', units: 6.25, fill: 'primary' },
    { label: 'Alt', code: 'AltRight', units: 1.25 }, { label: 'Fn', code: 'Fn', units: 0.75 },
    { label: '←', code: 'ArrowLeft', fill: 'secondary' }, { label: '↓', code: 'ArrowDown', fill: 'secondary' },
    { label: '→', code: 'ArrowRight', fill: 'secondary' },
  ],
];

const unitWidth = 30;
const rowPitch = 25;
const padding = 8;
const keyHeight = 20;
const capDepth = 4;
const deckWidth = 15 * unitWidth + padding * 2;
const deckHeight = rows.length * rowPitch + padding * 2;

// 以键盘后沿中点为锚统一缩放，让后沿仍能贴合小熊的坐姿。
const projection = new DOMMatrix()
  .translate(328, 350)
  .scale(0.8)
  .multiply(new DOMMatrix([1, 0.047, -0.22, 0.78, 0, 0]))
  .translate(-deckWidth / 2, 0);
export const keyboardCenterX = projection.transformPoint({ x: deckWidth / 2, y: deckHeight / 2 }).x;
const sceneToKeyboard = projection.inverse();

const leftHandKeysPerRow = [7, 6, 6, 6, 4];
const positions: KeyPlacement[] = rows.flatMap((row, rowIndex) => {
  let startX = padding;
  return row.map(({ units = 1, ...key }, column) => {
    const cellWidth = units * unitWidth;
    const keyCenter = (startX - padding + cellWidth / 2) / unitWidth;
    const placement: KeyPlacement = {
      ...key, x: startX, y: padding + rowIndex * rowPitch, width: cellWidth - 3,
      hand: column < leftHandKeysPerRow[rowIndex] ? 'left' : 'right',
      facing: keyCenter < 5 ? 'left' : keyCenter < 10 ? 'center' : 'right',
    };
    startX += cellWidth;
    return placement;
  });
});
const keysByCode = new Map(positions.map(key => [key.code, key]));
export const aKey = keysByCode.get('KeyA')!;
keysByCode.set('ControlRight', keysByCode.get('ControlLeft')!);
keysByCode.set('MetaRight', keysByCode.get('MetaLeft')!);
keysByCode.set('NumpadEnter', keysByCode.get('Enter')!);

export function keyForCode(code: string): KeyPlacement | undefined {
  return keysByCode.get(code);
}

export function keyAtPoint(x: number, y: number): KeyPlacement | undefined {
  const point = sceneToKeyboard.transformPoint({ x, y });
  return positions.find(key => point.x >= key.x && point.x <= key.x + key.width
    && point.y >= key.y && point.y <= key.y + keyHeight + capDepth);
}

export function keyPoint(key: KeyPlacement, pressDepth: number): DOMPoint {
  // 掌端碰键的上半部。长空格键靠左按，深度和键帽使用同一套投影。
  return projection.transformPoint({
    x: key.x + key.width * (key.code === 'Space' ? 0.31 : 0.5),
    y: key.y + keyHeight * 0.3 + capDepth * pressDepth,
  });
}

function roundedBox(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, width: number, height: number, radius: number,
  fill: string, lineWidth: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawKeycap(
  ctx: CanvasRenderingContext2D, key: KeyPlacement, palette: (typeof palettes)[keyof typeof palettes], depth: number,
): void {
  const pressed = capDepth * depth;
  // 键帽侧壁的位置固定，上表面和字一起下移。按到底时露出的侧壁消失。
  roundedBox(ctx, key.x, key.y + capDepth, key.width, keyHeight, 5, palette.side, 1.5);
  const fill = palette[key.fill ?? 'base'];
  roundedBox(ctx, key.x, key.y + pressed, key.width, keyHeight, 5, pressed > 0 ? fill.pressed : fill.released, 1.7);
  ctx.fillStyle = palette.ink;
  ctx.font = `700 ${key.label.length > 1 ? 9 : 12}px system-ui, sans-serif`;
  ctx.fillText(key.label, key.x + key.width / 2, key.y + pressed + keyHeight / 2 + 0.5);
}

export function createKeycapProjection(key: KeyPlacement, character: keyof typeof palettes) {
  const canvas = document.createElement('canvas');
  const depth = keyHeight + capDepth;
  const padding = 2;
  const width = projection.a * key.width - projection.c * depth + 2 * padding;
  const height = projection.b * key.width + projection.d * depth + 2 * padding;
  const resolution = 4;
  canvas.width = Math.ceil(width * resolution);
  canvas.height = Math.ceil(height * resolution);
  const ctx = canvas.getContext('2d')!;
  const palette = palettes[character];
  ctx.scale(resolution, resolution);
  ctx.translate(padding - projection.c * depth, padding);
  ctx.transform(projection.a, projection.b, projection.c, projection.d, 0, 0);
  ctx.translate(-key.x, -key.y);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = palette.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawKeycap(ctx, key, palette, 0);
  const center = projection.transformPoint({ x: key.x + key.width / 2, y: key.y + keyHeight / 2 + 1 });
  return { canvas, center, width, light: palette.primary };
}

export function drawKeyboard(
  ctx: CanvasRenderingContext2D, pressDepths: ReadonlyMap<KeyPlacement, number>, character: keyof typeof palettes,
): void {
  const palette = palettes[character];
  ctx.save();
  ctx.transform(projection.a, projection.b, projection.c, projection.d, projection.e, projection.f);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = palette.ink;

  roundedBox(ctx, 0, 6, deckWidth, deckHeight, 15, palette.frame, 3.6);
  roundedBox(ctx, 0, 0, deckWidth, deckHeight, 15, palette.deck, 3.2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const key of positions) {
    drawKeycap(ctx, key, palette, pressDepths.get(key) ?? 0);
  }

  ctx.restore();
}
