// An ISO BMFF writer for this film's AVC and AAC tracks. The movie index goes
// ahead of media data so a player can open the result before reading all samples.
const {strict: assert} = require("node:assert");

const bytes = (...values) => Buffer.from(values);
const text = (value) => Buffer.from(value, "ascii");
const zeros = (count) => Buffer.alloc(count);
const join = (...chunks) => Buffer.concat(chunks);

function u16(value) {
    const buffer = Buffer.alloc(2);
    buffer.writeUInt16BE(value);
    return buffer;
}

function u32(value) {
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32BE(value);
    return buffer;
}

function boxHeader(type, size) {
    return join(u32(size + 8), text(type));
}

function box(type, ...body) {
    return join(boxHeader(type, body.reduce((size, part) => size + part.length, 0)), ...body);
}

function full(type, flags, ...body) {
    return box(type, u32(flags), ...body);
}

const matrix = join(u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000));
const rate = u32(0x10000);
const volume = u16(0x100);
const dataReference = box("dinf", full("dref", 0, u32(1), full("url ", 1)));

function descriptor(tag, ...parts) {
    const body = join(...parts);
    let length = body.length;
    const size = [length & 0x7f];
    while ((length >>= 7) > 0) size.unshift((length & 0x7f) | 0x80);
    return join(bytes(tag, ...size), body);
}

function videoEntry(track) {
    const resolution = u32(0x00480000);
    return box("avc1", zeros(6), u16(1), zeros(16), u16(track.width), u16(track.height),
        resolution, resolution, zeros(4), u16(1), zeros(32), u16(24), u16(0xffff),
        box("avcC", Buffer.from(track.config)));
}

function audioEntry(track) {
    const encoding = descriptor(0x04, bytes(0x40, 0x15), zeros(3), u32(track.bitrate), u32(track.bitrate),
        descriptor(0x05, Buffer.from(track.config)));
    const stream = descriptor(0x03, u16(2), bytes(0), encoding, descriptor(0x06, bytes(2)));
    return box("mp4a", zeros(6), u16(1), zeros(8), u16(track.channels), u16(16), zeros(4),
        u32(track.scale * 65536), full("esds", 0, stream));
}

function sampleDurations(track) {
    const runs = [];
    for (const sample of track.samples) {
        const last = runs[runs.length - 1];
        if (last && last.duration === sample.duration) last.count++;
        else runs.push({count: 1, duration: sample.duration});
    }
    return full("stts", 0, u32(runs.length), ...runs.flatMap(({count, duration}) => [u32(count), u32(duration)]));
}

function table(track, offset, isVideo) {
    const samples = track.samples;
    const entry = isVideo ? videoEntry(track) : audioEntry(track);
    const rows = [
        full("stsd", 0, u32(1), entry),
        sampleDurations(track),
        full("stsc", 0, u32(1), u32(1), u32(samples.length), u32(1)),
        full("stsz", 0, u32(0), u32(samples.length), ...samples.map(({size}) => u32(size))),
        full("stco", 0, u32(1), u32(offset)),
    ];
    if (isVideo) {
        const keyframes = samples.flatMap((sample, index) => sample.key ? [u32(index + 1)] : []);
        rows.push(full("stss", 0, u32(keyframes.length), ...keyframes));
    }
    return box("stbl", ...rows);
}

function trackBox(track, offset, id, movieDuration) {
    const isVideo = id === 1;
    const dimensions = isVideo ? join(u32(track.width * 65536), u32(track.height * 65536)) : zeros(8);
    const header = full("tkhd", 7, zeros(8), u32(id), zeros(4), u32(movieDuration), zeros(12),
        isVideo ? zeros(4) : join(volume, zeros(2)), matrix, dimensions);
    const duration = track.samples.reduce((sum, sample) => sum + sample.duration, 0);
    const mediaHeader = full("mdhd", 0, zeros(8), u32(track.scale), u32(duration), u16(0x55c4), zeros(2));
    const handler = full("hdlr", 0, zeros(4), text(isVideo ? "vide" : "soun"), zeros(12),
        text(isVideo ? "VideoHandler\0" : "SoundHandler\0"));
    const headerBox = isVideo ? full("vmhd", 1, zeros(8)) : full("smhd", 0, zeros(4));
    const info = box("minf", headerBox, dataReference, table(track, offset, isVideo));
    return box("trak", header, box("mdia", mediaHeader, handler, info));
}

