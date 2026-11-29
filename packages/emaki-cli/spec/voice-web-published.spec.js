// emaki voice-web --published (docs/spec/layout.md §3): the narration of every story published by today (in the
// site's time zone), as sensei-hq.com's scripts/sync_voice.py did: each story's film (its own, else its Short film,
// layout.shortFilm), only films with a take for every voice line, and the manifest lists exactly those films.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { project as load } from '../src/config.js'
import { voiceWebPublished } from '../src/fit.js'
import { project, put } from './helpers.js'

const scenes = [{ id: 'hook', dur: 4 }, { id: 'close', dur: 4 }]
const encode = (src, dst) => writeFileSync(dst, 'mp3')
const lines = [{ scene: 'hook', text: 'Hi.', say: null }, { scene: 'close', text: 'Bye.', say: null }]

function site() {
	const d = project()
	put(d, 'emaki.config.json', {
		campaign: 'films/campaign', layout: { shortFilm: 'short-{slug}' },
		voiceWeb: { bucket: 'media', key: 'voice/{film}/take-{n}.mp3', manifest: 'content/voice-manifest.json' }
	})
	put(d, 'content/stories/index.json', [
		{ slug: 'demo', publish_date: '2026-11-16' },
		{ slug: 'daily', publish_date: '2026-11-17' },
		{ slug: 'gap', publish_date: '2026-11-18' },
		{ slug: 'nofilm', publish_date: '2026-11-19' },
		{ slug: 'future', publish_date: '2026-12-25' }
	])
	const film = (name, takes) => {
		put(d, `content/films/${name}/film.json`, { title: name, scenes })
		put(d, `content/films/${name}/voice/en.json`, lines)
		for (let i = 1; i <= takes; i++) put(d, `production/${name}/en/takes/take-0${i}.wav`, 'RIFF')
	}
	put(d, 'production/demo/en/takes/take-01.wav', 'RIFF')
	put(d, 'production/demo/en/takes/take-02.wav', 'RIFF')
	film('short-daily', 2)
	film('gap', 1)
	film('future', 2)
	put(d, 'content/voice-manifest.json', { 'old-film': 3, demo: 2 })
	return d
}

describe('voice-web --published', () => {
	it('narrates each published story\'s film, skipping what is not ready, and lists exactly those in the manifest', () => {
		const d = site(), uploads = []
		const r = voiceWebPublished(load(d), {
			today: '2026-11-29', encode,
			upload: (file, key) => uploads.push(key)
		})
		expect(r.films).toEqual(['demo', 'short-daily'])
		expect(r.skipped).toEqual([{ slug: 'gap', why: 'gap: 1 of 2 takes' }, { slug: 'nofilm', why: 'no film' }])
		expect(uploads).toEqual(['voice/demo/take-01.mp3', 'voice/demo/take-02.mp3', 'voice/short-daily/take-01.mp3', 'voice/short-daily/take-02.mp3'])
		expect(JSON.parse(readFileSync(join(d, 'content/voice-manifest.json'), 'utf-8'))).toEqual({ demo: 2, 'short-daily': 2 })
	})

	it('a story with its own film narrates that film, not its Short', () => {
		const d = site()
		put(d, 'content/films/short-demo/film.json', { title: 'Short', scenes })
		const logged = []
		const r = voiceWebPublished(load(d), { locale: 'en', today: '2026-11-16', encode, upload: () => {}, log: (l) => logged.push(l) })
		expect(r.films).toEqual(['demo'])
		expect(logged).toEqual(['media/voice/demo/take-01.mp3', 'media/voice/demo/take-02.mp3'])
	})

	it('defaults to today in the site\'s time zone', () => {
		const d = site()
		const r = voiceWebPublished(load(d), { now: new Date('2026-11-17T05:00:00Z'), encode, upload: () => {} })
		expect(r.films).toEqual(['demo']) // 23:00 on the 16th in Chicago: daily is not out yet
	})

	it('a site with no time zone counts days in UTC', () => {
		const d = site()
		put(d, 'content/site.json', { name: 'Site', url: 'https://site.example', locales: ['en'], defaultLocale: 'en' })
		const r = voiceWebPublished(load(d), { now: new Date('2026-11-17T05:00:00Z'), encode, upload: () => {} })
		expect(r.films).toEqual(['demo', 'short-daily'])
	})

	it('without a bucket it writes the narration files beside each film and keeps no manifest', () => {
		const d = site()
		put(d, 'emaki.config.json', { layout: { shortFilm: 'short-{slug}' } })
		expect(voiceWebPublished(load(d), { today: '2026-11-17', encode })).toEqual({ films: ['demo', 'short-daily'], skipped: [] })
		expect(readFileSync(join(d, 'content/films/short-daily/voice/en/hook.m4a'), 'utf-8')).toBe('mp3')
	})

	it('no story index is nothing to narrate; the manifest defaults to voice-manifest.json at the root', () => {
		const d = site()
		put(d, 'emaki.config.json', { voiceWeb: { bucket: 'media' } })
		rmSync(join(d, 'content/stories/index.json'))
		expect(voiceWebPublished(load(d), { today: '2026-11-29', encode, upload: () => {} })).toEqual({ films: [], skipped: [], manifest: 'voice-manifest.json' })
		expect(JSON.parse(readFileSync(join(d, 'voice-manifest.json'), 'utf-8'))).toEqual({})
	})

	it('a film without voice lines is skipped, not narrated', () => {
		const d = site()
		rmSync(join(d, 'content/films/gap/voice/en.json'))
		expect(voiceWebPublished(load(d), { today: '2026-11-18', encode, upload: () => {} }).skipped).toEqual([{ slug: 'gap', why: 'gap: 0 of 0 takes' }])
	})
})
