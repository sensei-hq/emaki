// The project layout (docs/spec/layout.md): where every file lives, from path templates in emaki.config.json. The
// defaults are the layout emaki has always had; `content`/`production`/`campaign` stay as root shorthands.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { layoutOf } from '../src/layout.js'
import { MotionError } from '../src/util.js'

const R = '/proj'

describe('layoutOf', () => {
	it('defaults to the layout emaki has always had', () => {
		const L = layoutOf(R, {})
		expect(L.site).toBe(join(R, 'content/site.json'))
		expect(L.logos).toBe(join(R, 'content/logos'))
		expect(L.films).toBe(join(R, 'content/films'))
		expect(L.film('demo')).toBe(join(R, 'content/films/demo'))
		expect(L.storyIndex).toBe(join(R, 'content/stories/index.json'))
		expect(L.story('demo', 'es')).toBe(join(R, 'content/stories/es/demo.json'))
		expect(L.prod('demo', 'en', 'takes')).toBe(join(R, 'production/demo/en/takes'))
		expect(L.campaign).toBe(join(R, 'campaign'))
		const d = L.film('demo')
		expect(L.strings(d, 'es')).toBe(join(d, 'strings/es.json'))
		expect(L.voice(d, 'es')).toBe(join(d, 'voice/es.json'))
		expect(L.timing(d, 'es')).toBe(join(d, 'timing.es.json'))
		expect(L.voiceWeb(d, 'es', 'hook')).toBe(join(d, 'voice/es/hook.m4a'))
	})

	it('keeps content, production and campaign as root shorthands', () => {
		const L = layoutOf(R, { content: 'site/content', production: 'out', campaign: 'films/campaign' })
		expect(L.film('demo')).toBe(join(R, 'site/content/films/demo'))
		expect(L.story('demo', 'en')).toBe(join(R, 'site/content/stories/en/demo.json'))
		expect(L.site).toBe(join(R, 'site/content/site.json'))
		expect(L.prod('demo', 'en')).toBe(join(R, 'out/demo/en'))
		expect(L.campaign).toBe(join(R, 'films/campaign'))
	})

	it('reads a site\'s own layout, single-language files included', () => {
		const L = layoutOf(R, {
			layout: {
				film: 'packages/content/src/motion/films/{film}',
				storyIndex: 'packages/content/src/content/articles/index.json',
				story: 'packages/content/src/content/articles/{slug}.json',
				timing: 'timing.json',
				site: 'emaki.site.json'
			}
		})
		expect(L.films).toBe(join(R, 'packages/content/src/motion/films'))
		expect(L.film('sensei-relay')).toBe(join(R, 'packages/content/src/motion/films/sensei-relay'))
		expect(L.story('sensei-relay', 'en')).toBe(join(R, 'packages/content/src/content/articles/sensei-relay.json'))
		expect(L.timing(L.film('x'), 'en')).toBe(join(R, 'packages/content/src/motion/films/x/timing.json'))
		expect(L.site).toBe(join(R, 'emaki.site.json'))
		expect(L.prod('x', 'en', 'out')).toBe(join(R, 'production/x/en/out'))
		expect(L.localeless).toEqual(['story', 'timing'])
	})

	it('lists the resolved templates, for `emaki layout`', () => {
		expect(layoutOf(R, { layout: { timing: 'timing.json' } }).templates).toMatchObject({
			film: 'content/films/{film}', timing: 'timing.json', production: 'production/{slug}/{locale}'
		})
	})

	it('refuses a template that cannot work, naming the key', () => {
		expect(() => layoutOf(R, { layout: { film: 'films/{slug}' } })).toThrow(new MotionError('layout.film must end in /{film}'))
		expect(() => layoutOf(R, { layout: { story: 'articles/index.json' } })).toThrow(new MotionError('layout.story needs {slug}'))
		expect(() => layoutOf(R, { layout: { voiceWeb: 'voice/{locale}.m4a' } })).toThrow(new MotionError('layout.voiceWeb needs {scene}'))
		expect(() => layoutOf(R, { layout: { stories: 'x' } })).toThrow(new MotionError('layout.stories is not a layout key (site, logos, film, storyIndex, story, production, campaign, strings, voice, timing, voiceWeb, shortFilm)'))
		expect(() => layoutOf(R, { layout: { production: 'production/{locale}' } })).toThrow(new MotionError('layout.production needs {slug}'))
		expect(() => layoutOf(R, { layout: { timing: 'timing.{scene}.json' } })).toThrow(new MotionError('layout.timing cannot use {scene} (only {locale})'))
		expect(() => layoutOf(R, { layout: { site: 'content/{locale}/site.json' } })).toThrow(new MotionError('layout.site cannot use {locale} (no tokens)'))
	})
})

