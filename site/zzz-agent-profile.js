(() => {
  const groups = Array.from(document.querySelectorAll('[data-profile-choice]')).map(section => ({
    section,
    name: section.dataset.profileChoice,
    controls: section.querySelector('[data-profile-options]'),
    options: Array.from(section.querySelectorAll('[data-profile-option]')),
    panels: section.querySelectorAll('[data-profile-panel]'),
  }));
  const statPanels = document.querySelectorAll('[data-profile-stat-panel]');
  const statControls = document.querySelectorAll('[data-profile-stat-options]');
  const statOptions = Array.from(document.querySelectorAll('[data-profile-stat-option]'));

  function select(group, requested) {
    const option = group.options.find(button => button.dataset.profileOption === requested) || group.options[0];
    if (!option) return;
    const id = option.dataset.profileOption;
    for (const button of group.options) button.setAttribute('aria-pressed', String(button === option));
    for (const panel of group.panels) panel.hidden = panel.dataset.profilePanel !== id;
    if (group.name === 'disc') {
      for (const panel of statPanels) {
        const hidden = panel.dataset.profileStatPanel !== id;
        if (hidden && !panel.hidden) for (const note of panel.querySelectorAll('[data-stat-note]')) delete note.dataset.active;
        panel.hidden = hidden;
      }
      for (const button of statOptions) button.setAttribute('aria-pressed', String(button.dataset.profileStatOption === id));
      for (const controls of statControls) controls.hidden = false;
    }
    group.controls.hidden = false;
    group.section.dataset.profileChoiceReady = 'true';
  }

  function statBuildAt(hash) {
    if (!hash.startsWith('#zzz-target-')) return '';
    const panel = document.getElementById(hash.slice(1))?.closest('[data-profile-stat-panel]');
    return panel?.dataset.profileStatPanel || '';
  }

  function restore() {
    const params = new URLSearchParams(window.location.search);
    const linkedBuild = statBuildAt(window.location.hash);
    for (const group of groups) select(group, group.name === 'disc' && linkedBuild || params.get(group.name));
  }

  function change(group, id) {
    select(group, id);
    const url = new URL(window.location.href);
    url.searchParams.set(group.name, id);
    const linkedBuild = statBuildAt(url.hash);
    if (group.name === 'disc' && linkedBuild && linkedBuild !== id) url.hash = '#setup';
    try {
      window.history.replaceState(window.history.state, '', url);
    } catch (error) {
      if (error.name !== 'SecurityError') throw error;
    }
  }

  for (const group of groups) {
    for (const button of group.options) {
      button.addEventListener('click', () => change(group, button.dataset.profileOption));
    }
  }
  const disc = groups.find(group => group.name === 'disc');
  if (disc) for (const button of statOptions) {
    button.addEventListener('click', () => change(disc, button.dataset.profileStatOption));
  }

  restore();
  window.addEventListener('popstate', restore);
  window.addEventListener('hashchange', restore);
})();
