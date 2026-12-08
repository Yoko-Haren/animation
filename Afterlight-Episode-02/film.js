// Episode 02. Observatory at the coast, a fixed workbench, and explanatory space views.
const GOLD = '#f1c48c', WHITE = '#f1e8db', COOL = '#a6b8cf';
const SHOTS = [
    ['coast', 0], ['look', 120], ['room', 240], ['switch', 390],
    ['half-lit', 510], ['crescent', 690], ['turn', 870], ['match', 1050],
    ['orbit', 1200], ['compare', 1470], ['return', 1650], ['end', 1830],
];
const CUTS = [...SHOTS.map(([, f]) => f), 1980];
const COAST_CAM = {x: 360, y: 640, z: 1};
const observer = {...HERO, skin: '#e7d6cd', hand: '#e7d6cd', cloth: '#d26b60', hood: '#9e5155'};
const cues = [
    [.45, 3.85, 'Where did the rest of the Moon go?'],
    [4.25, 7.6, 'Last time, it looked almost round.'],
    [8.5, 12.75, 'I brought a ball and a lamp\nto see what changed.'],
    [13.4, 16.7, 'The lamp plays the part of the Sun.'],
    [17.25, 22.45, 'It lights one half of the ball.\nThe other half is in darkness.'],
    [23.25, 28.5, 'From this angle, I see\njust a sliver of the bright side.'],
    [29.25, 34.55, 'Move around the ball,\nand more of that bright half comes into view.'],
    [35.35, 39.5, 'The Moon works the same way.'],
    [40.35, 48.5, 'As the Moon orbits Earth,\nwe see more or less of its sunlit half.'],
    [49.5, 54.65, 'A crescent, a half Moon, a full Moon.'],
    [55.35, 60.5, 'The whole Moon is still up there.'],
    [61.4, 65.15, 'We just see a different amount of light.'],
];
const reference = document.getElementById('coast-reference');

function type(x, words, px, py, size, color = WHITE, weight = 500, align = 'left') {
    x.fillStyle = color;
    x.font = weight + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
    x.textAlign = align;
    x.textBaseline = 'alphabetic';
    x.fillText(words, px, py);
}

function pathFill(x, points, style) {
    x.fillStyle = style;
    x.beginPath();
    points.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py));
    x.closePath();
    x.fill();
}

function stroke(x, ax, ay, bx, by, color, width = 1) {
    x.beginPath();
    x.strokeStyle = color;
    x.lineWidth = width;
    x.moveTo(ax, ay);
    x.lineTo(bx, by);
    x.stroke();
}

function gradient(x, ax, ay, bx, by, stops) {
    const g = x.createLinearGradient(ax, ay, bx, by);
    stops.forEach(([pos, color]) => g.addColorStop(pos, color));
    return g;
}

function glow(x, px, py, radius, color) {
    const g = x.createRadialGradient(px, py, 0, px, py, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    x.fillStyle = g;
    x.fillRect(px-radius, py-radius, radius*2, radius*2);
}

const stars = (() => {
    const r = rng(9032);
    return Array.from({length: 220}, () => [r() * W, r() * H, r(), r()]);
})();

function space(t) {
    const x = layer('space');
    x.fillStyle = gradient(x, 0, 0, W, H, [[0, '#090e1e'], [.5, '#15192c'], [1, '#0b1122']]);
    x.fillRect(0, 0, W, H);
    for (const [px, py, a, b] of stars) {
        x.globalAlpha = (.12 + a * .60) * (.91 + Math.sin(t * .15 + py) * .09);
        x.fillStyle = b > .67 ? '#ead8cd' : '#a4b5d3';
        x.fillRect(px + Math.sin(t * .093) * b * 7, py, b > .965 ? 1.6 : .85, b > .965 ? 1.6 : .85);
    }
    x.globalAlpha = 1;
    return x;
}

function noise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    function at(px, py) {
        let v = Math.imul(px + seed, 374761393) + Math.imul(py - seed, 668265263);
        v = Math.imul(v ^ (v >>> 13), 1274126177);
        return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
    }
    const tx = ease(x - ix), ty = ease(y - iy);
    return lerp(lerp(at(ix,iy),at(ix+1,iy),tx), lerp(at(ix,iy+1),at(ix+1,iy+1),tx), ty);
}

