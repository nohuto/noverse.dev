const EMAIL_KEY = 23;
const TOAST_DURATION_MS = 2000;
const EMAIL_BYTES = [
  116, 120, 121, 99, 118, 116, 99, 87, 121, 120, 97, 114, 101, 100, 114, 57,
  115, 114, 97,
];

export function emailAddress(): string {
  return EMAIL_BYTES.map((byte) => String.fromCharCode(byte ^ EMAIL_KEY)).join(
    '',
  );
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

function showToast(message: string): void {
  const toast = document.querySelector('.toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => toast.classList.remove('show'),
    TOAST_DURATION_MS,
  );
}

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function initClipboard(): void {
  const text = document.querySelector<HTMLElement>('[data-email-text]');
  if (text) text.textContent = emailAddress();

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    if (!event.target.closest('[data-email]')) return;
    void copyText(emailAddress()).then((copied) =>
      showToast(copied ? 'Email copied' : 'Copy failed'),
    );
  });
}
