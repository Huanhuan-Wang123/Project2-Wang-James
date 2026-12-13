'use strict';
window.Auth = (() => {
  const originalFetch = window.fetch.bind(window);
  let current = null;
  // Attach the session’s CSRF token to same-origin writes and redirect if the session expires.
  window.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    if (url.origin === location.origin && !['GET', 'HEAD', 'OPTIONS'].includes(method) && current?.csrf_token)
      headers.set('X-CSRF-Token', current.csrf_token);
    const response = await originalFetch(input, {...init, headers});
    if (url.origin === location.origin && response.status === 401 && current)
      location.assign('/login.html?expired=1');
    return response;
  };
  // Load the user for a protected page and build the shared account navigation.
  async function requireUser(role) {
    try {
      const response = await originalFetch('/api/auth/me', {cache: 'no-store'});
      if (response.status === 401) {
        location.replace('/login.html');
        return null;
      }
      if (!response.ok)
        throw new Error('Could not load your login. Please refresh.');
      current = await response.json();
      if (role && current.user.role !== role) {
        location.replace('/dashboard.html');
        return null;
      }
      const nav = document.createElement('nav');
      nav.className = 'account-nav';
      nav.setAttribute('aria-label', 'Account navigation');
      const home = document.createElement('a');
      home.href = '/dashboard.html';
      home.textContent = 'Dashboard';
      const name = document.createElement('span');
      name.textContent = `${current.user.name} · ${current.user.role === 'anna' ? 'Staff' : 'Client'}`;
      const logout = document.createElement('button');
      logout.type = 'button';
      logout.textContent = 'Log out';
      const feedback = document.createElement('span');
      feedback.setAttribute('role', 'status');
      logout.addEventListener('click', async () => {
        logout.disabled = true;
        try {
          const result = await fetch('/api/auth/logout', {method: 'POST'});
          if (!result.ok)
            throw new Error('Could not log out. Please retry.');
          current = null;
          location.replace('/login.html');
        } catch (e) {
          feedback.textContent = e.message;
          logout.disabled = false;
        }
      });
      nav.append(home, name, logout, feedback);
      document.body.prepend(nav);
      // Handle POST forms that have no page-specific submit handler.
      document.addEventListener('submit', async event => {
        const form = event.target;
        if (
          event.defaultPrevented || !(form instanceof HTMLFormElement) ||
          form.method.toLowerCase() !== 'post')
          return;
        event.preventDefault();
        if (form.dataset.submitting)
          return;
        form.dataset.submitting = 'true';
        const button = event.submitter || form.querySelector('button[type="submit"]');
        if (button)
          button.disabled = true;
        const feedback = form.querySelector('[data-form-feedback]') || document.createElement('p');
        feedback.dataset.formFeedback = '';
        feedback.setAttribute('role', 'status');
        if (!feedback.parentNode)
          form.append(feedback);
        feedback.textContent = 'Saving...';
        try {
          const response =
            await fetch(form.action, {method: 'POST', body: form.enctype === 'multipart/form-data'
              ? new FormData(form) : new URLSearchParams(new FormData(form))});
          if (response.ok && form.dataset.successRedirect) {
            // Keep the form locked until the dashboard replaces this history entry.
            location.replace(form.dataset.successRedirect);
            return;
          }
          const json = (response.headers.get('content-type') || '').includes('application/json');
          const result = json ? await response.json() : await response.text();
          const message = json ? result.error || result.message : result;
          feedback.textContent =
            response.ok ? `${message} Open Dashboard to view the saved record.` : message;
        } catch {
          feedback.textContent = 'Could not save. Check Dashboard before trying again.';
        }
        delete form.dataset.submitting;
        if (button)
          button.disabled = false;
      });
      return current.user;
    } catch (e) {
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = e.message;
      document.body.prepend(message);
      return null;
    }
  }
  // SQL dates and times represent the project's local calendar.
  function formatDate(value) {
    if (!value) return '—';
    const [day, time] = String(value).split(/[T ]/);
    const date = new Date(day + 'T' + (time || '00:00:00'));
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      ...(time ? { hour: 'numeric', minute: '2-digit' } : {})
    });
  }
  function showPhotos(container, request) {
    if (!request.photo_slots) return;
    const gallery = document.createElement('div');
    gallery.className = 'project-photos';
    for (const slot of request.photo_slots.split(',')) {
      const link = document.createElement('a');
      link.href = `/api/project-requests/${request.request_id}/photos/${slot}`;
      link.target = '_blank';
      link.rel = 'noopener';
      const image = document.createElement('img');
      image.src = link.href;
      image.alt = 'Open project photo ' + slot;
      link.append(image);
      gallery.append(link);
    }
    container.append(gallery);
  }

  return {require: requireUser, formatDate, showPhotos};
})();
