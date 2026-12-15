// Laptops and desktops, in Chromium. (Phones and tablets are in WebKit.)
import { test } from './support/fixtures'
import { checkLargeSizes, LARGE_CHROMIUM } from './support/large'

test('nothing overlaps or runs off at 1440x900, 1280x720 and 1024x768', async ({ page }) => {
  await checkLargeSizes(page, LARGE_CHROMIUM)
})
