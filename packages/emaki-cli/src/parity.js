// emaki validate --render: every declared box of a film's JSON scenes compared with where the browser lays it out
// (scene-geometry, render parity). Layout boxes, not painted ones: offsets up to the stage, so the camera push and
// entrance transforms never hide a CSS rule that moved or resized a declared box.
import { join } from 'node:path'
import { flatComponents, localizeScene, motionEnd, resolveScene, sceneBoxes } from '@senseihq/emaki'
import { chromium, openShow, openSite } from './show-page.js'
import { exists, load } from './util.js'

/** In the page: each id's layout box on the stage ([x, y, w, h], border-box), or null when no element has the class. */
export function readBoxes(ids) {
	const roots = [document, ...[...document.querySelectorAll('*')].map((e) => e.shadowRoot).filter(Boolean)]
	const stage = roots.map((r) => r.querySelector('#stage')).find(Boolean)
	const at = (el) => {
		let x = 0, y = 0
		for (let e = el; e && e !== stage;) {
			x += e.offsetLeft
			y += e.offsetTop
			e = e.offsetParent
			if (e && e !== stage) { x += e.clientLeft; y += e.clientTop }
		}
		return [x, y, el.offsetWidth, el.offsetHeight]
	}
	return Object.fromEntries(ids.map((id) => {
		const el = stage?.querySelector(`.${CSS.escape(id)}`)
		return [id, el ? at(el) : null]
	}))
}

/** In the page: the film's font faces, loaded (a face that fails is skipped), then the document's fonts settled. */
export async function loadFonts(faces) {
	await Promise.all(faces.map((f) => document.fonts.load(f, 'Aa').catch(() => [])))
	await document.fonts.ready
}

const fmt = (b) => `[${b.map((n) => Math.round(n * 10) / 10).join(', ')}]`
const LAYOUTS = ['landscape', 'portrait']

/** What each scene declares: its settled time, its declared boxes (landscape) and hoisted portrait boxes (portrait). */
function plan(p, d, film, locale) {
	const sp = p.layout.strings(d, locale), strings = exists(sp) ? load(sp) : {}
	return film.scenes.flatMap((s) => {
		const sj = join(d, `scene-${s.id}.json`)
		if (!exists(sj)) return []
		const spec = resolveScene(localizeScene(load(sj), strings)).spec
		const comps = flatComponents(spec.components), abs = sceneBoxes(spec.components)
		const landscape = comps.filter((c) => c.box).map((c) => [c.id, abs.get(c.id)])
		const portrait = spec.portrait ? comps.filter((c) => c.portraitBox).map((c) => [c.id, c.portraitBox]) : []
		return landscape.length || portrait.length ? [{ id: s.id, at: motionEnd(spec), landscape, portrait }] : []
	})
}

/** The film's render-parity problems, one line each: a declared box more than 1 px from where it renders, or missing.
 *  `browser`/`site` default to Chromium and the project's site (both closed at the end). */
export async function renderParity(p, slug, { locale, url, browser, site } = {}) {
	const d = p.filmDir(slug), film = load(join(d, 'film.json')), loc = locale ?? p.site.defaultLocale
	const scenes = plan(p, d, film, loc)
	if (!scenes.length) return []
	const faces = Object.values(film.fonts ?? {}).flatMap((f) => (f.weights ?? [400]).map((w) => `${w} 40px "${f.family}"`))
	site ??= await openSite(p, url)
	browser ??= await (await chromium()).launch()
	const out = []
	try {
		for (const layout of LAYOUTS) {
			const todo = scenes.filter((s) => s[layout].length)
			if (!todo.length) continue
			const { page, meta } = await openShow(browser, site, slug, layout, loc)
			await page.evaluate(loadFonts, faces)
			for (const s of todo) {
				await page.evaluate((t) => window.__show.seek(t), meta.scenes.find((m) => m.id === s.id).start + s.at)
				await page.waitForTimeout(80)
				const got = await page.evaluate(readBoxes, s[layout].map(([id]) => id))
				for (const [id, want] of s[layout]) {
					const have = got[id]
					if (!have) out.push(`scene ${s.id}: ${layout} render (${id}): declared ${fmt(want)}, not found on the page`)
					else if (have.some((n, i) => Math.abs(n - want[i]) > 1)) out.push(`scene ${s.id}: ${layout} render (${id}): declared ${fmt(want)}, rendered ${fmt(have)}`)
				}
			}
			await page.close()
		}
	} finally {
		await browser.close()
		site.close()
	}
	return out
}
