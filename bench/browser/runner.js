// One game per module Worker (like one Node process per game in bench/match.mjs). The page posts
// { files: { "butter.js": text, "baseline.js": text, "room.json": text }, env: {...}, argv: [...], bundle: <URL of vs-browser.js> }.
// vs-browser.js reads process.env / process.argv and its files by base name (src/shim-fs.js), and prints one JSON line per game.
onmessage = async (e) => {
  const { files, env, argv, bundle } = e.data; const lines = [];
  globalThis.process = { env, argv }; globalThis.__VOLFILES = files;
  console.log = (...a) => lines.push(a.join(" "));
  try { await import(bundle); postMessage({ ok: true, lines }); } catch (err) { postMessage({ ok: false, error: String((err && err.stack) || err).slice(0, 500) }); }
};
