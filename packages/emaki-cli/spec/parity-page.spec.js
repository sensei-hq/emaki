// @vitest-environment jsdom
// The two functions render parity runs inside the page, on a DOM whose layout is stubbed (jsdom has none): readBoxes
// sums offsets up to the stage across positioned ancestors and their borders, through the show's shadow root.
import { describe, expect, it, vi } from 'vitest'
import { loadFonts, readBoxes } from '../src/parity-page.js'

const layout = (el, { left = 0, top = 0, width = 0, height = 0, parent = null, border = 0 }) => {
	for (const [k, v] of Object.entries({ offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height, offsetParent: parent, clientLeft: border, clientTop: border }))
		Object.defineProperty(el, k, { configurable: true, value: v })
}

describe('readBoxes', () => {
	it('measures each id on the stage in the show\'s shadow root, through positioned ancestors and their borders', () => {
		document.body.innerHTML = '<div id="host"></div>'
		const root = document.getElementById('host').attachShadow({ mode: 'open' })
		root.innerHTML = '<div id="stage"><div class="cam"><div class="card"><p class="title"></p></div><p class="share-btn"></p></div></div>'
		const [stage, cam, card, title, btn] = ['#stage', '.cam', '.card', '.title', '.share-btn'].map((s) => root.querySelector(s))
		layout(cam, { parent: stage })
		layout(card, { left: 400, top: 300, width: 600, height: 200, parent: cam, border: 0 })
		layout(title, { left: 20, top: 10, width: 200, height: 40, parent: card })
		layout(btn, { left: 1270, top: 690, width: 134, height: 58, parent: cam })
		Object.defineProperty(card, 'clientLeft', { value: 2 })
		Object.defineProperty(card, 'clientTop', { value: 2 })
		globalThis.CSS ??= { escape: (s) => s.replace(/[^\w-]/g, (c) => `\\${c}`) }
		expect(readBoxes(['share-btn', 'title', 'card', 'missing'])).toEqual({
			'share-btn': [1270, 690, 134, 58],
			title: [422, 312, 200, 40],
			card: [400, 300, 600, 200],
			missing: null
		})
	})
})

describe('loadFonts', () => {
	it('loads every face, shrugging off one that fails, then waits for the document\'s fonts', async () => {
		const load = vi.fn(async (f) => { if (f.includes('Broken')) throw new Error('404'); return [] })
		let settled = false
		Object.defineProperty(document, 'fonts', { configurable: true, value: { load, get ready() { return Promise.resolve().then(() => { settled = true }) } } })
		await loadFonts(['400 40px "Inter"', '400 40px "Broken"'])
		expect(load.mock.calls.map((c) => c[0])).toEqual(['400 40px "Inter"', '400 40px "Broken"'])
		expect(settled).toBe(true)
	})
})
