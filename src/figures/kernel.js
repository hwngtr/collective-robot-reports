/* Figure kernel for the four Collective Robot VGU research reports.
 *
 * One rule decides everything here: a figure is drawn in CSS pixels, and the
 * canvas backing store follows the display size times the device pixel ratio.
 * A 13px label therefore reads as 13 CSS px on a phone, a laptop and a
 * projector. The earlier version drew into a fixed 940x390 design space and
 * let CSS shrink it, which put 11px labels on a phone at 3.8px.
 *
 * Surfaces: white paper plate, hairline grid, direct labels, no floating
 * legend. Colour carries a fixed semantic role across all four articles, and
 * every role also carries a shape so colour is never the only channel.
 */
(function (global) {
  var Plot = {};

  /* ---- Semantic colour roles, constant across all four articles ---- */
  Plot.COLOR = {
    system: '#1d4ed8',    /* the thing under study: robot, particles, drift. solid + filled */
    counter: '#c2410c',   /* the failure or counterforce: trap, dark shelter, error. dashed */
    reference: '#0f766e', /* the successful alternative or ground truth: Wavefront, light, true pose. hollow */
    ink: '#181a1b',       /* structure: obstacles, walls, chassis */
    muted: '#50565e',     /* annotation text, axis titles */
    tick: '#64748b',      /* tick labels: 4.76:1 on white */
    rule: '#c8c5ba',      /* axis lines */
    grid: '#f0efe9',      /* grid lines */
    paper: '#ffffff'
  };

  /* Nothing below 12px may ever be set: the harness fails a build on it. */
  Plot.SIZE = { tick: 12, label: 13, claim: 14, title: 15, min: 12 };
  Plot.LINE = { hair: 1, guide: 1.5, data: 2.5 };
  /* Annotation alpha, driven by the host while a frame tween runs: text and
     leaders fade out so a label never travels through a moving mark. */
  Plot.labelAlpha = 1;
  Plot.setLabelAlpha = function (value) {
    Plot.labelAlpha = value;
  };
  Plot.FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  /* The editorial voice for figure labels and notes, paired with the sans
     chrome. System faces only: the reports must work offline. */
  Plot.SERIF = "'Iowan Old Style', 'Palatino Linotype', Georgia, serif";
  Plot.MONO = "'IBM Plex Mono', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

  Plot.reducedMotion = function () {
    return global.matchMedia &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };

  /* easeOut(t): the settled curve cubic-bezier(0.23, 1, 0.32, 1), solved by
   * bisection so callers get the exact curve, not an approximation. */
  Plot.easeOut = function (t) {
    t = Math.max(0, Math.min(1, t));
    if (t === 0 || t === 1) return t;
    var lo = 0, hi = 1, u = t, x, i;
    for (i = 0; i < 24; i++) {
      u = (lo + hi) / 2;
      x = 3 * (1 - u) * (1 - u) * u * 0.23 +
        3 * (1 - u) * u * u * 0.32 + u * u * u;
      if (x < t) lo = u; else hi = u;
    }
    return 3 * u - 3 * u * u + u * u * u;
  };

  /* tween({ duration, render, done }) -> { cancel }
   *
   * Calls render(eased) on every frame with eased in [0, 1]. The value is
   * already on the curve, so callers only interpolate their own numbers.
   * Under prefers-reduced-motion it renders the end state once and starts no
   * frame loop at all. */
  Plot.tween = function (o) {
    var dur = o.duration || 340;
    if (Plot.reducedMotion()) {
      o.render(1);
      if (o.done) o.done();
      return { cancel: function () {} };
    }
    var start = null, raf = null, cancelled = false;
    function step(now) {
      if (cancelled) return;
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / dur);
      o.render(Plot.easeOut(t));
      if (t < 1) raf = global.requestAnimationFrame(step);
      else if (o.done) o.done();
    }
    raf = global.requestAnimationFrame(step);
    return {
      cancel: function () {
        cancelled = true;
        if (raf) global.cancelAnimationFrame(raf);
      }
    };
  };

  /* ---- Canvas lifecycle -------------------------------------------------- */

  /* figure(canvas, { height, draw }) -> { redraw, width, height }
   *
   * height: number of CSS px, or (cssWidth) => number. Redraws are coalesced
   * onto one rAF so a slider drag costs at most one paint per frame, and the
   * geometry is recomputed from the live width on every resize. */
  Plot.figure = function (canvas, options) {
    var opts = options || {};
    var drawFn = opts.draw;
    var frame = null;
    var lastWidth = 0;
    var lastHeight = 0;

    /* The markup's own width/height attributes encode the intended aspect, and
     * reading them before we overwrite the backing store is what keeps the
     * figure from jumping on load. */
    var attrW = parseFloat(canvas.getAttribute('width')) || 0;
    var attrH = parseFloat(canvas.getAttribute('height')) || 0;
    var designRatio = attrW > 0 && attrH > 0 ? attrH / attrW : 0.42;

    function measure() {
      var cssWidth = canvas.getBoundingClientRect().width;
      if (cssWidth < 40) return null;
      var cssHeight;
      if (typeof opts.height === 'function') cssHeight = opts.height(cssWidth);
      else if (typeof opts.height === 'number') cssHeight = opts.height;
      else cssHeight = Math.max(240, Math.min(460, cssWidth * designRatio));
      return { w: Math.round(cssWidth), h: Math.round(cssHeight) };
    }

    function paint() {
      frame = null;
      var size = measure();
      if (!size) return;
      var dpr = global.devicePixelRatio || 1;
      var deviceW = Math.round(size.w * dpr);
      var deviceH = Math.round(size.h * dpr);

      if (deviceW !== canvas.width || deviceH !== canvas.height) {
        canvas.width = deviceW;
        canvas.height = deviceH;
      }
      canvas.style.height = size.h + 'px';

      var ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);

      var g = { ctx: ctx, w: size.w, h: size.h, dpr: dpr, canvas: canvas };
      lastWidth = size.w;
      lastHeight = size.h;
      if (drawFn) drawFn(g);
    }

    var api = {
      redraw: function () {
        if (frame === null) frame = global.requestAnimationFrame(paint);
      },
      get width() { return lastWidth; },
      get height() { return lastHeight; }
    };

    if (global.ResizeObserver) {
      var ro = new ResizeObserver(function () { api.redraw(); });
      ro.observe(canvas);
    } else {
      global.addEventListener('resize', api.redraw);
    }

    api.redraw();
    return api;
  };

  /* ---- Text ------------------------------------------------------------- */

  /* Draws a label and clamps the size up to 12px. `size` is CSS px. */
  Plot.text = function (ctx, str, x, y, o) {
    o = o || {};
    var size = Math.max(Plot.SIZE.min, o.size || Plot.SIZE.label);
    var weight = o.weight || 500;
    var width;
    ctx.save();
    ctx.globalAlpha = Plot.labelAlpha;
    ctx.font = weight + ' ' + size + 'px ' + (o.font || Plot.FONT);
    ctx.fillStyle = o.color || Plot.COLOR.muted;
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.baseline || 'middle';
    ctx.fillText(str, x, y);
    width = ctx.measureText(str).width;
    ctx.restore();
    return width;
  };

  Plot.measure = function (ctx, str, size, weight) {
    ctx.save();
    ctx.font = (weight || 500) + ' ' + Math.max(Plot.SIZE.min, size || Plot.SIZE.label) +
      'px ' + Plot.FONT;
    var w = ctx.measureText(str).width;
    ctx.restore();
    return w;
  };

  /* ---- Direct annotation ------------------------------------------------ */

  /* tag(g, { text, at:[wx,wy], side:'right'|'left'|'above'|'below',
   *          color, size, project }) -> draws a claim marker plus a leader.
   *
   * `project` is optional; with it, `at` is in world coordinates. Without it,
   * `at` is already in CSS px. The label is kept inside the canvas; the leader
   * is drawn only when the gap is large enough to read as a leader and not as
   * a stray line. */
  Plot.tag = function (g, o) {
    var ctx = g.ctx;
    var size = Math.max(Plot.SIZE.min, o.size || Plot.SIZE.claim);
    var color = o.color || Plot.COLOR.muted;
    var ax = o.project ? o.project.x(o.at[0]) : o.at[0];
    var ay = o.project ? o.project.y(o.at[1]) : o.at[1];
    var gap = o.gap == null ? 7 : o.gap;
    var text = o.text;
    var tw = Plot.measure(ctx, text, size, 600);
    var th = size + 4;
    var side = o.side || 'right';
    var tx = ax, ty = ay, align = 'left';

    if (side === 'right') { tx = ax + gap; ty = ay; }
    else if (side === 'left') { tx = ax - gap; ty = ay; align = 'right'; }
    else if (side === 'above') { tx = ax; ty = ay - gap - th / 2; align = 'center'; }
    else { tx = ax; ty = ay + gap + th / 2; align = 'center'; }

    var left = align === 'right' ? tx - tw : align === 'center' ? tx - tw / 2 : tx;
    if (left + tw > g.w - 4) { tx -= (left + tw) - (g.w - 4); left = tx; }
    if (left < 4) {
      var shift = 4 - left;
      tx += shift;
      left = 4;
    }
    ty = Math.max(th / 2 + 3, Math.min(g.h - th / 2 - 3, ty));

    /* Anchor pip, then leader, then label. A pip is always drawn so the reader
     * knows exactly which point the sentence is about. */
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ax, ay, o.pip == null ? 3.2 : o.pip, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = Plot.LINE.hair;
    ctx.globalAlpha = 0.55 * Plot.labelAlpha;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    if (align === 'center') {
      ctx.lineTo(tx, ty + (side === 'above' ? th / 2 : -th / 2) * 1.0);
    } else {
      ctx.lineTo(left + (align === 'right' ? tw : 0), ty);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();

    Plot.text(ctx, text, tx, ty, {
      size: size, weight: 600, color: color, align: align
    });
    return { left: left, top: ty - th / 2, width: tw, height: th };
  };

  /* compact(g): true on a phone-width plate. Figures drop secondary labels
   * here instead of shrinking everything. */
  Plot.compact = function (g) {
    return g.w < 560;
  };

  /* place(g, { entries, project, frame, avoid })
   *
   * Places direct labels without collisions. Each entry is
   * { text, at:[x,y], color, size, prefer } where prefer is one of
   * 'right' | 'left' | 'above' | 'below'. Candidate slots around the anchor
   * are tried in order; the first slot inside `frame` that hits neither a
   * placed label nor a box in `avoid` wins. A label displaced from its anchor
   * gets a hairline leader back to it. Returns the placed boxes. */
  Plot.place = function (g, o) {
    var ctx = g.ctx;
    var frame = o.frame || { left: 0, top: 0, right: g.w, bottom: g.h };
    var reserved = (o.avoid || []).slice();
    var placed = [];
    var gap = 4;

    function boxFor(side, px, py, tw, th) {
      if (side === 'right') return { left: px + 8, top: py - th / 2, width: tw, height: th };
      if (side === 'left') return { left: px - 8 - tw, top: py - th / 2, width: tw, height: th };
      if (side === 'above') return { left: px - tw / 2, top: py - 8 - th, width: tw, height: th };
      return { left: px - tw / 2, top: py + 8, width: tw, height: th };
    }

    function hits(box) {
      return reserved.concat(placed).some(function (b) {
        return box.left < b.left + b.width + gap && b.left < box.left + box.width + gap &&
          box.top < b.top + b.height + gap && b.top < box.top + box.height + gap;
      });
    }

    (o.entries || []).forEach(function (entry) {
      var size = Math.max(Plot.SIZE.min, entry.size || Plot.SIZE.label);
      ctx.save();
      ctx.font = '600 ' + size + 'px ' + (entry.font || Plot.FONT);
      var tw = ctx.measureText(entry.text).width;
      ctx.restore();
      var th = size * 1.25;
      var px = o.project.x(entry.at[0]);
      var py = o.project.y(entry.at[1]);
      var sides = [entry.prefer || 'right', 'right', 'above', 'below', 'left'];
      var chosen = null;

      for (var i = 0; i < sides.length && !chosen; i++) {
        var box = boxFor(sides[i], px, py, tw, th);
        var inside = box.left >= frame.left + 2 && box.left + box.width <= frame.right - 2 &&
          box.top >= frame.top + 2 && box.top + box.height <= frame.bottom - 2;
        if (inside && !hits(box)) chosen = box;
      }

      if (!chosen) {
        var fallback = boxFor(entry.prefer || 'right', px, py, tw, th);
        chosen = {
          left: Math.max(frame.left + 2, Math.min(frame.right - 2 - tw, fallback.left)),
          top: Math.max(frame.top + 2, Math.min(frame.bottom - 2 - th, fallback.top)),
          width: tw,
          height: th
        };
      }

      ctx.save();
      ctx.strokeStyle = entry.color || Plot.COLOR.muted;
      ctx.lineWidth = Plot.LINE.hair;
      ctx.globalAlpha = 0.5 * Plot.labelAlpha;
      ctx.beginPath();
      ctx.moveTo(
        Math.max(chosen.left, Math.min(chosen.left + chosen.width, px)),
        Math.max(chosen.top, Math.min(chosen.top + chosen.height, py))
      );
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.restore();

      Plot.text(ctx, entry.text, chosen.left, chosen.top + th / 2, {
        size: size,
        weight: 600,
        color: entry.color || Plot.COLOR.muted,
        font: entry.font
      });
      placed.push(chosen);
    });

    return placed;
  };

  /* contours(ctx, { nx, ny, x, y, value, levels, project, color, width })
   *
   * Marching squares over a scalar grid: real iso-lines with linear
   * interpolation, not hand-placed ellipses. `x(i)` and `y(j)` map grid
   * indices to world coordinates; `value(i, j)` samples the field. Returns
   * [{ level, segments: [[[x0,y0],[x1,y1]], ...] }] in world coordinates so a
   * caller can label a contour where it actually runs. */
  Plot.contours = function (ctx, o) {
    var levels = o.levels || [];
    var out = [];
    var table = {
      1: [['left', 'top']], 2: [['top', 'right']], 3: [['left', 'right']],
      4: [['right', 'bottom']], 5: [['left', 'top'], ['right', 'bottom']],
      6: [['top', 'bottom']], 7: [['left', 'bottom']], 8: [['bottom', 'left']],
      9: [['bottom', 'top']], 10: [['top', 'left'], ['bottom', 'right']],
      11: [['bottom', 'right']], 12: [['right', 'left']],
      13: [['right', 'top']], 14: [['top', 'left']]
    };
    levels.forEach(function (level) {
      var segs = [];
      for (var j = 0; j < o.ny - 1; j++) {
        for (var i = 0; i < o.nx - 1; i++) {
          var a = o.value(i, j), b = o.value(i + 1, j);
          var c = o.value(i + 1, j + 1), d = o.value(i, j + 1);
          var idx = (a > level ? 1 : 0) | (b > level ? 2 : 0) |
            (c > level ? 4 : 0) | (d > level ? 8 : 0);
          if (idx === 0 || idx === 15) continue;
          var x0 = o.x(i), x1 = o.x(i + 1), y0 = o.y(j), y1 = o.y(j + 1);
          function cut(va, vb, ax, ay, bx, by) {
            var t = (level - va) / ((vb - va) || 1e-9);
            return [ax + (bx - ax) * t, ay + (by - ay) * t];
          }
          var edge = {
            top: cut(a, b, x0, y0, x1, y0),
            right: cut(b, c, x1, y0, x1, y1),
            bottom: cut(d, c, x0, y1, x1, y1),
            left: cut(a, d, x0, y0, x0, y1)
          };
          (table[idx] || []).forEach(function (pair) {
            segs.push([edge[pair[0]], edge[pair[1]]]);
          });
        }
      }
      if (segs.length) {
        ctx.save();
        ctx.strokeStyle = o.color || Plot.COLOR.rule;
        ctx.lineWidth = o.width || Plot.LINE.hair;
        ctx.beginPath();
        segs.forEach(function (s) {
          ctx.moveTo(o.project.x(s[0][0]), o.project.y(s[0][1]));
          ctx.lineTo(o.project.x(s[1][0]), o.project.y(s[1][1]));
        });
        ctx.stroke();
        ctx.restore();
      }
      out.push({ level: level, segments: segs });
    });
    return out;
  };

  /* ---- Projection ------------------------------------------------------- */

  /* A colour-scale-free field: value -> a tint of one hue, so a field can show
   * magnitude without a legend key. Returns a CSS colour. */
  Plot.tint = function (base, t, alpha) {
    var rgb = Plot._rgb(base);
    var a = alpha == null ? 0.08 + 0.62 * Math.max(0, Math.min(1, t)) : alpha;
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a.toFixed(3) + ')';
  };

  Plot._rgb = function (hex) {
    var h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  };

  /* fit(g, { box, x:[min,max], y:[min,max], yUp:true, fill:false })
   *
   * Uniform scale, centred in the box, so circles stay circles and units stay
   * honest. With `fill: true` the two axes scale independently: use it when x
   * and y carry different units (seconds against a count, position against a
   * belief), where equal aspect would squeeze the plot into a strip. `k` is
   * always the uniform scale, so radii stay honest either way. */
  Plot.fit = function (g, o) {
    var box = o.box || { x: 0, y: 0, w: g.w, h: g.h };
    var x0 = o.x[0], x1 = o.x[1], y0 = o.y[0], y1 = o.y[1];
    var kx = box.w / (x1 - x0), ky = box.h / (y1 - y0);
    var k = Math.min(kx, ky);
    var fill = o.fill === true;
    var sx = fill ? kx : k, sy = fill ? ky : k;
    var padX = (box.w - sx * (x1 - x0)) / 2;
    var padY = (box.h - sy * (y1 - y0)) / 2;
    var yUp = o.yUp !== false;
    var x = function (v) { return box.x + padX + (v - x0) * sx; };
    var y = yUp
      ? function (v) { return box.y + box.h - padY - (v - y0) * sy; }
      : function (v) { return box.y + padY + (v - y0) * sy; };
    var invX = function (px) { return x0 + (px - box.x - padX) / sx; };
    var invY = yUp
      ? function (py) { return y0 + (box.y + box.h - padY - py) / sy; }
      : function (py) { return y0 + (py - box.y - padY) / sy; };
    return { x: x, y: y, invX: invX, invY: invY, k: k, box: box };
  };

  /* ---- Axes ------------------------------------------------------------- */

  /* Nice tick values, 1/2/2.5/5 x 10^n. */
  Plot.ticks = function (min, max, count) {
    var span = max - min;
    if (!(span > 0)) return [min];
    var raw = span / Math.max(1, count || 4);
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var norm = raw / mag;
    var step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    var out = [];
    var start = Math.ceil(min / step) * step;
    for (var v = start; v <= max + step * 1e-6; v += step) {
      out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toFixed(10));
    }
    return out;
  };

  Plot.fmt = function (v, step) {
    if (Math.abs(v) < 1e-9) return '0';
    var s = step == null ? null : (Math.abs(step) < 1 ? Math.min(3, -Math.floor(Math.log(Math.abs(step)) / Math.LN10)) : 0);
    var str = s == null ? String(+v.toPrecision(3)) : v.toFixed(s);
    return str;
  };

  /* axes(g, { box, x, y, xTicks, yTicks, xLabel, yLabel, grid })
   *
   * Draws the paper-plate frame: hairline grid, 1px axis lines, 12px tick
   * labels, 13px axis titles carrying units. No legend: series are named at
   * the data, not in a box. */
  Plot.axes = function (g, o) {
    var ctx = g.ctx;
    var box = o.box || { x: 44, y: 22, w: g.w - 66, h: g.h - 62 };
    var p = Plot.fit(g, { box: box, x: o.x, y: o.y, yUp: o.yUp, fill: o.fill });
    var xt = Plot.ticks(o.x[0], o.x[1], o.xTicks || 4);
    var yt = Plot.ticks(o.y[0], o.y[1], o.yTicks || 4);
    var xLabel = o.xLabel || '';
    var yLabel = o.yLabel || '';

    /* The frame hugs the data extent, not the outer box, so a plot that
       letterboxes inside its box still has its axis on its data. */
    var left = Math.min(p.x(o.x[0]), p.x(o.x[1]));
    var right = Math.max(p.x(o.x[0]), p.x(o.x[1]));
    var top = Math.min(p.y(o.y[0]), p.y(o.y[1]));
    var bottom = Math.max(p.y(o.y[0]), p.y(o.y[1]));
    p.frame = { left: left, right: right, top: top, bottom: bottom };

    ctx.save();

    if (o.grid === true) {
      ctx.strokeStyle = Plot.COLOR.grid;
      ctx.lineWidth = Plot.LINE.hair;
      xt.forEach(function (v) {
        var px = Math.round(p.x(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, bottom); ctx.stroke();
      });
      yt.forEach(function (v) {
        var py = Math.round(p.y(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
      });
    }

    ctx.strokeStyle = Plot.COLOR.rule;
    ctx.lineWidth = Plot.LINE.hair;
    ctx.beginPath();
    ctx.moveTo(left, Math.round(bottom) + 0.5);
    ctx.lineTo(right, Math.round(bottom) + 0.5);
    ctx.moveTo(Math.round(left) - 0.5, top);
    ctx.lineTo(Math.round(left) - 0.5, bottom);
    ctx.stroke();

    xt.forEach(function (v) {
      var px = Math.round(p.x(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(px, bottom); ctx.lineTo(px, bottom + 4); ctx.stroke();
    });
    yt.forEach(function (v) {
      var py = Math.round(p.y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(left - 4, py); ctx.lineTo(left, py); ctx.stroke();
    });

    var xStep = xt.length > 1 ? Math.abs(xt[1] - xt[0]) : 1;
    var yStep = yt.length > 1 ? Math.abs(yt[1] - yt[0]) : 1;
    xt.forEach(function (v) {
      Plot.text(ctx, Plot.fmt(v, xStep), p.x(v), bottom + 9, {
        size: Plot.SIZE.tick, color: Plot.COLOR.tick, align: 'center', baseline: 'top'
      });
    });
    yt.forEach(function (v) {
      Plot.text(ctx, Plot.fmt(v, yStep), left - 7, p.y(v), {
        size: Plot.SIZE.tick, color: Plot.COLOR.tick, align: 'right'
      });
    });

    if (xLabel) {
      Plot.text(ctx, xLabel, right, g.h - 2, {
        size: Plot.SIZE.label, color: Plot.COLOR.muted, align: 'right', baseline: 'bottom'
      });
    }
    if (yLabel) {
      Plot.text(ctx, yLabel, left, 4, {
        size: Plot.SIZE.label, color: Plot.COLOR.muted, align: 'left', baseline: 'top'
      });
    }

    ctx.restore();
    return p;
  };

  /* ---- Accessibility ---------------------------------------------------- */

  /* Names a canvas and gives it fallback text. The label should state the claim
   * in words; the fallback describes the drawing for a reader without canvas
   * support. Re-call it after a change worth announcing. */
  Plot.describe = function (canvas, label, fallback) {
    canvas.setAttribute('role', 'img');
    if (label) canvas.setAttribute('aria-label', label);
    if (fallback && !canvas.textContent.trim()) canvas.textContent = fallback;
  };

  global.Plot = Plot;
})(globalThis);

export const Plot = globalThis.Plot;
