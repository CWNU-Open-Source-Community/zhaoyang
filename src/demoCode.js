import qrcode from 'qrcode-generator';

export const DEMO_CODE_PREFIX = 'CWNU-CAMPUS-DEMO|DISPLAY-ONLY';

export function createDemoCode(revision = 1) {
  const payload = `${DEMO_CODE_PREFIX}|REV=${revision}`;
  const code = qrcode(0, 'M');
  code.addData(payload, 'Byte');
  code.make();

  const count = code.getModuleCount();
  const margin = 4;
  const matrix = Array.from({ length: count }, (_, row) =>
    Array.from({ length: count }, (_, column) => code.isDark(row, column)),
  );
  const paths = [];
  matrix.forEach((row, y) => {
    for (let x = 0; x < count;) {
      if (!row[x]) { x += 1; continue; }
      const start = x;
      while (x < count && row[x]) x += 1;
      const length = x - start;
      paths.push(`M${start + margin} ${y + margin}h${length}v1h-${length}z`);
    }
  });
  return { payload, dimension: count + margin * 2, path: paths.join('') };
}
