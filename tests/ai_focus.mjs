// Use only with an isolated test Space, fake settings and the instructions
// section already open. The caller provides a fresh read of the saved page.
export async function checkPromptFocus(page, readInstructions) {
  const markers = [];
  for (const key of ["info", "rules"]) {
    const field = page.locator(".ps-profile-host.sb-nav-native .ps-field-" + key);
    await field.click();
    if (!await field.evaluate(el => el === document.activeElement)) {
      throw new Error("Navigator stole textarea focus: " + key);
    }
    const marker = "ax9" + key + Date.now();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(marker);
    await page.keyboard.insertText("輸入");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Z");
    const expected = marker + "輸入\nZ";
    if (!(await field.inputValue()).includes(expected)) throw new Error("Typing failed: " + key);
    markers.push(expected);
  }
  await page.getByRole("button", { name: "儲存指令", exact: true }).click();
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const saved = await readInstructions();
    if (markers.every(marker => saved.includes(marker))) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Saved settings did not contain both test markers");
}
