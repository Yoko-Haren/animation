// Afterlight, episode one. Picture and sound use the same 30 fps clock.
const GOLD = '#ffd4a5', PAPER = '#f4ebdb', DUST = '#b7becd';
const FLASH_TIME = 13.2;
const COAST_CAM = {x: W / 2, y: H / 2, z: 1};
const shots = [
    ['coast', 0], ['notebook', 150], ['flash', 300], ['post', 396],
    ['lunar-limb', 510], ['moon', 618], ['earth-limb', 720], ['solar', 864],
    ['galaxy-wide', 1170], ['galaxy-detail', 1320], ['writing', 1500], ['home', 1800],
];
const cuts = [...shots.map(([, frame]) => frame), 2100];

function fillPath(x, points, color) {
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(...points[0]);
    for (const point of points.slice(1)) x.lineTo(...point);
    x.closePath();
    x.fill();
}

function line(x, ax, ay, bx, by, color, width = 1) {
    x.strokeStyle = color;
    x.lineWidth = width;
    x.beginPath();
    x.moveTo(ax, ay);
    x.lineTo(bx, by);
    x.stroke();
}

function gradient(x, ax, ay, bx, by, stops) {
    const ramp = x.createLinearGradient(ax, ay, bx, by);
    for (const [offset, color] of stops) ramp.addColorStop(offset, color);
    return ramp;
}

function glow(x, cx, cy, radius, color) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    x.fillStyle = g;
    x.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

function letters(x, text, px, py, size, color = PAPER, weight = 500, align = 'left') {
    x.fillStyle = color;
    x.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
    x.textAlign = align;
    x.textBaseline = 'alphabetic';
    x.fillText(text, px, py);
}

const afterlightStars = (() => {
    const random = rng(626);
    return Array.from({length: 380}, () => [random() * W, random() * H, random(), random()]);
})();

function skyStars(x, t, amount, ceiling = H) {
    for (const [sx, sy, brightness, size] of afterlightStars) {
        if (sy >= ceiling) continue;
        x.globalAlpha = amount * (.13 + .72 * brightness) * (.91 + .09 * Math.sin(t * 1.15 + sy));
        x.fillStyle = brightness > .84 ? '#f8dec9' : '#c4d3eb';
        const r = size > .96 ? 2 : 1;
        x.fillRect(sx, sy, r, r);
    }
    x.globalAlpha = 1;
}

function surfaceNoise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = ease(x - ix), fy = ease(y - iy);
    function grid(gx, gy) {
        let n = Math.imul(gx + seed, 374761393) + Math.imul(gy - seed, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    return lerp(lerp(grid(ix, iy), grid(ix + 1, iy), fx), lerp(grid(ix, iy + 1), grid(ix + 1, iy + 1), fx), fy);
}

function surface(x, y, seed) {
    return .56 * surfaceNoise(x * 6, y * 6, seed) + .27 * surfaceNoise(x * 15, y * 15, seed) +
        .12 * surfaceNoise(x * 36, y * 36, seed) + .05 * surfaceNoise(x * 91, y * 91, seed);
}

const moonCraters = (() => {
    const random = rng(569);
    return Array.from({length: 38}, () => [random() * 2.8 - 1.4, random() * 2.8 - 1.4,
        .027 + Math.pow(random(), 3) * .155, .45 + random() * .55]);
})();

function lunarRelief(longitude, latitude) {
    let relief = 0;
    for (const [cx, cy, radius, depth] of moonCraters) {
        const dx = longitude - cx, dy = latitude - cy;
        if (Math.abs(dx) >= radius * 1.2 || Math.abs(dy) >= radius * 1.2) continue;
        const r = Math.hypot(dx, dy) / radius;
        const slope = dy / radius * .31 + dx / radius * .95;
        const rim = 1 - ease(seg(Math.abs(r - 1), .03, .19));
        relief += depth * (rim * (.13 + slope * .34) - (1 - ease(seg(r, .47, .95))) * .15);
    }
    return relief;
}

function buildGlobe(kind) {
    const size = 640, image = mk(size, size), x = image.getContext('2d');
    const pixels = x.createImageData(size, size);
    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
            const u = (col + .5) / (size / 2) - 1, v = (row + .5) / (size / 2) - 1;
            const rr = u * u + v * v;
            if (rr >= 1) continue;
            const z = Math.sqrt(1 - rr);
            const longitude = Math.atan2(u, z), latitude = Math.asin(v);
            const terrain = surface(longitude, latitude, 43);
            const edge = Math.pow(1 - z, 3);
            const key = (row * size + col) * 4;
            let rgb;
            if (kind === 'sun') {
                const granules = surface(longitude * 1.7 + terrain * .18, latitude * 1.15, 8);
                const hot = clamp(.16 + granules * .93 + z * .32);
                rgb = [255, 86 + hot * 143, 27 + hot * 155];
            } else if (kind === 'moon') {
                const illumination = clamp(u * .82 + v * .21 - z * .61);
                const maria = Math.pow(surface(longitude * .4, latitude * .44, 99), 2);
                const relief = lunarRelief(longitude, latitude);
                const value = (15 + illumination * 289) * (.6 + .37 * terrain - .27 * maria + relief);
                rgb = [value + 8, value + 8, value + 20];
            } else {
                const lit = clamp(u * .95 - v * .18 + z * .33);
                const mass = surface(longitude * .60 + .5, latitude * .67 - .1, 3);
                const greens = ease(seg(mass, .48, .60));
                const clouds = ease(seg(surface(longitude * .71 + latitude * .23, latitude * 1.35, 112), .52, .72));
                rgb = [
                    7 + lit * (22 + greens * 95 + clouds * 135) + edge * lit * 26,
                    15 + lit * (63 + greens * 64 + clouds * 125) + edge * lit * 66,
                    28 + lit * (134 - greens * 33 + clouds * 92) + edge * lit * 100,
                ];
            }
            pixels.data.set([...rgb, 255 * clamp((1 - Math.sqrt(rr)) * size / 2)], key);
        }
    }
    x.putImageData(pixels, 0, 0);
    return image;
}

