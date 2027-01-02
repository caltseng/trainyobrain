// The lobby filters live behind the header's filter button. A tap or click on a filter closes the panel.
async function openFilters(page) {
  const filters = page.getByRole('group', { name: 'Filter games' });
  if (!await filters.isVisible()) await page.getByRole('button', { name: /^Filter games/ }).click();
  await filters.waitFor();
  return filters;
}

async function filterGames(page, name, activate = (control) => control.click()) {
  const filters = await openFilters(page);
  await activate(filters.getByRole('radio', { name, exact: true }).locator('..'));
  await filters.waitFor({ state: 'hidden' });
}

module.exports = { openFilters, filterGames };
