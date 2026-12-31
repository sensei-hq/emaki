// emaki validate --render: each JSON scene in a browser, after the film's fonts load, every declared box compared with
// where it renders (1 px). The browser here is a stand-in that answers with the boxes a test gives it; the real
// Chromium run is the example app's browser check (examples/svelte/browser.mjs).
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { init, project } from '../src/api.js'
import { loadFonts, readBoxes, renderParity } from '../src/parity.js'

// Without a browser given, render parity launches Chromium through Playwright: here that hands back the stand-in.
const opened = vi.hoisted(() => ({ browser: null }))
vi.mock('playwright', () => ({ chromium: { launch: async () => opened.browser } }))

const SLUG = 'measure-the-right-work'
let d, dir
const addTo = (scene, c) => {
	const f = join(dir, `scene-${scene}.json`), s = JSON.parse(readFileSync(f, 'utf-8'))
	s.components.push(c)
	writeFileSync(f, JSON.stringify(s))
}
beforeEach(() => {
	d = mkdtempSync(join(tmpdir(), 'emaki-parity-'))
	init({ cwd: d, framework: 'vanilla' })
	dir = join(d, `content/films/${SLUG}`)
})
afterEach(() => rmSync(d, { recursive: true, force: true }))

/** A stand-in browser: its pages answer readBoxes with `rendered[layout]`, record font loads and seeks. */
function fake(rendered) {
	const log = { fonts: [], seeks: [], closed: false, urls: [] }
	const meta = { scenes: [{ id: 'problem', start: 0, dur: 9 }, { id: 'hook', start: 9, dur: 6.5 }, { id: 'pair', start: 15.5, dur: 10 }, { id: 'groups', start: 25.5, dur: 10 }, { id: 'close', start: 35.5, dur: 5.5 }] }
	const browser = {
		newPage: async ({ viewport }) => {
			const layout = viewport.width > viewport.height ? 'landscape' : 'portrait'
			return {
				on: () => {},
				goto: async (url) => log.urls.push(url),
				waitForFunction: async () => true,
				waitForTimeout: async () => {},
				close: async () => {},
				evaluate: async (fn, arg) => {
					if (fn === readBoxes) return Object.fromEntries(arg.map((id) => [id, rendered[layout]?.[id] ?? null]))
					if (fn === loadFonts) return void log.fonts.push(arg)
					globalThis.window = { __show: { ready: true, meta, seek: (t) => log.seeks.push([layout, t]) } }
					try { return await fn(arg) } finally { delete globalThis.window }
				}
			}
		},
		close: async () => { log.closed = true }
	}
	const site = { show: (slug, layout, locale) => `site/${slug}/${layout}/${locale}`, close: () => {} }
	return { browser, site, log }
}

describe('render parity', () => {
	it('reports a declared box that renders elsewhere or another size, with both boxes', async () => {
		addTo('hook', { type: 'text', id: 'tag', text: 'x', box: [800, 500, 100, 40] })
		const { browser, site } = fake({ landscape: { tag: [800, 500, 108, 40] } })
		expect(await renderParity(project(d), SLUG, { browser, site })).toEqual([
			'scene hook: landscape render (tag): declared [800, 500, 100, 40], rendered [800, 500, 108, 40]'
		])
	})

	it('passes boxes within 1 px, after loading every face of the film\'s fonts, at each scene\'s settled end', async () => {
		addTo('hook', { type: 'text', id: 'tag', text: 'x', box: [800, 500, 100, 40] })
		const { browser, site, log } = fake({ landscape: { tag: [800.6, 499.5, 100.9, 40] } })
		expect(await renderParity(project(d), SLUG, { browser, site, locale: 'es' })).toEqual([])
		expect(log.fonts[0]).toEqual(['300 40px "Fraunces"', '400 40px "Fraunces"', '400 40px "Inter"', '600 40px "Inter"'])
		expect(log.urls[0]).toBe(`site/${SLUG}/landscape/es`)
		// hook starts at 9 s and settles at 4.2 s; only scenes that declare boxes are visited.
		expect(log.seeks).toEqual([['landscape', 13.2]])
		expect(log.closed).toBe(true)
	})

	it('checks hoisted portrait boxes in portrait, and names a declared component it cannot find', async () => {
		const f = join(dir, 'scene-hook.json'), s = JSON.parse(readFileSync(f, 'utf-8'))
		s.components.find((c) => c.id === 'hook-head').portraitBox = [70, 150, 940, 400]
		s.components.push({ type: 'text', id: 'gone', text: 'x', box: [10, 10, 10, 10] })
		writeFileSync(f, JSON.stringify(s))
		const { browser, site } = fake({ landscape: {}, portrait: { 'hook-head': [70, 150, 940, 380] } })
		expect(await renderParity(project(d), SLUG, { browser, site })).toEqual([
			'scene hook: landscape render (gone): declared [10, 10, 10, 10], not found on the page',
			'scene hook: portrait render (hook-head): declared [70, 150, 940, 400], rendered [70, 150, 940, 380]'
		])
	})

	it('skips code scenes and scenes without a portrait block, and copes with missing strings and font weights', async () => {
		const f = join(dir, 'scene-hook.json'), s = JSON.parse(readFileSync(f, 'utf-8'))
		delete s.portrait
		s.components.push({ type: 'text', id: 'tag', text: '{{nope}}', box: [800, 500, 100, 40] })
		writeFileSync(f, JSON.stringify(s))
		writeFileSync(join(dir, 'scene-pair.js'), "kit.scene('pair', { render() {} })")
		unlinkSync(join(dir, 'scene-pair.json'))
		unlinkSync(join(dir, 'strings/es.json'))
		const film = JSON.parse(readFileSync(join(dir, 'film.json'), 'utf-8'))
		writeFileSync(join(dir, 'film.json'), JSON.stringify({ ...film, fonts: { body: { family: 'Body' } } }))
		const { browser, site, log } = fake({ landscape: { tag: [800, 500, 100, 40] } })
		expect(await renderParity(project(d), SLUG, { browser, site, locale: 'es' })).toEqual([])
		expect(log.fonts).toEqual([['400 40px "Body"']])
		writeFileSync(join(dir, 'film.json'), JSON.stringify({ ...film, fonts: undefined }))
		const again = fake({ landscape: { tag: [800, 500, 100, 40] } })
		await renderParity(project(d), SLUG, { browser: again.browser, site: again.site })
		expect(again.log.fonts).toEqual([[]])
	})

	it('opens the site at the url given, and Chromium, when none is given', async () => {
		addTo('hook', { type: 'text', id: 'tag', text: 'x', box: [800, 500, 100, 40] })
		const { browser, log } = fake({ landscape: { tag: [800, 500, 100, 40] } })
		opened.browser = browser
		const server = createServer((_q, r) => r.end('ok'))
		await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
		const url = `http://127.0.0.1:${server.address().port}`
		try {
			expect(await renderParity(project(d), SLUG, { url })).toEqual([])
		} finally {
			server.close()
		}
		expect(log.urls[0]).toMatch(new RegExp(`^${url}/`))
		expect(log.closed).toBe(true)
	})

	it('has nothing to open for a film that declares no boxes', async () => {
		const { browser, site, log } = fake({})
		expect(await renderParity(project(d), SLUG, { browser, site })).toEqual([])
		expect(log.urls).toEqual([])
	})
})
