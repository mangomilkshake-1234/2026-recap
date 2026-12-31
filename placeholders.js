// Illustrated stand-ins, so the repo holds nobody's photos. Each has a matching cutout.
(() => {
  function make(w, h, back, subject) {
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const photo = mk(), cutout = mk(), p = photo.getContext('2d');
    back(p, w, h); subject(p, w, h); subject(cutout.getContext('2d'), w, h);
    return { photo, cutout };
  }
  const grad = (c, h, ...s) => { const g = c.createLinearGradient(0, 0, 0, h); s.forEach((v, i) => g.addColorStop(i / (s.length - 1), v)); return g; };
  const fill = (c, col, f) => { c.fillStyle = col; c.beginPath(); f(c); c.fill(); };
  const line = (c, col, w, ...p) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
  const sea = (sky, water, sand) => (c, w, h) => {
    c.fillStyle = grad(c, h * .55, ...sky); c.fillRect(0, 0, w, h);
    c.fillStyle = grad(c, h, ...water); c.fillRect(0, h * .5, w, h);
    if (sand) fill(c, sand, c => { c.moveTo(0, h * .8); c.quadraticCurveTo(w * .5, h * .7, w, h * .84); c.lineTo(w, h); c.lineTo(0, h); });
  };

  // Plain: a standing pose
  const standing = make(900, 1200, sea(['#2f86d6', '#bfe4f5'], ['#1fa7a8', '#1fa7a8', '#0f6d7c'], '#ecd2a0'), (c, w) => {
    const x = w / 2, skin = '#b97a50';
    line(c, skin, 62, [x - 42, 780], [x - 52, 1190]); line(c, skin, 62, [x + 42, 780], [x + 60, 1190]);
    line(c, skin, 46, [x - 95, 480], [x - 190, 330], [x - 130, 180]); line(c, skin, 46, [x + 95, 480], [x + 180, 640], [x + 90, 730]);
    fill(c, '#e4573d', c => { c.moveTo(x - 115, 450); c.lineTo(x + 115, 450); c.lineTo(x + 105, 850); c.lineTo(x - 105, 850); });
    line(c, skin, 54, [x, 440], [x, 380]);
    fill(c, '#2b1b16', c => c.ellipse(x, 300, 98, 112, 0, 0, 7)); fill(c, skin, c => c.ellipse(x, 318, 74, 88, 0, 0, 7));
    fill(c, '#f5d873', c => c.ellipse(x, 235, 170, 34, -.08, 0, 7)); fill(c, '#f5d873', c => c.ellipse(x, 212, 86, 62, -.08, 0, 7));
  });

  // Easy: a hand reaching toward the camera with a drink
  const reaching = make(1200, 1000, sea(['#f08a5d', '#f9d29d'], ['#b45a6b', '#b45a6b', '#5c3357']), (c) => {
    fill(c, '#3b2436', c => c.ellipse(860, 1010, 260, 330, 0, 0, 7)); fill(c, '#c98a62', c => c.ellipse(850, 560, 112, 135, 0, 0, 7));
    fill(c, '#241620', c => { c.ellipse(860, 490, 135, 100, .1, Math.PI, 7.1); });
    line(c, '#c98a62', 110, [760, 960], [470, 720]);
    fill(c, '#fff3dc', c => { c.moveTo(200, 230); c.lineTo(510, 230); c.lineTo(465, 790); c.lineTo(245, 790); });
    fill(c, '#f2a33a', c => { c.moveTo(212, 340); c.lineTo(500, 340); c.lineTo(466, 780); c.lineTo(246, 780); });
    line(c, '#e4573d', 22, [390, 420], [455, 90], [540, 60]);
    [560, 630, 700].forEach((y, i) => line(c, '#c98a62', 74, [500 - i * 8, y], [260 + i * 8, y - 14])); line(c, '#c98a62', 78, [490, 680], [455, 470]);
  });

  // Tricky: loose, wind-blown hair
  const hair = make(1200, 1000, (c, w, h) => { c.fillStyle = grad(c, h, '#3558b8', '#8fb4ea', '#f3c9b0'); c.fillRect(0, 0, w, h); }, (c) => {
    fill(c, '#d85a8a', c => c.ellipse(600, 1040, 300, 280, 0, 0, 7)); line(c, '#c08058', 100, [600, 780], [600, 640]);
    for (let i = 0; i < 90; i++) {
      const a = i / 90, r = Math.sin(i * 12.9) * .5 + .5;
      c.strokeStyle = i % 3 ? '#2a1a18' : '#4a2c24'; c.lineWidth = 4 + r * 12; c.beginPath(); c.moveTo(500 + a * 200, 330);
      c.bezierCurveTo(300 + a * 200, 160 + r * 120, 330 - r * 160, 330 + a * 260, 130 + r * 220, 250 + a * 560); c.stroke();
    }
    fill(c, '#2a1a18', c => c.ellipse(600, 440, 172, 190, 0, 0, 7)); fill(c, '#c08058', c => c.ellipse(630, 480, 128, 165, 0, 0, 7));
    line(c, '#2a1a18', 9, [570, 460], [605, 466]); line(c, '#2a1a18', 9, [670, 466], [705, 460]); line(c, '#8f3f3a', 12, [608, 575], [640, 584], [675, 572]);
  });

  // Narrow video-shaped card: a freediver
  const diver = make(720, 1280, (c, w, h) => {
    c.fillStyle = grad(c, h, '#5fd6d8', '#177a9c', '#07304f'); c.fillRect(0, 0, w, h);
    c.globalAlpha = .12; for (let i = 0; i < 6; i++) fill(c, '#fff', c => { c.moveTo(120 + i * 90, 0); c.lineTo(180 + i * 90, 0); c.lineTo(100 + i * 160, h); c.lineTo(-60 + i * 160, h); }); c.globalAlpha = 1;
  }, (c) => {
    line(c, '#10202e', 92, [360, 480], [380, 790]); line(c, '#10202e', 50, [350, 790], [330, 1010]); line(c, '#10202e', 50, [405, 790], [430, 990]);
    fill(c, '#f2c230', c => { c.moveTo(310, 1000); c.lineTo(355, 1000); c.lineTo(350, 1265); c.lineTo(235, 1250); }); fill(c, '#f2c230', c => { c.moveTo(408, 980); c.lineTo(455, 980); c.lineTo(540, 1230); c.lineTo(425, 1255); });
    line(c, '#10202e', 40, [335, 490], [300, 300], [350, 130]); line(c, '#10202e', 40, [390, 490], [415, 300], [365, 130]);
    fill(c, '#10202e', c => c.ellipse(358, 370, 66, 80, 0, 0, 7)); fill(c, '#c08058', c => c.ellipse(358, 385, 44, 50, 0, 0, 7)); line(c, '#f2c230', 26, [328, 368], [388, 368]);
  });

  window.PLACEHOLDERS = [
    { ...standing, month: 'March', place: 'First beach day' },
    { ...reaching, month: 'May', place: 'Sunset drinks', anchor: [.6, 1], spill: 1.3 },
    { ...diver, month: 'August', place: 'Learned to dive', spill: 1.2 },
    { ...hair, month: 'October', place: 'Windy one' },
  ];
})();
