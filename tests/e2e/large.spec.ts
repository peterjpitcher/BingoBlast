// Tablets, in WebKit. (Laptops and desktops are in Chromium.)
import { test } from './support/fixtures'
import { checkLargeSizes, LARGE_WEBKIT } from './support/large'

test('nothing overlaps or runs off at 820x1180, 744x1133 and 1133x744', async ({ page }) => {
  await checkLargeSizes(page, LARGE_WEBKIT)
})
