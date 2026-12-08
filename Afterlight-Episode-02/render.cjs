const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const root = __dirname;
const cache = path.join(root, '.render-cache');
const [mode, chromium, ffmpeg] = process.argv.slice(2);
const output = path.join(root, 'Afterlight-Episode-02-Moon-Phases.mp4');

function browserConnection(browser) {
    const waiting = new Map();
    let sequence = 0;
    let pending = Buffer.alloc(0);
    function fail(error) {
        for (const request of waiting.values()) request.reject(error);
        waiting.clear();
    }
    browser.on('error', fail);
    browser.once('exit', (status) => fail(new Error('Chromium closed with status ' + status)));
    browser.stdio[3].on('error', fail);
    browser.stdio[4].on('data', (chunk) => {
        pending = Buffer.concat([pending, chunk]);
        for (let end = pending.indexOf(0); end !== -1; end = pending.indexOf(0)) {
            const packet = JSON.parse(pending.toString('utf8', 0, end));
            pending = pending.subarray(end + 1);
            const handler = waiting.get(packet.id);
            if (!handler) continue;
            waiting.delete(packet.id);
            if (packet.error) handler.reject(new Error(packet.error.message));
            else handler.resolve(packet.result);
        }
    });
    return function request(method, params, sessionId) {
        const id = ++sequence;
        return new Promise((resolve, reject) => {
            waiting.set(id, {resolve, reject});
            browser.stdio[3].write(JSON.stringify({id, method, params, sessionId}) + '\0');
        });
    };
}

function actorChecks(report) {
    for (const [name, a, b] of report.contacts) {
        if (Math.hypot(a[0]-b[0],a[1]-b[1]) > 2) {
            throw new Error(name + ' lost contact at frame ' + report.f);
        }
    }
    for (const actor of Object.values(report.people)) {
        if (Math.max(...Object.values(actor.over)) > .1) {
            throw new Error('Hand target is beyond the rig at frame ' + report.f);
        }
    }
}

async function render() {
    if (!['stills', 'video'].includes(mode) || !chromium || (mode === 'video' && !ffmpeg)) {
        throw new Error('Usage: node render.cjs stills|video CHROMIUM [FFMPEG]');
    }
    await fs.mkdir(cache, {recursive:true});
    const profile = await fs.mkdtemp(path.join(cache, 'chromium-'));
    const browser = spawn(chromium, ['--headless', '--no-sandbox','--allow-file-access-from-files',
        '--disable-gpu','--disable-background-networking','--no-first-run','--disable-dev-shm-usage',
        '--remote-debugging-pipe','--user-data-dir='+profile],
    {stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
    const send = browserConnection(browser);
    let encoder;
    try {
        const {targetId} = await send('Target.createTarget', {url:'about:blank'});
        const {sessionId} = await send('Target.attachToTarget', {targetId,flatten:true});
        await send('Page.enable', {}, sessionId);
        await send('Page.navigate', {url:pathToFileURL(path.join(root,'index.html')).href},sessionId);
        async function evaluate(expression) {
            const result = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);
            if (result.exceptionDetails) {
                throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
            }
            return result.result.value;
        }
        let ready = false;
        for (let attempts=0;attempts<120;attempts++) {
            try { ready = await evaluate('window.READY === true'); }
            catch (error) { if (!/context|navigate/i.test(error.message)) throw error; }
            if (ready) break;
            await new Promise(resolve => setTimeout(resolve,125));
        }
        if (!ready) throw new Error('The animation page did not finish loading');
        const cuts = await evaluate('window.CUTF');
        if (cuts[0] !== 0 || cuts.at(-1) !== 1980) throw new Error('Unexpected picture duration');
        const audit = (ids) => evaluate(`[${ids.join(',')}].map(i => {
            const audit=renderAt(i/30);
            const encoded=document.getElementById('c').toDataURL('image/jpeg',.94);
            return {audit,encoded:encoded.slice(encoded.indexOf(',')+1)};
        })`);
        if (mode === 'stills') {
            const mids = cuts.slice(0,-1).map((start,i) => Math.floor((start+cuts[i+1])/2));
            const sample = await audit([...mids,mids[0]]);
            if (sample[0].encoded !== sample.at(-1).encoded) throw new Error('Render is not deterministic');
            for (const [i,{audit:info,encoded}] of sample.slice(0,-1).entries()) {
                actorChecks(info);
                await fs.writeFile(path.join(cache,'shot-'+String(i+1).padStart(2,'0')+'.jpg'),Buffer.from(encoded,'base64'));
            }
            console.log('Rendered twelve preview frames');
            return;
        }
        encoder = spawn(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-n','-f','image2pipe','-framerate','30',
            '-c:v','mjpeg','-i','pipe:0','-i',path.join(cache,'moon-mix.wav'),'-map','0:v:0','-map','1:a:0',
            '-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k',
            '-movflags','+faststart',output],{stdio:['pipe','ignore','inherit'],windowsHide:true});
        const done = once(encoder,'close');
        encoder.stdin.on('error', () => {});
        for (let i=0;i<cuts.at(-1);i+=9) {
            const count = Math.min(9,cuts.at(-1)-i);
            const results = await audit(Array.from({length:count},(_,j)=>i+j));
            for (const frame of results) {
                actorChecks(frame.audit);
                if (encoder.exitCode !== null) throw new Error('The video encoder failed');
                if (!encoder.stdin.write(Buffer.from(frame.encoded,'base64'))) {
                    await Promise.race([once(encoder.stdin,'drain'), done.then(() => {throw new Error('Encoder stopped');})]);
                }
            }
            if (Math.floor(i/300) !== Math.floor((i+count)/300) || i+count===cuts.at(-1)) {
                console.log('Rendered ' + (i+count) + ' of ' + cuts.at(-1) + ' frames');
            }
        }
        encoder.stdin.end();
        const [code] = await done;
        if (code) throw new Error('FFmpeg exited with status ' + code);
        console.log(output);
    } finally {
        if (encoder?.exitCode === null) encoder.kill();
        if (browser.exitCode === null) {
            const ended = once(browser, 'exit');
            await send('Browser.close', {}).catch(() => {});
            await ended;
        }
    }
}

render().catch(error=>{console.error(error);process.exitCode=1;});