function mux(video, audio, videoData, audioData) {
    for (const [track, data] of [[video, videoData], [audio, audioData]]) {
        assert(track.config.length > 0, "Missing decoder configuration");
        assert.equal(track.samples.reduce((size, sample) => size + sample.size, 0), data.length);
    }
    const duration = Math.round(1000 * video.samples.reduce((sum, sample) => sum + sample.duration, 0) / video.scale);
    const fileType = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
    const header = full("mvhd", 0, zeros(8), u32(1000), u32(duration), rate, volume,
        zeros(10), matrix, zeros(24), u32(3));
    const movie = (videoOffset, audioOffset) => box("moov", header,
        trackBox(video, videoOffset, 1, duration), trackBox(audio, audioOffset, 2, duration));
    const videoOffset = fileType.length + movie(0, 0).length + 8;
    return join(fileType, movie(videoOffset, videoOffset + videoData.length),
        boxHeader("mdat", videoData.length + audioData.length), videoData, audioData);
}

function readMovieVideo(file) {
    // Only the single-chunk AVC layout emitted by mux() is supported here.
    function find(container, type) {
        for (let at = container.start; at + 8 <= container.end;) {
            const length = file.readUInt32BE(at);
            assert(length >= 8 && at + length <= container.end, "Invalid movie box");
            if (file.toString("ascii", at + 4, at + 8) === type) {
                return {start: at + 8, end: at + length};
            }
            at += length;
        }
        throw new Error("Missing movie box " + type);
    }
    const movie = {start: 0, end: file.length};
    const track = find(find(movie, "moov"), "trak");
    const media = find(track, "mdia");
    const handler = find(media, "hdlr").start;
    assert.equal(file.toString("ascii", handler + 8, handler + 12), "vide");
    const table = find(find(media, "minf"), "stbl");
    const description = find(table, "stsd");
    const entry = find({start: description.start + 8, end: description.end}, "avc1");
    const configuration = find({start: entry.start + 78, end: entry.end}, "avcC");
    const chunkMap = find(table, "stsc").start;
    const chunkOffsets = find(table, "stco").start;
    const sizes = find(table, "stsz").start;
    const times = find(table, "stts").start;
    const keys = find(table, "stss").start;
    const sampleCount = file.readUInt32BE(sizes + 8);
    assert.equal(file.readUInt32BE(chunkMap + 4), 1, "Expected one chunk-map entry");
    assert.equal(file.readUInt32BE(chunkMap + 12), sampleCount, "Expected one chunk");
    assert.equal(file.readUInt32BE(chunkOffsets + 4), 1, "Expected one chunk offset");
    assert.equal(file.readUInt32BE(sizes + 4), 0, "Expected individual sample sizes");
    assert.equal(file.readUInt32BE(times + 4), 1, "Expected a single fixed frame rate");
    assert.equal(file.readUInt32BE(times + 8), sampleCount);
    const keyframes = new Set(Array.from({length: file.readUInt32BE(keys + 4)},
        (_, index) => file.readUInt32BE(keys + 8 + index * 4)));
    const duration = file.readUInt32BE(times + 12);
    const samples = Array.from({length: sampleCount}, (_, index) => ({
        size: file.readUInt32BE(sizes + 12 + index * 4), duration, key: keyframes.has(index + 1),
    }));
    const offset = file.readUInt32BE(chunkOffsets + 8);
    const end = offset + samples.reduce((sum, sample) => sum + sample.size, 0);
    const mdat = find(movie, "mdat");
    assert(offset >= mdat.start && end <= mdat.end, "Video samples extend beyond the media box");
    return {
        track: {scale: file.readUInt32BE(find(media, "mdhd").start + 12),
            width: file.readUInt16BE(entry.start + 24), height: file.readUInt16BE(entry.start + 26),
            config: file.subarray(configuration.start, configuration.end), samples},
        data: file.subarray(offset, end),
    };
}

module.exports = {mux, readMovieVideo};