const globes = {moon: buildGlobe('moon'), earth: buildGlobe('earth'), sun: buildGlobe('sun')};

function globe(x, kind, cx, cy, radius) {
    x.drawImage(globes[kind], cx - radius, cy - radius, radius * 2, radius * 2);
}

function makeGalaxy() {
    const image = mk(1280, 624), x = image.getContext('2d');
    x.translate(640, 312);
    x.scale(1.31, .43);
    glow(x, 0, 0, 445, '#6b78a266');
    glow(x, 0, 0, 290, '#c6a8b785');
    glow(x, 0, 0, 155, '#f2c6a6b7');
    glow(x, -5, -7, 75, '#ffe4c2f3');
    const random = rng(8313);
    for (let i = 0; i < 28600; i++) {
        const angle = random() * Math.PI * 2;
        const r = Math.pow(random(), 1.65) * 424;
        const arm = .47 + .53 * Math.pow(Math.cos(angle * 1.02 - Math.log(1 + r / 20) * 3.4), 2);
        const flicker = random();
        const px = Math.cos(angle) * r, py = Math.sin(angle) * r;
        const nearSide = ease(seg(r, 70, 190)) * (1 - ease(seg(r, 300, 415))) * ease(seg(py, 0, 38));
        const spiralDust = surfaceNoise(px / 43 + angle, py / 18, 125);
        const armContrast = arm * (1 - nearSide * ease(seg(spiralDust, .30, .60)) * .88);
        x.globalAlpha = (.08 + flicker * .44) * (1 - r / 510) * armContrast;
        x.fillStyle = r < 113 ? '#ffe4c0' : (flicker > .59 ? '#d2bce1' : '#7f96d1');
        const size = flicker > .988 ? 1.45 : .68;
        x.fillRect(px, py, size, size * 2.1);
    }
    x.globalAlpha = 1;
    for (const radius of [131, 192, 257]) {
        x.save();
        x.globalCompositeOperation = 'destination-out';
        x.strokeStyle = '#0000003a';
        x.lineWidth = 10;
        x.beginPath();
        x.ellipse(0, -5, radius, radius * .84, -.18, .22, Math.PI - .18);
        x.stroke();
        x.restore();
    }
    return image;
}

const andromeda = makeGalaxy();
const coastWaves = (() => {
    const random = rng(231);
    return Array.from({length: 175}, () => [random(), random(), random(), random()]);
})();

