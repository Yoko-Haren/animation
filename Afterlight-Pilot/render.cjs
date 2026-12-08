// Render the film with the installed Chromium browser and Playwright.
const {chromium} = require("playwright");
const fs = require("node:fs/promises");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {mux, readMovieVideo} = require("./mux-mp4.cjs");

const root = __dirname;
const cache = path.join(root, ".render-cache");
const mode = process.argv[2];
const browserExecutable = process.argv[3] || process.env.CHROMIUM_PATH;
const stem = process.argv[4] || "Afterlight-Episode-01";
const audioPath = path.resolve(process.argv[5] || path.join(cache, "audio.wav"));

async function stills(page) {
    const previewTimes = await page.evaluate(() =>
        CUTF.slice(0, -1).map((start, index) => (start + CUTF[index + 1]) / 60));
    for (const [index, time] of previewTimes.entries()) {
        const capture = await page.evaluate((t) => {
            const report = renderAt(t);
            return {report, image: main.toDataURL("image/png").split(",")[1]};
        }, time);
        if (capture.report.sh !== index) throw new Error("Preview landed on the wrong shot");
        await fs.writeFile(path.join(cache, "shot-" + (index + 1) + ".png"), Buffer.from(capture.image, "base64"));
    }
    const result = await page.evaluate(() => {
        const measurements = [];
        const contactErrors = [];
        for (let f = 0; f < DUR * 30; f += 3) {
            const report = renderAt(f / 30);
            for (const person of Object.values(report.people)) {
                measurements.push(...Object.values(person.over));
            }
            for (const [name, hand, grip] of report.contacts) {
                const distance = Math.hypot(hand[0] - grip[0], hand[1] - grip[1]);
                if (distance > 3) contactErrors.push({name, time: f / 30, distance});
            }
        }
        renderAt(13.9);
        const first = main.toDataURL();
        renderAt(65);
        renderAt(13.9);
        return {cuts: CUTF, duration: DUR, width: main.width, height: main.height,
            maxArmOverreach: Math.max(...measurements), contactErrors, deterministic: first === main.toDataURL()};
    });
    console.log(JSON.stringify(result));
    if (!result.deterministic || result.contactErrors.length) throw new Error("Picture audit failed");
}

