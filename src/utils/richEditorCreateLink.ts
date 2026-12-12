/** Opens the link popover in the formatting toolbar, which is only there while text is selected. */
export function activateRichEditorCreateLink(): boolean {
  const button = document.querySelector<HTMLButtonElement>('[data-test="createLink"]')
  if (!button) return false
  button.click()
  return true
}