const SIZE = 416;
const lunarCraterFields = (() => {
    const q = rng(2313);
    return Array.from({length: 49}, () => [q()*1.9-.95, q()*1.9-.95, .025 + q()**3*.128, .24+q()*.65]);
})();
const normals = {u: new Float32Array(SIZE**2), v: new Float32Array(SIZE**2),
    z: new Float32Array(SIZE**2), lunar: new Float32Array(SIZE**2), land: new Float32Array(SIZE**2)};

function surfaceFields() {
    for (let row = 0; row < SIZE; row++) {
        for (let col = 0; col < SIZE; col++) {
            const i = row * SIZE + col;
            const u = (col + .5) / (SIZE / 2) - 1, v = (row + .5) / (SIZE / 2) - 1;
            const z = Math.sqrt(Math.max(0, 1-u*u-v*v));
            if (!z) continue;
            normals.u[i] = u; normals.v[i] = v; normals.z[i] = z;
            const macula = noise(u*4, v*4, 27), texture = noise(u*19, v*19, 71);
            let shade = .59 + macula * .22 + texture * .13 + noise(u*77, v*77, 18) * .08;
            shade -= .19 * ease(seg(noise(u*4.6+5, v*3.9, 98), .50, .74));
            for (const [x, y, r, depth] of lunarCraterFields) {
                if (Math.abs(u-x) > r*1.17 || Math.abs(v-y) > r*1.17) continue;
                const d = Math.hypot(u-x, v-y) / r;
                const rim = 1 - ease(seg(Math.abs(d-1), .01, .18));
                shade += rim*(.046 + (u-x)/r*.14)*depth - (1-ease(seg(d,.5,.98)))*.17*depth;
            }
            normals.lunar[i] = shade;
            normals.land[i] = noise(u*5,v*5,380)*.62 + noise(u*12,v*12,380)*.38;
        }
    }
}
surfaceFields();
const sphereCache = new Map();

function litSphere(kind, angle) {
    const degree = Math.round(angle / 2) * 2;
    const key = kind + ':' + degree;
    if (sphereCache.has(key)) return sphereCache.get(key);
    const canvas = mk(SIZE, SIZE), x = canvas.getContext('2d');
    const image = x.createImageData(SIZE, SIZE), bytes = image.data;
    const a = degree * Math.PI / 180, right = Math.sin(a), front = -Math.cos(a);
    for (let i = 0; i < normals.z.length; i++) {
        const z = normals.z[i];
        if (!z) continue;
        const ndotl = normals.u[i]*right + z*front;
        const light = Math.pow(clamp(ndotl), .43);
        const gray = normals.lunar[i];
        const land = ease(seg(normals.land[i], .46, .59));
        const j = i * 4;
        if (kind === 'ball') {
            bytes[j] = 25 + (226 + .12*gray) * light;
            bytes[j+1] = 24 + (180 + .18*gray) * light;
            bytes[j+2] = 33 + (130 + .16*gray) * light;
        } else if (kind === 'earth') {
            bytes[j] = 11 + light * (26 + 67*land);
            bytes[j+1] = 23 + light * (79 + 44*land);
            bytes[j+2] = 44 + light * (131 - 52*land);
        } else {
            bytes[j] = 19 + light * (235*gray + 36);
            bytes[j+1] = 19 + light * (224*gray + 32);
            bytes[j+2] = 27 + light * (218*gray + 26);
        }
        bytes[j+3] = 255 * clamp(z*z*SIZE*.28);
    }
    x.putImageData(image, 0, 0);
    sphereCache.set(key, canvas);
    return canvas;
}

function globe(x, kind, angle, px, py, radius) {
    x.drawImage(litSphere(kind, angle), px-radius, py-radius, radius*2, radius*2);
}

