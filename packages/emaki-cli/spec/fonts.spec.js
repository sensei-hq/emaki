// The project's font files (emaki.config.json `fonts`): what the geometry checks measure text with, through fontkit
// (an optional dependency, loaded only when fonts are configured).
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { project } from '../src/config.js'
import { checkSceneGeometry } from '@senseihq/emaki'
import { fontFiles, fontMeasure } from '../src/fonts.js'

const FONT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/fonts/Inter-600-latin.woff2')
let root

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'emaki-fonts-'))
	mkdirSync(join(root, 'assets'))
	cpSync(FONT, join(root, 'assets/inter.woff2'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const withConfig = (cfg) => {
	writeFileSync(join(root, 'emaki.config.json'), JSON.stringify(cfg))
	return project(root)
}

describe('font files', () => {
	it('are none unless the project names them', () => {
		expect(fontFiles(withConfig({}))).toEqual([])
	})

	it('resolve each family and weight to its file from the project root (weight 400 by default)', () => {
		expect(fontFiles(withConfig({ fonts: [{ family: 'Inter', weight: 600, file: 'assets/inter.woff2' }, { family: 'Body', file: 'assets/inter.woff2' }] }))).toEqual([
			{ family: 'Inter', weight: 600, file: join(root, 'assets/inter.woff2') },
			{ family: 'Body', weight: 400, file: join(root, 'assets/inter.woff2') }
		])
	})

	it('refuse an entry without a family or a file, or a file that is not there', () => {
		expect(() => fontFiles(withConfig({ fonts: [{ family: 'Inter' }] }))).toThrow('emaki.config.json fonts[0] needs a family and a file')
		expect(() => fontFiles(withConfig({ fonts: [{ family: 'Inter', file: 'a.woff2' }, { file: 'b' }] }))).toThrow('emaki.config.json fonts[0]: no file at a.woff2')
		expect(() => fontFiles(withConfig({ fonts: {} }))).toThrow('emaki.config.json fonts must be a list of { family, weight, file }')
	})
})

describe('measuring with the font files', () => {
	it('measures text at a family, weight and size, nearest weight of the family when not exact', async () => {
		const measure = await fontMeasure([{ family: 'Inter', weight: 600, file: FONT }])
		expect(measure('Share', { family: 'Inter', weight: 600, size: 26 })).toBeCloseTo(72.88, 1)
		expect(measure('Share', { family: 'Inter', weight: 700, size: 52 })).toBeCloseTo(145.77, 1)
		expect(measure('Share', { family: 'Fraunces', weight: 400, size: 26 })).toBeUndefined()
	})

	it('is not needed without fonts, and says how to get fontkit when it is missing', async () => {
		expect(await fontMeasure([])).toBeUndefined()
		await expect(fontMeasure([{ family: 'Inter', weight: 600, file: FONT }], () => Promise.reject(new Error('Cannot find package')))).rejects
			.toThrow('fonts are configured in emaki.config.json but fontkit is not installed: npm i -D fontkit')
	})

	it('drives the text fit check: a button too narrow for its word', async () => {
		const measure = await fontMeasure([{ family: 'Inter', weight: 600, file: FONT }])
		const spec = { components: [{ type: 'text', id: 'share-btn', text: 'Share', box: [1270, 690, 120, 58], font: { family: 'Inter', weight: 600, size: 26, wrap: false }, pad: [14, 30] }], tracks: [] }
		expect(checkSceneGeometry(spec, { measure }).map((p) => p.detail)).toEqual(['"Share" is 72.9 px wide at 26 px Inter 600; the box holds 60 px'])
	})
})
