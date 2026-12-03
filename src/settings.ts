import './settings.css';
import { tauri, type PetPreferences, type PetSettings, type PreferenceChange } from './desktopApi';

const form = document.querySelector<HTMLFormElement>('#settings')!;
const fields = document.querySelector<HTMLFieldSetElement>('#settings-fields')!;
const status = document.querySelector<HTMLParagraphElement>('#settings-status')!;
const scale = document.querySelector<HTMLInputElement>('#pet-scale')!;
const scaleValue = document.querySelector<HTMLOutputElement>('#scale-value')!;
let saving = Promise.resolve();
let scalePending: number | undefined;
let scaleQueued = false;

function displayScale(value: string): void {
  const label = `${value}%`;
  scaleValue.value = label;
  scale.setAttribute('aria-valuetext', label);
}

function displayPreferences(preferences: PetPreferences, autostart: boolean): void {
  scale.value = String(preferences.scale);
  displayScale(scale.value);
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]')) {
    if (input.name === 'autostart') {
      input.checked = autostart;
      continue;
    }
    const value = preferences[input.name as keyof PetPreferences];
    input.checked = input.type === 'radio' ? input.value === String(value) : value === true;
  }
}

function showError(message: string, error?: unknown): void {
  if (error) console.error(message, error);
  status.textContent = message;
  status.hidden = false;
}

async function loadSettings(): Promise<void> {
  if (!tauri) {
    showError('请从桌宠打开设置。');
    return;
  }
  try {
    const { preferences, autostart } = await tauri.core.invoke<PetSettings>('get_pet_settings');
    displayPreferences(preferences, autostart);
    fields.disabled = false;
  } catch (error) {
    showError('读取设置失败。', error);
  }
}

function preferenceFor(input: HTMLInputElement): PreferenceChange | undefined {
  switch (input.name) {
    case 'character':
      return { kind: 'character', value: input.value === '布布' ? '布布' : '一二' };
    case 'alwaysOnTop':
      return { kind: 'alwaysOnTop', value: input.checked };
    case 'keyProjection':
      return { kind: 'keyProjection', value: input.checked };
    case 'autostart':
      return { kind: 'autostart', value: input.checked };
  }
}

async function savePreference(change: PreferenceChange): Promise<void> {
  try {
    await tauri?.core.invoke('set_pet_preference', { change });
    status.hidden = true;
  } catch (error) {
    showError('保存设置失败。', error);
  }
}

scale.addEventListener('input', () => {
  displayScale(scale.value);
  scalePending = scale.valueAsNumber;
  if (scaleQueued) return;
  scaleQueued = true;
  saving = saving.then(async () => {
    // 滑块拖得比窗口缩放快时，跳过中间值，保留最后一次选择。
    while (scalePending !== undefined) {
      const value = scalePending;
      scalePending = undefined;
      await savePreference({ kind: 'scale', value });
    }
    scaleQueued = false;
  });
});

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('change', (event) => {
  if (!(event.target instanceof HTMLInputElement)) return;
  const change = preferenceFor(event.target);
  if (!change) return;
  saving = saving.then(() => savePreference(change));
});

void loadSettings();
