// Exercise custom choices through the same trigger and menu used by the client.
export function menuChoice(page, label) {
  const trigger = page.getByRole('button', { name: label, exact: true });
  return {
    async selectOption(value) {
      await trigger.click();
      await page.getByRole('menu', { name: label, exact: true }).locator(`[data-value=${JSON.stringify(value)}]`).click();
    },
    inputValue: () => trigger.getAttribute('data-value'),
    boundingBox: () => trigger.boundingBox(),
  };
}
