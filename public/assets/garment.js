// Draws a clean flat-lay garment in any colour. Used whenever a product has no photo yet,
// so colour swatches always change the picture.
(function () {
  const shapes = {
    tee: {
      body: 'M62 34 L86 24 Q100 38 114 24 L138 34 L178 66 L158 94 L142 82 L142 200 L58 200 L58 82 L42 94 L22 66 Z',
      extra: '<path d="M86 24 Q100 38 114 24" fill="none" stroke="S" stroke-width="5"/><path d="M58 82 L58 92 M142 82 L142 92" stroke="L" stroke-width="1.5"/>',
    },
    hoodie: {
      body: 'M66 46 Q66 8 100 8 Q134 8 134 46 L150 50 L178 158 L156 164 L142 102 L142 204 L58 204 L58 102 L44 164 L22 158 L50 50 Z',
      extra:
        '<path d="M78 48 Q78 22 100 22 Q122 22 122 48 Q100 64 78 48 Z" fill="S" opacity=".55"/>' +
        '<path d="M92 58 L90 92 M108 58 L110 92" stroke="S" stroke-width="2.5" stroke-linecap="round"/>' +
        '<path d="M70 150 L130 150 L138 182 L62 182 Z" fill="none" stroke="S" stroke-width="2"/>' +
        '<rect x="58" y="194" width="84" height="10" fill="S" opacity=".35"/>',
    },
    crew: {
      body: 'M62 36 L84 28 Q100 42 116 28 L138 36 L174 156 L152 162 L140 100 L140 202 L60 202 L60 100 L48 162 L26 156 Z',
      extra:
        '<path d="M84 28 Q100 42 116 28" fill="none" stroke="S" stroke-width="6"/>' +
        '<rect x="60" y="192" width="80" height="10" fill="S" opacity=".35"/>',
    },
    jacket: {
      body: 'M62 34 L84 24 L100 40 L116 24 L138 34 L174 156 L152 162 L140 100 L140 202 L60 202 L60 100 L48 162 L26 156 Z',
      extra:
        '<path d="M100 40 L100 202" stroke="S" stroke-width="3"/><path d="M84 24 L94 60 L100 40 L106 60 L116 24" fill="S" opacity=".4"/>' +
        '<path d="M70 140 L88 140 M112 140 L130 140" stroke="S" stroke-width="2.5"/>',
    },
    pants: {
      body: 'M62 16 L138 16 L148 206 L112 206 L100 78 L88 206 L52 206 Z',
      extra:
        '<rect x="62" y="16" width="76" height="12" fill="S" opacity=".4"/>' +
        '<path d="M100 28 L100 78" stroke="S" stroke-width="2"/>' +
        '<path d="M64 112 L84 112 L84 140 L64 140 Z M136 112 L116 112 L116 140 L136 140 Z" fill="none" stroke="S" stroke-width="2"/>',
    },
    shorts: {
      body: 'M58 44 L142 44 L158 154 L112 160 L100 96 L88 160 L42 154 Z',
      extra:
        '<rect x="58" y="44" width="84" height="13" fill="S" opacity=".4"/>' +
        '<path d="M94 57 L92 76 M106 57 L108 76" stroke="S" stroke-width="2" stroke-linecap="round"/>',
    },
  };

  function shade(hex, amt) {
    const n = parseInt((hex || '#cccccc').slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const k = lum < 0.25 ? -amt * 1.4 : amt; // lighten dark colours instead of darkening
    const f = (c) => Math.round(Math.min(255, Math.max(0, k > 0 ? c * (1 - k) : c + (255 - c) * -k)));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }

  window.garmentSVG = function (style, hex) {
    const s = shapes[style] || shapes.tee;
    const stroke = shade(hex, 0.22);
    const line = shade(hex, 0.12);
    const extra = s.extra.replace(/"S"/g, `"${stroke}"`).replace(/"L"/g, `"${line}"`);
    return (
      `<svg class="garment" viewBox="0 0 200 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
      `<ellipse cx="100" cy="214" rx="70" ry="5" fill="rgba(0,0,0,.07)"/>` +
      `<path d="${s.body}" fill="${hex}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>` +
      extra +
      `</svg>`
    );
  };
})();