async function video(page) {
    const output = path.join(root, stem + ".mp4");
    const savedPicture = mode === "remix" ? readMovieVideo(await fs.readFile(output)) : undefined;
    const payload = {video: [], audio: []};
    await page.exposeFunction("afterlightTrackChunk", (kind, base64) => {
        payload[kind].push(Buffer.from(base64, "base64"));
    });
    const tracks = await page.evaluate(async ({audioUrl, reuseVideo}) => {
        const wav = await fetch(audioUrl);
        if (!wav.ok) throw new Error("Audio mix was not found. Run render-audio.ps1 first.");
        const audioContext = new OfflineAudioContext(2, 1, 48000);
        const buffer = await audioContext.decodeAudioData(await wav.arrayBuffer());
        const audioConfig = {codec: "mp4a.40.2", sampleRate: buffer.sampleRate, numberOfChannels: 2, bitrate: 160000};
        const videoConfig = {codec: "avc1.420020", width: main.width, height: main.height, framerate: 30,
            bitrate: 4600000, avc: {format: "avc"}, latencyMode: "realtime", hardwareAcceleration: "prefer-software"};
        const audio = {scale: buffer.sampleRate, channels: 2, bitrate: audioConfig.bitrate, samples: []};
        const video = {scale: 30000, width: main.width, height: main.height, samples: []};
        const raw = {audio: [], video: []};
        const keep = (kind, track) => (chunk, metadata) => {
            if (metadata.decoderConfig?.description) {
                track.config = Array.from(new Uint8Array(metadata.decoderConfig.description));
            }
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            raw[kind].push(data);
            track.samples.push({size: data.length, time: chunk.timestamp, key: chunk.type === "key"});
        };
        let failure;
        const error = (cause) => { failure = cause; };
        const sound = new AudioEncoder({output: keep("audio", audio), error});
        sound.configure(audioConfig);
        async function drain(lane, limit) {
            while (lane.encodeQueueSize > limit) {
                if (failure) throw failure;
                await new Promise((resolve) => setTimeout(resolve, 5));
            }
        }
        const left = buffer.getChannelData(0);
        const right = buffer.getChannelData(1);
        for (let i = 0; i < buffer.length; i += 1024) {
            const end = Math.min(buffer.length, i + 1024);
            const data = new Float32Array(2048);
            data.set(left.subarray(i, end));
            data.set(right.subarray(i, end), 1024);
            const sample = new AudioData({format: "f32-planar", sampleRate: audio.scale, numberOfFrames: 1024,
                numberOfChannels: 2, timestamp: Math.round(i * 1000000 / audio.scale), data});
            sound.encode(sample);
            sample.close();
            if (sound.encodeQueueSize > 24) await drain(sound, 24);
        }
        await sound.flush();
        sound.close();

        if (!reuseVideo) {
            const encoder = new VideoEncoder({output: keep("video", video), error});
            encoder.configure(videoConfig);
            const frameCount = DUR * 30;
            for (let i = 0; i < frameCount; i++) {
                renderAt(i / 30);
                const frame = new VideoFrame(main, {timestamp: Math.round(i * 1000000 / 30)});
                encoder.encode(frame, {keyFrame: i % 60 === 0 || CUTF.includes(i)});
                frame.close();
                if (encoder.encodeQueueSize > 6) await drain(encoder, 6);
                if ((i + 1) % 300 === 0) console.log("Rendered " + (i + 1) + " of " + frameCount + " frames");
            }
            await encoder.flush();
            encoder.close();
            if (failure) throw failure;
            if (video.samples.length !== frameCount ||
                video.samples.some((sample, index) => sample.time !== Math.round(index * 1000000 / 30))) {
                throw new Error("Encoder output dropped or reordered picture frames");
            }
            video.samples.forEach((sample) => { sample.duration = 1000; });
        }
        const soundSamples = Math.ceil(buffer.length / 1024);
        if (audio.samples.length < soundSamples) throw new Error("AAC track is shorter than the film");
        audio.samples.length = soundSamples;
        raw.audio.length = soundSamples;
        audio.samples.forEach((sample, index) => { sample.duration = Math.min(1024, buffer.length - index * 1024); });

        for (const kind of ["video", "audio"]) {
            const bytes = new Blob(raw[kind]);
            for (let i = 0; i < bytes.size; i += 512000) {
                const base64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result.split(",")[1]);
                    reader.onerror = reject;
                    reader.readAsDataURL(bytes.slice(i, i + 512000));
                });
                await window.afterlightTrackChunk(kind, base64);
            }
        }
        return {video, audio};
    }, {audioUrl: pathToFileURL(audioPath).href, reuseVideo: Boolean(savedPicture)});
    const pending = path.join(root, stem + ".pending.mp4");
    const picture = savedPicture || {track: tracks.video, data: Buffer.concat(payload.video)};
    const bytes = mux(picture.track, tracks.audio, picture.data, Buffer.concat(payload.audio));
    await fs.writeFile(pending, bytes);
    const {sheet, ...report} = await page.evaluate(async (file) => {
        const preview = document.createElement("video");
        preview.preload = "auto";
        const ready = new Promise((resolve, reject) => {
            preview.onloadeddata = resolve;
            preview.onerror = () => reject(new Error("Encoded movie could not be decoded"));
        });
        preview.src = file;
        await ready;
        const check = document.createElement("canvas");
        check.width = preview.videoWidth;
        check.height = preview.videoHeight;
        const image = check.getContext("2d", {willReadFrequently: true});
        const columns = 6;
        const contact = document.createElement("canvas");
        contact.width = columns * 168;
        contact.height = Math.ceil((CUTF.length - 1) / columns) * 311;
        const layout = contact.getContext("2d");
        layout.fillStyle = "#111625";
        layout.fillRect(0, 0, contact.width, contact.height);
        layout.font = "13px system-ui";
        for (const [index, start] of CUTF.slice(0, -1).entries()) {
            const t = (start + CUTF[index + 1]) / 60;
            await new Promise((resolve, reject) => {
                preview.onseeked = resolve;
                preview.onerror = () => reject(new Error("Movie seek failed at " + t));
                preview.currentTime = t;
            });
            image.drawImage(preview, 0, 0);
            const pixels = image.getImageData(0, 0, check.width, check.height).data;
            if (!pixels.some((value, index) => index % 4 === 0 && value > 70)) {
                throw new Error("Movie sample was blank at " + t);
            }
            const x = index % columns * 168 + 6, y = Math.floor(index / columns) * 311 + 6;
            layout.drawImage(check, x, y, 156, 277);
            layout.fillStyle = "#e9e9ef";
            layout.fillText(t.toFixed(1) + "s", x, y + 296);
        }
        const audio = new OfflineAudioContext(2, 1, 48000);
        const decoded = await audio.decodeAudioData(await (await fetch(file)).arrayBuffer());
        const clip = decoded.getChannelData(0);
        let peak = 0;
        for (const sample of clip) peak = Math.max(peak, Math.abs(sample));
        return {duration: preview.duration, width: preview.videoWidth, height: preview.videoHeight,
            audioDuration: decoded.duration, audioPeakDb: 20 * Math.log10(peak),
            sheet: contact.toDataURL("image/jpeg", .91).split(",")[1]};
    }, pathToFileURL(pending).href);
    if (report.width !== 720 || report.height !== 1280 || report.duration !== 70 ||
        Math.abs(report.audioDuration - 70) > .06 || report.audioPeakDb < -14 || report.audioPeakDb > 0) {
        throw new Error("Unexpected movie properties: " + JSON.stringify(report));
    }
    await fs.rename(pending, output);
    await fs.writeFile(path.join(cache, stem + "-encoded.jpg"), Buffer.from(sheet, "base64"));
    console.log(JSON.stringify({...report, frames: picture.track.samples.length, bytes: bytes.length, output}));
}

async function run() {
    if (!["stills", "video", "remix"].includes(mode) || path.basename(stem) !== stem) {
        throw new Error("Usage: node render.cjs stills|video|remix [path to Chromium] [output name without extension] [mix WAV]");
    }
    await fs.mkdir(cache, {recursive: true});
    let browser;
    try {
        browser = await chromium.launch({
            executablePath: browserExecutable,
            headless: true,
            args: ["--allow-file-access-from-files", "--disable-gpu",
                "--disable-renderer-backgrounding", "--disable-background-timer-throttling"],
        });
        const page = await browser.newPage({viewport: {width: 720, height: 1280}});
        page.on("pageerror", (error) => console.error(error.message));
        page.on("console", (message) => console.log(message.text()));
        await page.goto(pathToFileURL(path.join(root, "index.html")).href);
        await page.waitForFunction(() => window.READY, undefined, {timeout: 15_000});
        if (mode === "stills") await stills(page);
        else await video(page);
    } finally {
        if (browser) await browser.close();
    }
}

run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
