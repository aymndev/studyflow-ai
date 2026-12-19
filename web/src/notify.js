// System notifications. Safari on iPhone has no Notification unless the app is installed, and Chrome on Android
// only allows them through the service worker, so neither case may throw.
export const notifyPermission = () => (typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported');

export async function notify(title, body) {
  if (notifyPermission() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: '/icon-192.png' });
    else new window.Notification(title, { body, icon: '/icon-192.png' });
  } catch { /* notifications are optional */ }
}
