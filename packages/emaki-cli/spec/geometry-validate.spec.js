// emaki validate runs the geometry checks (scene-geometry) on every JSON scene: one line per problem with the film,
// scene, orientation, ids and numbers; JavaScript scenes are noted as not checked; text fit in every locale when the
// project's fonts can be measured.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { init, project, validate } from '../src/api.js'

const SLUG = 'measure-the-right-work'
let d, dir
const json = (f) => JSON.parse(readFileSync(join(dir, f), 'utf-8'))
const save = (f, v) => writeFileSync(join(dir, f), JSON.stringify(v))
const addTo = (scene, c) => { const s = json(`scene-${scene}.json`); s.components.push(c); save(`scene-${scene}.json`, s) }

beforeEach(() => {
	d = mkdtempSync(join(tmpdir(), 'emaki-geo-'))
	init({ cwd: d, framework: 'vanilla' })
	dir = join(d, `content/films/${SLUG}`)
})
afterEach(() => rmSync(d, { recursive: true, force: true }))

describe('validate: geometry', () => {
	it('passes the sample film (its logos registered), and notes a JavaScript scene it does not check', () => {
		expect(validate(project(d), SLUG)).toEqual({ lines: [], problems: 0 })
		writeFileSync(join(dir, 'scene-pair.js'), "kit.scene('pair', { render() {} })")
		unlinkSync(join(dir, 'scene-pair.json'))
		expect(validate(project(d), SLUG).lines).toContain(`film ${SLUG}: scene pair: (info) not geometry-checked (a JavaScript scene)`)
	})

	it('fails on a problem, one line each with the scene, orientation, ids, time and numbers', () => {
		addTo('hook', { type: 'text', id: 'tag', text: 'x', box: [10, 500, 100, 40], at: 'ground' })
		const r = validate(project(d), SLUG)
		expect(r.problems).toBeGreaterThan(0)
		expect(r.lines.join('\n')).toMatch(new RegExp(`^film ${SLUG}: scene hook: landscape margin \\(tag\\) at [\\d.]+ s: left edge 10 px from the frame \\(needs 16\\)$`, 'm'))
	})

	it('takes the safe margin from the film, else the project', () => {
		addTo('hook', { type: 'text', id: 'tag', text: 'x', box: [20, 500, 100, 40], at: 'ground' })
		expect(validate(project(d), SLUG).problems).toBe(0)
		writeFileSync(join(d, 'emaki.config.json'), JSON.stringify({ geometry: { margin: 24 } }))
		expect(validate(project(d), SLUG).lines.join('\n')).toMatch(/left edge 20 px from the frame \(needs 24\)/)
		save('film.json', { ...json('film.json'), geometry: { margin: 22 } })
		expect(validate(project(d), SLUG).lines.join('\n')).toMatch(/left edge 20 px from the frame \(needs 22\)/)
	})

	it('checks text fit in every locale with a measure, and notes it is skipped without one', () => {
		addTo('hook', { type: 'text', id: 'btn', text: '{{hook.btn}}', box: [800, 500, 200, 60], font: { family: 'Inter', size: 20, wrap: false } })
		for (const [loc, word] of [['en', 'Share'], ['es', 'Compartir ahora mismo con todos']]) {
			const f = `strings/${loc}.json`
			save(f, { ...json(f), 'hook.btn': word })
		}
		expect(validate(project(d), SLUG).lines).toContain(`film ${SLUG}: scene hook: (info) landscape text-fit at 4.2 s: text fit skipped: no font files configured`)
		const measure = (s, f) => s.length * f.size * 0.5
		const r = validate(project(d), SLUG, { measure })
		expect(r.lines.filter((l) => l.includes('text-fit'))).toEqual([
			`film ${SLUG}: scene hook: es: landscape text-fit (btn) at 4.2 s: "Compartir ahora mismo con tod…" is 310 px wide at 20 px Inter 400; the box holds 200 px`
		])
		// A locale without its strings is measured with the placeholders it would show.
		unlinkSync(join(dir, 'strings/es.json'))
		expect(validate(project(d), SLUG, { measure }).lines.filter((l) => l.includes('text-fit'))).toEqual([])
	})

	it('reports a scene the checks cannot read', () => {
		addTo('hook', { type: 'wire', id: 'w', a: 'ghost@left', c: [0, 0], b: [1, 1] })
		expect(validate(project(d), SLUG).lines).toContain(`film ${SLUG}: scene hook: landscape reference (w) at 0 s: component w: end a 'ghost@left': no component 'ghost'`)
		addTo('pair', { type: 'logo', id: 'l', name: 'nope', x: 0, y: 0, size: 10 })
		expect(validate(project(d), SLUG).lines).toContain(`film ${SLUG}: scene pair: geometry: unknown logo 'nope': call registerLogo('nope', svgText) first`)
	})
})

describe('emaki validate', () => {
	const CLI = join(import.meta.dirname, '..', 'src', 'index.js')
	const emaki = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: d, encoding: 'utf-8' })

	it('measures text with the project\'s fonts and exits 1 on a geometry problem', () => {
		cpSync(join(import.meta.dirname, 'fixtures/fonts/Inter-600-latin.woff2'), join(d, 'inter.woff2'))
		const cfg = JSON.parse(readFileSync(join(d, 'emaki.config.json'), 'utf-8'))
		writeFileSync(join(d, 'emaki.config.json'), JSON.stringify({ ...cfg, fonts: [{ family: 'Inter', weight: 600, file: 'inter.woff2' }] }))
		addTo('hook', { type: 'text', id: 'btn', text: 'Share', box: [800, 400, 120, 58], font: { family: 'Inter', weight: 600, size: 26, wrap: false }, pad: [14, 30] })
		const r = emaki('validate', SLUG)
		expect(r.stdout).toContain(`film ${SLUG}: scene hook: landscape text-fit (btn) at 4.2 s: "Share" is 72.9 px wide at 26 px Inter 600; the box holds 60 px`)
		expect(r.status).toBe(1)
	})
})