function coast(t, camera, name) {
    const x = layer('coast', camera);
    const old = reference.contentWindow;
    old.coastSky(x, t + 1.5, false);
    old.sea(x, t + 1.5, false);
    old.rail(x, false, false);
    const p = {x:281,y:803,s:.415,mouth:.23,look:.62,lookY: name === 'look' ? -.7 : -.37,
        tilt:-.12+Math.sin(t*.37)*.03,breath:t*1.9,blink:blinkAt(t,[2.6,5.7,56.3,63.1])};
    actor(x, 'observer', observer, p, camera, '#76587a', 1);
    x.save();
    x.translate(402,851); x.transform(1,-.16,.58,.81,0,0);
    x.fillStyle = '#d8cbae'; x.fillRect(-5, -20, 110, 54);
    stroke(x, -5,-7,103,-7,'#9c8d7a',.6);
    type(x, 'MOON NOTES', 3, -10, 8, '#503d48', 650);
    if (t >= 55) type(x, 'Same Moon. New view.', 3, 14, 9, '#453641', 620);
    else type(x, 'Where did it go?', 3, 14, 10, '#453641', 620);
    x.restore();
    comp([['coast']]);
}

function workshop(t, camera) {
    const x = layer('room', camera);
    const power = ease(seg(t, 14.65, 15.1));
    x.fillStyle = gradient(x,0,110,0,1180,[[0,'#151523'],[.64,'#292333'],[1,'#191522']]);
    x.fillRect(-1300,-900,3360,3200);
    x.fillStyle = '#111523'; x.fillRect(28,200,252,363);
    x.fillStyle = gradient(x,0,200,0,563,[[0,'#161d37'],[.72,'#514258'],[1,'#9b6867']]);
    x.fillRect(42,214,224,335);
    pathFill(x, [[42,504],[82,492],[116,501],[155,497],[210,516],[266,507],[266,549],[42,549]], '#303047');
    stroke(x, 152,214,152,549,'#141925',8);
    stroke(x, 42,433,266,433,'#141925',7);
    stroke(x, 29,559,279,559,'#554757',4);
    stroke(x, -900,1000,1600,1000,'#393042',3);
    if (power) {
        x.save(); x.globalAlpha = power;
        glow(x,528,626,460,'#b3714e58');
        pathFill(x, [[517,610],[609,651],[608,917],[238,878],[261,768]],
            gradient(x,558,623,313,883,[[0,'#ffc27b39'],[1,'#ffbb6c00']]));
        x.restore();
    }
    const pick = ease(seg(t, 17, 17.8));
    const tap = ease(seg(t,13.34,14.52)) * (1-ease(seg(t,14.65,15.7)));
    const grip = [lerp(303,318,pick), lerp(876,817,pick)];
    const hand = [lerp(265,grip[0],Math.max(pick,tap)), lerp(900,grip[1],Math.max(pick,tap))];
    const p = {x:222,y:823,s:.44,breath:t*2.23,mouth:.18,look:.66,lookY:-.12,
        blink:blinkAt(t,[9.7,12.3,19.3]),tilt:lerp(.08,-.12,pick)};
    p.hands = {r:w2l(p,hand)}; p.showH = {r:Math.max(tap,pick)>.5};
    actor(x,'observer',observer,p,camera,power ? '#e8a66e' : '#473e53',1);
    pathFill(x, [[91,902],[634,871],[792,938],[163,980]], '#55404a');
    pathFill(x, [[163,980],[792,938],[787,1001],[163,1040]], '#292532');
    stroke(x,163,979,792,937,'#795752',2.2);
    pathFill(x, [[183,1031],[205,1032],[196,1265],[172,1266]], '#221e2d');
    pathFill(x, [[679,1004],[704,1001],[711,1225],[687,1224]], '#211d2a');
    x.save(); x.globalAlpha = power;
    glow(x, 505, 887, 184, '#ffbe8175');
    x.restore();
    stroke(x, 594,883,572,687, '#212330', 14);
    stroke(x, 572,687,559,614, '#323344', 10);
    x.fillStyle = '#242132';
    x.beginPath(); x.ellipse(596,897,54,11,0,0,Math.PI*2); x.fill();
    pathFill(x, [[551,545],[601,558],[620,648],[517,621]], '#323042');
    pathFill(x, [[517,621],[620,648],[612,656],[519,632]], power ? '#f4be86' : '#685465');
    stroke(x,553,549,600,562,power ? '#8a635a' : '#534741',2.5);
    x.fillStyle = '#3a3343';
    x.beginPath(); x.roundRect(287,873,34,10,4); x.fill();
    x.fillStyle = power ? '#e8a97f' : '#575363'; x.fillRect(300,871,8,5);
    const ball = [lerp(350,358,pick), lerp(799,742,pick)];
    stroke(x, ball[0]-15,ball[1]+33, grip[0]-5,grip[1]+9, '#554755', 6);
    globe(x,'ball',power ? 97 : 4,...ball,54);
    if (pick >= .995) {
        const actual=h2w(p,'r');
        contact('ball handle',actual,grip);
        x.save(); x.translate(...actual); x.rotate(-.9);
        x.fillStyle = observer.hand; x.beginPath(); x.roundRect(-5,-4,13,8,4); x.fill(); x.restore();
    }
    comp([['room']]);
}

