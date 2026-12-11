'use strict';
window.WorkspaceDialogs = (() => {
  let wired = false;
  // Wire dialog triggers and dismissal once, including returning focus to the opener.
  function init() {
    if (wired)
      return;
    wired = true;
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-dialog]');
      if (!button || button.disabled)
        return;
      open(button.dataset.dialog, button);
    });
    for (const dialog of document.querySelectorAll('dialog')) {
      dialog.querySelector('.close-dialog')?.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        if (!document.querySelector('dialog[open]'))
          document.body.classList.remove('modal-open');
        if (dialog.returnFocus?.isConnected && !dialog.returnFocus.disabled)
          dialog.returnFocus.focus();
      });
      dialog.addEventListener('click', event => {
        const r = dialog.getBoundingClientRect();
        if (
          event.target === dialog &&
          (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top ||
           event.clientY > r.bottom))
          dialog.close();
      });
    }
  }
  function open(id, opener = document.activeElement) {
    const dialog = document.getElementById(id);
    if (!dialog || dialog.open)
      return;
    for (const other of document.querySelectorAll('dialog[open]'))
      other.close();
    dialog.returnFocus = opener;
    dialog.showModal();
    document.body.classList.add('modal-open');
  }
  function closeAll() {
    for (const dialog of document.querySelectorAll('dialog[open]'))
      dialog.close();
  }
  return {init, open, closeAll};
})();
