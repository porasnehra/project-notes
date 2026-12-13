import type { ExtensionMessage } from '../types/notes';

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse) => {
    if (message?.type === 'OPEN_SIDE_PANEL') {
      const tabId = sender.tab?.id;
      if (typeof tabId === 'number' && chrome.sidePanel?.open) {
        chrome.sidePanel
          .open({ tabId })
          .then(() => sendResponse({ ok: true }))
          .catch((error: unknown) =>
            sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) })
          );
        return true;
      }
      sendResponse({ ok: false, error: 'Missing tab context' });
      return false;
    }
    return false;
  }
);