function viewpoint(t, name, u) {
    const x = space(t);
    const match = name === 'match';
    const swinging = name === 'turn';
    const angle = match ? 174 : swinging ? lerp(90,174,ease(u)) : lerp(36,44,ease(u));
    const r = match ? lerp(191,262,ease(u)) : swinging ? lerp(162,191,ease(u)) : lerp(158,162,ease(u));
    const px = 361, py = match ? lerp(585,530,ease(u)) : 585;
    if (!match) {
        glow(x, 566, 494, 416, '#a56b4a46');
        x.fillStyle = gradient(x,90,0,633,0,[[0,'#1d182900'],[1,'#ba754e23']]);
        x.fillRect(0,0,W,H);
        x.strokeStyle = '#624a61';
        x.lineWidth = 8;
        x.beginPath(); x.moveTo(px-9,py+r-4); x.quadraticCurveTo(px-14,py+r+47,px-54,py+r+109); x.stroke();
    } else {
        glow(x, px+88, py+32, 415, '#8c789a32');
    }
    globe(x, match ? 'moon' : 'ball', angle, px, py, r);
    comp([['space']]);
}

function orbit(t, u) {
    const x = space(t), cx = 318, cy = 606, r = 153;
    x.strokeStyle = '#52617b'; x.lineWidth = 1.5;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI*2); x.stroke();
    const theta = lerp(39, 173, ease(u)), a = theta * Math.PI / 180;
    const px = cx + r * Math.cos(a), py = cy - r * Math.sin(a);
    for (const y of [472, 544, 616, 688]) {
        stroke(x, 654,y,519,y,'#b889747b',1.55);
        stroke(x,519,y,531,y-5,'#b889747b',1.55);
        stroke(x,519,y,531,y+5,'#b889747b',1.55);
    }
    x.save();
    x.setLineDash([5,7]); stroke(x, cx,cy,px,py,'#bfcbe86e',1.25); x.restore();
    glow(x,cx+8,cy,85,'#3c698a65');
    globe(x, 'earth', 96, cx, cy, 51);
    globe(x, 'moon', 90, px, py, 24);
    globe(x, 'moon', theta, 359, 911, 66);
    comp([['space']]);
    type(ctx,'SUNLIGHT', 585,436,18,GOLD,660,'center');
    type(ctx,'Earth', cx,cy+83,21,COOL,540,'center');
    type(ctx,'VIEW FROM EARTH', 359,1012,19,COOL,620,'center');
}