function coastSky(x, t, dawn) {
    x.fillStyle = gradient(x, 0, 0, 0, 850, [
        [0, dawn ? '#101a33' : '#0b1329'], [.38, dawn ? '#293451' : '#17243c'],
        [.69, dawn ? '#a96767' : '#46405b'], [.85, dawn ? '#e69272' : '#a76468'], [1, '#edac86'],
    ]);
    x.fillRect(-600, -600, 1920, 2200);
    glow(x, 669, 569, 485, dawn ? '#ffc6917a' : '#ff93712b');
    skyStars(x, t, dawn ? .15 : .53, 470);
    globe(x, 'moon', 490, 351, dawn ? 24 : 26);
    for (let i = 0; i < 10; i++) {
        const by = 425 + i * 12;
        const drift = Math.sin(t * .06 + i) * 15;
        line(x, 400 + i * 9 + drift, by, 634 + i * 15 + drift, by - 7, '#d89b971e', 1.5);
    }
}

function sea(x, t, dawn) {
    x.fillStyle = gradient(x, 0, 477, 0, 1050, [[0, dawn ? '#746076' : '#414661'], [.31, '#272f4e'], [1, '#121b32']]);
    x.fillRect(-600, 542, 1920, 710);
    for (const [px, py, length, strength] of coastWaves) {
        const depth = Math.pow(py, 1.8), y = 543 + depth * 478;
        const sx = px * 1110 - 160 + Math.sin(t * (.16 + strength * .12) + px * 21) * (2 + 12 * depth);
        const span = (12 + length * 142) * (.16 + depth);
        x.globalAlpha = (.09 + .26 * strength) * (.76 + .24 * Math.sin(t * .75 + py * 30));
        line(x, sx, y, sx + span, y + 1, px > .66 ? '#c9979b' : '#7d96a9', .65 + depth * 1.65);
    }
    x.globalAlpha = 1;
    fillPath(x, [[-400,542],[-40,532],[26,520],[55,493],[99,505],[131,517],[200,534],[288,545],[-400,551]], '#313148');
    fillPath(x, [[-400,644],[-125,621],[-23,593],[34,621],[86,618],[125,634],[184,645],[231,665],[-400,697]], '#20283e');
    fillPath(x, [[-400,794],[-110,751],[-2,728],[87,735],[160,756],[230,775],[319,800],[212,918],[-400,1020]], '#131d31');
}

function rail(x, dawn, writing) {
    fillPath(x, [[-300,938],[790,782],[1050,1470],[-350,1510]], '#10182a');
    fillPath(x, [[-100,1126],[456,917],[886,868],[1130,1350],[-120,1450]], '#171f34');
    line(x, -160, 1106, 774, 845, '#31394f', 2);
    for (const [px, py, height] of [[94,823,180],[365,794,160],[552,769,145],[694,754,136]]) {
        x.fillStyle = '#171d31';
        x.fillRect(px, py, 11, height);
        line(x, px + 10, py + 7, px + 10, py + height - 3, '#635365', 1.5);
    }
    fillPath(x, [[-100,848],[820,735],[821,745],[-100,860]], '#1b2339');
    const highlight = gradient(x, -50, 842, 800, 736, [
        [0, '#564e64'], [.59, '#66556a'], [.75, dawn ? '#ffcb9f' : '#c48573'],
        [.88, dawn ? '#ffcea0' : '#ffe0aa'], [1, '#967077'],
    ]);
    line(x, -100, 848, 820, 735, highlight, dawn ? 2.6 : 1.6);
    fillPath(x, [[335,853],[476,827],[523,854],[380,887]], writing ? '#4a4352' : '#36374b');
    fillPath(x, [[380,887],[523,854],[519,913],[381,945]], '#242739');
    fillPath(x, [[335,853],[380,887],[381,945],[335,906]], '#1b2233');
    line(x, 380, 885, 523, 853, '#676479', 1.8);
}

const observer = {x: 281, y: 803, s: .415};
const dawnObserver = {...HERO, skin: '#e3d2cb', cloth: '#ce665e', hood: '#9c4e55'};
const flashRest = [363, 850], flashAim = [360, 812];
const noteOrigin = [400, 851], post = [556, 779];

function flashPosition(t) {
    const lift = ease(seg(t, 11.6, 12.93)) * (1 - ease(seg(t, 17, 17.7)));
    return [lerp(flashRest[0], flashAim[0], lift), lerp(flashRest[1], flashAim[1], lift)];
}

