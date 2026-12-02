(() => {
  const groups = Array.from(document.querySelectorAll('[data-profile-choice]')).map(section => ({
    name: section.dataset.profileChoice,
    controls: section.querySelector('[data-profile-options]'),
    options: Array.from(section.querySelectorAll('[data-profile-option]')),
    panels: section.querySelectorAll('[data-profile-panel]'),
  }));
  const statPanels = document.querySelectorAll('[data-profile-stat-panel]');

  function select(group, requested) {
    const option = group.options.find(button => button.dataset.profileOption === requested) || group.options[0];
    if (!option) return;
    const id = option.dataset.profileOption;
    for (const button of group.options) button.setAttribute('aria-pressed', String(button === option));
    for (const panel of group.panels) panel.hidden = panel.dataset.profilePanel !== id;
    if (group.name === 'disc') {
      for (const panel of statPanels) panel.hidden = panel.dataset.profileStatPanel !== id;
    }
    group.controls.hidden = false;
  }

  function restore() {
    const params = new URLSearchParams(window.location.search);
    for (const group of groups) select(group, params.get(group.name));
  }

  for (const group of groups) {
    for (const button of group.options) {
      button.addEventListener('click', () => {
        const id = button.dataset.profileOption;
        select(group, id);
        const url = new URL(window.location.href);
        url.searchParams.set(group.name, id);
        try {
          window.history.replaceState(window.history.state, '', url);
        } catch (error) {
          if (error.name !== 'SecurityError') throw error;
        }
      });
    }
  }

  restore();
  window.addEventListener('popstate', restore);
})();
