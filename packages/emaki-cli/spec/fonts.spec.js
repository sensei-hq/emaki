// The project's font files (emaki.config.json `fonts`): what the geometry checks measure text with, through fontkit
// (an optional dependency, loaded only when fonts are configured).
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { project } from '../src/config.js'
import { fontFiles } from '../src/fonts.js'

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
