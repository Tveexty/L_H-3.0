// Shared title card for the winter project and the broadcast standby scene.
export function drawWinterScene(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
  ctx.save();
  ctx.scale(w / 1280, h / 720);
  const sky = ctx.createLinearGradient(0, 0, 1150, 710);
  sky.addColorStop(0, '#100f31');
  sky.addColorStop(0.55, '#1b235e');
  sky.addColorStop(1, '#084358');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 3; i++) {
    const x = 360 + i * 350 + 35 * Math.sin(time * 0.55 + i);
    const glow = ctx.createRadialGradient(x, 470, 10, x, 470, 470);
    glow.addColorStop(0, ['#884df6ba', '#445df8aa', '#06ebd0ad'][i]);
    glow.addColorStop(1, '#00cfff00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1280, 720);
  }
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.moveTo(0, 720);
    for (let i = 0; i <= 80; i++) {
      const y =
        400 +
        k * 85 +
        Math.sin(i / 5 + k * 6) * 42 +
        Math.sin(i * 0.93 + k) * 13 +
        Math.sin(i * 4.13) * 11 +
        Math.sin((i / 80) * Math.PI) * 75;
      ctx.lineTo(i * 16, y);
    }
    ctx.lineTo(1280, 720);
    ctx.fillStyle = ['#8cbefa63', '#393b88', '#101437'][k];
    ctx.fill();
  }
  for (let i = 0; i < 130; i++) {
    const x = (i * 277 + 12 * Math.cos(i + time * 0.37) + 1280) % 1280;
    const y = (i * 71.3 + time * (7 + (i % 22))) % 720;
    ctx.fillStyle = 'rgba(242,248,255,' + (0.25 + (0.55 * (i % 9)) / 9) + ')';
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + (i % 4) * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b4f5ff';
  ctx.font = '600 23px system-ui';
  ctx.fillText('L U M A     /     З И М Н И Й   Э Ф И Р', 640, 211);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 96px system-ui';
  ctx.fillText('С Новым годом!', 640, 343, 1140);
  ctx.fillStyle = '#b8dcff';
  ctx.font = '500 28px system-ui';
  ctx.fillText('✦      2 0 2 7      ✦', 640, 420);
  ctx.restore();
}
