"use strict";

(() => {
  const LOGIN_URL = "/nairobi-excellence/nairobi-login.html";
  const SESSION_URL = "/api/v03/session";
  const SCRIPTS = Object.freeze(["./nairobi-v03-api.js","./app.js","./nairobi-v03-learners.js","./nairobi-v03-question-sync.js","./nairobi-v03-kpi.js","./nairobi-v03-chart.js","./nairobi-v03-recommendations.js","./nairobi-v03-analysis-ui.js","./nairobi-v03-longview-report.js","./nairobi-v03-logout.js","./nairobi-v03-menu-navigation.js","./nairobi-v03-pages-v2.js"]);
  let redirecting = false;
  let started = false;
  let pending = null;

  function hide() {
    document.body.hidden = true;
    document.body.setAttribute("aria-busy", "true");
  }

  function reveal() {
    document.body.removeAttribute("aria-busy");
    document.body.hidden = false;
  }

  function redirectToLogin() {
    hide();
    if (redirecting) return;
    redirecting = true;
    window.location.replace(LOGIN_URL);
  }

  async function verifySession() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(SESSION_URL, {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: controller.signal
      });
      if (!response.ok) return false;
      const session = await response.json();
      return Boolean(
        session &&
        session.authenticated === true &&
        session.teacher &&
        session.teacher.role === "enseignant" &&
        session.teacher.id_enseignant &&
        session.teacher.identifiant_connexion
      );
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  function loadScript(source) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = source;
      script.async = false;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function revalidate() {
    if (redirecting) return Promise.resolve(false);
    if (pending) return pending;
    hide();
    pending = (async () => {
      try {
        if (!(await verifySession())) {
          redirectToLogin();
          return false;
        }
        if (!started) {
          for (const source of SCRIPTS) {
            await loadScript(source);
          }
          started = true;
          if (!(await verifySession())) {
            redirectToLogin();
            return false;
          }
        }
        if (!redirecting) reveal();
        return !redirecting;
      } catch {
        redirectToLogin();
        return false;
      }
    })().finally(() => { pending = null; });
    return pending;
  }

  hide();

  window.addEventListener("pageshow", event => {
    if (event.persisted) void revalidate();
  });

  window.addEventListener("pagehide", hide);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hide();
    else void revalidate();
  });

  void revalidate();
})();
