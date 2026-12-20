/* The studio is drawn on a 320 × 180 pixel grid. Only the name tags use display pixels. */
(() => {
  'use strict';
  window.mountOffice = function mountOffice(canvas, onSelect) {
    const W = 320,
      H = 180,
      scale = 6;
    const layer = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
    const room = layer(),
      frame = layer();
    const screen = canvas.getContext('2d');
    canvas.width = W * scale;
    canvas.height = H * scale;
    Object.assign(canvas.style, {
      display: 'block',
      width: '100%',
      height: 'auto',
      aspectRatio: '16 / 9',
      touchAction: 'manipulation',
    });
    screen.imageSmoothingEnabled = false;
    let ctx = room.getContext('2d');
    let seed = 32;
    const rand = (n) => (seed = (seed * 16807) % 2147483647) % n;
    const ink = '#544051',
      wood = '#905849',
      dark = '#473648',
      chalk = '#fff5d9',
      slate = '#344052';
    const R = (x, y, w, h, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };
    const P = (x, y, c) => R(x, y, 1, 1, c);
    function box(x, y, w, h, c, r = 1) {
      R(x, y + r, w, h - 2 * r, c);
      for (let i = 0; i < r; i++) {
        R(x + r - i, y + i, w - 2 * r + 2 * i, 1, c);
        R(x + r - i, y + h - 1 - i, w - 2 * r + 2 * i, 1, c);
      }
    }
    function line(x, y, X, Y, c, w = 1) {
      const n = Math.max(Math.abs(X - x), Math.abs(Y - y)) || 1;
      for (let i = 0; i <= n; i++)
        R(x + Math.round((i * (X - x)) / n), y + Math.round((i * (Y - y)) / n), w, w, c);
    }
    function patch(x, y, rows, palette) {
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (palette[row[i]]) P(x + i, y + j, palette[row[i]]);
      });
    }
    function disk(x, y, r, c) {
      for (let i = -r; i <= r; i++) {
        const w = Math.round(Math.sqrt((r + 0.3) ** 2 - i * i));
        R(x - w, y + i, w * 2 + 1, 1, c);
      }
    }
    function books(x, y, n) {
      const colors = ['#d36e59', '#498c90', '#7b7c9d', '#f2b456', '#c75e55', '#f0d5a2', '#649fa6'];
      for (let i = 0; i < n; i++) {
        const h = 6 + rand(6),
          w = 2 + rand(3),
          c = colors[rand(colors.length)];
        R(x, y - h, w, h, '#714954');
        R(x, y - h, w - 1, h, c);
        R(x, y - h + 2, w - 1, 1, '#faedcba0');
        if (i % 2) R(x, y - 2, w - 1, 1, '#5c41586b');
        x += w;
      }
    }
    function stack(x, y, n) {
      for (let i = 0; i < n; i++) {
        const c = ['#447f89', '#d5624f', '#736387', '#e1a645'][i % 4];
        R(x + (i % 2), y - 3 * i - 3, 12, 3, c);
        R(x + 1 + (i % 2), y - 3 * i - 2, 11, 1, chalk);
      }
    }
    function plant(x, y, s = 1, ceramic = '#d47450', flowers = false) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      const leaf = ['#245654', '#38755b', '#5b9d65', '#91bf6a', '#d2de7d'];
      for (const [dx, dy] of [
        [0, -17],
        [4, -14],
        [-5, -14],
        [6, -10],
        [-6, -10],
        [1, -12],
        [-2, -9],
        [3, -8],
      ]) {
        const a = dx < 0 ? -1 : 1;
        line(0, -4, dx, dy, leaf[0]);
        box(dx - 2, dy - 2, 5, 6, leaf[0], 2);
        line(dx - 2 * a, dy + 2, dx + a, dy - 2, leaf[2], 2);
        R(dx - 1, dy - 1, 2, 2, leaf[3]);
        P(dx + a, dy - 2, leaf[4]);
        if (flowers && dy < -10) {
          box(dx - 1, dy - 4, 4, 4, '#fff8d5');
          R(dx, dy - 3, 2, 2, '#ffad47');
        }
      }
      R(-4, -5, 8, 5, '#884755');
      R(-3, -4, 6, 4, ceramic);
      R(-5, -7, 10, 3, '#884755');
      R(-5, -7, 10, 2, ceramic);
      R(-4, -7, 6, 1, '#fff4cba0');
      R(-3, -4, 2, 3, '#fff4cb7b');
      ctx.restore();
    }
    function vine(x, y, len) {
      for (let i = 0; i < len; i++) {
        const a = i % 5 < 3 ? 1 : 0;
        P(x + a, y + i, '#436455');
        if (i % 3 === 0) {
          const d = i % 2 ? -2 : 1;
          box(x + d, y + i, 4, 4, '#3a7859');
          R(x + d + 1, y + i, 2, 2, rand(2) ? '#8abd69' : '#6eaa5d');
        }
      }
    }
    function cup(x, y, c) {
      R(x + 5, y - 5, 4, 4, ink);
      R(x + 5, y - 4, 3, 2, chalk);
      box(x - 1, y - 6, 7, 7, ink);
      R(x, y - 5, 5, 5, c);
      R(x, y - 5, 5, 1, '#925543');
      R(x, y - 4, 1, 3, chalk);
    }
    function studio() {
      // Planked floor and inlaid rugs.
      R(0, 0, W, 72, '#ffdfae');
      R(0, 71, W, 109, wood);
      for (let y = 72; y < 180; y += 9) {
        for (let x = -rand(48); x < W; ) {
          const w = 41 + rand(22);
          R(x, y, w, 9, '#bd7952');
          R(x, y, w - 1, 8, ['#e7a670', '#f3b87c', '#edab70', '#eda969'][rand(4)]);
          R(x, y, w - 1, 1, '#ffce8d');
          for (let i = 0; i < 7; i++)
            R(x + rand(w - 11), y + 1 + rand(7), 2 + rand(9), 1, i % 2 ? '#ffd9935c' : '#c7774c40');
          P(x + 1, y + 5, '#c57b51');
          x += w;
        }
      }
      R(0, 64, W, 8, '#9c5644');
      R(0, 65, W, 2, '#e28f57');
      R(0, 71, W, 8, '#8c45583d');
      R(0, 0, W, 7, '#9a5443');
      R(0, 1, W, 3, '#d7804b');
      R(0, 7, W, 3, '#e8ac73');
      for (let x of [0, 49, 264, 317]) {
        R(x, 6, 4, 65, '#cb774b');
        R(x, 7, 2, 61, '#efa260');
      }
      const rug = (x, y, w, h, c, d) => {
        box(x, y + 1, w, h, '#ad6451', 3);
        for (let i = 2; i < h - 2; i += 2) {
          R(x - 2, y + i, 3, 1, chalk);
          R(x + w - 1, y + i, 3, 1, chalk);
        }
        box(x, y, w, h, c, 3);
        box(x + 2, y + 2, w - 4, h - 4, d, 2);
        box(x + 3, y + 3, w - 6, h - 6, c, 2);
        for (let i = 6; i < w - 6; i += 6)
          for (const j of [y + 5, y + h - 6]) {
            R(x + i - 1, j, 3, 1, d);
            R(x + i, j - 1, 1, 3, d);
          }
        for (let i = 8; i < h - 8; i += 4) {
          P(x + 5, y + i, d);
          P(x + w - 6, y + i, d);
        }
      };
      rug(110, 86, 100, 49, '#6493a4', '#b9dfd3');
      rug(12, 101, 94, 48, '#72a497', '#bee1b7');
      rug(214, 101, 94, 48, '#d47c59', '#ffcd88');
      // Panoramic window, distant towers, trees, and a sash with handles.
      R(55, 4, 207, 53, wood);
      R(56, 4, 205, 51, '#fff6dd');
      const sky = ctx.createLinearGradient(0, 5, 0, 55);
      sky.addColorStop(0, '#77b9ea');
      sky.addColorStop(0.7, '#b0e9f8');
      sky.addColorStop(1, '#ffebc0');
      R(58, 5, 201, 48, sky);
      for (const [x, y, r] of [
        [69, 23, 5],
        [88, 20, 7],
        [127, 28, 4],
        [213, 17, 6],
        [228, 20, 5],
        [248, 27, 4],
        [172, 14, 3],
      ]) {
        R(x - r * 2, y - 1, 4 * r, 3, '#e5f9fa');
        disk(x, y - 3, r, '#fffcdf');
        disk(x + r, y - 1, r - 2, '#fffcdf');
        disk(x - r, y - 1, r - 1, '#fffcdf');
        R(x - 2 * r - 2, y + 2, r * 4 + 4, 1, '#e9fdfc');
        R(x + r, y - 4, r * 2, 1, '#fffdeb');
      }
      for (let j = 0; j < 2; j++)
        for (let x = 58; x < 256; ) {
          const w = 8 + rand(10),
            y = 23 + j * 9 + rand(13);
          R(x, y, w, 53 - y, j ? '#78a6c6' : '#adcada');
          R(x + 2, y - 2, 4, 2, j ? '#7fa4b6' : '#aac8d5');
          R(x, y, w - 4, 53 - y, j ? '#9ec2d3' : '#c6dce1');
          for (let v = y + 2; v < 52; v += 4)
            for (let i = 1; i < w - 5; i += 3) R(x + i, v, 2, 2, rand(4) ? '#749cb458' : '#ffefbbcf');
          x += w + 1;
        }
      R(58, 42, 201, 11, '#d4f8ed42');
      for (let x = 60; x < 257; x += 4) {
        const y = 46 + rand(6);
        disk(x, y + 2, 4, '#4d9793');
        disk(x, y, 3, '#7fc294');
        R(x - 1, y - 2, 3, 1, '#c4df8c');
      }
      R(58, 5, 201, 3, '#5992b073');
      for (let x of [59, 109, 159, 209]) {
        for (let i = 0; i < 24; i++) {
          R(x + 34 - i, 8 + i, 5, 1, '#ffffff38');
          R(x + 42 - i, 8 + i, 2, 1, '#ffffff41');
        }
        R(x - 1, 5, 4, 49, '#9b7664');
        R(x, 5, 2, 48, '#ffefd2');
        R(x + 2, 5, 1, 48, '#ffe1ad');
        R(x + 2, 34, 2, 5, '#926753');
        R(x, 13, 50, 2, '#fff2d2');
        R(x, 15, 50, 1, '#728a9e90');
      }
      R(258, 5, 3, 49, '#fff2d2');
      R(259, 5, 1, 49, wood);
      R(54, 53, 209, 5, wood);
      R(54, 53, 209, 2, chalk);
      R(55, 55, 207, 1, '#ec9f5e');
      // Long sideboard below the window.
      R(55, 58, 208, 21, '#975948');
      R(55, 77, 208, 4, '#93514d40');
      for (let x = 56; x < 260; x += 26) {
        R(x, 59, 25, 17, '#dda060');
        R(x, 59, 25, 1, '#ac6648');
        R(x + 1, 60, 22, 14, '#f2bc76');
        R(x + 9, 62, 7, 2, wood);
        R(x + 9, 62, 6, 1, '#b27554');
      }
      plant(69, 53, 1, '#ffd169');
      stack(92, 53, 2);
      books(79, 53, 4);
      plant(123, 53, 1, '#ffab76', true);
      stack(182, 53, 2);
      books(221, 53, 5);
      plant(248, 53);
      // Clock and bookshelf.
      disk(26, 18, 10, '#cc8251');
      disk(26, 17, 9, wood);
      disk(26, 17, 7, chalk);
      for (const [a, b] of [
        [0, 6],
        [0, -6],
        [6, 0],
        [-6, 0],
      ])
        P(26 + a, 17 + b, wood);
      line(26, 17, 22, 15, ink);
      line(26, 17, 28, 12, '#be5d4b');
      R(3, 32, 44, 47, wood);
      R(5, 34, 40, 43, '#74484b');
      for (let y of [32, 47, 62, 77]) {
        R(2, y, 46, 3, '#945047');
        R(2, y, 46, 1, '#ffd091');
        R(2, y + 1, 45, 1, '#dc8850');
      }
      books(6, 47, 7);
      stack(31, 47, 3);
      books(20, 62, 7);
      stack(6, 62, 2);
      for (let x of [7, 26]) {
        R(x, 66, 17, 11, '#cc9167');
        R(x, 66, 17, 2, '#ffc383');
        R(x + 6, 69, 5, 2, wood);
      }
      plant(7, 32);
      vine(3, 30, 16);
      vine(9, 31, 7);
      // Message board and a coffee corner.
      R(271, 13, 42, 32, '#c5875a');
      R(270, 11, 42, 32, wood);
      R(271, 12, 40, 30, '#e69a61');
      R(273, 14, 36, 26, '#bd7851');
      for (let n = 0; n < 6; n++) {
        const x = 275 + (n % 3) * 11 + rand(2),
          y = 16 + Math.floor(n / 3) * 12 + rand(2);
        R(x + 1, y + 1, 8, 9, '#995945');
        R(x, y, 8, 9, [chalk, '#ffdb65', '#9dd7c4', '#f5a779', chalk, '#ffdb65'][n]);
        R(x + 3, y - 1, 2, 2, n % 2 ? '#328b8a' : '#ad3f37');
        for (let i = 0; i < 3; i++) R(x + 1, y + 3 + i * 2, 3 + rand(4), 1, '#914c4f50');
      }
      R(270, 58, 50, 22, '#995447');
      R(271, 60, 48, 18, '#db915e');
      R(269, 57, 51, 3, wood);
      R(269, 57, 51, 1, chalk);
      for (let x of [272, 296])
        for (let y of [61, 70]) {
          R(x, y, 22, 8, '#ffc57a');
          R(x + 8, y + 2, 6, 2, wood);
        }
      box(276, 44, 18, 13, slate);
      R(278, 45, 14, 3, '#81939d');
      R(278, 49, 13, 7, ink);
      R(278, 46, 4, 1, '#a8ec95');
      R(289, 46, 2, 1, '#fa8657');
      cup(281, 56, chalk);
      plant(307, 57, 1, '#6ea9a0');
      plant(7, 104, 2, '#e68852');
      plant(314, 109, 2, '#da7455');
      for (let x of [47, 55, 59, 254, 260, 266]) vine(x, 3, 8 + rand(19));
      for (let x of [85, 233]) {
        R(x - 1, 0, 2, 14, ink);
        R(x - 3, 11, 6, 5, ink);
        disk(x, 20, 3, '#fff9c2');
        for (let i = 0; i < 6; i++) {
          R(x - 4 - i, 14 + i, 9 + i * 2, 1, ink);
          R(x - 3 - i, 14 + i, 7 + i * 2, 1, i === 5 ? '#ed9353' : '#398181');
          R(x - 2 - i, 14 + i, 3, 1, '#74b39c');
        }
        R(x - 10, 20, 21, 1, ink);
        R(x - 9, 21, 19, 1, '#ffd585');
      }
      for (let i = 0; i < 100; i++) {
        for (let x of [85, 183, 239]) {
          R(x - Math.floor(i * 0.75), 55 + i, 29, 1, '#fff8b91b');
          R(x + 33 - Math.floor(i * 0.75), 55 + i, 7, 1, '#fff8b921');
        }
      }
    }
    const desks = [
      [160, 95],
      [59, 109],
      [261, 109],
    ];
    const looks = [
      ['#2e2d44', '#454661', '#606883', '#fcbb82', '#ffdaaa', '#d78767', '#4677bd', '#7aacdb', '#284776'],
      ['#52304b', '#753f51', '#a15b5a', '#c87d57', '#ecab72', '#ae614d', '#368e86', '#69c6aa', '#285d69'],
      ['#773944', '#bd563b', '#e78744', '#f6b37a', '#ffdbad', '#e98760', '#d2633d', '#fa9d54', '#9b4839'],
    ];
    function human(i, t, typing) {
      const [edge, hair, shine, skin, light, blush, top, bright, shade] = looks[i];
      const hop = +(t % (typing ? 6 : 25) < (typing ? 3 : 11)),
        blink = t % 39 === 3;
      if (i === 1) {
        box(-14, -28, 28, 26, edge, 5);
        disk(-10, -26, 8, edge);
        disk(-10, -27, 6, hair);
        R(-12, -32, 6, 2, shine);
        R(-15, -20, 5, 3, '#f4be5b');
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(-16, -40, 32, 42);
      ctx.clip();
      box(-12, -11 + hop, 24, 18, edge, 4);
      box(-11, -10 + hop, 22, 17, top, 4);
      R(-7, -8, 14, 13, bright);
      R(-4, -7, 8, 6, i === 0 ? chalk : shade);
      R(-2, -8, 4, 3, skin);
      if (i === 0) {
        R(-1, -4, 2, 7, shade);
        R(-2, -4, 4, 2, shade);
      }
      if (i === 1) {
        R(-1, -5, 2, 10, top);
        R(-6, -5, 1, 5, chalk);
        R(4, -5, 1, 5, chalk);
      }
      if (i === 2) {
        R(-6, -3, 12, 2, chalk);
        R(-6, 1, 12, 2, top);
      }
      ctx.restore();
      ctx.save();
      ctx.translate(0, hop);
      // Each head uses a unique hairstyle and silhouette.
      box(-13, -32, 26, 25, edge, 6);
      box(-12, -31, 24, 22, hair, 5);
      box(-11, -25, 23, 18, edge, 5);
      box(-10, -24, 21, 17, skin, 4);
      box(-8, -22, 19, 14, light, 4);
      box(-13, -17, 6, 6, edge, 2);
      box(-12, -16, 4, 4, skin);
      R(-11, -15, 2, 2, blush);
      box(-11, -30, 23, 10, hair, 3);
      if (i === 0) {
        patch(
          -13,
          -35,
          [
            '       kk    kk          ',
            '       khkkkkkhkkkk      ',
            '   kkkkhhhhhhhhhhhkk     ',
            '  kkhhhhhhhhhhhhhhhkkkk  ',
            ' khhhhhhhsss hhhhhhhhhhkk',
            'khhhssshhhhhhhhssshhhhhk ',
            'khhsshhhhh hhhhhhhhhhhk  ',
            'khhhhhhhhhh hhhhhhhh hkk ',
          ],
          { k: edge, h: hair, s: shine },
        );
        for (let j = 0; j < 6; j++) {
          R(-10, -23 + j, 8 - j, 1, hair);
          R(-4 + j, -23 + j, 7 - j, 1, hair);
        }
        R(-10, -21, 2, 6, hair);
        R(7, -22, 5, 3, hair);
      }
      if (i === 1) {
        box(-11, -32, 22, 9, hair, 4);
        for (let j = 0; j < 8; j++) {
          R(-11, -24 + j, 13 - j * 2, 1, hair);
          R(10 - j, -26 + j, 3, 1, hair);
        }
        box(-9, -29, 6, 2, shine);
        R(-6, -30, 8, 1, shine);
        R(5, -28, 4, 2, shine);
        R(-12, -22, 4, 5, hair);
        R(9, -26, 6, 2, '#ffca5a');
        R(11, -28, 2, 6, '#ffca5a');
        R(11, -26, 2, 2, chalk);
      }
      if (i === 2) {
        for (const [x, y] of [
          [-11, -23],
          [-7, -28],
          [-2, -30],
          [4, -29],
          [9, -26],
          [12, -23],
        ]) {
          disk(x, y, 5, edge);
          disk(x, y, 4, hair);
          box(x - 2, y - 3, 4, 3, shine);
        }
        R(-11, -25, 23, 4, hair);
        for (let j = -6; j <= 7; j += 6) disk(j, -23, 3, hair);
        // Over-ear headphones.
        for (const [r, c] of [
          [14, slate],
          [13, '#8a9dab'],
        ])
          for (let j = -r; j <= r; j++) {
            const y = -19 - Math.round(Math.sqrt(r * r - j * j));
            R(j, y, 2, 2, c);
          }
        box(-15, -21, 7, 10, slate, 2);
        box(-14, -20, 5, 8, '#e8c89d', 2);
        R(-13, -18, 3, 4, '#fdf0be');
      }
      const gaze = typing ? 1 : t % 57 < 13 ? -1 : 0;
      for (const x of [-3, 6]) {
        R(x - 1, -18, 4, 1, hair);
        if (blink) R(x, -14, 3, 1, dark);
        else {
          R(x + gaze, -16, 2, 4, dark);
          P(x + gaze, -16, chalk);
        }
        R(x - 2, -12, 4, 1, blush);
      }
      R(1, -11, 3, 1, '#87424c');
      if (i === 0) {
        for (let x of [-7, 3]) {
          R(x, -18, 9, 1, slate);
          R(x, -17, 1, 4, slate);
          R(x + 8, -17, 1, 4, slate);
          R(x + 1, -13, 7, 1, slate);
          R(x + 1, -17, 2, 1, chalk);
        }
        R(-10, -17, 4, 1, slate);
        R(2, -17, 2, 1, slate);
      }
      ctx.restore();
      for (const side of [-1, 1]) {
        const up = typing ? +(t % 4 < 2 === (side === 1)) * 2 : 0;
        const x = side === -1 ? -14 : 6;
        box(x, -6, 9, 12 - up, edge, 2);
        box(x + 1, -5, 7, 10 - up, top, 2);
        R(x + 1, -4, 3, 5 - up, bright);
        R(x + 1, 1 - up, 7, 2, shade);
      }
    }
    function hands(i, t, typing) {
      const [, , , skin, light] = looks[i];
      for (const side of [-1, 1]) {
        const up = typing ? +(t % 4 < 2 === (side === 1)) * 2 : 0;
        const x = side === -1 ? -11 : 4;
        box(x, 2 - up, 8, 6, dark, 2);
        box(x + 1, 3 - up, 6, 4, skin);
        R(x + 1, 3 - up, 5, 2, light);
        R(x + 2, 5 - up, 1, 2, light);
        R(x + 4, 5 - up, 1, 2, light);
      }
    }
    function monitor(t, active, failed) {
      R(-1, 4, 18, 2, '#89564a66');
      box(0, 2, 16, 3, dark);
      R(1, 2, 14, 1, '#8497a1');
      R(5, -2, 6, 5, slate);
      R(6, 0, 2, 3, '#68808d');
      box(-6, -20, 30, 21, dark, 2);
      box(-5, -19, 28, 19, '#698092');
      R(-4, -18, 26, 17, '#23364c');
      R(-4, -18, 26, 2, '#42617d');
      for (let j = 0; j < 3; j++) P(-3 + j * 2, -17, ['#ff8668', '#ffe997', '#7bd7ac'][j]);
      R(-3, -15, 3, 14, '#2e4a62');
      if (active) R(-4, -18, 26, 17, '#53ffff11');
      const colors = failed ? ['#fe998a', '#f5c1a4'] : ['#74dbcd', '#f2b881', '#95bcf5', '#fe9195'];
      for (let j = 0; j < 6; j++) {
        const n = (j + (active ? Math.floor(t / 5) : 0)) % 7,
          y = -14 + j * 2;
        const x = 1 + (n % 3) * 2,
          w = (n % 4) * 2 + 2;
        P(-2, y, '#687c9e');
        R(x, y, w, 1, colors[n % colors.length]);
        R(x + w + 1, y, ((n * 5) % 6) + 2, 1, '#ccdaf4');
        if (n === 4) R(x + w + 4, y, 5, 1, '#9cc373');
      }
      if (t % 10 < 6) R(9, -3, 1, 2, chalk);
      R(19, 0, 2, 1, active ? '#72ff9c' : '#c3ebd2');
    }
    function station(i, t, person) {
      const [x, y] = desks[i],
        typing = person.status === 'running';
      ctx.save();
      ctx.translate(x, y);
      if (i === 2) ctx.scale(-1, 1);
      box(-42, 14, 86, 12, '#442c4955', 5);
      box(-19, 17, 39, 7, '#4d2d5468', 3);
      for (const j of [-14, 10]) {
        R(j, 11, 6, 10, slate);
        box(j - 1, 19, 9, 4, ink);
        R(j, 19, 6, 1, '#acb4ad');
      }
      for (let j of [-39, 34]) {
        R(j, 8, 6, 17, dark);
        R(j + 1, 8, 3, 15, '#996047');
      }
      box(-38, 11, 20, 14, ink);
      R(-37, 12, 18, 11, '#aa6d4d');
      for (let j of [13, 18]) {
        R(-36, j, 16, 4, '#e3a260');
        R(-30, j + 1, 5, 2, wood);
      }
      box(19, 11, 12, 14, dark);
      R(20, 12, 10, 12, slate);
      R(21, 16, 7, 6, '#415568');
      R(21, 14, 2, 1, typing ? '#8affe7' : '#f5be67');
      for (let j of [17, 19, 21]) R(22, j, 5, 1, dark);
      ctx.save();
      ctx.translate(-8, 0);
      // The chair sits behind the back edge of the desk.
      box(-17, -23, 33, 40, dark, 4);
      box(-16, -22, 31, 37, '#44546a', 4);
      box(-14, -21, 27, 34, '#6b8089', 4);
      box(-13, -19, 25, 33, '#455462', 4);
      ctx.restore();
      box(-42, -3, 84, 18, dark, 2);
      R(-41, -2, 82, 15, '#b95d3e');
      R(-41, -2, 82, 12, '#f3ac65');
      R(-40, -2, 80, 1, '#da8951');
      R(-41, 10, 82, 2, '#ffdb8a');
      R(-40, 12, 80, 1, '#ce7647');
      R(21, 8, 18, 1, '#d58c4e');
      R(-38, 6, 11, 1, '#ffd390');
      ctx.save();
      ctx.translate(-8, 0);
      human(i, t, typing);
      ctx.restore();
      ctx.save();
      ctx.translate(14, 0);
      if (i === 2) {
        ctx.translate(18, 0);
        ctx.scale(-1, 1);
      }
      monitor(t, typing, person.status === 'failed');
      ctx.restore();
      box(-21, 3, 26, 7, wood);
      R(-20, 3, 24, 6, '#f8edcd');
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 11; b++) R(-19 + b * 2, 4 + a * 2, a === 2 && b === 3 ? 9 : 1, 1, slate);
      box(6, 5, 5, 4, wood);
      box(6, 4, 5, 4, chalk);
      R(8, 4, 1, 2, wood);
      ctx.save();
      ctx.translate(-8, 0);
      hands(i, t, typing);
      ctx.restore();
      if (i === 0) {
        stack(-38, 3, 2);
        cup(-30, 8, chalk);
      }
      if (i === 1) {
        plant(-34, 2, 1, '#f5cf87');
        cup(-29, 8, '#78c7ba');
      }
      if (i === 2) {
        stack(-39, 4, 3);
        cup(-30, 7, '#f29162');
      }
      for (let k = 0; k < 2; k++)
        for (let z = 0; z < 3; z++) {
          const n = (t + z + k * 6) % 12;
          P(-29 + k * 2 + Math.round(Math.sin(n * 0.7)), 1 - n, '#ffffffaa');
        }
      if (typing || person.status === 'queued') {
        const h = +(t % 10 < 5);
        box(9, -35 + h, 17, 11, ink, 3);
        box(10, -34 + h, 15, 9, '#fdfdf5', 2);
        line(12, -25 + h, 12, -22 + h, ink);
        line(13, -26 + h, 13, -23 + h, chalk);
        for (let j = 0; j < 3; j++)
          R(13 + 4 * j, -30 + h - +(Math.floor(t / 2) % 3 === j) * 2, 2, 2, typing ? '#39ac80' : '#e5a246');
      }
      ctx.restore();
    }
    function lounge() {
      box(-8, 152, 81, 36, ink, 5);
      box(-7, 153, 79, 35, '#26717a', 5);
      box(-5, 154, 75, 19, '#4a9c95', 4);
      R(1, 154, 66, 2, '#8ac7ac');
      R(32, 156, 1, 16, '#38827b');
      for (let x of [16, 49])
        for (let y of [160, 166]) {
          R(x, y, 2, 2, '#3b857f');
          P(x, y + 1, '#94c3a0');
        }
      box(-7, 170, 77, 11, ink, 3);
      for (let x of [0, 33]) {
        box(x, 170, 32, 10, '#67b9a8', 2);
        R(x + 2, 170, 28, 2, '#9fdab6');
      }
      box(64, 161, 13, 24, ink, 3);
      box(65, 162, 11, 23, '#3c8d88', 2);
      box(65, 162, 11, 6, '#76bca6', 2);
      for (let x of [4, 46]) {
        box(x, 159, 15, 15, ink, 2);
        box(x + 1, 160, 13, 13, x === 4 ? '#f2b64e' : '#ffdfae');
        box(x + 3, 162, 9, 9, x === 4 ? '#fbd377' : '#fff4cb', 2);
        patch(x + 4, 163, ['...a...', '..aaa..', '.aa.aa.', 'aa...aa', '.aa.aa.', '..aaa..', '...a...'], {
          a: '#d78352',
        });
      }
      box(87, 162, 45, 24, '#7f494554', 7);
      box(85, 158, 45, 23, ink, 6);
      box(86, 159, 43, 21, '#b76340', 6);
      box(86, 159, 43, 17, '#ffd08a', 6);
      box(88, 160, 39, 15, '#f2a865', 5);
      plant(92, 167, 1, '#f8d486', true);
      stack(113, 168, 2);
      cup(102, 171, '#fffbe8');
      // Foreground drawing table.
      box(235, 157, 99, 34, ink, 4);
      box(236, 158, 97, 33, '#d97446', 4);
      R(238, 158, 82, 1, '#fee1ac');
      R(236, 159, 84, 18, '#f7b774');
      R(236, 176, 84, 2, '#ffdb84');
      R(243, 162, 22, 12, '#ad654b');
      R(243, 161, 21, 12, chalk);
      R(253, 161, 1, 12, '#dab38c');
      for (let i = 0; i < 4; i++) {
        R(245, 163 + i * 2, 6, 1, '#a2b4b4');
        R(255, 163 + i * 2, 7, 1, '#a2b4b4');
      }
      line(261, 172, 269, 164, wood, 2);
      line(261, 172, 268, 165, '#ffcb3e');
      stack(281, 164, 4);
      plant(310, 171, 2, '#8bafab');
      cup(274, 172, '#98c7ba');
    }
    function cat(t) {
      ctx.save();
      ctx.translate(175, 159);
      box(-22, -6, 49, 18, '#bb704954', 7);
      box(-23, -9, 48, 18, '#ad5847', 6);
      box(-22, -10, 46, 17, '#ffd07d', 6);
      box(-20, -9, 42, 15, '#f48c5b', 5);
      const h = +(t % 25 < 10);
      for (let k = 0; k < 9; k++)
        R(8 + k, -1 + Math.round(Math.sin(k / 3 + t / 5) * 2), 4, 4, k % 4 < 2 ? '#a65531' : '#f5a944');
      box(-8, -10 + h, 21, 14, ink, 5);
      box(-7, -9 + h, 19, 12, '#f1a64b', 4);
      for (let k of [1, 6]) R(k, -9 + h, 2, 4, '#c56936');
      box(-5, 0, 15, 4, '#fff3c9');
      box(7, -3 + h, 5, 5, '#fbd782');
      patch(
        -15,
        -11 + h,
        [
          ' kk        kk ',
          ' kak      kak ',
          ' kaaakkeekaaak',
          'kaaaaeeaaaaaak',
          'kaaaaeaaaaaaak',
          'kaaaaaaaaaaaak',
          'kaakkwaawkkask',
          'kawwwpwwwwwwak',
          ' kwwwwwwwwwkk ',
          '  kkkkkkkkkk  ',
        ],
        { k: ink, a: '#ffa849', e: '#c36933', w: chalk, p: '#eb8364', s: '#eb9361' },
      );
      box(-12, -1, 5, 4, chalk);
      box(-6, 0, 4, 3, chalk);
      for (let j = 0; j < 2; j++) {
        const y = -13 - ((Math.floor(t / 3) + j * 7) % 13);
        patch(-15 + j * 5, y, ['aaa', '..a', '.a.', 'a..', 'aaa'], { a: chalk });
      }
      ctx.restore();
    }
    const colors = {
      idle: '#8898a7',
      running: '#17aa76',
      queued: '#d99120',
      failed: '#df5d52',
      succeeded: '#2986cc',
      cancelled: '#9c8799',
    };
    let people = [],
      hovered = -1,
      paused = false;
    if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    function nameplate(i, t, p) {
      const [x, y] = desks[i],
        label = p.label || '待命',
        active = i === hovered;
      const font = '-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
      screen.save();
      screen.scale(scale, scale);
      screen.textBaseline = 'middle';
      screen.font = '700 5.9px ' + font;
      const nw = screen.measureText(p.name).width;
      screen.font = '500 5px ' + font;
      const sw = screen.measureText(label).width;
      const width = Math.min(94, nw + sw + 22);
      screen.translate(x - width / 2, y + 22 - (active ? 1 : 0));
      function pill(fill, dy = 0) {
        screen.fillStyle = fill;
        screen.beginPath();
        screen.roundRect(0, dy, width, 12.2, 3);
        screen.fill();
      }
      pill('#54314949', 1.2);
      pill(active ? '#eaf5ff' : '#fffef9');
      if (active) {
        screen.strokeStyle = '#4997d3';
        screen.lineWidth = 0.7;
        screen.stroke();
      }
      screen.fillStyle = '#526272';
      screen.fillText(label, width - sw - 4.3, 6.45);
      const col = colors[p.status] || colors.idle;
      screen.fillStyle = col;
      screen.beginPath();
      screen.arc(width - sw - 9.25, 6.1, 1.5, 0, 2 * Math.PI);
      screen.fill();
      if (p.status === 'running') {
        screen.strokeStyle = col;
        screen.globalAlpha = 0.35;
        screen.lineWidth = 1.1;
        screen.beginPath();
        screen.arc(width - sw - 9.25, 6.1, 2 + (t % 7) / 5, 0, 2 * Math.PI);
        screen.stroke();
        screen.globalAlpha = 1;
      }
      screen.font = '700 5.9px ' + font;
      screen.fillStyle = '#33344a';
      screen.fillText(p.name, 4.2, 6.5, width - sw - 16.2);
      screen.restore();
    }
    studio();
    lounge();
    ctx = frame.getContext('2d');
    function paint() {
      const t = reduce.matches ? 0 : Math.floor(performance.now() / 115);
      ctx.drawImage(room, 0, 0);
      cat(t);
      for (let i = 0; i < 20; i++) {
        const n = (t + i * 17) % 80,
          x = 58 + ((i * 29 + Math.floor(n / 4)) % 190),
          y = 11 + ((i * 19 + Math.floor(n / 3)) % 65);
        if (n < 42) P(x, y, '#fffbe2');
        if (n < 4) {
          R(x - 1, y, 3, 1, chalk);
          R(x, y - 1, 1, 3, chalk);
        }
      }
      people.forEach((person, i) => station(i, t + 7 * i, person));
      screen.drawImage(frame, 0, 0, canvas.width, canvas.height);
      people.forEach((person, i) => nameplate(i, t, person));
    }
    function hit(event) {
      const b = canvas.getBoundingClientRect();
      const x = ((event.clientX - b.left) * W) / b.width,
        y = ((event.clientY - b.top) * H) / b.height;
      return desks.findIndex(([cx, cy]) => Math.abs(cx - x) < 45 && y > cy - 37 && y < cy + 36);
    }
    function hover(event) {
      const i = event.type === 'pointerleave' ? -1 : hit(event);
      if (hovered === i) return;
      hovered = i;
      canvas.style.cursor = hovered < 0 ? 'default' : 'pointer';
      paint();
    }
    function key(event) {
      if (!people.length) return;
      const order = [1, 0, 2];
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        hovered = order[(order.indexOf(hovered) + (event.key === 'ArrowLeft' ? 2 : 1)) % 3];
        paint();
      } else if (['Enter', ' '].includes(event.key) && people[hovered]) {
        event.preventDefault();
        onSelect(people[hovered].agent);
      }
    }
    function focus() {
      if (hovered === -1) {
        hovered = 0;
        paint();
      }
    }
    function blur() {
      hovered = -1;
      paint();
    }
    function click(event) {
      const person = people[hit(event)];
      if (person) onSelect(person.agent);
    }
    const observer =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([entry]) => {
            paused = !entry.isIntersecting;
          })
        : null;
    observer?.observe(canvas);
    const timer = setInterval(() => {
      if (!document.hidden && !paused && !reduce.matches) paint();
    }, 115);
    canvas.addEventListener('pointermove', hover);
    canvas.addEventListener('pointerleave', hover);
    canvas.addEventListener('click', click);
    canvas.addEventListener('keydown', key);
    canvas.addEventListener('focus', focus);
    canvas.addEventListener('blur', blur);
    paint();
    return {
      update(next) {
        people = next.slice(0, 3);
        canvas.setAttribute(
          'aria-label',
          people.map((person) => person.name + ' ' + person.label).join('，'),
        );
        paint();
      },
      destroy() {
        clearInterval(timer);
        observer?.disconnect();
        canvas.removeEventListener('pointermove', hover);
        canvas.removeEventListener('pointerleave', hover);
        canvas.removeEventListener('click', click);
        canvas.removeEventListener('keydown', key);
        canvas.removeEventListener('focus', focus);
        canvas.removeEventListener('blur', blur);
      },
    };
  };
})();