function notebook(x, t) {
    const writing = ease(seg(t, 51.3, 55.5));
    x.save();
    x.translate(...noteOrigin);
    x.transform(1, -.16, .58, .81, 0, 0);
    x.fillStyle = '#171927';
    x.fillRect(-12, -19, 126, 62);
    x.fillStyle = '#ddd0b4';
    x.fillRect(-9, -21, 117, 58);
    x.fillStyle = '#f3e2bc';
    x.fillRect(-6, -23, 116, 57);
    for (let i = 0; i < 5; i++) line(x, -5, -12 + i * 9, 109, -12 + i * 9, '#b3a38b69', .42);
    for (let i = 0; i < 6; i++) line(x, -11, -17 + i * 8.5, -2, -17 + i * 8.5, '#32374a', 1.5);
    letters(x, 'WHEN DID IT LEAVE?', 4, 0, 10.1, '#35354b', 700);
    if (writing > 0) {
        x.save();
        x.beginPath();
        x.rect(3, 6, 103 * writing, 27);
        x.clip();
        letters(x, '≈ 8 MIN 20 SEC', 4, 16, 10.3, '#6e3a41', 700);
        letters(x, 'EARLIER', 4, 28, 9, '#6e3a41', 600);
        x.restore();
    }
    x.restore();
}

function flashlight(x, px, py, on) {
    x.save();
    x.translate(px, py);
    x.rotate(-.16);
    x.fillStyle = '#182032';
    x.beginPath();
    x.roundRect(-15, -4, 29, 8, 2.5);
    x.fill();
    line(x, -11, -4, 7, -4, '#636676', 1.5);
    x.fillStyle = on ? '#fff0c8' : '#9191a0';
    x.fillRect(10, -5.5, 4.2, 11);
    x.restore();
}

function drawLand(t, camera, shot) {
    const dawn = shot === 'writing' || shot === 'home';
    const x = layer('coast', camera, 1);
    coastSky(x, t, dawn);
    sea(x, t, dawn);
    rail(x, dawn, shot === 'writing');
    notebook(x, t);
    const lit = t >= FLASH_TIME && t < 17;
    const flash = flashPosition(t);
    const touchFlash = ease(seg(t, 11, 11.6)) * (1 - ease(seg(t, 17, 17.5)));
    const pose = {
        ...observer,
        mouth: .28 + .15 * ease(seg(t, 59, 64)),
        breath: t * 2.4,
        look: .63,
        lookY: kf(t, [[0,-.2],[5,.42],[10,.2],[17,-.65],[59,.58],[60,-.2]]),
        tilt: kf(t, [[0,-.10],[5,.12],[10,.08],[17,-.16],[50,.12],[59,.12],[61,-.11]]),
        blink: blinkAt(t, [2.9, 9.6, 15.4, 52, 58.1, 65.3]),
    };
    const hand = [lerp(321, flash[0] - 4, touchFlash), lerp(884, flash[1] + 2, touchFlash)];
    if (shot === 'writing') {
        // Frame the writing hand as a foreground insert, from the same side of the rail.
        const gesture = ease(seg(t, 50.45, 51.3)) * (1 - ease(seg(t, 55.5, 56.55)));
        if (gesture > .01) {
            const progress = ease(seg(t, 51.3, 55.5));
            const px = progress < .65 ? lerp(411, 485, progress / .65) : lerp(420, 461, (progress - .65) / .35);
            const py = 867 - (px - 411) * .16 + (progress >= .65 ? 10 : 0) + (1 - gesture) * 40;
            const grip = [px - 11, py + 17];
            limb(x, [317, 923], grip, 23, 15, '#c85858');
            line(x, grip[0] - 6, grip[1] + 4, px, py, '#765249', 3);
            x.fillStyle = '#e9c699';
            x.beginPath();
            x.ellipse(...grip, 8, 4.6, -.8, 0, Math.PI * 2);
            x.fill();
        }
    } else if (shot !== 'notebook' && shot !== 'post') {
        pose.hands = {r: w2l(pose, hand)};
        pose.showH = {r: touchFlash > .12};
        actor(x, 'observer', dawn ? HERO : dawnObserver, pose, camera, dawn ? '#ffd09b' : '#c88d91', 1);
        if (touchFlash >= .98) contact('flashlight', h2w(pose, 'r'), [flash[0] - 4, flash[1] + 2]);
    }
    flashlight(x, ...flash, lit);
    if (lit) {
        x.save();
        x.beginPath();
        x.rect(post[0] - 4, post[1] - 4, 13, 39);
        x.clip();
        glow(x, post[0], post[1] + 7, 19, '#fff1b7');
        x.restore();
    }
    comp([['coast']]);
}

