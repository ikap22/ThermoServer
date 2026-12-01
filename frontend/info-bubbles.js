// Native popovers support click, touch, keyboard activation, and Escape dismissal.
document.querySelectorAll('[data-info]').forEach((label, index) => {
  const button = document.createElement('button');
  const bubble = document.createElement('div');
  const id = `info-bubble-${index}`;
  const name = label.textContent.trim();
  button.type = 'button';
  button.className = 'info-button';
  button.textContent = 'i';
  button.setAttribute('aria-label', `About ${name}`);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', id);
  button.setAttribute('popovertarget', id);
  bubble.id = id;
  bubble.className = 'info-bubble';
  bubble.setAttribute('popover', 'auto');
  bubble.setAttribute('role', 'note');
  bubble.setAttribute('aria-label', `About ${name}`);
  bubble.textContent = label.dataset.info;
  label.append(button);
  document.body.append(bubble);

  function positionBubble() {
    const anchor = button.getBoundingClientRect();
    const width = bubble.offsetWidth;
    const height = bubble.offsetHeight;
    const left = Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12));
    const below = anchor.bottom + 8;
    const top = below + height <= window.innerHeight - 12
      ? below : Math.max(12, anchor.top - height - 8);
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
  }
  bubble.addEventListener('toggle', (event) => {
    const open = event.newState === 'open';
    button.setAttribute('aria-expanded', String(open));
    if (open) positionBubble();
  });
  window.addEventListener('resize', () => {
    if (bubble.matches(':popover-open')) positionBubble();
  });
  document.addEventListener('scroll', (event) => {
    if (!bubble.contains(event.target) && bubble.matches(':popover-open')) bubble.hidePopover();
  }, true);
});
