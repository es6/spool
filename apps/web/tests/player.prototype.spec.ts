import { expect, test, type Locator, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const LOCAL_REFERENCE = resolve('../../.local/Spool-Player.html')
const PROTOTYPE =
  process.env.SPOOL_PLAYER_PROTOTYPE ?? (existsSync(LOCAL_REFERENCE) ? LOCAL_REFERENCE : undefined)

// Frozen measurements from the approved Spool-Player.html, not from the app.
const LAYOUTS = [
  { width: 1280, height: 720, optionHeight: 38, speed: 52, cc: [48, 76, 80] },
  { width: 402, height: 874, optionHeight: 36, speed: 44, cc: [38, 60, 66] },
  { width: 320, height: 568, optionHeight: 36, speed: 44, cc: [38, 60, 66] },
]
const MENUS = [
  {
    name: 'Playback speed',
    group: 'Speed',
    state: 'more',
    labels: ['0.75×', '1×', '1.25×', '1.5×', '2×'],
  },
  {
    name: 'English captions',
    group: 'Caption display',
    state: 'cc',
    labels: ['Off', 'One line', 'Two lines'],
  },
]
const pauseSample = async (page: Page) => {
  await page.goto('/umbra')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.locator('video').evaluate((video: HTMLVideoElement) => {
    video.currentTime = 8
  })
  await expect(page.getByText('Sunlight narrows to a crescent.')).toBeVisible()
}
const measure = async (menu: Locator) => {
  const buttons = menu.getByRole('button')
  await buttons.last().hover()
  return menu.evaluate((node) => {
    const rect = node.getBoundingClientRect()
    return Array.from(node.querySelectorAll('button'), (button) => {
      const box = button.getBoundingClientRect()
      return [
        button.textContent,
        Math.round(box.x - rect.x),
        Math.round(box.y - rect.y),
        box.width,
        box.height,
        getComputedStyle(button).backgroundColor,
      ]
    })
  })
}

for (const layout of LAYOUTS) {
  const { width, height, optionHeight, speed, cc } = layout
  test.describe('Player C at ' + width + 'px', () => {
    test.use({ viewport: { width, height }, reducedMotion: 'reduce' })
    test('menus match the approved prototype and leave captions in place', async ({
      page,
      context,
    }) => {
      await pauseSample(page)
      const cue = page.getByText('Sunlight narrows to a crescent.')
      const position = await cue.boundingBox()
      const file = PROTOTYPE
      test.info().annotations.push({
        type: 'reference',
        description: file
          ? 'Local approved export and frozen measurements'
          : 'Frozen measurements only',
      })
      const reference = file ? await context.newPage() : null
      if (reference && file) {
        await reference.route(/^https?:/, (route) => route.abort())
        await reference.goto(pathToFileURL(file).href)
      }
      for (const { name, group, state, labels } of MENUS) {
        await page.getByRole('button', { name, exact: true }).click()
        const menu = page.getByRole('group', { name: group })
        await expect(menu).toBeInViewport({ ratio: 1 })
        await expect(menu.getByRole('button')).toHaveText(labels)
        let left = 5
        const expected = labels.map((label, index) => {
          const size = state === 'more' ? speed : cc[index]!
          const color = index === 1 ? 'rgb(255, 250, 244)' : 'rgba(0, 0, 0, 0)'
          const item = [
            label,
            left,
            5,
            size,
            optionHeight,
            index === labels.length - 1 ? 'rgba(255, 255, 255, 0.1)' : color,
          ]
          left += size + 4
          return item
        })
        if (reference) {
          await reference.locator('[data-state=' + state + ']').click()
          await expect.poll(() => measure(reference.locator('#sheet'))).toEqual(expected)
        }
        expect.soft(await measure(menu), name).toEqual(expected)
        expect(await cue.boundingBox()).toEqual(position)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('button', { name, exact: true })).toBeFocused()
      }
    })
    test('playback details fits, closes and returns focus', async ({ page }) => {
      await pauseSample(page)
      const opener = page.getByRole('button', { name: 'Playback details' })
      await opener.hover()
      await expect(opener).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await opener.click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeInViewport({ ratio: 1 })
      await expect(dialog).toContainText('Backup selected')
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await page.keyboard.press('Escape')
      await expect(opener).toBeFocused()
    })
  })
}

test('pressing the volume thumb does not tint the rail', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await pauseSample(page)
  await page.locator('video').evaluate((video: HTMLVideoElement) => {
    video.volume = 0.5
  })
  await page.getByRole('button', { name: 'Unmute' }).click()
  const slider = page.getByRole('slider', { name: 'Volume' })
  await expect(slider).toHaveValue('50')
  await slider.hover()
  const box = await slider.boundingBox()
  if (!box) {
    throw new Error('Volume slider is hidden')
  }
  // At 50%, sample the solid fill through the middle of the thumb. Chrome
  // can rasterize the rounded edges differently even when the color is unchanged.
  const clip = {
    x: Math.ceil(box.x) + 4,
    y: Math.round(box.y + box.height / 2) - 1,
    width: Math.floor(box.width / 2) - 1,
    height: 1,
  }
  const resting = await page.screenshot({ clip })
  await page.mouse.down()
  const pressed = await page.screenshot({ clip })
  await page.mouse.up()
  await expect(slider).toHaveValue('50')
  expect(pressed.equals(resting), 'Pressed slider should match the idle rail and thumb').toBe(true)
})
