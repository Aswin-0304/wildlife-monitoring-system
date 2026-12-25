// The ranger's file. The model itself (RANGER_URL, 23.5 MB) is kept as it is; what the page loads is the same model, packed to half the size without losing anything
// (made and checked by pack_model.py, which is kept with the Blender work, not in this repository: a new model needs a new packed file). If the packed file is missing or this browser cannot unpack it, rangerActor.js loads the model itself.
// No dependencies: the login page starts the download at once, side by side with the code of the 3D scene.

export const PACKED_URL = '/models/zovive-ranger-phase7.pack';
const SIZE = 12.36e6;   // (only for a server that does not say how long the file is)

/** How far the download is: from: when it began (ms), loaded, total: bytes, marks: [time, loaded] of the last second. */
const download = { from: 0, loaded: 0, total: 0, marks: [] };
export function noteDownload(loaded, total, begin = false) {
  const now = performance.now(), { marks } = download;
  if (begin) { download.from = now; marks.length = 0; }
  download.loaded = loaded; download.total = Math.max(total, loaded);
  if (!marks.length || now - marks[marks.length - 1][0] > 50) marks.push([now, loaded]);
  while (marks.length > 2 && now - marks[0][0] > 1000) marks.shift();
}
/** When her file will be here at the speed of the last second (ms, as performance.now()); 0: too early to say; Infinity: nothing comes. */
export function rangerArrival(now) {
  const { from, loaded, total, marks } = download;
  if (!from || now - from < 2000) return 0;   // (at first the page's own files share the connection)
  if (total && loaded >= total) return now;
  const [t0, l0] = marks[0], speed = (loaded - l0) / Math.max(1, now - t0);
  if (speed > 0) return now + (total - loaded) / speed;
  return now - from > 3000 ? Infinity : 0;
}

let file = null, stop = null;
/** Her unpacked file (an ArrayBuffer). The first call starts the download. */
export function rangerFile() {
  if (!file) {
    stop = new AbortController();
    const { signal } = stop;
    file = (async () => {
      if (typeof DecompressionStream === 'undefined' || typeof WebAssembly === 'undefined') throw new Error('this browser cannot unpack it');
      noteDownload(0, SIZE, true);
      const answer = await fetch(PACKED_URL, { priority: 'low', signal });   // (the page's own pictures and code come first)
      if (!answer.ok || !answer.body) throw new Error(`her packed file: ${answer.status}`);
      const total = Number(answer.headers.get('content-length')) || SIZE; let loaded = 0;
      const count = new TransformStream({ transform(part, out) { loaded += part.byteLength; noteDownload(loaded, total); out.enqueue(part); } });
      return new Response(answer.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    })();
    file.catch(() => { file = null; });
  }
  return file;
}
/** Her model has been made from it, or she cannot be shown here at all: the file is not needed any more. */
export function dropRangerFile() { stop?.abort(); file = null; }
