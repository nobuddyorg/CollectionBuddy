/** Where focus goes once the control that held it is gone for good, instead of back to the top of the page. */
export function focusMainContent(): void {
  document.getElementById('main-content')?.focus({ preventScroll: true });
}