function space(t) {
    const x = layer('space');
    x.fillStyle = gradient(x, 0, 0, 580, H, [[0,'#080e20'],[.5,'#10162b'],[1,'#090e1d']]);
    x.fillRect(0, 0, W, H);
    skyStars(x, t, .7);
    return x;
}

function drawLunarLimb(t, u) {
    const x = space(t);
    x.save();
    x.translate(lerp(29, 48, u), lerp(706, 675, u));
    x.rotate(-.23);
    globe(x, 'moon', 0, 0, lerp(618, 587, u));
    x.restore();
    comp([['space']]);
}

function drawMoon(t, u) {
    const x = space(t);
    globe(x, 'moon', lerp(355, 389, u), lerp(562, 547, u), lerp(208, 184, u));
    comp([['space']]);
}

function drawEarthLimb(t, u) {
    const x = space(t);
    const cx = lerp(110, 135, u), cy = lerp(1003, 960, u), radius = lerp(648, 621, u);
    glow(x, 728, 389, 408, '#eab07667');
    glow(x, cx + 310, cy - 437, 329, '#336cd188');
    x.save();
    x.translate(cx, cy);
    x.rotate(-.38);
    globe(x, 'earth', 0, 0, radius);
    x.strokeStyle = gradient(x, -360, 0, 505, -320, [[0,'#0d1e3450'],[.51,'#3b8bcc9a'],[1,'#ffe3b9eb']]);
    x.lineWidth = 3.4;
    x.beginPath();
    x.arc(0, 0, radius - 1, -Math.PI * .54, .27);
    x.stroke();
    x.restore();
    comp([['space']]);
}

function drawSolar(t) {
    const x = space(t);
    const earthX = 167, earthY = 625, sunX = 608, sunY = 559;
    const source = [sunX - 102, sunY + 25], arrival = [earthX + 40, earthY - 9];
    const travel = ease(seg(t, 31.05, 35.25));
    const mx = lerp(source[0], arrival[0], travel), my = lerp(source[1], arrival[1], travel);
    glow(x, sunX, sunY, 281, '#fc8b5863');
    line(x, ...source, ...arrival, '#98889f82', 1.7);
    line(x, ...source, mx, my, '#ffc38cba', 2);
    if (travel > 0) line(x, mx, my, Math.min(mx + 20, source[0]), my - 2, GOLD, 5);
    if (travel >= .96) glow(x, ...arrival, 55, '#ffcb855d');
    globe(x, 'earth', earthX, earthY, 43);
    globe(x, 'sun', sunX, sunY, 105);
    comp([['space']]);
}

function drawGalaxy(t, u, close) {
    const x = space(t);
    const z = close ? lerp(1.23, 1.41, u) : lerp(.62, .76, u);
    x.save();
    x.translate(close ? lerp(296, 231, u) : lerp(374, 353, u), close ? lerp(613, 643, u) : lerp(509, 523, u));
    x.rotate(close ? -.36 : -.48);
    x.scale(z, z);
    x.drawImage(andromeda, -andromeda.width / 2, -andromeda.height / 2);
    x.restore();
    comp([['space']]);
}

const captions = [
    [.64, 4.86, 'The light from this sunrise left\nthe Sun about eight minutes ago.'],
    [5.34, 9.62, 'We can measure\nhow long light takes to travel.'],
    [10.62, 13.12, 'I click a flashlight.'],
    [13.37, 16.55, 'The light seems to reach\nthe post instantly.'],
    [17.57, 23.44, 'Moonlight takes about 1.3 seconds\nto reach us from the Moon.'],
    [24.64, 29.26, 'The sunlight reaching Earth\nhas a much longer trip.'],
    [30.58, 36.90, 'From the Sun to Earth,\nit takes about 8 minutes and 20 seconds.'],
    [39.58, 43.34, 'Now look at\nthe Andromeda galaxy.'],
    [43.37, 49.44, 'That light has been traveling for\nroughly 2.5 million years.'],
    [50.59, 57.48, 'Each image shows what a place\nlooked like when its light left.'],
    [60.61, 63.42, 'I came to watch the sunrise.'],
    [63.6, 67.54, 'I ended up looking\neight minutes into the past.'],
];
window.AFTERLIGHT_CAPTIONS = captions;
window.AFTERLIGHT_SUBTITLES = true;

