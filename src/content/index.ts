import {
  captureLiveVideoFrame,
  sampleFramesForSegments,
  seekPlayerTo,
} from './frameSampler';
import { extractYoutubeLecture } from './youtubeTranscript';
import type { ExtensionMessage } from '../types/notes';

const TRIGGER_BUTTON_ID = 'lecturesnap-yt-trigger';

function createTriggerButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.id = TRIGGER_BUTTON_ID;
  button.type = 'button';
  button.className = 'ytp-button';
  button.title = 'Open LectureSnap AI Study Notes';
  button.setAttribute('aria-label', 'Open LectureSnap AI Study Notes');
  button.style.display = 'inline-flex';
  button.style.alignItems = 'center';
  button.style.justifyContent = 'center';
  button.style.width = '40px';
  button.style.height = '100%';
  button.style.verticalAlign = 'top';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', '3');
  rect.setAttribute('y', '4');
  rect.setAttribute('width', '18');
  rect.setAttribute('height', '13');
  rect.setAttribute('rx', '2');

  const path1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path1.setAttribute('d', 'M7 9h6M7 13h4M12 17v3M8 20h8');

  const star = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  star.setAttribute('d', 'M16.5 9.5l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2z');

  svg.append(rect, path1, star);
  button.appendChild(svg);

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' } satisfies ExtensionMessage);
  });

  return button;
}

function ensureTriggerInjected(): void {
  if (!window.location.pathname.startsWith('/watch')) {
    return;
  }
  const controls = document.querySelector('.ytp-right-controls');
  if (!controls) {
    return;
  }
  if (document.getElementById(TRIGGER_BUTTON_ID)) {
    return;
  }
  controls.insertBefore(createTriggerButton(), controls.firstChild);
}

const observer = new MutationObserver(() => {
  ensureTriggerInjected();
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
});

window.addEventListener('yt-navigate-finish', () => {
  setTimeout(ensureTriggerInjected, 300);
});

ensureTriggerInjected();

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message?.type === 'EXTRACT_TRANSCRIPT') {
    extractYoutubeLecture()
      .then((payload) => sendResponse({ ok: true, payload }))
      .catch((error: unknown) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) })
      );
    return true;
  }

  if (message?.type === 'SAMPLE_SEGMENT_FRAMES') {
    sampleFramesForSegments(message.segments)
      .then((frames) => sendResponse({ ok: true, frames }))
      .catch((error: unknown) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) })
      );
    return true;
  }

  if (message?.type === 'SEEK_VIDEO') {
    try {
      seekPlayerTo(message.seconds);
      sendResponse({ ok: true });
    } catch (error: unknown) {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
    return false;
  }

  if (message?.type === 'CAPTURE_CURRENT_FRAME') {
    try {
      const frame = captureLiveVideoFrame();
      sendResponse({ ok: true, frame });
    } catch (error: unknown) {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
    return false;
  }

  return false;
});
