import React, { useMemo } from 'react';
import { createQrMatrix } from '../../../js/vendor/qr-encode.js';
import { APP_URL, TOKENS } from '../lib/tokens';

export const QrCode: React.FC<{
  url?: string;
  size?: number;
}> = ({ url = APP_URL, size = 340 }) => {
  const { total, rects } = useMemo(() => {
    const matrix: boolean[][] = createQrMatrix(url);
    const count = matrix.length;
    const margin = 3;
    const list: Array<{ x: number; y: number }> = [];
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (matrix[r][c]) {
          list.push({ x: c + margin, y: r + margin });
        }
      }
    }
    return { total: count + margin * 2, rects: list };
  }, [url]);

  return (
    <div
      style={{
        padding: 20,
        borderRadius: 28,
        backgroundColor: '#FFFFFF',
        border: `4px solid ${TOKENS.inkPrimary}`,
        boxShadow: '0 14px 36px rgba(20, 26, 22, 0.14)',
        display: 'inline-flex',
      }}
    >
      <svg
        viewBox={`0 0 ${total} ${total}`}
        width={size}
        height={size}
        shapeRendering="crispEdges"
        role="img"
        aria-label={`QR code for ${url}`}
      >
        <rect width={total} height={total} fill="#FFFFFF" />
        {rects.map((cell, i) => (
          <rect key={i} x={cell.x} y={cell.y} width={1} height={1} fill={TOKENS.inkPrimary} />
        ))}
      </svg>
    </div>
  );
};
