import type { Container } from './design';

export const MAX_EMBED_BYTES = 3000;

// Count and publish exactly the same bytes, including escapes inside the script.
export function serializeComponentEmbed(component: Container): string {
  return JSON.stringify({ component })
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

export function embedByteLength(component: Container): number {
  return new TextEncoder().encode(serializeComponentEmbed(component)).byteLength;
}

export function renderComponentEmbed(component: Container): string {
  return `<script id="discord:component-embed" type="application/json">${serializeComponentEmbed(component)}</script>`;
}
