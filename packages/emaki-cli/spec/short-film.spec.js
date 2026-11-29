// A campaign day's Short can be its own film (emaki.config.json layout.shortFilm, e.g. "short-{slug}"), so a story
// with a wide film keeps it and still gets a Short: sensei-hq.com names its Shorts short-<slug>. stage, campaign
// status/due, the desk's piece status and `campaign shortfilm` all read the Short's film; without one (or without the
// key) the same-slug film is the Short, as before.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { campaignDue, campaignStatus, MotionError, pieceStatus, project as load, shortFilm, stage } from '../src/api.js'
import { layoutOf } from '../src/layout.js'
import { DAY, json, logger, project, put } from './helpers.js'

const CSV = 'date,product,theme,title,status,script\n2026-11-16,DBD,DBD week,Demo,expanded,days/day-01-demo.md\n'

/** The website's shape: a wide film `demo` and the day's Short as its own film, `short-demo`. */
function site({ shortBuilt = true } = {}) {
	const d = project()
	put(d, 'emaki.config.json', { storyUrl: 'https://site.example/articles/{slug}', campaign: 'films/campaign', layout: { shortFilm: 'short-{slug}' } })
	put(d, 'films/campaign/calendar.csv', CSV)
	put(d, 'films/campaign/days/day-01-demo.md', DAY)
	put(d, 'content/films/short-demo/film.json', { title: 'Demo Short', scenes: [{ id: 'beat-1', dur: 6 }, { id: 'close', dur: 6 }] })
	put(d, 'content/films/short-demo/voice/en.json', [{ scene: 'beat-1', text: 'Hi.', say: null }, { scene: 'close', text: 'Bye.', say: null }])
	put(d, 'production/short-demo/en/takes/take-01.wav', 'RIFF')
	put(d, 'production/short-demo/en/takes/take-02.wav', 'RIFF')
	if (shortBuilt) {
		put(d, 'production/short-demo/en/out/short-demo-en-9x16.mp4', Buffer.from('SHORT'.repeat(64)))
		put(d, 'production/short-demo/en/render/short-demo-en-9x16.mp4', Buffer.from('R'))
	}
	return d
}

describe('layout.shortFilm', () => {
	it('names the day\'s Short film; default {slug}, the same film', () => {
		expect(layoutOf('/p', {}).templates.shortFilm).toBe('{slug}')
		expect(layoutOf('/p', { layout: { shortFilm: 'short-{slug}' } }).templates.shortFilm).toBe('short-{slug}')
	})

	it('must carry {slug} and nothing else, and be a name, not a path', () => {
		expect(() => layoutOf('/p', { layout: { shortFilm: 'short' } })).toThrow(new MotionError('layout.shortFilm needs {slug}'))
		expect(() => layoutOf('/p', { layout: { shortFilm: '{slug}-{locale}' } })).toThrow(/layout.shortFilm cannot use \{locale\}/)
		expect(() => layoutOf('/p', { layout: { shortFilm: 'shorts/{slug}' } })).toThrow(new MotionError('layout.shortFilm is a film name, not a path'))
	})
})

describe('a day\'s Short from its own film', () => {
	it('stage posts the Short film\'s 9:16 video on every channel', async () => {
		const r = await stage(load(site()), 'demo', { dryRun: true, env: {}, log: logger(), toJpeg: (f) => f })
		for (const c of ['youtube', 'instagram_reel', 'x']) expect(r.posts[c].media[0].key).toBe('demo/short-demo-en-9x16.mp4')
	})

	it('stage falls back to the same-slug film when the Short has no film of its own', async () => {
		const d = site()
		put(d, 'emaki.config.json', { storyUrl: 'https://site.example/articles/{slug}', campaign: 'films/campaign', layout: { shortFilm: 'shorts-{slug}' } })
		const r = await stage(load(d), 'demo', { dryRun: true, env: {}, log: logger(), toJpeg: (f) => f })
		expect(r.posts.youtube.media[0].key).toBe('demo/demo-en-9x16.mp4')
	})

	it('stage names the Short film\'s video when it is not built', async () => {
		const log = logger()
		await stage(load(site({ shortBuilt: false })), 'demo', { dryRun: true, env: {}, log, toJpeg: (f) => f })
		expect(log.text()).toContain('production/short-demo/en/out/short-demo-en-9x16.mp4')
	})

	it('campaign status and due read the Short film', () => {
		const p = load(site())
		expect(campaignStatus(p, { from: '2026-11-16', days: 1 })[0]).toMatchObject({ slug: 'demo', film: true, takes: 2, render: true, built: true })
		expect(campaignDue(p, { date: '2026-11-16' }).short).toBe('production/short-demo/en/out/short-demo-en-9x16.mp4')
	})

	it('the desk\'s piece status counts the Short film\'s takes and video', () => {
		expect(pieceStatus(load(site()), 'demo', 'en').status).toMatchObject({ motion: true, takes: 2, takesNeeded: 2, short: true })
	})

	it('campaign shortfilm sets the Short up as its own film, beside the story\'s wide film', () => {
		const d = site()
		put(d, 'films/campaign/days/day-02-daily.md', DAY)
		const r = shortFilm(load(d), 'daily')
		expect(r).toMatchObject({ slug: 'short-daily', path: 'content/films/short-daily/film.json' })
		expect(json(join(d, 'content/films/short-daily/voice/en.json'))).toHaveLength(2)
		expect(existsSync(join(d, 'content/films/daily'))).toBe(false)
		expect(json(join(d, 'content/stories/index.json')).map((e) => e.slug)).toEqual(['demo', 'daily'])
		expect(existsSync(join(d, 'content/stories/en/short-daily.json'))).toBe(false)
		expect(() => shortFilm(load(d), 'demo')).toThrow(/content\/films\/short-demo already exists/)
	})
})
