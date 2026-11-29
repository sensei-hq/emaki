// emaki voice-web: the takes, encoded for the browser as content/films/<slug>/voice/<locale>/<scene>.m4a, and each
// narrated scene's voice start recorded in timing.<locale>.json, so the site plays the narration the videos carry.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { init, project, voiceWeb } from '../src/api.js'
import { webVoiceArgs } from '../src/media.js'

const dirs = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'emaki-vw-')); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })
const json = (p) => JSON.parse(readFileSync(p, 'utf-8'))
const slug = 'measure-the-right-work'

/** A project whose film has takes for its first two scenes (in `locale`). */
function narrated(locale = 'en') {
	const d = tmp()
	init({ cwd: d, framework: 'vanilla' })
	const p = project(d), film = json(join(d, `content/films/${slug}/film.json`))
	writeFileSync(join(d, `content/films/${slug}/voice/${locale}.json`), JSON.stringify(film.scenes.map((s) => ({ scene: s.id, text: `Line for ${s.id}.` }))))
	const takes = p.prod(slug, locale, 'takes')
	mkdirSync(takes, { recursive: true })
	writeFileSync(join(takes, 'take-01.wav'), 'a')
	writeFileSync(join(takes, 'take-02.m4a'), 'b')
	return { d, p, film, takes }
}
const encoded = []
const encode = (src, dst) => { encoded.push([src, dst]); writeFileSync(dst, `m4a of ${src}`) }

describe('voice-web', () => {
	it('encodes each take as voice/<locale>/<scene>.m4a and records where the voice starts', () => {
		const { d, p, film, takes } = narrated()
		encoded.length = 0
		const r = voiceWeb(p, slug, { locale: 'en', encode })
		const [a, b, c] = film.scenes.map((s) => s.id)
		const out = (id) => join(d, `content/films/${slug}/voice/en/${id}.m4a`)
		expect(encoded).toEqual([[join(takes, 'take-01.wav'), out(a)], [join(takes, 'take-02.m4a'), out(b)]])
		expect(r.wrote).toEqual([`content/films/${slug}/voice/en/${a}.m4a`, `content/films/${slug}/voice/en/${b}.m4a`])
		const t = json(join(d, `content/films/${slug}/timing.en.json`)).scenes
		expect(t[a].voice).toBe(p.lead)
		expect(t[b].voice).toBe(p.lead)
		expect(t[c]?.voice).toBeUndefined()
	})

	it('keeps what fit wrote, and drops the narration of a scene whose take is gone', () => {
		const { d, p, film, takes } = narrated()
		const [a, b] = film.scenes.map((s) => s.id)
		const tp = join(d, `content/films/${slug}/timing.en.json`)
		writeFileSync(tp, JSON.stringify({ scenes: { [a]: { dur: 9, holds: [[1, 0.5]] } } }))
		voiceWeb(p, slug, { locale: 'en', encode })
		rmSync(join(takes, 'take-02.m4a'))
		const r = voiceWeb(p, slug, { locale: 'en', encode })
		expect(json(tp).scenes).toEqual({ [a]: { dur: 9, holds: [[1, 0.5]], voice: p.lead } })
		expect(existsSync(join(d, `content/films/${slug}/voice/en/${b}.m4a`))).toBe(false)
		expect(r.removed).toEqual([`content/films/${slug}/voice/en/${b}.m4a`])
	})

	it('says what to do when the locale has no takes', () => {
		const d = tmp()
		init({ cwd: d, framework: 'vanilla' })
		expect(() => voiceWeb(project(d), slug, { locale: 'en', encode })).toThrow(/no takes.*emaki voice/)
	})

	it('encodes mono AAC, levelled for speech, ready to stream', () => {
		const args = webVoiceArgs('in.wav', 'out.m4a')
		expect(args.slice(0, 2)).toEqual(['-y', '-v'])
		expect(args).toEqual(expect.arrayContaining(['-i', 'in.wav', '-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart']))
		expect(args.join(' ')).toMatch(/loudnorm=I=-16/)
		expect(args.at(-1)).toBe('out.m4a')
	})
})

