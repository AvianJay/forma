// Progressive enhancement only; the embed payload and page content are server-rendered.
document.addEventListener(
  'error',
  function (event) {
    const media = event.target;
    if (
      !(media instanceof HTMLImageElement || media instanceof HTMLVideoElement) ||
      !media.closest('.discord-card')
    )
      return;
    // Emoji sit inside buttons and menu items, where their name is enough.
    if (media.classList.contains('emoji')) {
      media.replaceWith(media.alt);
      return;
    }
    const english = document.documentElement.lang.toLowerCase().startsWith('en');
    const message = english ? 'Media could not be loaded ' : '媒體無法載入 ';
    const action = english ? 'Open original URL ↗' : '開啟原始網址 ↗';
    const link = document.createElement('a');
    link.href = media.src;
    link.target = '_blank';
    link.rel = 'noreferrer';
    // Thumbnails can be as small as 40px, so the whole placeholder becomes the link.
    if (media.closest('.discord-thumbnail')) {
      link.className = 'media-placeholder';
      link.textContent = '↗';
      link.title = message.trim();
      link.setAttribute('aria-label', message + action);
      media.replaceWith(link);
      return;
    }
    const fallback = document.createElement('div');
    fallback.className = 'media-placeholder';
    fallback.textContent = message;
    link.textContent = action;
    fallback.append(link);
    media.replaceWith(fallback);
  },
  true,
);