function readout(label, value, qualifier, opacity = 1) {
    ctx.save();
    ctx.globalAlpha = opacity;
    line(ctx, 63, 884, 119, 884, GOLD, 2);
    letters(ctx, label, 63, 929, 25, DUST, 500);
    letters(ctx, value, 60, 997, value.length > 15 ? 55 : 65, PAPER, 320);
    if (qualifier) letters(ctx, qualifier, 63, 1040, 21, '#c1aeb3', 500);
    ctx.restore();
}

function overlay(t, shot) {
    const name = shots[shot][0];
    if (name === 'coast' || name === 'home') {
        const opacity = name === 'coast' ? ease(seg(t, .18, 1.25)) : ease(seg(t, 66.4, 68.3));
        ctx.save();
        ctx.globalAlpha = opacity;
        line(ctx, 64, 158, 114, 158, GOLD, 2);
        letters(ctx, 'AFTERLIGHT', 63, 198, 29, GOLD, 620);
        if (name === 'coast') {
            letters(ctx, 'The Sunrise Is', 59, 267, 54, PAPER, 330);
            letters(ctx, 'Eight Minutes Old', 59, 328, 54, PAPER, 330);
        }
        ctx.restore();
    }
    if (name === 'moon') readout('Moon → Earth', '≈ 1.3 seconds', null, ease(seg(t, 20.6, 21.3)));
    if (name === 'solar') {
        const alpha = ease(seg(t, 28.8, 29.4));
        ctx.save();
        ctx.globalAlpha = alpha;
        letters(ctx, 'Earth', 164, 718, 22, DUST, 500, 'center');
        letters(ctx, 'Sun', 610, 710, 22, GOLD, 500, 'center');
        ctx.restore();
        readout('Sun → Earth', t >= 35.15 ? '≈ 8 min 20 sec' : '', 'Diagram · distance and time compressed', alpha);
    }
    if (name === 'galaxy-detail' || name === 'galaxy-wide') {
        readout('Andromeda → Earth', '≈ 2.5 million years', 'Illustration', ease(seg(t, 42.9, 44.0)));
    }
    const cue = window.AFTERLIGHT_SUBTITLES && captions.find(([start, end]) => t >= start && t < end);
    if (!cue) return;
    const parts = cue[2].split('\n');
    ctx.save();
    ctx.font = '600 26px "Segoe UI", system-ui, sans-serif';
    const width = Math.max(...parts.map((part) => ctx.measureText(part).width));
    const top = 1138 - (parts.length - 1) * 33;
    ctx.fillStyle = '#080d18d5';
    ctx.beginPath();
    ctx.roundRect((W - width) / 2 - 15, top - 30, width + 30, parts.length * 33 + 9, 7);
    ctx.fill();
    parts.forEach((part, index) => letters(ctx, part, W / 2, top + index * 33, 26, PAPER, 600, 'center'));
    ctx.restore();
}

const FILM = {
    dur: 70,
    cuts,
    fadeIn: .42,
    fadeOut: .63,
    cam(shot, u) {
        const name = shots[shot][0];
        if (name === 'notebook') return {x: 455 + u * 5, y: 859 - u * 2, z: 4.11 + u * .14};
        if (name === 'flash') return {x: lerp(372, 393, ease(u)), y: 796 - u * 8, z: 2.24};
        if (name === 'post') return {x: 552 + u * 5, y: 787 - u * 7, z: 5.05 - u * .23};
        if (name === 'writing') return {x: 457 - u * 4, y: 866 + u * 3, z: 4.10 - u * .15};
        if (name === 'home') return {...COAST_CAM, z: 1 + ease(u) * .045};
        return COAST_CAM;
    },
    draw(t, camera, shot, u) {
        const name = shots[shot][0];
        switch (name) {
            case 'lunar-limb': drawLunarLimb(t, u); break;
            case 'moon': drawMoon(t, u); break;
            case 'earth-limb': drawEarthLimb(t, u); break;
            case 'solar': drawSolar(t); break;
            case 'galaxy-wide': drawGalaxy(t, u, false); break;
            case 'galaxy-detail': drawGalaxy(t, u, true); break;
            default: drawLand(t, camera, name);
        }
    },
    overlay,
    warm(t) { return t >= 50 ? .62 : 0; },
};

say(5.74, 'paper');
say(FLASH_TIME, 'switch');
say(51.32, 'pencil');
