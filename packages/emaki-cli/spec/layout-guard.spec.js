// Every path to a project file comes from the layout (src/layout.js): a module that joins a layout name by hand would
// ignore a site's own layout. migrate and init write emaki's default layout on purpose, so they are left out.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '../src')
const files = [...readdirSync(SRC).filter((f) => f.endsWith('.js')).map((f) => join(SRC, f)),
	...readdirSync(join(SRC, 'commands')).map((f) => join(SRC, 'commands', f))]
	.filter((f) => !/\/(layout|migrate|init)\.js$/.test(f))
const HAND_BUILT = [
	/join\([^)]*'(stories|strings|logos|site\.json)'/,
	/join\([^)]*'voice'\s*,/,
	/`timing\.\$\{/,
	/p\.cfg\.campaign/,
	/join\(p\.(content|production)\b/
]

describe('the layout guard', () => {
	it('no module builds a layout path by hand', () => {
		const hits = files.flatMap((f) => readFileSync(f, 'utf-8').split('\n').map((l, i) => [f, i + 1, l]))
			.filter(([, , l]) => HAND_BUILT.some((re) => re.test(l)))
			.map(([f, n, l]) => `${f.slice(SRC.length + 1)}:${n}: ${l.trim()}`)
		expect(hits).toEqual([])
	})
})
