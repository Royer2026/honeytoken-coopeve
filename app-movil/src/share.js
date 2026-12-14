import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { toast, notify } from './notify';

const WEB = Platform.OS === 'web' && typeof document !== 'undefined';

// ---------------------------------------------------------------------------
// Comprobante como imagen (PNG), al estilo de las apps de pago:
//   shareReceipt({ title: '¡Enviado!', amount: 'B/.20.00', subtitle: 'a +507 6382-4449',
//                  rows: [['Celular', '...'], ...], color: '#0369a1', fileName: 'comprobante' })
// En la web dibuja la imagen y abre el menú de compartir del teléfono (WhatsApp,
// etc.); si el navegador no lo permite, la descarga. En la app nativa comparte
// el comprobante como texto.
// ---------------------------------------------------------------------------
export async function shareReceipt(r) {
  const text = receiptText(r);
  if (!WEB) {
    try { await Share.share({ message: text, title: r.title }); } catch (e) { /* cancelado */ }
    return;
  }
  let blob;
  try {
    blob = await drawReceipt(r);
  } catch (e) {
    return shareText(text, r.title);
  }
  const name = `${r.fileName || 'comprobante-coopeve'}.png`;
  const file = typeof File !== 'undefined' ? new File([blob], name, { type: 'image/png' }) : null;
  try {
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: r.title, text: `Comprobante Coopeve · ${r.amount}` });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // la persona cerró el menú
  }
  // Sin menú de compartir (computadora): se descarga la imagen.
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Comprobante descargado como imagen.', 'download');
}

function receiptText(r) {
  const lines = [`Coopeve · ${r.title}`, r.amount, r.subtitle || ''].filter(Boolean);
  (r.rows || []).forEach(([k, v]) => lines.push(`${k}: ${v}`));
  return lines.join('\n');
}

function roundRect(ctx, x, y, w, h, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(ctx, text, maxW) {
  let t = String(text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

function drawReceipt(r) {
  const color = r.color || '#0e7a3a';
  const rows = r.rows || [];
  const W = 1080;
  const H = 1000 + rows.length * 92;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const font = (w, s) => `${w} ${s}px Inter, "Segoe UI", Roboto, Arial, sans-serif`;

  // Fondo con el color de la operación
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.beginPath(); ctx.arc(W - 80, 120, 260, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(60, H - 60, 200, 0, Math.PI * 2); ctx.fill();

  // Marca
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 54);
  ctx.fillText('Coopeve', W / 2, 110);
  ctx.font = font(500, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('Banca en Línea', W / 2, 152);

  // Círculo con check
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(W / 2, 290, 82, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(W / 2 - 36, 292); ctx.lineTo(W / 2 - 8, 320); ctx.lineTo(W / 2 + 40, 262); ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 58);
  ctx.fillText(r.title, W / 2, 450);
  ctx.font = font(800, 104);
  ctx.fillText(r.amount, W / 2, 570);
  if (r.subtitle) {
    ctx.font = font(500, 36);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(fitText(ctx, r.subtitle, W - 160), W / 2, 630);
  }

  // Tarjeta blanca con el detalle
  const top = 690;
  const cardH = rows.length * 92 + 40;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 70, top, W - 140, cardH, 36);
  ctx.fill();
  rows.forEach(([k, v], i) => {
    const y = top + 20 + i * 92 + 58;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = font(500, 32);
    ctx.fillText(k, 120, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = font(700, 34);
    ctx.fillText(fitText(ctx, v, W - 140 - 380), W - 120, y);
    if (i < rows.length - 1) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(120, y + 30, W - 240, 2);
    }
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = font(500, 28);
  ctx.fillText('Cooperativa Coopeve, R.L. · Comprobante electrónico', W / 2, top + cardH + 90);

  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('sin imagen'))), 'image/png');
  });
}

// ---------------------------------------------------------------------------
// Compartir un enlace: menú de compartir del teléfono; si no hay, se copia.
// ---------------------------------------------------------------------------
export async function shareLink({ title, text, url }) {
  if (!WEB) {
    try { await Share.share({ message: `${text}\n${url}`, url, title }); } catch (e) { /* cancelado */ }
    return;
  }
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  if (await copyText(url)) toast('Enlace copiado. Péguelo en WhatsApp o donde quiera.', 'copy');
  else notify('Enlace de cobro', url);
}

async function shareText(text, title) {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  if (await copyText(text)) toast('Comprobante copiado.', 'copy');
}

export async function copyText(text) {
  if (!WEB) {
    try { await Clipboard.setStringAsync(String(text)); return true; } catch (e) { return false; }
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* sin permiso */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}