describe('the sample film', () => {
	it('ships narration in every locale it has lines for, and init copies it', () => {
		const d = tmp()
		init({ cwd: d, framework: 'vanilla' })
		const dir = join(d, `content/films/${slug}`)
		const design = Object.fromEntries(json(join(dir, 'film.json')).scenes.map((s) => [s.id, s.dur]))
		for (const locale of ['en', 'es']) {
			const lines = json(join(dir, `voice/${locale}.json`))
			const t = json(join(dir, `timing.${locale}.json`)).scenes
			for (const { scene } of lines) {
				expect(existsSync(join(dir, `voice/${locale}/${scene}.m4a`)), `${locale}/${scene}.m4a`).toBe(true)
				expect(t[scene].voice).toBeGreaterThan(0)
				expect(t[scene].dur ?? design[scene]).toBeGreaterThan(t[scene].voice)
			}
		}
	})
})

describe('init', () => {
	it('the Vite source globs the narration as URLs and the voiceover scripts as JSON', () => {
		const d = tmp()
		writeFileSync(join(d, 'package.json'), JSON.stringify({ devDependencies: { '@sveltejs/kit': '2' } }))
		init({ cwd: d })
		const src = readFileSync(join(d, 'src/lib/emaki-source.ts'), 'utf-8')
		expect(src).toContain("voice: import.meta.glob('/content/films/*/voice/*/*.m4a', { eager: true, query: '?url', import: 'default' })")
		expect(src).toContain("voiceText: import.meta.glob('/content/films/*/voice/*.json', { eager: true, import: 'default' })")
	})
})

// The bucket target (docs/spec/layout.md §3): the site serves narration from a media bucket, as MP3 per take, and a
// manifest tells its player which films have it. emaki.config.json voiceWeb.bucket switches voice-web to it.
describe('voice-web to a media bucket', () => {
	const bucketed = (extra = {}) => {
		const n = narrated()
		const cfg = { voiceWeb: { bucket: 'media', key: 'voice/{film}/take-{n}.mp3', manifest: 'content/voice-manifest.json', ...extra } }
		writeFileSync(join(n.d, 'emaki.config.json'), JSON.stringify(cfg))
		return { ...n, p: project(n.d) }
	}
	const mp3 = []
	const encodeMp3 = (src, dst) => { mp3.push([src, dst.endsWith('.mp3')]); writeFileSync(dst, `mp3 of ${src}`) }

	it('encodes each take to MP3, uploads it by scene number, cues the timing and lists the film in the manifest', () => {
		const { d, p, film, takes } = bucketed()
		writeFileSync(join(d, 'content/voice-manifest.json'), JSON.stringify({ zeta: 3, alpha: 2 }))
		mp3.length = 0
		const uploads = []
		const local = join(d, `content/films/${slug}/voice/en`), before = readdirSync(local)
		const r = voiceWeb(p, slug, { locale: 'en', encode: encodeMp3, upload: (file, key) => uploads.push([readFileSync(file, 'utf-8'), key]) })
		const [a, b, c] = film.scenes.map((s) => s.id)
		expect(mp3).toEqual([[join(takes, 'take-01.wav'), true], [join(takes, 'take-02.m4a'), true]])
		expect(uploads).toEqual([[`mp3 of ${join(takes, 'take-01.wav')}`, `voice/${slug}/take-01.mp3`], [`mp3 of ${join(takes, 'take-02.m4a')}`, `voice/${slug}/take-02.mp3`]])
		expect(r.wrote).toEqual([`media/voice/${slug}/take-01.mp3`, `media/voice/${slug}/take-02.mp3`])
		const t = json(join(d, `content/films/${slug}/timing.en.json`)).scenes
		expect([t[a].voice, t[b].voice, t[c]?.voice]).toEqual([p.lead, p.lead, undefined])
		const m = readFileSync(join(d, 'content/voice-manifest.json'), 'utf-8')
		expect(JSON.parse(m)).toEqual({ alpha: 2, [slug]: film.scenes.length, zeta: 3 })
		expect(Object.keys(JSON.parse(m))).toEqual(['alpha', slug, 'zeta'])
		expect(r.manifest).toBe('content/voice-manifest.json')
		expect(readdirSync(local)).toEqual(before) // the bucket target leaves the local narration files alone
	})

	it('drops a film from the manifest when none of its takes is left', () => {
		const { d, p, takes } = bucketed()
		writeFileSync(join(d, 'content/voice-manifest.json'), JSON.stringify({ [slug]: 6, other: 1 }))
		writeFileSync(join(d, `content/films/${slug}/voice/en.json`), JSON.stringify([{ scene: 'gone', text: 'Cut.' }]))
		rmSync(join(takes, 'take-02.m4a'))
		const r = voiceWeb(p, slug, { locale: 'en', encode: encodeMp3, upload: () => { throw new Error('nothing to upload') } })
		expect(r.wrote).toEqual([])
		expect(json(join(d, 'content/voice-manifest.json'))).toEqual({ other: 1 })
	})

	it('uploads with wrangler by default: the object, its type and cache, remote', async () => {
		const { wranglerPut } = await import('../src/fit.js')
		expect(wranglerPut({ bucket: 'media' }, 'voice/f/take-01.mp3', '/tmp/x.mp3')).toEqual({
			cmd: 'npx', args: ['wrangler', 'r2', 'object', 'put', 'media/voice/f/take-01.mp3', '--file', '/tmp/x.mp3', '--content-type', 'audio/mpeg', '--cache-control', 'public, max-age=86400', '--remote'], cwd: undefined
		})
		expect(wranglerPut({ bucket: 'media', wrangler: 'bunx wrangler', cwd: 'sites/com', cacheControl: 'no-cache' }, 'k', 'f')).toEqual({
			cmd: 'bunx', args: ['wrangler', 'r2', 'object', 'put', 'media/k', '--file', 'f', '--content-type', 'audio/mpeg', '--cache-control', 'no-cache', '--remote'], cwd: 'sites/com'
		})
	})

	it('encodes MP3 for the bucket: mono, 128k', async () => {
		const { mp3VoiceArgs } = await import('../src/media.js')
		expect(mp3VoiceArgs('in.wav', 'out.mp3')).toEqual(['-v', 'error', '-y', '-i', 'in.wav', '-ac', '1', '-b:a', '128k', 'out.mp3'])
	})
})