describe('layoutReport', () => {
	it('says where each key points and what is there, in the default locale', async () => {
		const { project: load } = await import('../src/config.js')
		const { layoutReport } = await import('../src/layout.js')
		const { project } = await import('./helpers.js')
		const rows = layoutReport(load(project()))
		expect(rows.map((r) => [r.key, r.template, r.found])).toEqual([
			['site', 'content/site.json', 'ok'],
			['logos', 'content/logos', 'missing'],
			['film', 'content/films/{film}', '1 film'],
			['storyIndex', 'content/stories/index.json', '1 story'],
			['story', 'content/stories/{locale}/{slug}.json', '1 of 1 (en)'],
			['production', 'production/{slug}/{locale}', '1 of 1 films (en)'],
			['campaign', 'films/campaign', 'missing'],
			['strings', 'strings/{locale}.json', '0 of 1 films (en)'],
			['voice', 'voice/{locale}.json', '1 of 1 films (en)'],
			['timing', 'timing.{locale}.json', '0 of 1 films (en)'],
			['voiceWeb', 'voice/{locale}/{scene}.m4a', '0 of 2 scenes (en)'],
				['shortFilm', '{slug}', "the story's film"]
		])
	})
})

describe('layoutReport at both ends', () => {
	it('an empty project: nothing there yet', async () => {
		const { project: load } = await import('../src/config.js')
		const { layoutReport } = await import('../src/layout.js')
		const { tmp } = await import('./helpers.js')
		expect(Object.fromEntries(layoutReport(load(tmp())).map((r) => [r.key, r.found]))).toEqual({
			site: 'missing', logos: 'missing', film: '0 films', storyIndex: 'missing', story: '0 of 0 (en)',
			production: '0 of 0 films (en)', campaign: 'missing', strings: '0 of 0 films (en)', voice: '0 of 0 films (en)',
			timing: '0 of 0 films (en)', voiceWeb: '0 of 0 scenes (en)', shortFilm: "the story's film"
		})
	})

	it('a full one: counts in the plural, folders found', async () => {
		const { project: load } = await import('../src/config.js')
		const { layoutReport } = await import('../src/layout.js')
		const { project, put } = await import('./helpers.js')
		const d = project()
		put(d, 'content/logos/acme.svg', '<svg/>')
		put(d, 'films/campaign/calendar.csv', 'date\n')
		put(d, 'content/films/two/film.json', { title: 'Two', scenes: [{ id: 'close', dur: 3 }] })
		put(d, 'content/films/notafilm/readme.txt', 'x')
		put(d, 'content/stories/index.json', [{ slug: 'demo', publish_date: '2026-11-16' }, { slug: 'two', publish_date: '2026-11-17' }])
		expect(Object.fromEntries(layoutReport(load(d)).map((r) => [r.key, r.found]))).toMatchObject({
			logos: 'ok', campaign: 'ok', film: '2 films', storyIndex: '2 stories', story: '1 of 2 (en)', voiceWeb: '0 of 3 scenes (en)'
		})
	})

	it('shortFilm: how many campaign days have a Short film of their own', async () => {
		const { project: load } = await import('../src/config.js')
		const { layoutReport } = await import('../src/layout.js')
		const { DAY, project, put } = await import('./helpers.js')
		const d = project()
		put(d, 'emaki.config.json', { campaign: 'films/campaign', layout: { shortFilm: 'short-{slug}' } })
		put(d, 'films/campaign/days/day-01-demo.md', DAY)
		put(d, 'films/campaign/days/day-02-two.md', DAY)
		put(d, 'films/campaign/days/notes.md', 'x')
		put(d, 'content/films/short-demo/film.json', { title: 'Short', scenes: [{ id: 'close', dur: 3 }] })
		expect(layoutReport(load(d)).find((r) => r.key === 'shortFilm')).toEqual({ key: 'shortFilm', template: 'short-{slug}', found: '1 of 2 days' })
	})
})
