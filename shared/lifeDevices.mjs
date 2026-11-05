/** Device identification only: a decoded QR never grants permission to operate it. */
export function parseLifeCode(value) {
  if (typeof value !== 'string' || value.length > 2048) {
    throw new Error('请扫描海乐生活或校钉设备上的二维码');
  }
  const raw = value.trim();
  const water = /^KLCXKJ-Water,B,([0-9a-f]{12})$/i.exec(raw);
  if (water) {
    const id = water[1].toUpperCase();
    if (/^(0{12}|F{12})$/.test(id)) throw new Error('二维码中的设备地址无效');
    return {
      provider: 'xiaoding', id, key: `xiaoding:${id}`,
      label: `用水设备 ${id.slice(-4)}`,
      raw: `KLCXKJ-Water,B,${id}`,
      mac: id.match(/.{2}/g).join(':'),
    };
  }
  let url;
  try { url = new URL(raw); } catch { throw new Error('暂不支持这个二维码，请扫描机器上的设备码'); }
  const match = /^\/barCode\/([A-Za-z0-9][A-Za-z0-9_-]{3,63})$/.exec(url.pathname);
  if (url.protocol !== 'https:' || url.hostname !== 'bcw.haier.net' ||
      url.username || url.password || url.port || url.search || url.hash || !match ||
      !/^https:\/\/bcw\.haier\.net(?::443)?\/barCode\/[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/i.test(raw)) {
    throw new Error('暂不支持这个二维码，请扫描机器上的设备码');
  }
  const id = match[1];
  const officialUrl = `https://bcw.haier.net/barCode/${id}`;
  return { provider: 'haile', id, key: `haile:${id}`, label: `洗衣机 ${id}`, raw: officialUrl, officialUrl };
}

export function lifeDeviceIntent(device) {
  const parsed = parseLifeCode(device?.raw);
  const route = parsed.provider === 'haile' ? 'haile' : 'device';
  return `cwnu://life/${route}?code=${encodeURIComponent(parsed.raw)}`;
}