describe('voice-web to a media bucket, with the real tools stood in', () => {
	it('runs ffmpeg for the MP3 and wrangler (in voiceWeb.cwd) for the upload; key and manifest by default', () => {
		const n = narrated()
		mkdirSync(join(n.d, 'site'))
		writeFileSync(join(n.d, 'emaki.config.json'), JSON.stringify({ voiceWeb: { bucket: 'media', cwd: 'site' } }))
		const bin = tmp(), log = join(bin, 'calls.log')
		const tool = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $(pwd) $*" >> "${log}"\n${body}\n`, { mode: 0o755 }) }
		tool('ffmpeg', 'for a; do last=$a; done\necho MP3 > "$last"')
		tool('npx', '')
		const saved = process.env.PATH
		process.env.PATH = `${bin}:${saved}`
		try {
			voiceWeb(project(n.d), slug, { locale: 'en' })
		} finally {
			process.env.PATH = saved
		}
		const calls = readFileSync(log, 'utf-8').trim().split('\n')
		expect(calls.filter((c) => c.startsWith('ffmpeg'))).toHaveLength(2)
		const puts = calls.filter((c) => c.startsWith('npx'))
		expect(puts[0]).toMatch(new RegExp(`^npx \\S*/site wrangler r2 object put media/voice/${slug}/take-01\\.mp3 --file \\S+\\.mp3 --content-type audio/mpeg --cache-control public, max-age=86400 --remote$`))
		expect(json(join(n.d, 'voice-manifest.json'))).toEqual({ [slug]: n.film.scenes.length })
	})

	it('runs wrangler in the project root when no cwd is set', () => {
		const n = narrated()
		writeFileSync(join(n.d, 'emaki.config.json'), JSON.stringify({ voiceWeb: { bucket: 'media' } }))
		const tp = join(n.d, `content/films/${slug}/timing.en.json`)
		writeFileSync(tp, JSON.stringify({ scenes: {} }))
		const uploads = []
		const r = voiceWeb(project(n.d), slug, { locale: 'en', encode: (s, dst) => writeFileSync(dst, 'x'), upload: (f, k) => uploads.push(k) })
		expect(uploads).toEqual([`voice/${slug}/take-01.mp3`, `voice/${slug}/take-02.mp3`])
		expect(r.manifest).toBe('voice-manifest.json')
		expect(Object.keys(json(tp).scenes)).toEqual(n.film.scenes.slice(0, 2).map((x) => x.id)) // an untaken scene with no timing leaves no entry
	})
})
