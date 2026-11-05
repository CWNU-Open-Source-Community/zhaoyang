import qrcode from 'qrcode-generator';
import { CampusQrError, decryptCampusQrHashKey, encodeCampusQr } from './campus-qr.mjs';

export function codeMatrix(encoded) {
  const code = qrcode(0, 'M');
  code.addData(encoded.format === 'bytes' ? encoded.payload.toString('latin1') : encoded.payload, 'Byte');
  code.make();
  const size = code.getModuleCount(), margin = 4, paths = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size;) {
      if (!code.isDark(y, x)) { x++; continue; }
      const start = x;
      while (x < size && code.isDark(y, x)) x++;
      paths.push(`M${start + margin} ${y + margin}h${x - start}v1h-${x - start}z`);
    }
  }
  return { dimension: size + margin * 2, path: paths.join('') };
}

/** Generates one short-lived display from the authenticated user's own school data. */
export async function loadCampusCode(session, { read, config, now = Date.now }) {
  let front;
  try { front = typeof config?.getFrontConfig === 'string' ? JSON.parse(config.getFrontConfig) : config?.getFrontConfig; }
  catch { throw new CampusQrError('学校二维码配置暂不支持，请使用官方朝阳码'); }
  const payments = await read('/berserker-app/ykt/tsm/codebarPayinfo', session);
  if (!Array.isArray(payments) || payments.length !== 1) throw new CampusQrError('需要先适配付款账户选择，请使用官方朝阳码');
  const payment = payments[0];
  if (Number(payment.status) !== 1 || Number(payment.voucherStatus) !== 1) throw new CampusQrError('当前卡类型暂不支持应用内出示，请使用官方朝阳码');
  if (!front?.privateKey) throw new CampusQrError('学校尚未下发当前编码所需配置，请使用官方朝阳码');
  for (const key of ['account', 'payacc', 'paytype', 'voucher']) {
    if (!['string', 'number'].includes(typeof payment[key]) || String(payment[key]).length > 256) throw new CampusQrError('学校付款账户字段暂不支持');
  }
  const offline = await read('/berserker-app/ykt/tsm/offlienPar', session, { payacc: payment.payacc, paytype: payment.paytype, voucher: payment.voucher });
  if (String(offline?.retcode) !== '0' || Number(offline.lostflag) === 1 || Number(offline.freezeflag) === 1) throw new CampusQrError('当前账户不能生成出示码，请查看官方朝阳码');
  const hashKeyText = decryptCampusQrHashKey({ encryptedUserHashKey: offline.userhashkey, privateKey: front.privateKey });
  // Start the expiry clock before the network call so transfer time cannot extend validity.
  const requestedAt = now();
  const batch = await read('/berserker-app/ykt/tsm/batchGetBarCodeGet', session, { account: payment.account, payacc: payment.payacc, paytype: payment.paytype });
  if (String(batch?.retcode) !== '0' || !Array.isArray(batch.barcode) || !batch.barcode.length) throw new CampusQrError('学校未返回可用二维码，请重试');
  const seconds = Number(batch.expires);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new CampusQrError('学校二维码有效期暂不支持');
  const expiresAt = requestedAt + Math.min(seconds, 60) * 1000;
  const generatedAt = now();
  if (expiresAt - generatedAt < 1000) throw new CampusQrError('二维码已临近过期，请刷新');
  const encoded = encodeCampusQr({ barcode: batch.barcode[0], payment, offline, hashKeyText,
    unixSeconds: Math.floor(generatedAt / 1000), offlineCodeVersion: front.offlineCodeVersion });
  const matrix = codeMatrix(encoded);
  const validForMs = expiresAt - now();
  if (validForMs < 1000) throw new CampusQrError('二维码已临近过期，请刷新');
  return { state: 'ready', ...matrix, validForMs, generatedAt: new Date(generatedAt).toISOString(), expiresAt: new Date(expiresAt).toISOString() };
}
