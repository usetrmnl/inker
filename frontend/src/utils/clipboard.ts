/**
 * Copies text to the clipboard. Inker is usually opened over plain http,
 * where the Clipboard API is missing, so it falls back to a hidden textarea.
 * Throws when neither works.
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.position = 'fixed';
  textArea.style.left = '-999999px';
  textArea.style.top = '-999999px';
  document.body.appendChild(textArea);
  try {
    textArea.focus();
    textArea.select();
    if (!document.execCommand('copy')) throw new Error('Copy was refused');
  } finally {
    textArea.remove();
  }
}