function compare(t, u) {
    const x = space(t);
    const phases = [[40,141,'Crescent'],[90,360,'First quarter'],[174,579,'Full Moon']];
    phases.forEach(([angle, px, text], i) => {
        const a = ease(seg(u, i*.14, i*.14+.29));
        x.globalAlpha = a;
        globe(x,'moon',angle,px,606,83);
        type(x,text,px,741,23,WHITE,500,'center');
    });
    x.globalAlpha = 1;
    comp([['space']]);
}

function caption(t) {
    const cue = cues.find(([a,z]) => t >= a && t < z);
    if (!cue) return;
    const lines = cue[2].split('\n');
    ctx.font = '600 26px "Segoe UI", system-ui, sans-serif';
    const w = Math.max(...lines.map(line => ctx.measureText(line).width));
    const y = 1139 - (lines.length-1)*32;
    ctx.fillStyle = '#070b17d9';
    ctx.beginPath(); ctx.roundRect((W-w)/2-17,y-30,w+34,lines.length*32+10,7); ctx.fill();
    lines.forEach((line,i) => type(ctx,line,W/2,y+i*32,26,WHITE,600,'center'));
}

function overlay(t, shot) {
    const [name] = SHOTS[shot];
    if (name === 'coast' || name === 'end') {
        const end = name === 'end';
        ctx.save();
        ctx.globalAlpha = end ? ease(seg(t,63.9,65.1)) : ease(seg(t,.18,.97));
        stroke(ctx,64,145,112,145,GOLD,2);
        type(ctx,'AFTERLIGHT',62,184,27,GOLD,620);
        if (!end) {
            type(ctx,'Who Took a Bite',59,259,53,WHITE,340);
            type(ctx,'Out of the Moon?',59,324,53,WHITE,340);
        }
        ctx.restore();
    }
    if (name === 'crescent' || name === 'turn') {
        type(ctx,'LAMP AND BALL',63,325,20,GOLD,650);
        type(ctx, name === 'crescent' ? 'Crescent view' : t < 31.8 ? 'Half-lit view' : 'Nearly full view', 61,385,44,WHITE,360);
    }
    if (name === 'orbit') {
        stroke(ctx,62,181,107,181,GOLD,2);
        type(ctx,'The Moon’s orbit',59,247,49,WHITE,360);
        type(ctx,'Top-down diagram · not to scale',63,292,21,COOL,540);
    }
    if (name === 'compare') {
        stroke(ctx,62,197,107,197,GOLD,2);
        type(ctx,'One Moon. Three views.',59,271,44,WHITE,360);
    }
    caption(t);
}

const FILM = {
    dur: 66, cuts: CUTS, fadeIn: .38, fadeOut: .65,
    cam(shot, u) {
        const [name] = SHOTS[shot];
        if (name === 'look') return {x: 353+u*8,y: 595-u*12,z:1.32+u*.11};
        if (name === 'room') return {x: 380+u*3,y: 676,z: 1.01+u*.06};
        if (name === 'switch') return {x: 332+u*11,y: 808-u*13,z: 2.25+u*.12};
        if (name === 'half-lit') return {x: 409+u*10,y: 718-u*14,z:1.35+u*.12};
        if (name === 'return') return {x: 394+u*4,y: 827-u*7,z:2.09-u*.08};
        if (name === 'end') return {...COAST_CAM,z:1+.036*ease(u)};
        return COAST_CAM;
    },
    draw(t, camera, shot, u) {
        switch (SHOTS[shot][0]) {
            case 'room': case 'switch': case 'half-lit': workshop(t,camera); break;
            case 'crescent': case 'turn': case 'match': viewpoint(t,SHOTS[shot][0],u); break;
            case 'orbit': orbit(t,u); break;
            case 'compare': compare(t,u); break;
            default: coast(t,camera,SHOTS[shot][0]);
        }
    },
    overlay,
    warm(t) { return .24 * (ease(seg(t,13,15)) - ease(seg(t,34,37))); },
};

window.bootFilm();
window.READY = false;
function attachCoast() {
    if (!reference.contentWindow?.READY) return;
    window.READY = true;
    renderAt(.85);
}
reference.addEventListener('load', attachCoast);
attachCoast();
