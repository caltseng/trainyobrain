async function openCustomize(page) {
  const dialog = page.getByRole('dialog', { name: /^Customize / });
  if (!await dialog.isVisible()) await page.getByRole('button', { name: 'Customize', exact: true }).click();
  await dialog.waitFor();
  return dialog;
}

async function closeCustomize(page, action = 'Done') {
  const dialog = page.getByRole('dialog', { name: /^Customize / });
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function customize(page, edit) {
  const dialog = await openCustomize(page);
  await edit(dialog);
  await closeCustomize(page);
}

module.exports = { openCustomize, closeCustomize, customize };
