// voice-web's bucket target (docs/spec/layout.md §3): a site that serves narration from a media bucket gets each take as
// MP3 under emaki.config.json voiceWeb.key ({film} {n} {scene} {locale}; n is the scene's number in the film, two
// digits), uploaded with wrangler, and a manifest ({film: scene count}) its player reads to know which films speak.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mp3VoiceArgs } from './media.js'
import { exists, load, run, save } from './util.js'

/** The wrangler command that puts one object in the bucket (voiceWeb.wrangler, default `npx wrangler`; voiceWeb.cwd). */
export function wranglerPut(cfg, key, file) {
	const [cmd, ...pre] = (cfg.wrangler ?? 'npx wrangler').split(/\s+/)
	return {
		cmd, cwd: cfg.cwd,
		args: [...pre, 'r2', 'object', 'put', `${cfg.bucket}/${key}`, '--file', file, '--content-type', 'audio/mpeg',
			'--cache-control', cfg.cacheControl ?? 'public, max-age=86400', '--remote']
	}
}

const fill = (t, v) => t.replace(/\{(film|n|scene|locale)\}/g, (_, k) => v[k])

/** Each scene with a take: MP3, uploaded, and its voice start cued in `tsc` (the timing's scenes). Updates the manifest. */
export function toBucket(p, slug, { locale, takes, film, tsc, encode, upload }) {
	const cfg = p.cfg.voiceWeb
	const put = upload ?? ((file, key) => { const w = wranglerPut(cfg, key, file); run(w.cmd, w.args, { cwd: w.cwd && join(p.root, w.cwd) }) })
	const enc = encode ?? ((src, dst) => run('ffmpeg', mp3VoiceArgs(src, dst)))
	const tmp = mkdtempSync(join(tmpdir(), 'emaki-voice-'))
	const wrote = []
	try {
		film.scenes.forEach((s, i) => {
			const c = tsc[s.id] ?? {}
			if (takes.has(s.id)) {
				const key = fill(cfg.key ?? 'voice/{film}/take-{n}.mp3', { film: slug, n: String(i + 1).padStart(2, '0'), scene: s.id, locale })
				const mp3 = join(tmp, `${s.id}.mp3`)
				enc(takes.get(s.id)[0], mp3)
				put(mp3, key)
				wrote.push(`${cfg.bucket}/${key}`)
				c.voice = p.lead
			} else delete c.voice
			if (Object.keys(c).length) tsc[s.id] = c
			else delete tsc[s.id]
		})
	} finally {
		rmSync(tmp, { recursive: true, force: true })
	}
	const mp = join(p.root, cfg.manifest ?? 'voice-manifest.json')
	const m = exists(mp) ? load(mp) : {}
	if (wrote.length) m[slug] = film.scenes.length
	else delete m[slug]
	save(mp, Object.fromEntries(Object.entries(m).sort(([a], [b]) => a.localeCompare(b))))
	return { wrote, manifest: p.rel(mp) }
}
