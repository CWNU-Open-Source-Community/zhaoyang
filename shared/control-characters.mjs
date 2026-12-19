// C0 covers U+0000–U+001F. Space and DEL have separate rules at each boundary.
export function hasC0(value) {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) < 0x20) return true;
  }
  return false;
}

export function replaceC0(value, replacement) {
  let result = '', start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) >= 0x20) continue;
    result += value.slice(start, i) + replacement;
    start = i + 1;
  }
  return result + value.slice(start);
}

export function isNonEmptyText(value, max = 300) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !hasC0(value);
}

export function cleanServiceText(value, max = 160) {
  return typeof value === 'string' ? replaceC0(value, '').replace(/[\x7f<>]/g, '').slice(0, max) : '';
}

export function isOpaqueToken(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 8192 && !hasC0(value) && !/[\s\x7f]/.test(value);
}
