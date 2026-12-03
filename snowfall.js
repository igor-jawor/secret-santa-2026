(function () {
  'use strict';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(canvas, document.body.firstChild);
  var ctx = canvas.getContext('2d');

  var width = 0, height = 0, dpr = 1, flakes = [];
  var mouse = { x: -9999, y: -9999, vx: 0, active: false };
  var lastMove = 0;
  var REPEL_RADIUS = 110;

  function makeFlake(randomY) {
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -10,
      r: 1 + Math.random() * 3.2,
      vy: 0.4 + Math.random() * 0.9,
      vx: 0,
      push: 0,
      drift: Math.random() * Math.PI * 2,
      driftSpeed: 0.2 + Math.random() * 0.6,
      alpha: 0.5 + Math.random() * 0.5
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var count = Math.min(160, Math.floor((width * height) / 9000));
    flakes = [];
    for (var i = 0; i < count; i++) flakes.push(makeFlake(true));
  }

  function onMove(e) {
    var now = performance.now();
    var dt = Math.max(now - lastMove, 1);
    lastMove = now;
    mouse.vx = (e.clientX - mouse.x) / dt;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  }

  function onLeave() {
    mouse.active = false;
    mouse.x = mouse.y = -9999;
    mouse.vx = 0;
  }

  function step() {
    ctx.clearRect(0, 0, width, height);
    var windFromMouse = mouse.active ? Math.max(-1, Math.min(1, mouse.vx * 0.6)) : 0;
    mouse.vx *= 0.9;

    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.drift += 0.01 * f.driftSpeed;
      f.vx += (Math.sin(f.drift) * 0.15 + windFromMouse * 0.3 - f.vx) * 0.05;

      // The cursor pushes nearby flakes away; the push decays back to the flake's own fall speed.
      if (mouse.active) {
        var dx = f.x - mouse.x, dy = f.y - mouse.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < REPEL_RADIUS * REPEL_RADIUS && d2 > 0.01) {
          var d = Math.sqrt(d2);
          var force = (1 - d / REPEL_RADIUS) * 1.8;
          f.vx += (dx / d) * force;
          f.push += (dy / d) * force * 0.5;
        }
      }
      f.push *= 0.95;
      f.x += f.vx;
      f.y += f.vy + f.push;

      if (f.y > height + 10) { flakes[i] = makeFlake(false); continue; }
      if (f.x > width + 10) f.x = -10;
      if (f.x < -10) f.x = width + 10;

      ctx.beginPath();
      ctx.fillStyle = 'rgba(255,255,255,' + f.alpha + ')';
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(step);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('mouseleave', onLeave);
  resize();
  requestAnimationFrame(step);
})();
